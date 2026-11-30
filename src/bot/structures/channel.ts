/**
 * Channels in the discord.js shape. Zrzur has text channels (which can
 * also be voice channels, forums or threads), direct messages and groups.
 * Categories are not channels on Zrzur but parts of the server; they are
 * shown here as `CategoryChannel` so `channel.parent` works.
 */
import type * as APITypes from "../../api/types.js";
import { Permission } from "../../core/permissions.js";
import {
  PermissionFlagsBits,
  type PermissionResolvable,
  PermissionsBitField,
  type PermissionsString,
} from "../bitfield.js";
import type { Client } from "../client.js";
import { Collection } from "../collection.js";
import type { CollectorOptions } from "../collector.js";
import type { MessageCollector } from "../collectors.js";
import { ChannelType } from "../component-builders.js";
import { newId } from "../managers.js";
import { warnUnsupported } from "../unsupported.js";

import {
  Base,
  type Resolvable,
  hidden,
  idOf,
  lazy,
  ulidTimestamp,
} from "./base.js";
import {
  type Guild,
  GuildMember,
  Invite,
  Role,
  channelPermissions,
} from "./guild.js";
import type { Message } from "./message.js";
import {
  type MessageCreateOptions,
  type MessagePayload,
  prepareMessage,
} from "./payload.js";
import type { User } from "./user.js";
import { Webhook } from "./webhook.js";

export type APIChannel = APITypes.Channel;
type APITextChannel = Extract<APIChannel, { channel_type: "TextChannel" }>;
type APIDirectMessage = Extract<APIChannel, { channel_type: "DirectMessage" }>;
type APIGroup = Extract<APIChannel, { channel_type: "Group" }>;
type Override = { a: number; d: number };

/** What every channel has */
export abstract class BaseChannel<
  Data extends object = APIChannel,
> extends Base<Data> {
  abstract readonly type: ChannelType;
  get id(): string {
    return (this.raw as { _id: string })._id;
  }
  get createdTimestamp() {
    return ulidTimestamp(this.id);
  }
  get createdAt() {
    return new Date(this.createdTimestamp);
  }
  get partial() {
    return false;
  }
  isTextBased(): this is TextBasedChannel {
    return "send" in this;
  }
  isSendable(): this is TextBasedChannel {
    return this.isTextBased();
  }
  isVoiceBased(): this is VoiceChannel {
    return this.type === ChannelType.GuildVoice;
  }
  isThread(): this is ThreadChannel {
    return this.type === ChannelType.PublicThread;
  }
  isThreadOnly(): this is ForumChannel {
    return this.type === ChannelType.GuildForum;
  }
  isDMBased(): this is DMChannel | GroupDMChannel {
    return this.type === ChannelType.DM || this.type === ChannelType.GroupDM;
  }
  inGuild(): this is GuildBasedChannel {
    return "guildId" in this && !!(this as { guildId?: string }).guildId;
  }
  async fetch(_force = true) {
    const data = await this.client.rest.get(`/channels/${this.id}`);
    this._patch(data as unknown as Partial<Data>);
    return this;
  }
  async delete(reason?: string) {
    await this.client.rest.raw(
      "delete",
      `/channels/${this.id}`,
      undefined,
      reason
        ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
        : undefined,
    );
    this.client.channels.cache.delete(this.id);
    return this;
  }
  toString() {
    return `<#${this.id}>`;
  }
}

/** Messages of one channel (`channel.messages`) */
export class ChannelMessageManager {
  readonly cache = new Collection<string, Message>();
  constructor(readonly channel: TextBasedChannel) {}
  get client(): Client {
    return this.channel.client;
  }
  resolve(message: Resolvable) {
    return this.cache.get(idOf(message)) ?? null;
  }
  resolveId(message: Resolvable) {
    return idOf(message);
  }
  /** Keep a message (up to 200 per channel, as discord.js does) */
  _add(message: Message) {
    this.cache.delete(message.id);
    this.cache.set(message.id, message);
    const limit = this.client.options.messageCacheSize ?? 200;
    // a negative size keeps every message, as in discord.js
    while (limit >= 0 && this.cache.size > limit && this.cache.size)
      this.cache.delete(this.cache.firstKey()!);
    return message;
  }
  /**
   * `fetch(id)` for one message, or `fetch({ limit, before, after, around })`
   * for up to 100 (newest first)
   */
  fetch(
    message: string | { message: string; force?: boolean; cache?: boolean },
  ): Promise<Message>;
  fetch(options?: {
    limit?: number;
    before?: string;
    after?: string;
    around?: string;
    cache?: boolean;
  }): Promise<Collection<string, Message>>;
  async fetch(
    options:
      | string
      | { message: string; force?: boolean; cache?: boolean }
      | {
          limit?: number;
          before?: string;
          after?: string;
          around?: string;
          cache?: boolean;
        } = {},
  ): Promise<Message | Collection<string, Message>> {
    const id =
      typeof options === "string"
        ? options
        : "message" in options
          ? options.message
          : undefined;
    if (id) {
      const force =
        typeof options === "object" && "force" in options && options.force;
      const cached = this.cache.get(id);
      if (cached && !force) return cached;
      const data = await this.client.rest.get(
        `/channels/${this.channel.id}/messages/${id}`,
      );
      return this.client._message(data as APITypes.Message);
    }
    const query = options as {
      limit?: number;
      before?: string;
      after?: string;
      around?: string;
    };
    const found = await this.client.rest.get(
      `/channels/${this.channel.id}/messages`,
      {
        limit: query.limit ?? 50,
        before: query.before,
        after: query.after,
        nearby: query.around,
        include_users: true,
        // only `after`: oldest first, so nothing between is skipped
        sort:
          query.after && !query.before && !query.around ? "Oldest" : "Latest",
      } as never,
    );
    const page = Array.isArray(found)
      ? { messages: found, users: [], members: [] }
      : (found as {
          messages: APITypes.Message[];
          users?: APITypes.User[];
          members?: APITypes.Member[];
        });
    for (const user of page.users ?? []) this.client.users._add(user);
    const guild = (this.channel as { guild?: Guild }).guild;
    for (const member of page.members ?? []) guild?.members._add(member);
    const messages = page.messages.map((data) => {
      const message = this.client._message(data);
      return [message.id, message] as [string, Message];
    });
    // newest first, as discord.js returns them
    messages.sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0));
    return new Collection(messages);
  }
  /** Pinned messages (bots may search only for pins) */
  async fetchPins() {
    const found = await this.client.messages.pins(this.channel.id);
    return new Collection(
      found.map((data) => {
        const message = this.client._message(data);
        return [message.id, message] as [string, Message];
      }),
    );
  }
  /** @deprecated discord.js's older name of `fetchPins` */
  fetchPinned() {
    return this.fetchPins();
  }
  async delete(message: Resolvable) {
    await this.client.messages.delete(this.channel.id, idOf(message));
  }
  async edit(message: Resolvable, options: MessagePayload) {
    const target =
      this.cache.get(idOf(message)) ?? (await this.fetch(idOf(message)));
    return target.edit(options);
  }
  async react(
    message: Resolvable,
    emoji: string | { id?: string | null; name?: string | null },
  ) {
    await this.client.messages.react(
      this.channel.id,
      idOf(message),
      emojiId(emoji),
    );
  }
  async pin(message: Resolvable) {
    await this.client.messages.pin(this.channel.id, idOf(message));
  }
  async unpin(message: Resolvable) {
    await this.client.messages.unpin(this.channel.id, idOf(message));
  }
}

