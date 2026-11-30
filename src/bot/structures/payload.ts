/**
 * Message options in the discord.js shape (`content`, `embeds`,
 * `components`, `files`, `reply`, `flags`, `allowedMentions`, `poll`),
 * turned into the body Zrzur's API takes. Files are uploaded to the file
 * server first; `attachment://name` in embeds and blocks points at them.
 */
import type { API } from "../../core/API.js";
import { resolve } from "../builders.js";
import { MessageFlags } from "../component-builders.js";
import { type ComponentInput, toBlocks } from "../components.js";
import type { ComponentBlock, SendableEmbed } from "../types.js";
import { warnUnsupported } from "../unsupported.js";

/** Read through a variable so bundlers for browsers leave it alone */
const NODE_FS = "node:fs/promises";

type BinaryLike = Blob | ArrayBuffer | Uint8Array;

/** A file to send: discord.js's `AttachmentBuilder` and friends */
export class AttachmentBuilder {
  attachment: BinaryLike | string | AsyncIterable<Uint8Array>;
  name?: string;
  description?: string;
  contentType?: string;
  constructor(
    attachment: BinaryLike | string | AsyncIterable<Uint8Array>,
    data: { name?: string; description?: string; contentType?: string } = {},
  ) {
    this.attachment = attachment;
    this.name = data.name;
    this.description = data.description;
    this.contentType = data.contentType;
  }
  setFile(
    attachment: BinaryLike | string | AsyncIterable<Uint8Array>,
    name?: string,
  ) {
    this.attachment = attachment;
    if (name) this.name = name;
    return this;
  }
  setName(name: string) {
    this.name = name;
    return this;
  }
  /** Alternative text; Zrzur keeps none for files, so it is not sent */
  setDescription(description: string) {
    this.description = description;
    return this;
  }
  /** Hidden until clicked: the name gets discord.js's `SPOILER_` prefix */
  setSpoiler(spoiler = true) {
    const name = this.name ?? "file";
    this.name = spoiler
      ? name.startsWith("SPOILER_")
        ? name
        : `SPOILER_${name}`
      : name.replace(/^SPOILER_/, "");
    return this;
  }
  get spoiler() {
    return this.name?.startsWith("SPOILER_") ?? false;
  }
}

/** Anything `files` accepts */
export type FileInput =
  | AttachmentBuilder
  | BinaryLike
  | string
  | { attachment: BinaryLike | string; name?: string; description?: string };

export interface AllowedMentions {
  parse?: ("users" | "roles" | "everyone")[];
  users?: string[];
  roles?: string[];
  /** Whether a reply pings the author of the message it answers */
  repliedUser?: boolean;
}

export interface PollData {
  question: { text: string };
  answers: { text: string; emoji?: string | { id?: string; name?: string } }[];
  /** Hours: Zrzur takes 1, 4, 8, 24, 72, 168 or 336 */
  duration?: number;
  allowMultiselect?: boolean;
}

/** What `channel.send()`, `message.reply()` and `message.edit()` take */
export interface MessageCreateOptions {
  content?: string | null;
  embeds?: (SendableEmbed | { toJSON(): SendableEmbed } | object)[];
  components?: ComponentInput[];
  files?: FileInput[];
  /** On edit: the files to keep (ids); `[]` removes them all */
  attachments?: unknown[];
  /** `MessageFlags.SuppressNotifications`, `.SuppressEmbeds`, `.Ephemeral` (interactions) */
  flags?: number | readonly number[];
  allowedMentions?: AllowedMentions;
  reply?: {
    messageReference: string | { id: string };
    failIfNotExists?: boolean;
  };
  poll?: PollData;
  /** Zrzur only: post under another name and avatar (needs Masquerade) */
  masquerade?: { name?: string; avatar?: string; colour?: string };
  /** Zrzur only: same as `flags: MessageFlags.SuppressNotifications` */
  silent?: boolean;
  tts?: boolean;
  stickers?: unknown[];
  nonce?: string | number;
  enforceNonce?: boolean;
}

export type MessagePayload = string | MessageCreateOptions;

/** The body for the API, and whether link previews must be removed after sending */
export interface PreparedMessage {
  body: Record<string, unknown>;
  suppressEmbeds: boolean;
  ephemeral: boolean;
}

const flagsOf = (flags: MessageCreateOptions["flags"]) =>
  Array.isArray(flags)
    ? flags.reduce((all: number, flag: number) => all | flag, 0)
    : ((flags as number | undefined) ?? 0);

