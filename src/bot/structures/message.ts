/** Messages in the discord.js shape */
import type * as APITypes from "../../api/types.js";
import type { Client } from "../client.js";
import { Collection } from "../collection.js";
import type { CollectorOptions } from "../collector.js";

import { Base, type Resolvable, hidden, idOf, ulidTimestamp } from "./base.js";
import { type Channel, type TextBasedChannel, emojiId } from "./channel.js";
import type { Guild, GuildMember, Role } from "./guild.js";
import type { MessageCreateOptions, MessagePayload } from "./payload.js";
import type { User } from "./user.js";

export type APIMessage = APITypes.Message;

/** discord.js's message types that Zrzur has */
export const MessageType = {
  Default: 0,
  /** A system message (someone joined, left, renamed the channel, …) */
  System: 7,
  Reply: 19,
  ChatInputCommand: 20,
  ContextMenuCommand: 23,
} as const;

/** A file of a message */
export class Attachment {
  constructor(
    private readonly client: Client,
    readonly data: APITypes.File,
  ) {}
  get id() {
    return this.data._id;
  }
  get name() {
    return this.data.filename;
  }
  get size() {
    return this.data.size;
  }
  get contentType() {
    return this.data.content_type;
  }
  get url() {
    return `${this.client.cdnUrl}/${this.data.tag}/${this.data._id}/${encodeURIComponent(this.data.filename)}`;
  }
  get proxyURL() {
    return this.url;
  }
  get width() {
    const m = this.data.metadata as { width?: number };
    return m.width ?? null;
  }
  get height() {
    const m = this.data.metadata as { height?: number };
    return m.height ?? null;
  }
  /** Seconds, for audio */
  get duration() {
    const m = this.data.metadata as { duration_ms?: number };
    return m.duration_ms ? m.duration_ms / 1000 : null;
  }
  get spoiler() {
    return this.name.startsWith("SPOILER_");
  }
  get description() {
    return null;
  }
  get ephemeral() {
    return false;
  }
  toJSON() {
    return this.data;
  }
}