/** A custom emoji's id, or a Unicode emoji */
export function emojiId(
  emoji: string | { id?: string | null; name?: string | null },
) {
  if (typeof emoji !== "string") return emoji.id ?? emoji.name ?? "";
  return (
    emoji.match(/^<a?:\w+:([0-9A-Za-z]+)>$/)?.[1] ??
    emoji.match(/^:([0-9A-Z]{26}):$/)?.[1] ??
    emoji
  );
}

/** What every channel you can write in has */
export interface TextBasedChannel extends BaseChannel<APIChannel> {
  readonly messages: ChannelMessageManager;
  send(options: MessagePayload): Promise<Message>;
  sendTyping(): Promise<void>;
  bulkDelete(
    messages: number | Resolvable[] | Collection<string, Message>,
    filterOld?: boolean,
  ): Promise<Collection<string, Message | undefined>>;
  createMessageCollector(options?: MessageCollectorOptions): MessageCollector;
  awaitMessages(
    options?: MessageCollectorOptions & { errors?: string[] },
  ): Promise<Collection<string, Message>>;
  createMessageComponentCollector(
    options?: CollectorOptions,
  ): import("../collector.js").InteractionCollector;
  awaitMessageComponent(
    options?: CollectorOptions,
  ): Promise<import("../interaction.js").Interaction>;
  readonly lastMessageId: string | null;
  readonly lastMessage: Message | null;
}

export interface MessageCollectorOptions {
  filter?: (message: Message) => boolean | Promise<boolean>;
  time?: number;
  idle?: number;
  max?: number;
  maxProcessed?: number;
}

/** The text-channel methods, shared by every channel you can write in */
const text = {
  messages(channel: TextBasedChannel & { _messages?: ChannelMessageManager }) {
    if (!channel._messages)
      hidden(channel, "_messages", new ChannelMessageManager(channel));
    return channel._messages!;
  },
  lastMessageId(channel: TextBasedChannel) {
    return (
      (channel.raw as { last_message_id?: string | null }).last_message_id ??
      null
    );
  },
  async bulkDelete(
    channel: TextBasedChannel,
    messages: number | Resolvable[] | Collection<string, Message>,
    filterOld: boolean,
  ) {
    let ids: string[];
    if (typeof messages === "number") {
      const page = await channel.messages.fetch({
        limit: Math.min(100, messages),
      });
      ids = [...page.keys()];
    } else if (messages instanceof Collection) ids = [...messages.keys()];
    else ids = messages.map(idOf);
    if (filterOld) {
      const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
      ids = ids.filter((id) => ulidTimestamp(id) > weekAgo);
    }
    const deleted = new Collection<string, Message | undefined>();
    if (!ids.length) return deleted;
    if (ids.length === 1)
      await channel.client.messages.delete(channel.id, ids[0]);
    else await channel.client.messages.bulkDelete(channel.id, ids);
    for (const id of ids) {
      deleted.set(id, channel.messages.cache.get(id));
      channel.messages.cache.delete(id);
    }
    return deleted;
  },
};

/** One allow / deny pair of a channel, for a role or a member */
export class PermissionOverwrites {
  constructor(
    readonly channel: GuildChannel,
    readonly id: string,
    /** 0 for a role (or everyone), 1 for a member, as in discord.js */
    readonly type: 0 | 1,
    private readonly pair: Override,
  ) {}
  get allow() {
    return new PermissionsBitField(BigInt(this.pair.a)).freeze();
  }
  get deny() {
    return new PermissionsBitField(BigInt(this.pair.d)).freeze();
  }
  edit(
    options: Partial<Record<PermissionsString, boolean | null>>,
    reason?: string,
  ) {
    return this.channel.permissionOverwrites.edit(this.id, options, {
      reason,
      type: this.type,
    });
  }
  delete(reason?: string) {
    return this.channel.permissionOverwrites.delete(this.id, reason);
  }
  toJSON() {
    return {
      id: this.id,
      type: this.type,
      allow: String(this.pair.a),
      deny: String(this.pair.d),
    };
  }
}