/** Discord's embed shape (`color`, `image.url`) to Zrzur's */
export function toEmbed(embed: unknown): SendableEmbed {
  const json = resolve(embed as SendableEmbed) as SendableEmbed &
    Record<string, unknown>;
  if (
    !("color" in json) &&
    !("image" in json) &&
    !("thumbnail" in json && typeof json.thumbnail === "object")
  )
    return json;
  const { color, image, thumbnail, author, footer, ...rest } = json as Record<
    string,
    unknown
  > & {
    color?: number;
    image?: { url: string };
    thumbnail?: string | { url: string };
    author?: { name: string; icon_url?: string; url?: string };
    footer?: { text: string; icon_url?: string };
  };
  const out: Record<string, unknown> = { ...rest };
  if (typeof color === "number")
    out.colour = `#${color.toString(16).padStart(6, "0").toUpperCase()}`;
  const imageUrl = image?.url;
  if (imageUrl?.startsWith("attachment://")) out.media = imageUrl;
  else if (imageUrl) out.image_url = imageUrl;
  if (typeof thumbnail === "string") out.thumbnail = thumbnail;
  else if (thumbnail?.url?.startsWith("attachment://"))
    out.thumbnail = thumbnail.url;
  else if (thumbnail?.url) out.thumbnail_url = thumbnail.url;
  if (author) out.author = author;
  if (footer) out.footer = footer;
  return out as SendableEmbed;
}

async function readFile(input: FileInput, index: number) {
  let data: unknown = input;
  let name: string | undefined;
  let type: string | undefined;
  if (input instanceof AttachmentBuilder) {
    data = input.attachment;
    name = input.name;
    type = input.contentType;
  } else if (
    input &&
    typeof input === "object" &&
    "attachment" in input &&
    !(input instanceof Blob)
  ) {
    data = input.attachment;
    name = input.name;
  }
  if (typeof data === "string") {
    if (/^https?:\/\//i.test(data)) {
      const response = await fetch(data);
      if (!response.ok)
        throw new Error(`Could not download ${data} (${response.status})`);
      name ??= decodeURIComponent(
        new URL(data).pathname.split("/").pop() || `file${index}`,
      );
      type ??= response.headers.get("content-type") ?? undefined;
      data = await response.arrayBuffer();
    } else {
      // a path on disk (Node, Bun, Deno)
      const { readFile } = await import(NODE_FS);
      name ??= data.split(/[\\/]/).pop();
      data = await readFile(data);
    }
  } else if (
    data &&
    typeof data === "object" &&
    Symbol.asyncIterator in (data as object)
  ) {
    const chunks: Uint8Array[] = [];
    for await (const chunk of data as AsyncIterable<Uint8Array>)
      chunks.push(chunk);
    data = new Blob(chunks as BlobPart[]);
  }
  if (data instanceof Blob && !type) type = data.type || undefined;
  return {
    name: name ?? (index ? `file${index}.jpg` : "file.jpg"),
    data: data as BinaryLike,
    type,
  };
}

/** Every `attachment://name` in embeds and blocks */
function attachmentRefs(embeds: SendableEmbed[], blocks: ComponentBlock[]) {
  const inEmbeds = new Set<string>();
  const inBlocks = new Set<string>();
  const name = (value: unknown) =>
    typeof value === "string" && value.startsWith("attachment://")
      ? value.slice("attachment://".length)
      : undefined;
  for (const embed of embeds)
    for (const value of [embed.media, embed.thumbnail]) {
      const n = name(value);
      if (n) inEmbeds.add(n);
    }
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object")
      for (const [key, inner] of Object.entries(value)) {
        const n = key === "attachment" ? name(inner) : undefined;
        if (n) inBlocks.add(n);
        else walk(inner);
      }
  };
  walk(blocks);
  return { inEmbeds, inBlocks };
}

function replaceRefs(value: unknown, ids: Map<string, string>): unknown {
  if (typeof value === "string" && value.startsWith("attachment://")) {
    const name = value.slice("attachment://".length);
    const id = ids.get(name);
    if (!id)
      throw new Error(
        `"${value}" names no file of this message; add it to files: [...]`,
      );
    return id;
  }
  if (Array.isArray(value)) return value.map((v) => replaceRefs(v, ids));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, replaceRefs(v, ids)]),
    );
  return value;
}

/**
 * The API body for a message, without uploading files (for interaction
 * answers, which carry none, and for messages without files)
 */
