import type { API } from "../core/API.js";

import { PermissionsBitField } from "./bitfield.js";
import type { EmbedBuilder } from "./builders.js";
import type { Client } from "./client.js";
import { Collection } from "./collection.js";
import {
  type ComponentType,
  MessageFlags,
  componentTypeOf,
} from "./component-builders.js";
import {
  type ComponentInput,
  type ModalInput,
  toBlocks,
  toModal,
} from "./components.js";
import {
  InteractionAlreadyRepliedError,
  InteractionCollectorError,
  InteractionNotRepliedError,
} from "./errors.js";
import {
  CommandInteractionOptionResolver,
  ResolvedData,
  memberStructure,
} from "./interaction-options.js";
import { hybrid } from "./structures/base.js";
import { Message as MessageStructure } from "./structures/message.js";
import { prepareMessageSync } from "./structures/payload.js";
import { User as UserStructure } from "./structures/user.js";
import type {
  CallbackType,
  ComponentBlock,
  InteractionOption,
  Message,
  Modal,
  ModalFieldValue,
  OptionChoice,
  OptionValue,
  RawInteraction,
  Resolved,
  ResolvedFile,
  SendableEmbed,
} from "./types.js";

export interface ReplyOptions {
  content?: string | null;
  embeds?: (SendableEmbed | EmbedBuilder | object)[];
  components?: ComponentInput[];
  /** Only the user who triggered the interaction sees it */
  ephemeral?: boolean;
  /** `MessageFlags.Ephemeral` is the same as `ephemeral: true` */
  flags?: number | readonly number[];
  /** Resolve with the sent message (`reply` only; not for private answers) */
  fetchReply?: boolean;
  /** Resolve with `{ interaction, resource: { message } }` */
  withResponse?: boolean;
  /** Zrzur's interaction answers carry no files: this throws */
  files?: unknown[];
  allowedMentions?: {
    parse?: string[];
    users?: string[];
    roles?: string[];
    repliedUser?: boolean;
  };
  tts?: boolean;
}

/** What the bot keeps for its interactions (set by `Client`) */
export interface InteractionContext {
  /** Components the bot last gave this message */
  components(messageId: string): ComponentBlock[] | undefined;
  remember(messageId: string, components: ComponentBlock[] | undefined): void;
  awaitModalSubmit(options: AwaitModalOptions): Promise<Interaction>;
  /** The client, for structures (`interaction.channel`, `options.getUser`, …) */
  client?: Client;
  /** The channel message an interaction's answer became */
  waitForReply?(interactionId: string, ms: number): Promise<MessageStructure>;
  /** The channel message of an answer, if the gateway already brought it */
  knownReply?(interactionId: string): MessageStructure | undefined;
}

export interface AwaitModalOptions {
  /** Milliseconds to wait (required: nobody is told when a form is closed) */
  time: number;
  filter?: (interaction: Interaction) => boolean | Promise<boolean>;
}

type Reply = string | ReplyOptions;

const flagsOf = (flags: ReplyOptions["flags"]) =>
  Array.isArray(flags)
    ? flags.reduce((all: number, flag: number) => all | flag, 0)
    : ((flags as number | undefined) ?? 0);

/** The `data` of an interaction answer, from message options */
function toData(reply: Reply, _rest?: API) {
  const options = typeof reply === "string" ? { content: reply } : reply;
  const ephemeral =
    options.ephemeral ??
    (flagsOf(options.flags) & MessageFlags.Ephemeral) !== 0;
  const { body } = prepareMessageSync(
    {
      content: options.content,
      embeds: options.embeds,
      components: options.components,
      files: options.files as never,
      allowedMentions: options.allowedMentions as never,
      tts: options.tts,
    },
    { interaction: true },
  );
  return {
    content: body.content as string | undefined,
    embeds: body.embeds as SendableEmbed[] | undefined,
    components:
      (body.components as ComponentBlock[] | undefined) ?? toBlocks(undefined),
    ephemeral,
  };
}