/** `channel.permissionOverwrites`: Zrzur's role, member and default overrides */
export class PermissionOverwriteManager {
  constructor(readonly channel: GuildChannel) {}
  get cache() {
    const data = this.channel._overrides();
    const overwrites = new Collection<string, PermissionOverwrites>();
    if (data.default_permissions)
      overwrites.set(
        this.channel.guildId,
        new PermissionOverwrites(
          this.channel,
          this.channel.guildId,
          0,
          data.default_permissions,
        ),
      );
    for (const [id, pair] of Object.entries(data.role_permissions ?? {}))
      overwrites.set(id, new PermissionOverwrites(this.channel, id, 0, pair));
    for (const [id, pair] of Object.entries(data.member_permissions ?? {}))
      overwrites.set(id, new PermissionOverwrites(this.channel, id, 1, pair));
    return overwrites;
  }
  #kind(
    target: Resolvable | Role | GuildMember,
    type?: 0 | 1,
  ): "default" | "role" | "member" {
    const id = idOf(target);
    if (id === this.channel.guildId) return "default";
    if (type === 1 || target instanceof GuildMember) return "member";
    if (type === 0 || target instanceof Role) return "role";
    if (this.channel.guild.roles.cache.has(id)) return "role";
    return "member";
  }
  async #put(
    target: Resolvable | Role | GuildMember,
    pair: Override,
    type?: 0 | 1,
    reason?: string,
  ) {
    const id = idOf(target);
    const kind = this.#kind(target, type);
    const headers = reason
      ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
      : undefined;
    await this.channel._putOverride(kind, id, pair, headers);
    return this.channel;
  }
  /**
   * Change some permissions and keep the rest:
   * `edit(role, { SendMessages: false, ViewChannel: true, AddReactions: null })`
   * (`null` takes the permission back to inherit)
   */
  async edit(
    target: Resolvable | Role | GuildMember,
    options: Partial<Record<PermissionsString, boolean | null>>,
    extra: { reason?: string; type?: 0 | 1 } = {},
  ) {
    const current = this.cache.get(idOf(target));
    let allow = current ? current.allow.bitfield : 0n;
    let deny = current ? current.deny.bitfield : 0n;
    for (const [name, value] of Object.entries(options)) {
      const bit = PermissionsBitField.resolve(name);
      allow &= ~bit;
      deny &= ~bit;
      if (value === true) allow |= bit;
      else if (value === false) deny |= bit;
    }
    return this.#put(
      target,
      { a: Number(allow), d: Number(deny) },
      extra.type,
      extra.reason,
    );
  }
  /** Replace the override (what isn't named goes back to inherit) */
  create(
    target: Resolvable | Role | GuildMember,
    options:
      | Partial<Record<PermissionsString, boolean | null>>
      | { allow?: PermissionResolvable; deny?: PermissionResolvable },
    extra: { reason?: string; type?: 0 | 1 } = {},
  ) {
    if ("allow" in options || "deny" in options) {
      const o = options as {
        allow?: PermissionResolvable;
        deny?: PermissionResolvable;
      };
      return this.#put(
        target,
        {
          a: Number(PermissionsBitField.resolve(o.allow ?? 0n)),
          d: Number(PermissionsBitField.resolve(o.deny ?? 0n)),
        },
        extra.type,
        extra.reason,
      );
    }
    let allow = 0n;
    let deny = 0n;
    for (const [name, value] of Object.entries(options)) {
      const bit = PermissionsBitField.resolve(name);
      if (value === true) allow |= bit;
      else if (value === false) deny |= bit;
    }
    return this.#put(
      target,
      { a: Number(allow), d: Number(deny) },
      extra.type,
      extra.reason,
    );
  }
  /** Remove the override (Zrzur keeps an empty one: everything inherits) */
  delete(target: Resolvable | Role | GuildMember, reason?: string) {
    return this.#put(target, { a: 0, d: 0 }, undefined, reason);
  }
  /** Replace every override with this list */
  async set(
    overwrites: {
      id: Resolvable;
      allow?: PermissionResolvable;
      deny?: PermissionResolvable;
      type?: 0 | 1;
    }[],
    reason?: string,
  ) {
    const keep = new Set(overwrites.map((o) => idOf(o.id)));
    for (const existing of this.cache.values())
      if (!keep.has(existing.id)) await this.delete(existing.id, reason);
    for (const o of overwrites)
      await this.create(o.id, o, { reason, type: o.type });
    return this.channel;
  }
}

/** What every server channel (and category) has */
export abstract class GuildChannel<
  Data extends object = APIChannel,