export function prepareMessageSync(
  input: MessagePayload,
  options: { edit?: boolean; interaction?: boolean } = {},
) {
  const message: MessageCreateOptions =
    typeof input === "string" ? { content: input } : { ...input };
  const flags = flagsOf(message.flags);
  if (message.tts)
    warnUnsupported("tts", "Zrzur has no text-to-speech messages");
  if (message.stickers?.length)
    warnUnsupported("stickers", "Zrzur has no stickers; they were not sent");
  if (
    message.allowedMentions &&
    (message.allowedMentions.parse ||
      message.allowedMentions.users ||
      message.allowedMentions.roles)
  )
    warnUnsupported(
      "allowedMentions",
      "Zrzur bot messages have no mention filter (only repliedUser applies); write mentions only where they should ping",
    );
  const files = message.files ?? [];
  if (files.length && options.interaction)
    throw new Error(
      "Zrzur's interaction answers carry no files. Answer first, then send the files to the channel: interaction.channel.send({ files })",
    );
  if (files.length && options.edit)
    throw new Error("Zrzur can't add files to a message by editing it");

  const embeds = (message.embeds ?? []).map(toEmbed);
  const blocks = message.components ? toBlocks(message.components) : undefined;
  const body: Record<string, unknown> = {};
  if (message.content !== undefined) body.content = message.content ?? "";
  if (message.embeds) body.embeds = embeds;
  if (blocks) body.components = blocks;
  if (!files.length) {
    // no files: an attachment:// reference can't be filled
    if (body.embeds) replaceRefs(body.embeds, new Map());
    if (body.components) replaceRefs(body.components, new Map());
  }

  if (!options.edit) {
    if (message.reply) {
      const ref = message.reply.messageReference;
      body.replies = [
        {
          id: typeof ref === "string" ? ref : ref.id,
          mention: message.allowedMentions?.repliedUser ?? true,
          fail_if_not_exists: message.reply.failIfNotExists ?? true,
        },
      ];
    }
    if (
      message.silent ||
      (flags & MessageFlags.SuppressNotifications) ===
        MessageFlags.SuppressNotifications
    )
      // the server's flags are bit positions: SuppressNotifications is 1 << 1
      body.flags = 1 << 1;
    if (message.masquerade) body.masquerade = message.masquerade;
    if (message.poll) body.poll = toPoll(message.poll);
    if (message.nonce !== undefined) body.nonce = String(message.nonce);
  }
  if (
    options.edit &&
    Array.isArray(message.attachments) &&
    !message.attachments.length
  )
    warnUnsupported(
      "attachments: []",
      "Zrzur can't remove files from a message by editing it",
    );
  return {
    body,
    embeds,
    blocks,
    files,
    suppressEmbeds:
      (flags & MessageFlags.SuppressEmbeds) === MessageFlags.SuppressEmbeds,
    ephemeral: (flags & MessageFlags.Ephemeral) === MessageFlags.Ephemeral,
  };
}

/**
 * The API body for a message, with its files uploaded. `edit` leaves out
 * what an edit can't change (replies, files, polls).
 */
export async function prepareMessage(
  rest: API,
  input: MessagePayload,
  options: { edit?: boolean; interaction?: boolean } = {},
): Promise<PreparedMessage> {
  const { body, embeds, blocks, files, suppressEmbeds, ephemeral } =
    prepareMessageSync(input, options);
  if (files.length) {
    const read = await Promise.all(files.map(readFile));
    const { inEmbeds, inBlocks } = attachmentRefs(embeds, blocks ?? []);
    // a wrong name fails before anything is uploaded
    const names = new Set(read.map((file) => file.name));
    for (const name of [...inEmbeds, ...inBlocks])
      if (!names.has(name))
        throw new Error(
          `"attachment://${name}" names no file of this message; add it to files: [...]`,
        );
    const attachmentIds = new Map<string, string>();
    const embedIds = new Map<string, string>();
    const attachments: string[] = [];
    for (const file of read) {
      // a file only an embed shows is claimed by the embed, not attached
      if (inEmbeds.has(file.name))
        embedIds.set(
          file.name,
          await rest.uploadFile("attachments", file.data, file.name, file.type),
        );
      if (!inEmbeds.has(file.name) || inBlocks.has(file.name)) {
        const id = await rest.uploadFile(
          "attachments",
          file.data,
          file.name,
          file.type,
        );
        attachmentIds.set(file.name, id);
        attachments.push(id);
      }
    }
    if (attachments.length) body.attachments = attachments;
    if (body.embeds) body.embeds = replaceRefs(body.embeds, embedIds);
    if (body.components)
      body.components = replaceRefs(body.components, attachmentIds);
  }
  return { body, suppressEmbeds, ephemeral };
}

const POLL_HOURS = [1, 4, 8, 24, 72, 168, 336];

function toPoll(poll: PollData) {
  const duration = poll.duration ?? 24;
  if (!POLL_HOURS.includes(duration))
    throw new RangeError(
      `A Zrzur poll lasts ${POLL_HOURS.join(", ")} hours, not ${duration}`,
    );
  return {
    question: poll.question.text,
    answers: poll.answers.map((answer) => ({
      text: answer.text,
      ...(answer.emoji
        ? {
            emoji:
              typeof answer.emoji === "string"
                ? answer.emoji
                : (answer.emoji.id ?? answer.emoji.name),
          }
        : {}),
    })),
    duration,
    allow_multiselect: poll.allowMultiselect ?? false,
  };
}