/**
 * Permissions as a `PermissionsBitField`; still a number in
 * arithmetic (`i.memberPermissions & Permissions.BanMembers`), as in 2.1.0
 */
export class InteractionPermissions extends PermissionsBitField {
  override valueOf() {
    return Number(this.bitfield) as unknown as bigint;
  }
  [Symbol.toPrimitive]() {
    return Number(this.bitfield);
  }
  /** A number, as 2.1.0 wrote it */
  override toJSON() {
    return Number(this.bitfield) as unknown as string;
  }
}

/** Milliseconds since 1970 in a ULID (its first 10 characters) */
function ulidTime(id: string) {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let time = 0;
  for (const char of id.slice(0, 10).toUpperCase())
    time = time * 32 + alphabet.indexOf(char);
  return time;
}

const asMap = <T>(record: Record<string, T> | undefined) =>
  new Map(Object.entries(record ?? {}));

function findOption(
  options: InteractionOption[] | null | undefined,
  name: string,
): InteractionOption | undefined {
  for (const option of options ?? []) {
    if (option.name === name && option.value != null) return option;
    const nested = findOption(option.options, name);
    if (nested) return nested;
  }
  return undefined;
}

/**
 * One interaction. Answer it once with `reply`, `defer`, `update`,
 * `deferUpdate`, `showModal` or `respond` (autocomplete) within 3 seconds;
 * afterwards `editReply` works until the token expires (15 minutes).
 */
export class Interaction {
  #acknowledged = false;
  #deferred = false;
  #replied = false;
  #ephemeral: boolean | null = null;

  constructor(
    readonly raw: RawInteraction,
    private readonly rest: API,
    private readonly context?: InteractionContext,
  ) {
    // `user.id` reads the same id as `_id`
    for (const user of [
      raw.user,
      ...Object.values(raw.component?.resolved?.users ?? {}),
    ]) {
      if (user && !("id" in user))
        Object.defineProperty(user, "id", {
          value: user._id,
          enumerable: false,
        });
    }
  }

  /** `deferReply` or `deferUpdate` was used */
  get deferred() {
    return this.#deferred;
  }
  /** Answered with `reply`, `update` or a form */
  get replied() {
    return this.#replied;
  }
  /** Whether the answer is private; null until answered */
  get ephemeral() {
    return this.#ephemeral;
  }
  get applicationId() {
    return this.raw.application_id;
  }
  /** The server id (`null` in DMs) */
  get guildId() {
    return this.raw.server_id ?? null;
  }
  get createdTimestamp() {
    return ulidTime(this.raw._id);
  }
  get createdAt() {
    return new Date(this.createdTimestamp);
  }
  /** Number of the component used (`ComponentType.Button`, …) */
  get componentType(): ComponentType | undefined {
    const wire = this.raw.component?.component_type;
    return wire ? componentTypeOf(wire) : undefined;
  }
  /**
   * The message a button or menu is on. `components` are the ones the bot
   * last gave it in this process (empty after a restart: fetch the message).
   */
  get message() {
    const id = this.raw.message_id;
    if (!id) return null;
    const small = {
      id,
      _id: id,
      channelId: this.raw.channel_id,
      ephemeral: this.raw.message_ephemeral ?? false,
      components: this.context?.components(id) ?? [],
    };
    const client = this.context?.client;
    if (!client) return small;
    // a Message structure (edit, delete, react, …), with the 2.1.0 fields on it
    const channel = client.channels.cache.get(this.raw.channel_id) as
      { messages?: { cache: Map<string, MessageStructure> } } | undefined;
    const cached = channel?.messages?.cache.get(id);
    const structure = new MessageStructure(
      client,
      cached?.raw ?? ({ _id: id, channel: this.raw.channel_id } as Message),
    );
    return hybrid(structure, small) as typeof small &
      Omit<MessageStructure, keyof typeof small>;
  }