> extends BaseChannel<Data> {
  declare private _overwrites?: PermissionOverwriteManager;
  abstract readonly guildId: string;
  abstract readonly name: string;
  get guild(): Guild {
    return this.client.guilds._get(this.guildId);
  }
  get permissionOverwrites() {
    return lazy(
      this,
      "_overwrites",
      () => new PermissionOverwriteManager(this as unknown as GuildChannel),
    );
  }
  abstract _overrides(): {
    default_permissions?: Override | null;
    role_permissions?: Record<string, Override> | null;
    member_permissions?: Record<string, Override> | null;
  };
  abstract _putOverride(
    kind: "default" | "role" | "member",
    id: string,
    pair: Override,
    config?: { headers: Record<string, string> },
  ): Promise<void>;
  /** The category this channel is in */
  get parentId(): string | null {
    return this.client._categoryOf(this.guildId, this.id)?.id ?? null;
  }
  get parent(): CategoryChannel | TextChannel | ForumChannel | null {
    const id = this.parentId;
    if (!id) return null;
    return (
      (this.guild.channels.cache.get(id) as CategoryChannel | undefined) ?? null
    );
  }
  /** Position in its category (or among the uncategorised channels) */
  get position() {
    const category = this.client._categoryOf(this.guildId, this.id);
    if (category) return category.channels.indexOf(this.id);
    return (this.guild.raw.channels ?? []).indexOf(this.id);
  }
  get rawPosition() {
    return this.position;
  }
  get viewable() {
    const me = this.guild.members.me;
    return !!me && this.permissionsFor(me).has("ViewChannel");
  }
  get manageable() {
    const me = this.guild.members.me;
    return !!me && this.permissionsFor(me).has("ManageChannels");
  }
  get deletable() {
    return this.manageable;
  }
  /** Whether the channel follows its category's permissions */
  get permissionsLocked() {
    return (
      (this.raw as { permissions_synced?: boolean }).permissions_synced ?? null
    );
  }
  /** What a member or role may do here (`null` when unknown) */
  permissionsFor(target: Resolvable | GuildMember | Role, _checkAdmin = true) {
    const id = idOf(target);
    const resolved =
      target instanceof GuildMember || target instanceof Role
        ? target
        : (this.guild.members.cache.get(id) ?? this.guild.roles.cache.get(id));
    if (!resolved) return null as unknown as PermissionsBitField;
    return new PermissionsBitField(
      channelPermissions(this.guild, this._overrides(), resolved),
    ).freeze();
  }
  /** Copy the category's permissions onto the channel */
  async lockPermissions() {
    await this.client.rest.post(`/channels/${this.id}/permissions/sync`);
    return this;
  }
  /** Move the channel into a category (`null` takes it out) */
  async setParent(
    category: Resolvable | null,
    _options?: { lockPermissions?: boolean; reason?: string },
  ) {
    await this.client._moveToCategory(
      this.guildId,
      this.id,
      category ? idOf(category) : null,
      _options?.reason,
    );
    return this;
  }
  async createInvite(
    options: { maxAge?: number; maxUses?: number; reason?: string } = {},
  ) {
    return this.guild.invites.create(this.id, options);
  }
  async fetchInvites() {
    const all = await this.guild.invites.fetch();
    return all.filter((invite) => invite.channelId === this.id);
  }
}

/** A text channel of a server (also the base of voice channels, forums and threads) */
class ServerTextChannelBase extends GuildChannel<APITextChannel> {
  declare private _threads?: GuildTextThreadManager;
  get type(): ChannelType {
    return ChannelType.GuildText;
  }
  get guildId() {
    return this.raw.server;
  }
  get name() {
    return this.raw.name;
  }
  /** The channel's description */
  get topic() {
    return this.raw.description ?? null;
  }
  get nsfw() {
    return this.raw.nsfw ?? false;
  }
  /** Slowmode in seconds */
  get rateLimitPerUser() {
    return this.raw.slowmode ?? 0;
  }
  /** Zrzur's announcement channels: only people who can manage messages post */
  get announcement() {
    return this.raw.announcement ?? false;
  }
  get threads() {
    return lazy(
      this,
      "_threads",
      () => new GuildTextThreadManager(this as unknown as TextChannel),
    );
  }
  _overrides() {
    return this.raw;
  }
  async _putOverride(
    kind: "default" | "role" | "member",
    id: string,
    pair: Override,
    config?: { headers: Record<string, string> },
  ) {
    const path =
      kind === "default"
        ? `/channels/${this.id}/permissions/default`
        : kind === "role"
          ? `/channels/${this.id}/permissions/${id}`
          : `/channels/${this.id}/permissions/members/${id}`;
    const body =
      kind === "default"
        ? { permissions: { allow: pair.a, deny: pair.d } }
        : { permissions: { allow: pair.a, deny: pair.d } };
    const channel = await this.client.rest.raw<APITextChannel>(
      "put",
      path,
      body,
      config,
    );
    if (channel && typeof channel === "object" && "_id" in channel)
      this._patch(channel);
  }
  async edit(data: {
    name?: string;
    topic?: string | null;
    nsfw?: boolean;
    rateLimitPerUser?: number;
    parent?: Resolvable | null;
    userLimit?: number;
    reason?: string;
    archived?: boolean;
    locked?: boolean;
    availableTags?: {
      id?: string;
      name: string;
      emoji?: string | { name?: string; id?: string };
    }[];
  }) {
    const body: Record<string, unknown> = {};
    const remove: string[] = [];
    if (data.name !== undefined) body.name = data.name;
    if (data.topic === null || data.topic === "") remove.push("Description");
    else if (data.topic !== undefined) body.description = data.topic;
    if (data.nsfw !== undefined) body.nsfw = data.nsfw;
    if (data.rateLimitPerUser !== undefined)
      body.slowmode = data.rateLimitPerUser;
    if (data.userLimit !== undefined)
      body.voice = {
        ...(this.raw.voice ?? {}),
        max_users: data.userLimit,
      };
    if (data.availableTags)
      body.forum_tags = data.availableTags.map((t) => ({
        // a new tag needs an id of its own
        id: t.id ?? newId(),
        name: t.name,
        emoji:
          typeof t.emoji === "string"
            ? t.emoji
            : (t.emoji?.id ?? t.emoji?.name),
      }));
    if (remove.length) body.remove = remove;
    if (Object.keys(body).length) {
      const channel = await this.client.rest.raw<APITextChannel>(
        "patch",
        `/channels/${this.id}`,
        body,
        data.reason
          ? {
              headers: {
                "x-audit-log-reason": encodeURIComponent(data.reason),
              },
            }
          : undefined,
      );
      this._patch(channel);
    }
    if (data.parent !== undefined) await this.setParent(data.parent);
    return this;
  }
  setName(name: string, reason?: string) {
    return this.edit({ name, reason });
  }
  setTopic(topic: string | null, reason?: string) {
    return this.edit({ topic, reason });
  }
  setNSFW(nsfw = true, reason?: string) {
    return this.edit({ nsfw, reason });
  }
  setRateLimitPerUser(seconds: number, reason?: string) {
    return this.edit({ rateLimitPerUser: seconds, reason });
  }
  async createWebhook(options: {
    name: string;
    avatar?: string | null;
    reason?: string;
  }) {
    const data = await this.client.rest.raw<import("./webhook.js").APIWebhook>(
      "post",
      `/channels/${this.id}/webhooks`,
      { name: options.name, avatar: options.avatar ?? undefined },
      options.reason
        ? {
            headers: {
              "x-audit-log-reason": encodeURIComponent(options.reason),
            },
          }
        : undefined,
    );
    return new Webhook(this.client, data);
  }
  async fetchWebhooks() {
    const list = await this.client.webhooks.list(this.id);
    return new Collection(
      list.map((data) => [data.id, new Webhook(this.client, data)]),
    );
  }
}

