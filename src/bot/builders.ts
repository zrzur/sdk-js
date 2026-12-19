import { type ColorInput, hexColor } from "./layout-builders.js";
import { Progress } from "./progress.js";
import type { EmbedProgress, SendableEmbed } from "./types.js";

export {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ApplicationIntegrationType,
  ContextMenuCommandBuilder,
  InteractionContextType,
  SlashCommandAttachmentOption,
  SlashCommandBooleanOption,
  SlashCommandBuilder,
  SlashCommandChannelOption,
  SlashCommandIntegerOption,
  SlashCommandMentionableOption,
  SlashCommandNumberOption,
  SlashCommandRoleOption,
  SlashCommandStringOption,
  SlashCommandSubcommandBuilder,
  SlashCommandSubcommandGroupBuilder,
  contextCommand,
  toCommandJSON,
} from "./command-builders.js";

/** What the server accepts in embeds (characters) */
export const EMBED_LIMITS = {
  title: 256,
  description: 4096,
  author: 256,
  fields: 25,
  fieldName: 256,
  fieldValue: 1024,
  footer: 2048,
  /** All embeds of one message together, apart from the message text */
  total: 6000,
} as const;

/** Characters as the server counts them (an emoji or Arabic letter once) */
const characters = (text: string) => [...text].length;

function limited(what: string, text: string, max: number) {
  const length = characters(text);
  if (length < 1 || length > max) {
    throw new RangeError(
      `${what} must be 1 to ${max} characters (got ${length})`,
    );
  }
  return text;
}

/** Links and icons are web addresses only (the server refuses others) */
function webAddress(what: string, url: string, max = 256) {
  if (!/^https?:\/\/[^/\s]/i.test(url) || /[\s\p{Cc}]/u.test(url)) {
    throw new RangeError(`${what} must be an http or https address`);
  }
  return limited(what, url, max);
}

/** An embed as plain JSON (`color`, `image.url`), as `EmbedBuilder.from` accepts it */
export interface EmbedData {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string | number | Date;
  image?: { url: string };
  thumbnail?: { url: string };
  author?: { name: string; icon_url?: string | null; url?: string | null };
  footer?: { text: string; icon_url?: string | null };
  fields?: { name: string; value: string; inline?: boolean }[];
}

/** Colour names, as numbers for `setColor` */
export const Colors = {
  Default: 0x000000,
  White: 0xffffff,
  Aqua: 0x1abc9c,
  Green: 0x57f287,
  Blue: 0x3498db,
  Yellow: 0xfee75c,
  Purple: 0x9b59b6,
  LuminousVividPink: 0xe91e63,
  Fuchsia: 0xeb459e,
  Gold: 0xf1c40f,
  Orange: 0xe67e22,
  Red: 0xed4245,
  Grey: 0x95a5a6,
  Navy: 0x34495e,
  DarkAqua: 0x11806a,
  DarkGreen: 0x1f8b4c,
  DarkBlue: 0x206694,
  DarkPurple: 0x71368a,
  DarkVividPink: 0xad1457,
  DarkGold: 0xc27c0e,
  DarkOrange: 0xa84300,
  DarkRed: 0x992d22,
  DarkGrey: 0x979c9f,
  DarkerGrey: 0x7f8c8d,
  LightGrey: 0xbcc0c0,
  DarkNavy: 0x2c3e50,
  Blurple: 0x5865f2,
  Greyple: 0x99aab5,
  DarkButNotBlack: 0x2c2f33,
  NotQuiteBlack: 0x23272a,
  /** Zrzur's own colour */
  Zrzur: 0xe0195f,
} as const;

/**
 * Visible characters of embeds (title, description, author, fields and
 * footer); all embeds of a message together may hold `EMBED_LIMITS.total`.
 */
export function embedTextLength(
  ...embeds: (SendableEmbed | { toJSON(): SendableEmbed })[]
) {
  return embeds
    .map((embed) => resolve(embed))
    .reduce(
      (total, embed) =>
        total +
        characters(embed.title ?? "") +
        characters(embed.description ?? "") +
        characters(embed.author?.name ?? "") +
        (embed.fields ?? []).reduce(
          (sum, field) =>
            sum + characters(field.name) + characters(field.value),
          0,
        ) +
        characters(embed.footer?.text ?? ""),
      0,
    );
}

/**
 * Builds an embed. Every part is checked against `EMBED_LIMITS` right
 * away, so a mistake shows where it was made instead of as a server error.
 *
 * ```ts
 * new EmbedBuilder().title("Welcome").description("Read the rules first").colour("#E0195F")
 * ```
 */