  /** The client that received the interaction */
  get client(): Client {
    if (!this.context?.client)
      throw new Error("This interaction was not received by a Client");
    return this.context.client;
  }
  /** The interaction's token (valid 15 minutes) */
  get token() {
    return this.raw.token ?? "";
  }
  get version() {
    return this.raw.version;
  }
  /** The channel the interaction came from */
  get channel() {
    const client = this.context?.client;
    return client ? client.channels._get(this.raw.channel_id) : null;
  }
  /** The server the interaction came from (null in direct messages) */
  get guild() {
    const client = this.context?.client;
    const id = this.raw.server_id;
    return client && id ? (client.guilds.cache.get(id) ?? null) : null;
  }
  inCachedGuild() {
    return !!this.guild;
  }
  inRawGuild() {
    return this.inGuild() && !this.guild;
  }
  /** Zrzur servers have no language; the user's `locale` is the one to use */
  get guildLocale() {
    return null;
  }
  get entitlements() {
    return new Collection<string, never>();
  }
  get #resolvedData() {
    return new ResolvedData(this.context?.client, this.raw, this.resolved);
  }
  /** The option resolver: `options.getString("name")`, `getSubcommand()`, … */
  get options() {
    return new CommandInteractionOptionResolver(this.raw, this.#resolvedData);
  }
  get commandId() {
    return this.raw.command?.id ?? null;
  }
  /** `ChatInput`, `User` or `Message` (`ApplicationCommandType`) */
  get commandType() {
    return this.raw.command?.type ?? null;
  }
  /** The command (`{ id, name, type }`) */
  get command() {
    return this.raw.command
      ? {
          id: this.raw.command.id,
          name: this.raw.command.name,
          type: this.raw.command.type,
        }
      : null;
  }
  /** The server a server command belongs to, when the interaction came from one */
  get commandGuildId() {
    return null;
  }
  /** User context menu: the user picked */
  get targetUser() {
    const id = this.targetId;
    return id ? this.#resolvedData.user(id) : null;
  }
  /** User context menu: the member picked */
  get targetMember() {
    const id = this.targetId;
    return id ? this.#resolvedData.member(id) : null;
  }
  /**
   * Message context menu: the message picked. Zrzur sends only its id: the
   * cached message, or one to `fetch()`.
   */
  get targetMessage() {
    const id = this.targetId;
    const client = this.context?.client;
    if (!id || !client || this.raw.command?.type !== "Message") return null;
    const channel = client.channels.cache.get(this.raw.channel_id) as
      { messages?: { cache: Map<string, MessageStructure> } } | undefined;
    return (
      channel?.messages?.cache.get(id) ??
      new MessageStructure(client, {
        _id: id,
        channel: this.raw.channel_id,
      } as Message)
    );
  }
  /** The button or menu used, as the bot sent it */
  get component() {
    const id = this.raw.component?.custom_id;
    if (!id || !this.raw.message_id) return null;
    const find = (blocks: unknown): unknown => {
      if (Array.isArray(blocks)) {
        for (const block of blocks) {
          const found = find(block);
          if (found) return found;
        }
      } else if (blocks && typeof blocks === "object") {
        if ((blocks as { custom_id?: string }).custom_id === id) return blocks;
        for (const value of Object.values(blocks)) {
          if (value && typeof value === "object") {
            const found = find(value);
            if (found) return found;
          }
        }
      }
      return null;
    };
    return find(
      this.context?.components(this.raw.message_id) ?? [],
    ) as ComponentBlock | null;
  }
  /** Modal submits: whether the form was opened from a message's button */
  isFromMessage() {
    return !!this.raw.message_id;
  }

  // what kind of interaction this is
  isCommand() {
    return this.raw.type === "Command";
  }
  isChatInputCommand() {
    return (
      this.raw.type === "Command" && this.raw.command?.type === "ChatInput"
    );
  }
  isContextMenuCommand() {
    return (
      this.isUserContextMenuCommand() || this.isMessageContextMenuCommand()
    );
  }
  isUserContextMenuCommand() {
    return this.raw.type === "Command" && this.raw.command?.type === "User";
  }
  isMessageContextMenuCommand() {
    return this.raw.type === "Command" && this.raw.command?.type === "Message";
  }
  isAutocomplete() {
    return this.raw.type === "Autocomplete";
  }
  isMessageComponent() {
    return this.raw.type === "Component";
  }
  isModalSubmit() {
    return this.raw.type === "ModalSubmit";
  }
  /** The person pressed Start in their direct message with the bot */
  isStart() {
    return this.raw.type === "Start";
  }
  /**
   * `Start` only: the `?start=` of the bot link the person opened, or
   * `null` when they came without one
   */
  get startPayload(): string | null {
    return this.raw.start?.payload ?? null;
  }
  isButton() {
    return this.raw.component?.component_type === "Button";
  }
  isStringSelectMenu() {
    return this.raw.component?.component_type === "StringSelect";
  }
  isUserSelectMenu() {
    return this.raw.component?.component_type === "UserSelect";
  }
  isRoleSelectMenu() {
    return this.raw.component?.component_type === "RoleSelect";
  }
  isMentionableSelectMenu() {
    return this.raw.component?.component_type === "MentionableSelect";
  }
  isChannelSelectMenu() {
    return this.raw.component?.component_type === "ChannelSelect";
  }
  /** Any of the five menus */
  isSelectMenu() {
    return this.isMessageComponent() && !this.isButton();
  }
  isAnySelectMenu() {
    return this.isSelectMenu();
  }
  /** Everything but autocomplete can be answered */
  isRepliable() {
    return this.raw.type !== "Autocomplete";
  }
  /**
   * What the person may do here: a bit field
   * (`memberPermissions.has(PermissionFlagsBits.BanMembers)`), still a
   * number in arithmetic as in 2.1.0
   */
  get memberPermissions() {
    return new InteractionPermissions(
      BigInt(
        this.raw.user_permissions_string ?? this.raw.user_permissions ?? 0,
      ),
    ).freeze();
  }
  /** What the bot may do here (a bit field, as `memberPermissions`) */
  get appPermissions() {
    return new InteractionPermissions(
      BigInt(this.raw.app_permissions_string ?? this.raw.app_permissions ?? 0),
    ).freeze();
  }
  /**
   * Whether the person (or with `"app"` the bot) has every given permission:
   * `i.has(Permissions.ManageMessages)`.
   */
  has(permissions: number | bigint, who: "member" | "app" = "member") {
    const held = BigInt(
      who === "app"
        ? (this.raw.app_permissions_string ?? this.raw.app_permissions ?? 0)
        : (this.raw.user_permissions_string ?? this.raw.user_permissions ?? 0),
    );
    const wanted = BigInt(permissions);
    return (held & wanted) === wanted;
  }
  /** The person's permissions as a decimal string (exact for every bit) */
  get memberPermissionsString() {
    return (
      this.raw.user_permissions_string ?? String(this.raw.user_permissions)
    );
  }
  /** The bot's permissions as a decimal string */
  get appPermissionsString() {
    return this.raw.app_permissions_string ?? String(this.raw.app_permissions);
  }
  inGuild() {
    return !!this.raw.server_id;
  }

  get id() {
    return this.raw._id;
  }
  get type() {
    return this.raw.type;
  }
  #user?: Interaction["raw"]["user"];
  #member?: unknown;
  /** Who used it: a `User`, with the API's fields on it as in 2.1.0 */
  get user(): RawInteraction["user"] & UserStructure {
    const client = this.context?.client;
    if (!client) return this.raw.user as RawInteraction["user"] & UserStructure;
    this.#user ??= hybrid(
      new UserStructure(client, this.raw.user),
      this.raw.user,
    ) as unknown as RawInteraction["user"];
    return this.#user as RawInteraction["user"] & UserStructure;
  }
  /** Their membership: a `GuildMember`, with the API's fields on it as in 2.1.0 */
  get member() {
    const client = this.context?.client;
    const data = this.raw.member;
    if (!client || !data || !this.raw.server_id) return data;
    this.#member ??= memberStructure(
      client,
      client.guilds._get(this.raw.server_id),
      data,
    );
    return this.#member as NonNullable<RawInteraction["member"]> &
      ReturnType<typeof memberStructure>;
  }
  get serverId() {
    return this.raw.server_id;
  }
  get channelId() {
    return this.raw.channel_id;
  }
  get locale() {
    return this.raw.locale;
  }
  /** Whether it was already answered from this process */
  get acknowledged() {
    return this.#acknowledged;
  }
  get expiresAt() {
    return new Date(this.raw.expires_at);
  }

  /** Command name (commands and autocomplete) */
  get commandName() {
    return this.raw.command?.name;
  }
  /** Chosen sub-command, if any */
  get subcommand() {
    const first = this.raw.command?.options?.[0];
    if (!first || first.type === "SubCommandGroup") {
      return first?.options?.[0]?.name;
    }
    return first.type === "SubCommand" ? first.name : undefined;
  }
  /** Value of an option, looking inside sub-commands */
  option<T extends OptionValue = OptionValue>(name: string): T | undefined {
    return findOption(this.raw.command?.options, name)?.value as T | undefined;
  }
  /** Users, roles and channels referenced by options or selects */
  get resolved(): Resolved {
    return this.raw.command?.resolved ?? this.raw.component?.resolved ?? {};
  }
  /** Picked or mentioned users, by id (`User`s, with the API's fields) */
  get users() {
    const resolved = this.#resolvedData;
    return this.context?.client
      ? new Collection(
          Object.keys(this.resolved.users ?? {}).map((id) => [
            id,
            resolved.user(id)!,
          ]),
        )
      : asMap(this.resolved.users);
  }
  get members() {
    const resolved = this.#resolvedData;
    return this.context?.client && this.raw.server_id
      ? new Collection(
          Object.keys(this.resolved.members ?? {}).map((id) => [
            id,
            resolved.member(id)!,
          ]),
        )
      : asMap(this.resolved.members);
  }
  get roles() {
    const resolved = this.#resolvedData;
    return this.context?.client && this.raw.server_id
      ? new Collection(
          Object.keys(this.resolved.roles ?? {}).map((id) => [
            id,
            resolved.role(id)!,
          ]),
        )
      : asMap(this.resolved.roles);
  }
  get channels() {
    const resolved = this.#resolvedData;
    return this.context?.client
      ? new Collection(
          Object.keys(this.resolved.channels ?? {}).map((id) => [
            id,
            resolved.channel(id)!,
          ]),
        )
      : asMap(this.resolved.channels);
  }
  /** File given to an `Attachment` option */
  attachment(name: string): ResolvedFile | undefined {
    const id = this.option<string>(name);
    return id ? this.resolved.attachments?.[id] : undefined;
  }
  /** Download address of the file given to an `Attachment` option */
  async attachmentUrl(name: string): Promise<string | undefined> {
    const file = this.attachment(name);
    return file
      ? `${await this.rest.filesUrl()}/${file.tag}/${file._id}`
      : undefined;
  }
  /** Bytes of the file given to an `Attachment` option */
  async downloadAttachment(name: string): Promise<ArrayBuffer | undefined> {
    const url = await this.attachmentUrl(name);
    return url ? this.rest.download(url) : undefined;
  }
  /** Target of a context menu command */
  get targetId() {
    return this.raw.command?.target_id;
  }

  /** Component `custom_id` (components) or form `custom_id` (modal submits) */
  get customId() {
    return this.raw.component?.custom_id ?? this.raw.modal?.custom_id;
  }
  /** Chosen values of a select */
  get values() {
    return this.raw.component?.values ?? [];
  }
  /** Message the component is on */
  get messageId() {
    return this.raw.message_id;
  }
  /** Value of a form field */
  field(customId: string): string | undefined {
    return (
      this.raw.modal?.fields.find(
        (f: ModalFieldValue) => f.custom_id === customId,
      )?.value ?? undefined
    );
  }
  /** Values of a select, checkbox group or file field in a form */
  fieldValues(customId: string): string[] {
    return (
      this.raw.modal?.fields.find((f) => f.custom_id === customId)?.values ?? []
    );
  }
  /** Whether a single checkbox in a form was ticked */
  fieldChecked(customId: string): boolean {
    return (
      this.raw.modal?.fields.find((f) => f.custom_id === customId)?.checked ??
      false
    );
  }
  /** Files uploaded to a form field, with their download details */
  fieldFiles(customId: string) {
    const files = this.raw.modal?.resolved?.attachments ?? {};
    return this.fieldValues(customId).flatMap((id) =>
      files[id] ? [files[id]] : [],
    );
  }

  /** Form answers by field; a missing field throws */
  get fields() {
    const find = (customId: string) => {
      const field = this.raw.modal?.fields.find(
        (f) => f.custom_id === customId,
      );
      if (!field) throw new TypeError(`The form has no field "${customId}"`);
      return field;
    };
    const values = (customId: string) => find(customId).values ?? [];
    return {
      fields: new Map(
        (this.raw.modal?.fields ?? []).map((f) => [f.custom_id, f]),
      ),
      getField: find,
      getTextInputValue: (customId: string) => find(customId).value ?? "",
      getStringSelectValues: values,
      getSelectedUsers: values,
      getSelectedRoles: values,
      getSelectedChannels: values,
      getSelectedMentionables: values,
      getCheckbox: (customId: string) => find(customId).checked ?? false,
      getCheckboxGroup: values,
      getRadioGroup: (customId: string) => find(customId).value ?? null,
      getUploadedFiles: (customId: string) => (
        find(customId),
        this.fieldFiles(customId)
      ),
    };
  }

  /**
   * Wait for a submitted form. Rejects when
   * `time` runs out, because nobody is told when a form is closed.
   */
  awaitModalSubmit(options: AwaitModalOptions) {
    if (typeof options?.time !== "number")
      throw new TypeError("awaitModalSubmit needs a time in milliseconds");
    if (!this.context)
      throw new Error(
        "awaitModalSubmit needs an interaction received by Client",
      );
    // only the form this person submits: the modal was shown to them alone
    const userId = this.raw.user._id;
    const filter = options.filter;
    return this.context.awaitModalSubmit({
      ...options,
      filter: (submitted) =>
        submitted.raw.user._id === userId &&
        (filter ? filter(submitted) : true),
    });
  }

  /** Autocomplete: the option being typed into and its partial text */
  get focused() {
    const name = this.raw.command?.focused;
    return name ? { name, value: String(this.option(name) ?? "") } : undefined;
  }

  async #callback(
    type: CallbackType,
    extra: Record<string, unknown>,
    state: { deferred?: boolean; replied?: boolean; ephemeral?: boolean } = {},
  ) {
    if (this.#acknowledged) throw new InteractionAlreadyRepliedError();
    this.#acknowledged = true;
    try {
      // a 429 is waited out only when the answer still lands in time
      const left = Date.parse(this.raw.respond_by) - Date.now() - 250;
      await this.rest.req(
        "post",
        `/interactions/${this.raw._id}/${this.raw.token}/callback`,
        { type, ...extra },
        Number.isFinite(left) ? { maxWait: Math.max(0, left) } : undefined,
      );
    } catch (error) {
      this.#acknowledged = false;
      throw error;
    }
    if (state.deferred) this.#deferred = true;
    if (state.replied) this.#replied = true;
    if (state.ephemeral !== undefined) this.#ephemeral = state.ephemeral;
  }

  /** editReply, followUp and deleteReply come after a first answer */
  #needsAnswer() {
    if (!this.#acknowledged) throw new InteractionNotRepliedError();
  }

  #remember(data: { components?: ComponentBlock[] }) {
    const id = this.raw.message_id;
    if (id && data.components) this.context?.remember(id, data.components);
  }

  /**
   * Answer with a new message (`flags: MessageFlags.Ephemeral` or
   * `ephemeral: true` for the user only). With `withResponse` or
   * `fetchReply` it resolves with the message once it is in the channel.
   */
  reply(reply: Reply) {
    let data: ReturnType<typeof toData>;
    try {
      data = toData(reply);
    } catch (error) {
      return Promise.reject(error);
    }
    return this.#callback(
      "Message",
      { data },
      { replied: true, ephemeral: data.ephemeral },
    ).then(() => this.#response(reply, data.ephemeral));
  }

  /** What `reply` and `deferReply` resolve with */
  async #response(
    reply: Reply | { fetchReply?: boolean; withResponse?: boolean },
    ephemeral: boolean,
  ) {
    const options = typeof reply === "string" ? {} : reply;
    if (!options.fetchReply && !options.withResponse)
      return new InteractionResponse(this);
    const message = ephemeral
      ? null
      : await this.fetchReply().catch(() => null);
    if (options.fetchReply) return message;
    return {
      interaction: new InteractionResponse(this),
      resource: { message },
    };
  }

  /**
   * The channel message the answer became. Zrzur doesn't return it, so it
   * is the message the gateway brings for this interaction (a few seconds
   * at most). Private (ephemeral) answers are not channel messages: null.
   */
  async fetchReply(messageId = "@original") {
    if (messageId !== "@original") {
      const client = this.client;
      const channel = client.channels._get(this.raw.channel_id) as {
        messages: { fetch(id: string): Promise<MessageStructure> };
      };
      return channel.messages.fetch(messageId);
    }
    if (this.#ephemeral)
      throw new Error(
        "A private answer is not a channel message and can't be fetched",
      );
    if (!this.context?.waitForReply)
      throw new Error("fetchReply needs an interaction received by Client");
    return this.context.waitForReply(this.raw._id, 5000);
  }

  /** Show "thinking…" now; finish later with `editReply` */
  defer(
    options: {
      ephemeral?: boolean;
      flags?: number | readonly number[];
      fetchReply?: boolean;
      withResponse?: boolean;
    } = {},
  ) {
    const ephemeral =
      options.ephemeral ??
      (flagsOf(options.flags) & MessageFlags.Ephemeral) !== 0;
    return this.#callback(
      "DeferredMessage",
      { data: { ephemeral } },
      { deferred: true, ephemeral },
    ).then(() => this.#response(options, ephemeral));
  }

  /** Same as `defer` */
  deferReply(
    options: {
      ephemeral?: boolean;
      flags?: number | readonly number[];
      fetchReply?: boolean;
      withResponse?: boolean;
    } = {},
  ) {
    return this.defer(options);
  }

  /** Components: change the message the component is on */
  async update(reply: Reply) {
    const data = toData(reply);
    await this.#callback(
      "UpdateMessage",
      { data: { ...data, ephemeral: undefined } },
      { replied: true },
    );
    this.#remember(data);
    return new InteractionResponse(this);
  }

  /** Components: acknowledge now, change the message later with `editReply` */
  deferUpdate(_options?: { fetchReply?: boolean; withResponse?: boolean }) {
    return this.#callback("DeferredUpdate", {}, { deferred: true }).then(
      () => new InteractionResponse(this),
    );
  }

  /** Open a form for the user (also a `ModalBuilder`) */
  showModal(modal: ModalInput | Modal | { toJSON(): Modal }) {
    return this.#callback(
      "Modal",
      { modal: toModal(modal) },
      { replied: true },
    );
  }

  /**
   * Open the bot's activity for the person who pressed: a command, a button, a
   * menu or a form. Zrzur shows them its start card first, and opens the page
   * in the voice room they are in. Only for them, as an answer to their press.
   */
  async launchActivity() {
    if (!this.isRepliable())
      throw new TypeError("An autocomplete can't open an activity");
    await this.#callback("LaunchActivity", {}, { replied: true });
    return new InteractionResponse(this);
  }

  /** Autocomplete: up to 25 suggestions */
  respond(choices: OptionChoice[]) {
    return this.#callback("AutocompleteResult", {
      choices: choices.slice(0, 25),
    });
  }

  /** Another message after the first answer (up to 5); `ephemeral` works here too */
  /**
   * Another message after the first answer (up to 5); `ephemeral` works here
   * too. Resolves with the API's answer (`{ _id, ephemeral }`), as in 2.1.0.
   */
  followUp(reply: Reply) {
    this.#needsAnswer();
    return this.rest.req(
      "post",
      `/interactions/${this.raw._id}/${this.raw.token}/followups`,
      toData(reply),
    );
  }

  /** Edit a follow-up (or the first answer) by its message id */
  editFollowUp(messageId: string, reply: Reply) {
    this.#needsAnswer();
    const data = toData(reply);
    return this.rest.req(
      "patch",
      `/interactions/${this.raw._id}/${this.raw.token}/messages/${messageId}`,
      { ...data, ephemeral: undefined },
    );
  }

  /** Delete a follow-up (or the first answer) by its message id */
  deleteFollowUp(messageId: string) {
    this.#needsAnswer();
    return this.rest.req(
      "delete",
      `/interactions/${this.raw._id}/${this.raw.token}/messages/${messageId}`,
    );
  }

  /** Delete the first answer (or, with an id, a follow-up) */
  deleteReply(messageId = "@original") {
    this.#needsAnswer();
    if (messageId !== "@original") return this.deleteFollowUp(messageId);
    return this.rest.req(
      "delete",
      `/interactions/${this.raw._id}/${this.raw.token}/original`,
    );
  }

  /** Edit the answer (or finish a deferred one) until the token expires */
  async editReply(reply: Reply | (ReplyOptions & { message?: string })) {
    this.#needsAnswer();
    const target =
      typeof reply === "object" && "message" in reply
        ? reply.message
        : undefined;
    if (target && target !== "@original")
      return this.editFollowUp(target, reply);
    const data = toData(reply);
    const result = await this.rest.req(
      "patch",
      `/interactions/${this.raw._id}/${this.raw.token}/original`,
      { ...data, ephemeral: undefined },
    );
    // after deferUpdate the answer is the component's own message
    if (this.#deferred && this.#ephemeral === null) this.#remember(data);
    this.#replied = true;
    // the caller expects the message; Zrzur's edit answers nothing, so it is
    // the answer's channel message when the gateway already brought it
    return (result ??
      this.context?.knownReply?.(this.raw._id)) as typeof result;
  }
}