/** A text channel of a server */
export class TextChannel extends ServerTextChannelBase {
  get messages(): ChannelMessageManager {
    return text.messages(this as unknown as TextBasedChannel);
  }
  get lastMessageId(): string | null {
    return text.lastMessageId(this as unknown as TextBasedChannel);
  }
  get lastMessage(): Message | null {
    const id = this.lastMessageId;
    return id ? (this.messages.cache.get(id) ?? null) : null;
  }
  /** Send a message: text, or `{ content, embeds, components, files, reply, poll }` */
  send(options: MessagePayload): Promise<Message> {
    return this.client._send(this.id, options);
  }
  /** Show "is typing…" for a few seconds */
  async sendTyping() {
    await this.client.typing(this.id);
  }
  /**
   * Delete up to 100 messages at once: a count of the newest, or the
   * messages themselves. Zrzur deletes only messages under a week old.
   */
  bulkDelete(
    messages: number | Resolvable[] | Collection<string, Message>,
    filterOld = false,
  ) {
    return text.bulkDelete(
      this as unknown as TextBasedChannel,
      messages,
      filterOld,
    );
  }
  createMessageCollector(options: MessageCollectorOptions = {}) {
    return this.client._messageCollector({ ...options, channelId: this.id });
  }
  awaitMessages(options: MessageCollectorOptions & { errors?: string[] } = {}) {
    return this.client._awaitMessages({ ...options, channelId: this.id });
  }
  createMessageComponentCollector(options: CollectorOptions = {}) {
    return this.client.createMessageComponentCollector({
      ...options,
      channelId: this.id,
    });
  }
  awaitMessageComponent(options: CollectorOptions = {}) {
    return this.client.awaitMessageComponent({
      ...options,
      channelId: this.id,
    });
  }
}

/** A voice channel of a server (Zrzur voice channels have a chat too) */
export class VoiceChannel extends TextChannel {
  override get type(): ChannelType {
    return ChannelType.GuildVoice;
  }
  get userLimit() {
    return this.raw.voice?.max_users ?? 0;
  }
  /** Zrzur's voice rooms have no bitrate setting */
  get bitrate() {
    return 0;
  }
  get rtcRegion() {
    return null;
  }
  /** Members in the channel now */
  get members() {
    const ids = this.client._voiceStates.get(this.id);
    return this.guild.members.cache.filter((m) => ids?.has(m.id) ?? false);
  }
  get joinable() {
    const me = this.guild.members.me;
    return !!me && this.permissionsFor(me).has("Connect");
  }
  get speakable() {
    const me = this.guild.members.me;
    return !!me && this.permissionsFor(me).has("Speak");
  }
  setUserLimit(userLimit: number, reason?: string) {
    return this.edit({ userLimit, reason });
  }
}

/** A tag of a forum */
export interface ForumTag {
  id: string;
  name: string;
  emoji: { id: string | null; name: string | null } | null;
  moderated: boolean;
}

/** A forum: its posts are threads */
export class ForumChannel extends ServerTextChannelBase {
  override get type(): ChannelType {
    return ChannelType.GuildForum;
  }
  get availableTags(): ForumTag[] {
    return (this.raw.forum?.tags ?? []).map((tag) => ({
      id: tag.id,
      name: tag.name,
      emoji: tag.emoji
        ? /^[0-9A-Z]{26}$/.test(tag.emoji)
          ? { id: tag.emoji, name: null }
          : { id: null, name: tag.emoji }
        : null,
      moderated: false,
    }));
  }
  /** Every post needs a tag */
  get requireTag() {
    return this.raw.forum?.require_tag ?? false;
  }
  setAvailableTags(
    tags: {
      id?: string;
      name: string;
      emoji?: string | { name?: string; id?: string };
    }[],
    reason?: string,
  ) {
    return this.edit({ availableTags: tags, reason });
  }
}