export class EmbedBuilder {
  #data: SendableEmbed = {};

  /** An embed from JSON or from another builder (`EmbedBuilder.from(message.embeds[0])`) */
  constructor(data: SendableEmbed | EmbedData = {}) {
    this.#load(data);
  }

  static from(other: EmbedBuilder | SendableEmbed | EmbedData) {
    return new EmbedBuilder(
      other instanceof EmbedBuilder ? other.toJSON() : other,
    );
  }

  /** The embed as JSON so far (`.data`) */
  get data(): Readonly<SendableEmbed> {
    return this.toJSON();
  }

  #load(data: SendableEmbed | EmbedData) {
    const d = data as SendableEmbed & EmbedData;
    if (d.title) this.setTitle(d.title);
    if (d.description) this.setDescription(d.description);
    if (d.url) this.setURL(d.url);
    if (d.icon_url) this.icon(d.icon_url);
    const colour = d.colour ?? d.color;
    if (colour !== undefined && colour !== null) this.setColor(colour);
    if (d.media) this.#data.media = d.media;
    const thumbnail = d.thumbnail as string | { url?: string } | undefined;
    if (typeof thumbnail === "string") this.#data.thumbnail = thumbnail;
    else if (thumbnail?.url) this.setThumbnail(thumbnail.url);
    if (d.image?.url) this.setImage(d.image.url);
    if (d.image_url) this.#data.image_url = d.image_url;
    if (d.thumbnail_url) this.#data.thumbnail_url = d.thumbnail_url;
    if (d.author?.name)
      this.setAuthor({
        name: d.author.name,
        iconURL: d.author.icon_url ?? undefined,
        url: d.author.url ?? undefined,
      });
    if (d.fields?.length) this.addFields(...d.fields);
    if (d.footer?.text)
      this.setFooter({
        text: d.footer.text,
        iconURL: d.footer.icon_url ?? undefined,
      });
    if (d.timestamp) this.setTimestamp(new Date(d.timestamp));
    if (d.progress) this.progress(d.progress);
  }

  // setter names (`setTitle`, …)

  setTitle(title: string | null) {
    if (title === null) delete this.#data.title;
    else this.title(title);
    return this;
  }
  setDescription(description: string | null) {
    if (description === null) delete this.#data.description;
    else this.description(description);
    return this;
  }
  setURL(url: string | null) {
    if (url === null) delete this.#data.url;
    else this.url(url);
    return this;
  }
  /** `0xE0195F`, `"#E0195F"`, `[224, 25, 95]` or a `Colors` value */
  setColor(color: ColorInput | null) {
    if (color === null) delete this.#data.colour;
    else this.#data.colour = hexColor(color);
    return this;
  }
  setAuthor(author: { name: string; iconURL?: string; url?: string } | null) {
    if (author === null) delete this.#data.author;
    else this.author(author.name, { iconUrl: author.iconURL, url: author.url });
    return this;
  }
  setFooter(footer: { text: string; iconURL?: string } | null) {
    if (footer === null) delete this.#data.footer;
    else this.footer(footer.text, footer.iconURL);
    return this;
  }
  setTimestamp(time: Date | number | null = Date.now()) {
    if (time === null) delete this.#data.timestamp;
    else this.timestamp(time);
    return this;
  }
  /**
   * A large image: a web address (shown through Zrzur's media proxy) or
   * `attachment://name.png` for a file sent with the same message
   */
  setImage(url: string | null) {
    delete this.#data.media;
    delete this.#data.image_url;
    if (url === null) return this;
    if (url.startsWith("attachment://")) this.#data.media = url;
    else this.#data.image_url = webAddress("image", url, 2048);
    return this;
  }
  /** A small image at the top end: a web address or `attachment://name.png` */
  setThumbnail(url: string | null) {
    delete this.#data.thumbnail;
    delete this.#data.thumbnail_url;
    if (url === null) return this;
    if (url.startsWith("attachment://")) this.#data.thumbnail = url;
    else this.#data.thumbnail_url = webAddress("thumbnail", url, 2048);
    return this;
  }
  addFields(
    ...fields: (
      | { name: string; value: string; inline?: boolean }
      | { name: string; value: string; inline?: boolean }[]
    )[]
  ) {
    return this.fields(...fields.flat());
  }
  setFields(
    ...fields: (
      | { name: string; value: string; inline?: boolean }
      | { name: string; value: string; inline?: boolean }[]
    )[]
  ) {
    delete this.#data.fields;
    return this.fields(...fields.flat());
  }
  spliceFields(
    index: number,
    deleteCount: number,
    ...fields: { name: string; value: string; inline?: boolean }[]
  ) {
    const list = [...(this.#data.fields ?? [])];
    list.splice(index, deleteCount);
    delete this.#data.fields;
    this.fields(...list.slice(0, index), ...fields, ...list.slice(index));
    return this;
  }

  // short names (2.1.0)

  title(text: string) {
    this.#data.title = limited("title", text, EMBED_LIMITS.title);
    return this;
  }
  description(text: string) {
    this.#data.description = limited(
      "description",
      text,
      EMBED_LIMITS.description,
    );
    return this;
  }
  /** Link of the title */
  url(url: string) {
    this.#data.url = webAddress("url", url);
    return this;
  }
  /** Small icon next to the title */
  icon(url: string) {
    this.#data.icon_url = webAddress("icon", url);
    return this;
  }
  /** CSS colour, e.g. `#9075FF` */
  colour(value: string) {
    this.#data.colour = value;
    return this;
  }
  /** An uploaded attachment id shown as the embed's image */
  media(attachmentId: string) {
    this.#data.media = attachmentId;
    return this;
  }
  /** An uploaded attachment id shown small at the top end */
  thumbnail(attachmentId: string) {
    this.#data.thumbnail = attachmentId;
    return this;
  }
  /** Line above the title, e.g. who the embed is about */
  author(name: string, options: { iconUrl?: string; url?: string } = {}) {
    this.#data.author = {
      name: limited("author", name, EMBED_LIMITS.author),
      ...(options.iconUrl
        ? { icon_url: webAddress("author icon", options.iconUrl) }
        : {}),
      ...(options.url ? { url: webAddress("author url", options.url) } : {}),
    };
    return this;
  }
  /** Name / value pair; inline fields share a row (up to three) */
  field(name: string, value: string, inline = false) {
    if ((this.#data.fields?.length ?? 0) >= EMBED_LIMITS.fields) {
      throw new RangeError(
        `An embed has at most ${EMBED_LIMITS.fields} fields`,
      );
    }
    limited("field name", name, EMBED_LIMITS.fieldName);
    limited("field value", value, EMBED_LIMITS.fieldValue);
    this.#data.fields = [
      ...(this.#data.fields ?? []),
      inline ? { name, value, inline } : { name, value },
    ];
    return this;
  }
  /** Several fields at once */
  fields(...items: { name: string; value: string; inline?: boolean }[]) {
    for (const item of items) this.field(item.name, item.value, item.inline);
    return this;
  }
  /** Small text at the bottom */
  footer(text: string, iconUrl?: string) {
    limited("footer", text, EMBED_LIMITS.footer);
    this.#data.footer = iconUrl
      ? { text, icon_url: webAddress("footer icon", iconUrl) }
      : { text };
    return this;
  }
  /** Time next to the footer; defaults to now */
  timestamp(time: Date | number | string = new Date()) {
    const date = new Date(time);
    if (Number.isNaN(date.getTime()))
      throw new RangeError("timestamp is not a valid time");
    this.#data.timestamp = date.toISOString();
    return this;
  }
  /**
   * Live progress bar that every Zrzur app moves by itself (a song, a
   * stream): `Progress.start(durationMs, positionMs)`. Not counted as text.
   */
  progress(progress: Progress | EmbedProgress) {
    this.#data.progress = Progress.from(progress).toJSON();
    return this;
  }
  setProgress(progress: Progress | EmbedProgress | null) {
    if (progress === null) delete this.#data.progress;
    else this.progress(progress);
    return this;
  }
  toJSON(): SendableEmbed {
    return {
      ...this.#data,
      ...(this.#data.fields ? { fields: [...this.#data.fields] } : {}),
    };
  }
}

/**
 * Clickable command in message text: opens the command in the reader's
 * composer. `name` may include a sub-command, e.g. "emoji add".
 */
export const commandMention = (
  name: string,
  command: string | { _id: string },
) => `</${name}:${typeof command === "string" ? command : command._id}>`;

/** Turns builders into plain objects; plain objects pass through */
export function resolve<T>(value: T | { toJSON(): T }): T {
  return typeof (value as { toJSON?: unknown })?.toJSON === "function"
    ? (value as { toJSON(): T }).toJSON()
    : (value as T);
}