/** What `reply()` resolves with (an `InteractionResponse`) */
export class InteractionResponse {
  constructor(readonly interaction: Interaction) {}
  get id() {
    return this.interaction.id;
  }
  get client() {
    return this.interaction.client;
  }
  /** The message the answer became (see `interaction.fetchReply`) */
  fetch() {
    return this.interaction.fetchReply();
  }
  edit(reply: Reply) {
    return this.interaction.editReply(reply);
  }
  delete() {
    return this.interaction.deleteReply();
  }
  /**
   * Clicks on the answer's buttons and menus. The answer is found by the
   * interaction it came from; for a private answer, the same person's clicks
   * on private messages in that channel.
   */
  createMessageComponentCollector(
    options: import("./collector.js").CollectorOptions = {},
  ) {
    const source = this.interaction;
    const client = this.client;
    const filter = options.filter;
    return client.createMessageComponentCollector({
      ...options,
      channelId: source.channelId,
      filter: async (interaction, collected) => {
        const raw = interaction.raw;
        const mine = source.ephemeral
          ? raw.message_ephemeral === true &&
            raw.user._id === source.raw.user._id
          : (
              client.channels.cache.get(raw.channel_id) as
                | { messages?: { cache: Map<string, MessageStructure> } }
                | undefined
            )?.messages?.cache.get(raw.message_id ?? "")?.raw.interaction
              ?._id === source.id;
        return mine && (filter ? await filter(interaction, collected) : true);
      },
    });
  }
  awaitMessageComponent(
    options: import("./collector.js").CollectorOptions = {},
  ) {
    const collector = this.createMessageComponentCollector({
      ...options,
      max: 1,
    });
    return new Promise<Interaction>((resolve, reject) => {
      collector.once(
        "end",
        (collected: Map<string, Interaction>, reason: string) => {
          const first = collected.values().next().value;
          if (first) resolve(first);
          else reject(new InteractionCollectorError(reason));
        },
      );
    });
  }
}