/** A thread or a forum post */
export class ThreadChannel extends ServerTextChannelBase {
  get messages(): ChannelMessageManager {
    return text.messages(this as unknown as TextBasedChannel);
  }
  get lastMessageId(): string | null {
    return text.lastMessageId(this as unknown as TextBasedChannel);
  }
  get lastMessage(): Message | null {
    const id = this.lastMessageId;
    return id ? (this.messages.cache.get(id) ?? null) : null;
  }
  /** Send a message: text, or `{ content, embeds, components, files, reply, poll }` */
  send(options: MessagePayload): Promise<Message> {
    return this.client._send(this.id, options);
  }
  /** Show "is typing…" for a few seconds */
  async sendTyping() {
    await this.client.typing(this.id);
  }
  /**
   * Delete up to 100 messages at once: a count of the newest, or the
   * messages themselves. Zrzur deletes only messages under a week old.
   */
  bulkDelete(
    messages: number | Resolvable[] | Collection<string, Message>,
    filterOld = false,
  ) {
    return text.bulkDelete(
      this as unknown as TextBasedChannel,
      messages,
      filterOld,
    );
  }
  createMessageCollector(options: MessageCollectorOptions = {}) {
    return this.client._messageCollector({ ...options, channelId: this.id });
  }
  awaitMessages(options: MessageCollectorOptions & { errors?: string[] } = {}) {
    return this.client._awaitMessages({ ...options, channelId: this.id });
  }
  createMessageComponentCollector(options: CollectorOptions = {}) {
    return this.client.createMessageComponentCollector({
      ...options,
      channelId: this.id,
    });
  }
  awaitMessageComponent(options: CollectorOptions = {}) {
    return this.client.awaitMessageComponent({
      ...options,
      channelId: this.id,
    });
  }

  override get type(): ChannelType {
    return ChannelType.PublicThread;
  }
  /** The channel the thread is in */
  override get parentId() {
    return this.raw.parent ?? null;
  }
  override get parent() {
    const id = this.parentId;
    return id
      ? ((this.client.channels.cache.get(id) as
          TextChannel | ForumChannel | undefined) ?? null)
      : null;
  }
  get ownerId() {
    return this.raw.thread?.owner ?? null;
  }
  get owner() {
    const id = this.ownerId;
    return id ? (this.guild.members.cache.get(id) ?? null) : null;
  }
  /** The message the thread was started from */
  get starterMessageId() {
    return this.raw.thread?.starter_message ?? null;
  }
  async fetchStarterMessage() {
    const id = this.starterMessageId;
    const parent = this.parent as TextChannel | null;
    return id && parent ? parent.messages.fetch(id) : null;
  }
  get archived() {
    return this.raw.thread?.archived ?? false;
  }
  get locked() {
    return this.raw.thread?.locked ?? false;
  }
  /** Ids of the forum tags of this post */
  get appliedTags() {
    return this.raw.thread?.tags ?? [];
  }
  get messageCount() {
    return this.raw.thread?.message_count ?? 0;
  }
  /** Zrzur threads don't archive on their own; this is always null */
  get autoArchiveDuration() {
    return null;
  }
  /** Zrzur has public threads only */
  get invitable() {
    return true;
  }
  /** Threads use their parent channel's permissions */
  override _overrides() {
    const parent = this.client.channels.cache.get(this.parentId ?? "") as
      ServerTextChannelBase | undefined;
    return parent ? parent._overrides() : this.raw;
  }
  override get permissionsLocked() {
    return true;
  }
  async #editThread(changes: APITypes.DataEditThread, reason?: string) {
    const channel = await this.client.rest.raw<APITextChannel>(
      "patch",
      `/channels/${this.id}/thread`,
      changes,
      reason
        ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
        : undefined,
    );
    this._patch(channel);
    return this;
  }
  override async edit(
    data: Parameters<ServerTextChannelBase["edit"]>[0] & {
      appliedTags?: string[];
      autoArchiveDuration?: number;
    },
  ) {
    const {
      name,
      archived,
      locked,
      appliedTags,
      autoArchiveDuration,
      reason,
      ...channel
    } = data;
    void name;
    void archived;
    void locked;
    void appliedTags;
    void autoArchiveDuration;
    // slowmode, NSFW and the rest go to the channel route, as on other channels
    if (Object.values(channel).some((v) => v !== undefined))
      await super.edit({ ...channel, reason });
    const thread: APITypes.DataEditThread = {};
    if (data.name !== undefined) thread.name = data.name;
    if (data.archived !== undefined) thread.archived = data.archived;
    if (data.locked !== undefined) thread.locked = data.locked;
    if (data.appliedTags !== undefined) thread.tags = data.appliedTags;
    if (data.autoArchiveDuration !== undefined)
      warnUnsupported(
        "autoArchiveDuration",
        "Zrzur threads stay open until archived by hand",
      );
    if (Object.keys(thread).length) await this.#editThread(thread, data.reason);
    return this;
  }
  setArchived(archived = true, reason?: string) {
    return this.edit({ archived, reason });
  }
  setLocked(locked = true, reason?: string) {
    return this.edit({ locked, reason });
  }
  setAppliedTags(tags: string[], reason?: string) {
    return this.edit({ appliedTags: tags, reason });
  }
  setAutoArchiveDuration(duration: number, reason?: string) {
    return this.edit({ autoArchiveDuration: duration, reason });
  }
  /** Zrzur threads have no member list: everyone who can see the parent is in */
  async join() {
    return this;
  }
  async leave() {
    return this;
  }
}