/** An embed of a message, as received (a link preview or a bot's embed) */
export class Embed {
  constructor(readonly data: APITypes.Embed) {}
  get #text() {
    return this.data as Record<string, unknown> & { type: string };
  }
  /** `Text` (a bot's embed), `Website`, `Image`, `Video` or `None` */
  get type() {
    return this.data.type;
  }
  get title() {
    return (this.#text.title as string | undefined) ?? null;
  }
  get description() {
    return (this.#text.description as string | undefined) ?? null;
  }
  get url() {
    return (this.#text.url as string | undefined) ?? null;
  }
  get color() {
    const colour = this.#text.colour as string | undefined;
    return colour && /^#[0-9a-f]{6}$/i.test(colour)
      ? parseInt(colour.slice(1), 16)
      : null;
  }
  get hexColor() {
    const color = this.color;
    return color === null ? null : `#${color.toString(16).padStart(6, "0")}`;
  }
  get fields() {
    return (
      (this.#text.fields as
        { name: string; value: string; inline?: boolean }[] | undefined) ?? []
    );
  }
  get author() {
    const author = this.#text.author as
      { name: string; icon_url?: string; url?: string } | undefined;
    return author
      ? { name: author.name, iconURL: author.icon_url, url: author.url }
      : null;
  }
  get footer() {
    const footer = this.#text.footer as
      { text: string; icon_url?: string } | undefined;
    return footer ? { text: footer.text, iconURL: footer.icon_url } : null;
  }
  get timestamp() {
    return (this.#text.timestamp as string | undefined) ?? null;
  }
  get image() {
    const image =
      (this.#text.image as
        { url: string; width?: number; height?: number } | undefined) ??
      (this.data.type === "Image"
        ? (this.data as unknown as {
            url: string;
            width?: number;
            height?: number;
          })
        : undefined);
    return image
      ? { url: image.url, width: image.width, height: image.height }
      : null;
  }
  get thumbnail() {
    const thumbnail = this.#text.thumbnail as { url?: string } | undefined;
    return thumbnail?.url ? { url: thumbnail.url } : null;
  }
  get video() {
    const video = this.#text.video as { url: string } | undefined;
    return video ? { url: video.url } : null;
  }
  get provider() {
    const name = this.#text.site_name as string | undefined;
    return name ? { name } : null;
  }
  toJSON() {
    return this.data;
  }
}

/** Who a message mentions */
export class MessageMentions {
  constructor(readonly message: Message) {}
  get users() {
    const users = new Collection<string, User>();
    for (const id of this.message.raw.mentions ?? [])
      users.set(id, this.message.client.users._get(id));
    return users;
  }
  get members() {
    const guild = this.message.guild;
    const members = new Collection<string, GuildMember>();
    if (!guild) return null;
    for (const id of this.message.raw.mentions ?? []) {
      const member = guild.members.cache.get(id);
      if (member) members.set(id, member);
    }
    return members;
  }
  get roles() {
    const roles = new Collection<string, Role>();
    const guild = this.message.guild;
    for (const id of this.message.raw.role_mentions ?? []) {
      const role = guild?.roles.cache.get(id);
      if (role) roles.set(id, role);
    }
    return roles;
  }
  /** Channels named with `<#id>` in the text */
  get channels() {
    const channels = new Collection<string, Channel>();
    for (const [, id] of (this.message.content ?? "").matchAll(
      /<#([0-9A-Z]{26})>/g,
    )) {
      const channel = this.message.client.channels.cache.get(id);
      if (channel) channels.set(id, channel as Channel);
    }
    return channels;
  }
  /** Mentions @everyone or @online */
  get everyone() {
    const flags = this.message.raw.flags ?? 0;
    return (flags & (1 << 2)) !== 0 || (flags & (1 << 3)) !== 0;
  }
  /** The author of the message this one replies to, when the reply pings them */
  get repliedUser() {
    const replyTo = this.message.raw.replies?.[0];
    const cached = replyTo
      ? this.message.channel?.messages?.cache.get(replyTo)
      : undefined;
    return cached && this.message.raw.mentions?.includes(cached.author.id)
      ? cached.author
      : null;
  }
  /** Whether a user, member, role or channel is mentioned */
  has(
    thing: Resolvable | User | GuildMember | Role,
    options: { ignoreEveryone?: boolean; ignoreRoles?: boolean } = {},
  ) {
    const id = idOf(thing);
    if (!options.ignoreEveryone && this.everyone) return true;
    if (this.message.raw.mentions?.includes(id)) return true;
    if (!options.ignoreRoles && this.message.raw.role_mentions?.includes(id))
      return true;
    const member = this.message.guild?.members.cache.get(id);
    if (!options.ignoreRoles && member)
      return (member.raw.roles ?? []).some((r) =>
        this.message.raw.role_mentions?.includes(r),
      );
    return this.channels.has(id);
  }
}

/** One emoji's reactions on a message */
export class MessageReaction {
  constructor(
    readonly message: Message,
    readonly emojiId: string,
  ) {}
  get client() {
    return this.message.client;
  }
  /** `{ id, name }`: a custom emoji has an id, a Unicode one only a name */
  get emoji() {
    const custom = /^[0-9A-Z]{26}$/.test(this.emojiId);
    const id = custom ? this.emojiId : null;
    const name = custom
      ? (this.client.emojis.cache.get(this.emojiId)?.name ?? null)
      : this.emojiId;
    return {
      id,
      name,
      identifier: this.emojiId,
      toString: () => (custom ? `:${this.emojiId}:` : this.emojiId),
    };
  }
  get #userIds() {
    return this.message.raw.reactions?.[this.emojiId] ?? [];
  }
  get count() {
    return this.#userIds.length;
  }
  get me() {
    return !!this.client.user && this.#userIds.includes(this.client.user.id);
  }
  get users(): ReactionUserManager {
    return new ReactionUserManager(this);
  }
  /** @internal ids of who reacted */
  get _userIds() {
    return this.#userIds;
  }
  /** Remove every reaction with this emoji */
  async remove() {
    await this.client.rest.delete(
      `/channels/${this.message.channelId}/messages/${this.message.id}/reactions/${encodeURIComponent(this.emojiId)}`,
      { remove_all: true } as never,
    );
    return this;
  }
  async fetch() {
    await this.message.fetch();
    return this;
  }
  get partial() {
    return false;
  }
}

/** Who reacted with one emoji (`reaction.users`) */
export class ReactionUserManager {
  constructor(readonly reaction: MessageReaction) {}
  get cache(): Collection<string, User> {
    const client = this.reaction.client;
    return new Collection(
      this.reaction._userIds.map((id) => [id, client.users._get(id)]),
    );
  }
  /** Zrzur sends who reacted with the message, so this needs no request */
  async fetch() {
    return this.cache;
  }
  /** Remove someone's reaction (others' need Manage Messages); the bot's by default */
  async remove(user?: Resolvable) {
    const client = this.reaction.client;
    const id = user ? idOf(user) : client.user!.id;
    await client.messages.unreact(
      this.reaction.message.channelId,
      this.reaction.message.id,
      this.reaction.emojiId,
      id === client.user?.id ? undefined : id,
    );
    return this.reaction;
  }
}

/** Reactions of a message (`message.reactions`) */
export class ReactionManager {
  constructor(readonly message: Message) {}
  get cache(): Collection<string, MessageReaction> {
    return new Collection(
      Object.keys(this.message.raw.reactions ?? {}).map((emoji) => [
        emoji,
        new MessageReaction(this.message, emoji),
      ]),
    );
  }
  resolve(emoji: string) {
    return this.cache.get(emojiId(emoji)) ?? null;
  }
  /** Remove every reaction */
  async removeAll() {
    await this.message.client.messages.clearReactions(
      this.message.channelId,
      this.message.id,
    );
    return this.message;
  }
}

/** A message */
export class Message extends Base<APIMessage> {
  get id() {
    return this.raw._id;
  }
  get channelId() {
    return this.raw.channel;
  }
  get channel(): TextBasedChannel {
    return this.client.channels._get(this.channelId) as TextBasedChannel;
  }
  get guildId() {
    return (
      (
        this.client.channels.cache.get(this.channelId) as
          { guildId?: string } | undefined
      )?.guildId ??
      this.raw.member?._id.server ??
      null
    );
  }
  get guild(): Guild | null {
    const id = this.guildId;
    return id ? (this.client.guilds.cache.get(id) ?? null) : null;
  }
  inGuild() {
    return !!this.guildId;
  }
  get author(): User {
    if (this.raw.user) this.client.users._add(this.raw.user);
    if (this.raw.webhook)
      return this.client.users._webhookAuthor(
        this.raw.author,
        this.raw.webhook,
      );
    return this.client.users._get(this.raw.author);
  }
  get member(): GuildMember | null {
    const guild = this.guild;
    if (!guild) return null;
    if (this.raw.member) return guild.members._add(this.raw.member);
    return guild.members.cache.get(this.raw.author) ?? null;
  }
  get content() {
    return this.raw.content ?? "";
  }
  /** The text with mentions written as names */
  get cleanContent() {
    return this.content
      .replace(/<@([0-9A-Z]{26})>/g, (_, id) => {
        const member = this.guild?.members.cache.get(id);
        const user = this.client.users.cache.get(id);
        return `@${member?.displayName ?? user?.displayName ?? id}`;
      })
      .replace(
        /<%([0-9A-Z]{26})>/g,
        (_, id) =>
          `@${this.guild?.roles.cache.get(id)?.name ?? "deleted-role"}`,
      )
      .replace(/<#([0-9A-Z]{26})>/g, (_, id) => {
        const channel = this.client.channels.cache.get(id) as
          { name?: string } | undefined;
        return `#${channel?.name ?? "deleted-channel"}`;
      });
  }
  get createdTimestamp() {
    return ulidTimestamp(this.id);
  }
  get createdAt() {
    return new Date(this.createdTimestamp);
  }
  get editedTimestamp() {
    return this.raw.edited ? Date.parse(this.raw.edited) : null;
  }
  get editedAt() {
    return this.raw.edited ? new Date(this.raw.edited) : null;
  }
  get embeds() {
    return (this.raw.embeds ?? []).map((embed) => new Embed(embed));
  }
  get attachments() {
    return new Collection(
      (this.raw.attachments ?? []).map((file) => [
        file._id,
        new Attachment(this.client, file),
      ]),
    );
  }
  /** Rows and layout blocks, as the API sent them */
  get components() {
    return this.raw.components ?? [];
  }
  get mentions() {
    return new MessageMentions(this);
  }
  get reactions(): ReactionManager {
    return new ReactionManager(this);
  }
  get pinned() {
    return this.raw.pinned ?? false;
  }
  /** A system message (someone joined, a channel was renamed, …) */
  get system() {
    return !!this.raw.system;
  }
  get type() {
    if (this.raw.system) return MessageType.System;
    if (this.raw.interaction)
      return this.raw.interaction.type === "Command"
        ? MessageType.ChatInputCommand
        : MessageType.Default;
    if (this.raw.replies?.length) return MessageType.Reply;
    return MessageType.Default;
  }
  /** The message this one replies to (the first, when it replies to several) */
  get reference() {
    const id = this.raw.replies?.[0];
    return id
      ? {
          messageId: id,
          channelId: this.channelId,
          guildId: this.guildId ?? undefined,
        }
      : null;
  }
  get webhookId() {
    return this.raw.webhook ? this.raw.author : null;
  }
  get interactionMetadata() {
    const i = this.raw.interaction;
    return i
      ? {
          id: i._id,
          type: i.type,
          user: this.client.users._get(i.user),
          commandName: i.name ?? null,
        }
      : null;
  }
  /** @deprecated discord.js's older name of `interactionMetadata` */
  get interaction() {
    return this.interactionMetadata;
  }
  get poll() {
    return this.raw.poll ?? null;
  }
  get flags() {
    return this.raw.flags ?? 0;
  }
  /** Zrzur only: the name and avatar the message was posted under */
  get masquerade() {
    return this.raw.masquerade ?? null;
  }
  get thread() {
    return (
      (this.client.channels.cache.find(
        (c) =>
          (c as { starterMessageId?: string }).starterMessageId === this.id,
      ) as Channel | undefined) ?? null
    );
  }
  get partial() {
    return (
      this.raw.content === undefined &&
      !this.raw.embeds &&
      !this.raw.attachments &&
      !this.raw.author
    );
  }
  get url() {
    const guild = this.guildId;
    return guild
      ? `https://zrzur.com/server/${guild}/channel/${this.channelId}/${this.id}`
      : `https://zrzur.com/channel/${this.channelId}/${this.id}`;
  }
  get editable() {
    return this.raw.author === this.client.user?.id;
  }
  get deletable() {
    if (this.raw.author === this.client.user?.id) return true;
    const channel = this.channel as {
      permissionsFor?: (m: GuildMember) => { has(p: string): boolean };
    };
    const me = this.guild?.members.me;
    return !!me && !!channel.permissionsFor?.(me).has("ManageMessages");
  }
  get pinnable() {
    return this.deletable;
  }

  /** Answer with a message that replies to this one (pings the author unless `allowedMentions.repliedUser` is false) */
  reply(options: MessagePayload) {
    const message: MessageCreateOptions =
      typeof options === "string" ? { content: options } : { ...options };
    message.reply = {
      messageReference: this.id,
      ...(message.reply ?? {}),
    } as MessageCreateOptions["reply"];
    return this.client._send(this.channelId, message);
  }
  /** Change the message (the bot's own) */
  edit(options: MessagePayload) {
    return this.client._edit(this.channelId, this.id, options);
  }
  async delete() {
    await this.client.messages.delete(this.channelId, this.id);
    return this;
  }
  /** React with "👍", a custom emoji id, `:id:` or an emoji object */
  async react(emoji: string | { id?: string | null; name?: string | null }) {
    const id = emojiId(emoji);
    await this.client.messages.react(this.channelId, this.id, id);
    return new MessageReaction(this, id);
  }
  async pin(_reason?: string) {
    await this.client.messages.pin(this.channelId, this.id);
    this._patch({ pinned: true });
    return this;
  }
  async unpin(_reason?: string) {
    await this.client.messages.unpin(this.channelId, this.id);
    this._patch({ pinned: false });
    return this;
  }
  /** Remove link previews (they are not added again) */
  async suppressEmbeds(suppress = true) {
    if (!suppress)
      throw new Error("Zrzur can't bring removed link previews back");
    await this.client.rest.delete(
      `/channels/${this.channelId}/messages/${this.id}/embeds`,
    );
    return this;
  }
  async fetch(_force = true) {
    const data = await this.client.rest.get(
      `/channels/${this.channelId}/messages/${this.id}`,
    );
    this._patch(data as APIMessage);
    return this;
  }
  /** The message this one replies to */
  async fetchReference() {
    const ref = this.reference;
    if (!ref) throw new Error("This message replies to nothing");
    return this.channel.messages.fetch(ref.messageId);
  }
  /** Start a thread from this message */
  startThread(options: {
    name: string;
    autoArchiveDuration?: number;
    reason?: string;
  }) {
    const channel = this.channel as unknown as {
      threads?: {
        create(o: {
          name: string;
          startMessage: string;
          autoArchiveDuration?: number;
          reason?: string;
        }): Promise<unknown>;
      };
    };
    if (!channel.threads)
      throw new Error("Threads start in server text channels");
    return channel.threads.create({ ...options, startMessage: this.id });
  }
  /** Bots can't forward on Zrzur */
  forward(): never {
    throw new Error(
      "Zrzur doesn't let bots forward messages; send a copy instead",
    );
  }
  /** Zrzur has no crossposting */
  crosspost(): never {
    throw new Error("Zrzur has no announcement crossposting");
  }
  createMessageComponentCollector(options: CollectorOptions = {}) {
    return this.client.createMessageComponentCollector({
      ...options,
      message: this.id,
    });
  }
  awaitMessageComponent(options: CollectorOptions = {}) {
    return this.client.awaitMessageComponent({ ...options, message: this.id });
  }
  createReactionCollector(
    options: import("../collectors.js").ReactionCollectorOptions = {},
  ) {
    return this.client._reactionCollector({
      ...options,
      messageId: this.id,
      channelId: this.channelId,
    });
  }
  awaitReactions(
    options: import("../collectors.js").ReactionCollectorOptions & {
      errors?: string[];
    } = {},
  ) {
    return this.client._awaitReactions({
      ...options,
      messageId: this.id,
      channelId: this.channelId,
    });
  }
  toString() {
    return this.content;
  }
}

export { hidden };
