/**
 * The client's own managers in the discord.js shape: `client.guilds`, and
 * caches on `client.channels`, `client.users` and `client.emojis`.
 *
 * `client.channels`, `client.users` and `client.emojis` keep every 2.1.0
 * method. Their `fetch` now gives the discord.js structure (`channel.send`,
 * `user.send`) with the API's fields still on it, so code reading
 * `channel.channel_type` or `user._id` reads what it read before.
 */
import type * as APITypes from "../../api/types.js";
import type { Client } from "../client.js";
import { Collection } from "../collection.js";
import { ChannelManager, EmojiManager, UserManager } from "../managers.js";

import { type Resolvable, hybrid, idOf } from "./base.js";
import {
  type APIChannel,
  type Channel,
  DMChannel,
  createChannel,
} from "./channel.js";
import { Guild, GuildEmoji } from "./guild.js";
import { ClientUser, User } from "./user.js";

/** Servers the bot is in (`client.guilds`) */
export class GuildManager {
  readonly cache = new Collection<string, Guild>();
  constructor(readonly client: Client) {}
  resolve(guild: Resolvable) {
    return this.cache.get(idOf(guild)) ?? null;
  }
  resolveId(guild: Resolvable) {
    return idOf(guild);
  }
  /** Add or update a server */
  _add(data: APITypes.Server) {
    const existing = this.cache.get(data._id);
    if (existing) {
      existing._patch(data);
      existing.roles._sync();
      return existing;
    }
    const guild = new Guild(this.client, data);
    this.cache.set(guild.id, guild);
    return guild;
  }
  /** A cached server, or a placeholder holding only the id */
  _get(id: string): Guild {
    return (
      this.cache.get(id) ??
      new Guild(this.client, {
        _id: id,
        owner: "",
        name: "",
        channels: [],
        default_permissions: 0,
        approximate_member_count: 0,
      } as APITypes.Server)
    );
  }
  /** One server (`fetch(id)`), or every server the bot is in (`fetch()`) */
  fetch(id: string, options?: { force?: boolean }): Promise<Guild>;
  fetch(): Promise<Collection<string, Guild>>;
  async fetch(id?: string, options: { force?: boolean } = {}) {
    if (!id) return this.cache.clone();
    const cached = this.cache.get(id);
    if (cached && !options.force) return cached;
    const data = await this.client.rest.get(`/servers/${id}`);
    return this._add(data);
  }
}

/** `client.channels`: the 2.1.0 methods, plus discord.js's cache */
export class ClientChannelManager extends ChannelManager {
  readonly cache = new Collection<string, Channel>();
  constructor(readonly client: Client) {
    super(client.rest);
  }
  resolve(channel: Resolvable) {
    return this.cache.get(idOf(channel)) ?? null;
  }
  resolveId(channel: Resolvable) {
    return idOf(channel);
  }
  /** Add or update a channel */
  _add(data: APIChannel): Channel {
    const existing = this.cache.get(data._id);
    if (existing) return existing._patch(data as never) as Channel;
    const channel = createChannel(this.client, data);
    if (!channel)
      throw new Error(`No structure for a ${data.channel_type} channel`);
    this.cache.set(channel.id, channel);
    return channel;
  }
  /** A cached channel, or a text channel holding only the id */
  _get(id: string): Channel {
    return (
      this.cache.get(id) ??
      (createChannel(this.client, {
        channel_type: "TextChannel",
        _id: id,
        server: "",
        name: "",
      } as APIChannel) as Channel)
    );
  }
  /**
   * The channel (discord.js's structure: `send`, `messages`, …) with the
   * API's fields on it as in 2.1.0
   */
  override async fetch(
    channelId: string,
    _options?: { force?: boolean; cache?: boolean },
  ) {
    const data = await super.fetch(channelId);
    const cached = this._add(data);
    const fresh = createChannel(this.client, data) ?? cached;
    return hybrid(fresh, data) as typeof data & Channel;
  }
}

/** `client.users`: the 2.1.0 methods, plus discord.js's cache */
export class ClientUserManager extends UserManager {
  readonly cache = new Collection<string, User>();
  constructor(readonly client: Client) {
    super(client.rest);
  }
  resolve(user: Resolvable) {
    return this.cache.get(idOf(user)) ?? null;
  }
  resolveId(user: Resolvable) {
    return idOf(user);
  }
  _add(data: APITypes.User): User {
    const existing = this.cache.get(data._id);
    if (existing) return existing._patch(data);
    const user =
      data._id === this.client.user?.id
        ? this.client.user
        : new User(this.client, data);
    this.cache.set(data._id, user);
    return user;
  }
  /** A cached user, or one holding only the id (`partial`) */
  _get(id: string): User {
    return (
      this.cache.get(id) ??
      new User(this.client, {
        _id: id,
        username: "",
        discriminator: "0000",
        relationship: "None",
        online: false,
      } as APITypes.User)
    );
  }
  /** The author of a webhook message */
  _webhookAuthor(
    id: string,
    webhook: { name: string; avatar?: string | null },
  ) {
    return new User(this.client, {
      _id: id,
      username: webhook.name,
      discriminator: "0000",
      relationship: "None",
      online: false,
      bot: { owner: "" },
    } as APITypes.User);
  }
  /** The user (discord.js's structure: `send`, `tag`, …) with the API's fields on it as in 2.1.0 */
  override async fetch(
    userId: string,
    _options?: { force?: boolean; cache?: boolean },
  ) {
    const data = await super.fetch(userId);
    this._add(data);
    return hybrid(new User(this.client, data), data) as typeof data & User;
  }
  /** The direct message with a user, as a channel */
  async createDM(user: Resolvable, _force?: boolean): Promise<DMChannel> {
    const data = await this.openDM(idOf(user));
    return this.client.channels._add(data) as DMChannel;
  }
  /** Send a direct message (`client.users.send(user, options)`) */
  async send(user: Resolvable, options: import("./payload.js").MessagePayload) {
    const dm = await this.createDM(user);
    return dm.send(options);
  }
}

/** `client.emojis`: the 2.1.0 methods, plus discord.js's cache */
export class ClientEmojiManager extends EmojiManager {
  readonly cache = new Collection<string, GuildEmoji>();
  constructor(readonly client: Client) {
    super(client.rest);
  }
  resolve(emoji: Resolvable) {
    return this.cache.get(idOf(emoji)) ?? null;
  }
  _add(data: APITypes.Emoji) {
    const existing = this.cache.get(data._id);
    if (existing) return existing._patch(data);
    const emoji = new GuildEmoji(this.client, data);
    this.cache.set(emoji.id, emoji);
    return emoji;
  }
}

export { ClientUser };