/** A Zrzur category, shown as discord.js's category channel */
export class CategoryChannel extends GuildChannel<
  APITypes.Category & { _id: string; server: string }
> {
  get type(): ChannelType {
    return ChannelType.GuildCategory;
  }
  override get id() {
    return this.raw.id;
  }
  get guildId() {
    return this.raw.server;
  }
  get name() {
    return this.raw.title;
  }
  override get parentId() {
    return null;
  }
  override get parent() {
    return null;
  }
  override get position() {
    return (this.guild.raw.categories ?? []).findIndex((c) => c.id === this.id);
  }
  /** The channels in this category */
  get children() {
    const channels = new Collection<string, GuildBasedChannel>();
    for (const id of this.raw.channels ?? []) {
      const channel = this.client.channels.cache.get(id);
      if (channel) channels.set(id, channel as GuildBasedChannel);
    }
    return Object.assign(channels, {
      cache: channels,
      create: (options: Parameters<Guild["channels"]["create"]>[0]) =>
        this.guild.channels.create({ ...options, parent: this.id }),
    });
  }
  _overrides() {
    return this.raw;
  }
  async _putOverride(
    kind: "default" | "role" | "member",
    id: string,
    pair: Override,
  ) {
    if (kind === "member")
      throw new Error(
        "Zrzur categories have role and default permissions only",
      );
    await this.client.rest.put(
      kind === "default"
        ? `/servers/${this.guildId}/categories/${this.id}/permissions/default`
        : `/servers/${this.guildId}/categories/${this.id}/permissions/${id}`,
      kind === "default"
        ? ({ permissions: { allow: pair.a, deny: pair.d } } as never)
        : ({ permissions: { allow: pair.a, deny: pair.d } } as never),
    );
    const server = await this.client.rest.get(`/servers/${this.guildId}`);
    this.guild._patch(server);
  }
  async edit(data: { name?: string; topic?: string; reason?: string }) {
    await this.client.rest.raw(
      "patch",
      `/servers/${this.guildId}/categories/${this.id}`,
      { title: data.name, description: data.topic },
      data.reason
        ? { headers: { "x-audit-log-reason": encodeURIComponent(data.reason) } }
        : undefined,
    );
    if (data.name) this._patch({ title: data.name });
    return this;
  }
  setName(name: string, reason?: string) {
    return this.edit({ name, reason });
  }
  override async delete(reason?: string) {
    await this.client._deleteCategory(this.guildId, this.id, reason);
    return this;
  }
  override async fetch() {
    const server = await this.client.rest.get(`/servers/${this.guildId}`);
    this.guild._patch(server);
    const fresh = server.categories?.find((c) => c.id === this.id);
    if (fresh) this._patch({ ...fresh, _id: fresh.id, server: this.guildId });
    return this;
  }
}

/** A direct message with one user */
export class DMChannel extends BaseChannel<APIChannel> {
  get messages(): ChannelMessageManager {
    return text.messages(this as unknown as TextBasedChannel);
  }
  get lastMessageId(): string | null {
    return text.lastMessageId(this as unknown as TextBasedChannel);
  }
  get lastMessage(): Message | null {
    const id = this.lastMessageId;
    return id ? (this.messages.cache.get(id) ?? null) : null;
  }
  /** Send a message: text, or `{ content, embeds, components, files, reply, poll }` */
  send(options: MessagePayload): Promise<Message> {
    return this.client._send(this.id, options);
  }
  /** Show "is typing…" for a few seconds */
  async sendTyping() {
    await this.client.typing(this.id);
  }
  /**
   * Delete up to 100 messages at once: a count of the newest, or the
   * messages themselves. Zrzur deletes only messages under a week old.
   */
  bulkDelete(
    messages: number | Resolvable[] | Collection<string, Message>,
    filterOld = false,
  ) {
    return text.bulkDelete(
      this as unknown as TextBasedChannel,
      messages,
      filterOld,
    );
  }
  createMessageCollector(options: MessageCollectorOptions = {}) {
    return this.client._messageCollector({ ...options, channelId: this.id });
  }
  awaitMessages(options: MessageCollectorOptions & { errors?: string[] } = {}) {
    return this.client._awaitMessages({ ...options, channelId: this.id });
  }
  createMessageComponentCollector(options: CollectorOptions = {}) {
    return this.client.createMessageComponentCollector({
      ...options,
      channelId: this.id,
    });
  }
  awaitMessageComponent(options: CollectorOptions = {}) {
    return this.client.awaitMessageComponent({
      ...options,
      channelId: this.id,
    });
  }

  get type(): ChannelType {
    return ChannelType.DM;
  }
  /** The other person (not the bot) */
  get recipientId() {
    const raw = this.raw as APIDirectMessage;
    return (
      raw.recipients.find((id) => id !== this.client.user?.id) ??
      raw.recipients[0]
    );
  }
  get recipient(): User | null {
    return this.client.users.cache.get(this.recipientId) ?? null;
  }
}

/** A group conversation */
export class GroupDMChannel extends BaseChannel<APIChannel> {
  get messages(): ChannelMessageManager {
    return text.messages(this as unknown as TextBasedChannel);
  }
  get lastMessageId(): string | null {
    return text.lastMessageId(this as unknown as TextBasedChannel);
  }
  get lastMessage(): Message | null {
    const id = this.lastMessageId;
    return id ? (this.messages.cache.get(id) ?? null) : null;
  }
  /** Send a message: text, or `{ content, embeds, components, files, reply, poll }` */
  send(options: MessagePayload): Promise<Message> {
    return this.client._send(this.id, options);
  }
  /** Show "is typing…" for a few seconds */
  async sendTyping() {
    await this.client.typing(this.id);
  }
  /**
   * Delete up to 100 messages at once: a count of the newest, or the
   * messages themselves. Zrzur deletes only messages under a week old.
   */
  bulkDelete(
    messages: number | Resolvable[] | Collection<string, Message>,
    filterOld = false,
  ) {
    return text.bulkDelete(
      this as unknown as TextBasedChannel,
      messages,
      filterOld,
    );
  }
  createMessageCollector(options: MessageCollectorOptions = {}) {
    return this.client._messageCollector({ ...options, channelId: this.id });
  }
  awaitMessages(options: MessageCollectorOptions & { errors?: string[] } = {}) {
    return this.client._awaitMessages({ ...options, channelId: this.id });
  }
  createMessageComponentCollector(options: CollectorOptions = {}) {
    return this.client.createMessageComponentCollector({
      ...options,
      channelId: this.id,
    });
  }
  awaitMessageComponent(options: CollectorOptions = {}) {
    return this.client.awaitMessageComponent({
      ...options,
      channelId: this.id,
    });
  }

  get type(): ChannelType {
    return ChannelType.GroupDM;
  }
  get name() {
    return (this.raw as APIGroup).name;
  }
  get ownerId() {
    return (this.raw as APIGroup).owner;
  }
  get recipients() {
    return (this.raw as APIGroup).recipients
      .map((id) => this.client.users.cache.get(id))
      .filter((u) => !!u);
  }
}

/** Threads of a text channel or forum (`channel.threads`) */
export class GuildTextThreadManager {
  constructor(readonly channel: TextChannel | ForumChannel) {}
  get client(): Client {
    return this.channel.client;
  }
  get cache() {
    return this.client.channels.cache.filter(
      (c) => c instanceof ThreadChannel && c.parentId === this.channel.id,
    ) as Collection<string, ThreadChannel>;
  }
  resolve(thread: Resolvable) {
    return this.cache.get(idOf(thread)) ?? null;
  }
  /**
   * Start a thread: `{ name, startMessage }` in a text channel, or
   * `{ name, message: { content, embeds, components }, appliedTags }` in a
   * forum (a forum post needs text)
   */
  async create(options: {
    name: string;
    startMessage?: Resolvable;
    message?: MessageCreateOptions;
    appliedTags?: string[];
    autoArchiveDuration?: number;
    type?: number;
    invitable?: boolean;
    reason?: string;
  }) {
    if (options.autoArchiveDuration !== undefined)
      warnUnsupported(
        "autoArchiveDuration",
        "Zrzur threads stay open until archived by hand",
      );
    if (options.type === 12) throw new Error("Zrzur has no private threads");
    const first = options.message
      ? (await prepareMessage(this.client.rest, options.message)).body
      : {};
    const body: APITypes.DataCreateThread = {
      name: options.name,
      message: options.startMessage ? idOf(options.startMessage) : undefined,
      content: (first.content as string | undefined) || undefined,
      embeds: first.embeds as APITypes.SendableEmbed[] | undefined,
      components: first.components as APITypes.ComponentBlock[] | undefined,
      tags: options.appliedTags ?? [],
    };
    const data = await this.client.rest.raw<APIChannel>(
      "post",
      `/channels/${this.channel.id}/threads`,
      body,
      options.reason
        ? {
            headers: {
              "x-audit-log-reason": encodeURIComponent(options.reason),
            },
          }
        : undefined,
    );
    return this.client.channels._add(data) as ThreadChannel;
  }
  async #list(archived: boolean, before?: string, limit?: number) {
    const list = await this.client.rest.get(
      `/channels/${this.channel.id}/threads`,
      {
        archived,
        before,
        limit,
      } as never,
    );
    return new Collection(
      (list as APIChannel[]).map((data) => {
        const thread = this.client.channels._add(data) as ThreadChannel;
        return [thread.id, thread] as [string, ThreadChannel];
      }),
    );
  }
  async fetchActive() {
    return { threads: await this.#list(false), hasMore: false };
  }
  async fetchArchived(options: { before?: string; limit?: number } = {}) {
    const threads = await this.#list(true, options.before, options.limit);
    return { threads, hasMore: threads.size === (options.limit ?? 100) };
  }
  async fetch(
    id?: string | { archived?: { before?: string; limit?: number } },
  ) {
    if (typeof id === "string")
      return this.client.channels.fetch(id) as Promise<ThreadChannel>;
    if (id?.archived) return this.fetchArchived(id.archived);
    return this.fetchActive();
  }
}

/** Any channel of a server */
export type GuildBasedChannel =
  TextChannel | VoiceChannel | ForumChannel | ThreadChannel | CategoryChannel;
/** Any channel */
export type Channel = GuildBasedChannel | DMChannel | GroupDMChannel;

/** The structure for a channel object from the API */
export function createChannel(
  client: Client,
  data: APIChannel,
): Channel | null {
  switch (data.channel_type) {
    case "TextChannel":
      if (data.thread) return new ThreadChannel(client, data);
      if (data.forum) return new ForumChannel(client, data);
      if (data.voice) return new VoiceChannel(client, data);
      return new TextChannel(client, data);
    case "DirectMessage":
      return new DMChannel(client, data);
    case "Group":
      return new GroupDMChannel(client, data);
    default:
      // saved messages: never a bot's
      return null;
  }
}

export { hidden, Permission, PermissionFlagsBits, Invite };
