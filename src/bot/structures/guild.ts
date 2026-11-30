/**
 * Servers (discord.js's guilds), roles, members, bans, emojis and invites.
 *
 * Zrzur orders roles by rank: a smaller rank is a higher role. `position`
 * turns that into discord.js's order (a larger position is higher), and
 * `rawPosition` is Zrzur's rank. Zrzur has no @everyone role; the server's
 * default permissions stand in for it as `guild.roles.everyone` (its id is
 * the server's id, as in discord.js).
 */
import type * as APITypes from "../../api/types.js";
import {
  Permission,
  serverChannelPermission,
  serverPermission,
} from "../../core/permissions.js";
import { type PermissionResolvable, PermissionsBitField } from "../bitfield.js";
import type { Client } from "../client.js";
import { Collection } from "../collection.js";
import { type ColorInput, hexColor } from "../layout-builders.js";

import {
  Base,
  type Resolvable,
  hidden,
  idOf,
  lazy,
  ulidTimestamp,
} from "./base.js";
import type { GuildBasedChannel } from "./channel.js";
import type { MessagePayload } from "./payload.js";
import type { User } from "./user.js";
import { Webhook } from "./webhook.js";

/** Read through a variable so bundlers for browsers leave it alone */
const NODE_FS = "node:fs/promises";

/** A role's rank when it has none: below every ranked role */
const NO_RANK = Number.MAX_SAFE_INTEGER;
const rankOf = (role: { rank?: number | null }) => role.rank ?? NO_RANK;

/** The API's member object */
export type APIMember = APITypes.Member;
export type APIServer = APITypes.Server;
export type APIRole = APITypes.Role;

const reasonHeader = (reason?: string) =>
  reason
    ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
    : undefined;

/** A Zrzur server */
export class Guild extends Base<APIServer> {
  declare private _members?: GuildMemberManager;
  declare private _roles?: GuildRoleManager;
  declare private _channels?: GuildChannelManager;
  declare private _emojis?: GuildEmojiManager;
  declare private _bans?: GuildBanManager;
  declare private _invites?: GuildInviteManager;
  declare private _commands?: GuildApplicationCommandManager;

  constructor(client: Client, data: APIServer) {
    super(client, data);
  }

  get id() {
    return this.raw._id;
  }
  get name() {
    return this.raw.name;
  }
  get description() {
    return this.raw.description ?? null;
  }
  get ownerId() {
    return this.raw.owner;
  }
  /** Id of the icon file, or null */
  get icon() {
    return this.raw.icon?._id ?? null;
  }
  get banner() {
    return this.raw.banner?._id ?? null;
  }
  get nsfw() {
    return this.raw.nsfw ?? false;
  }
  /** Members, as the server last counted them */
  get memberCount() {
    return this.raw.approximate_member_count ?? this.members.cache.size;
  }
  get available() {
    return true;
  }
  get createdTimestamp() {
    return ulidTimestamp(this.id);
  }
  get createdAt() {
    return new Date(this.createdTimestamp);
  }
  /** Where join messages go */
  get systemChannelId() {
    return this.raw.system_messages?.user_joined ?? null;
  }
  get systemChannel() {
    const id = this.systemChannelId;
    return id ? (this.client.channels.cache.get(id) ?? null) : null;
  }
  get rulesChannelId() {
    return this.raw.rules_channel ?? null;
  }
  get rulesChannel() {
    const id = this.rulesChannelId;
    return id ? (this.client.channels.cache.get(id) ?? null) : null;
  }
  /** Zrzur's language of the interface is per user; servers have none */
  get preferredLocale() {
    return "en-US";
  }
  iconURL(_options?: { size?: number; extension?: string }) {
    return this.raw.icon
      ? `${this.client.cdnUrl}/icons/${this.raw.icon._id}`
      : null;
  }
  bannerURL(_options?: { size?: number; extension?: string }) {
    return this.raw.banner
      ? `${this.client.cdnUrl}/banners/${this.raw.banner._id}`
      : null;
  }

  get members() {
    return lazy(this, "_members", () => new GuildMemberManager(this));
  }
  get roles() {
    return lazy(this, "_roles", () => new GuildRoleManager(this));
  }
  get channels() {
    return lazy(this, "_channels", () => new GuildChannelManager(this));
  }
  get emojis() {
    return lazy(this, "_emojis", () => new GuildEmojiManager(this));
  }
  get bans() {
    return lazy(this, "_bans", () => new GuildBanManager(this));
  }
  get invites() {
    return lazy(this, "_invites", () => new GuildInviteManager(this));
  }
  get commands() {
    return lazy(
      this,
      "_commands",
      () => new GuildApplicationCommandManager(this),
    );
  }

  fetchOwner() {
    return this.members.fetch(this.ownerId);
  }
  async fetch() {
    const data = await this.client.rest.get(`/servers/${this.id}`);
    this._patch(data);
    return this;
  }
  /** Leave the server */
  async leave() {
    await this.client.rest.delete(`/servers/${this.id}`);
    return this;
  }
  async edit(data: {
    name?: string;
    description?: string | null;
    systemChannel?: Resolvable | null;
    rulesChannel?: Resolvable | null;
    reason?: string;
  }) {
    const body: Record<string, unknown> = {};
    const remove: string[] = [];
    if (data.name !== undefined) body.name = data.name;
    if (data.description === null) remove.push("Description");
    else if (data.description !== undefined)
      body.description = data.description;
    if (data.systemChannel !== undefined) {
      const id =
        data.systemChannel === null ? undefined : idOf(data.systemChannel);
      body.system_messages = {
        ...(this.raw.system_messages ?? {}),
        user_joined: id,
      };
    }
    if (data.rulesChannel === null) remove.push("RulesChannel");
    else if (data.rulesChannel !== undefined)
      body.rules_channel = idOf(data.rulesChannel);
    if (remove.length) body.remove = remove;
    const server = await this.client.rest.raw<APIServer>(
      "patch",
      `/servers/${this.id}`,
      body,
      reasonHeader(data.reason),
    );
    this._patch(server);
    return this;
  }
  setName(name: string, reason?: string) {
    return this.edit({ name, reason });
  }
  setSystemChannel(channel: Resolvable | null, reason?: string) {
    return this.edit({ systemChannel: channel, reason });
  }
  /** The audit log (needs View Audit Log) */
  fetchAuditLogs(
    options: {
      limit?: number;
      before?: string;
      user?: Resolvable;
      type?: string;
    } = {},
  ) {
    return this.client.rest.raw("get", `/servers/${this.id}/audit_logs`, {
      limit: options.limit,
      before: options.before,
      user: options.user ? idOf(options.user) : undefined,
      type: options.type,
    });
  }
  async fetchWebhooks() {
    const hooks = await this.client.rest.get(`/servers/${this.id}/webhooks`);
    return new Collection(
      hooks.map((h) => [h.id, new Webhook(this.client, h)]),
    );
  }
  /** Zrzur's categories of channels */
  get categories() {
    return this.raw.categories ?? [];
  }
  toString() {
    return this.name;
  }
}

/** A role of a server */
export class Role extends Base<APIRole> {
  declare readonly guild: Guild;
  declare private _id: string;

  constructor(client: Client, data: APIRole, guild: Guild, id?: string) {
    super(client, data);
    hidden(this, "guild", guild);
    hidden(this, "_id", id ?? data._id);
  }
  get id(): string {
    return this._id;
  }
  get name() {
    return this.raw.name;
  }
  /** The colour as a number (0 when none, or when it is not a plain colour) */
  get color() {
    const colour = this.raw.colour;
    return colour && /^#[0-9a-f]{6}$/i.test(colour)
      ? parseInt(colour.slice(1), 16)
      : 0;
  }
  get hexColor() {
    return `#${this.color.toString(16).padStart(6, "0")}`;
  }
  /** Zrzur's colour as written (it may be a gradient) */
  get colour() {
    return this.raw.colour ?? null;
  }
  get hoist() {
    return this.raw.hoist ?? false;
  }
  /** Zrzur's rank (smaller is higher) */
  get rawPosition() {
    return this.raw.rank ?? 0;
  }
  /** Higher roles have larger positions; @everyone is 0 */
  get position() {
    if (this.id === this.guild.id) return 0;
    const all = [...this.guild.roles.cache.values()].filter(
      (r) => r.id !== this.guild.id,
    );
    return all.filter((r) => rankOf(r.raw) > rankOf(this.raw)).length + 1;
  }
  /** What the role allows server-wide */
  get permissions() {
    return new PermissionsBitField(
      BigInt(this.raw.permissions?.a ?? 0),
    ).freeze();
  }
  /** What the role denies server-wide (Zrzur roles can deny too) */
  get deniedPermissions() {
    return new PermissionsBitField(
      BigInt(this.raw.permissions?.d ?? 0),
    ).freeze();
  }
  get managed() {
    return false;
  }
  get mentionable() {
    return true;
  }
  get icon() {
    return this.raw.icon?._id ?? null;
  }
  iconURL() {
    return this.raw.icon
      ? `${this.client.cdnUrl}/role_icons/${this.raw.icon._id}`
      : null;
  }
  get createdTimestamp() {
    return ulidTimestamp(this.id);
  }
  get createdAt() {
    return new Date(this.createdTimestamp);
  }
  /** Members with this role (those in the cache) */
  get members() {
    if (this.id === this.guild.id) return this.guild.members.cache.clone();
    return this.guild.members.cache.filter(
      (m) => m.raw.roles?.includes(this.id) ?? false,
    );
  }
  /** Whether the bot can change this role (a higher role and Manage Roles) */
  get editable(): boolean {
    const me = this.guild.members.me;
    if (!me || this.id === this.guild.id) return false;
    if (me.id === this.guild.ownerId) return true;
    return (
      me.permissions.has("ManageRoles") &&
      me.roles.highest.comparePositionTo(this) > 0
    );
  }
  /** Positive when this role is higher than `role` */
  comparePositionTo(role: Resolvable): number {
    const other: Role | null = this.guild.roles.resolve(role);
    if (!other) throw new TypeError("Unknown role");
    return this.position - other.position;
  }
  /**
   * Change the role. `permissions` sets what it allows server-wide (and
   * clears what it denies); `position` moves it among the others.
   */
  async edit(data: {
    name?: string;
    color?: ColorInput | null;
    colors?: { primaryColor: ColorInput } | null;
    hoist?: boolean;
    permissions?: PermissionResolvable;
    position?: number;
    icon?: string | null;
    reason?: string;
  }) {
    if (this.id === this.guild.id) {
      if (data.permissions !== undefined)
        await this.guild.roles.everyone.setPermissions(data.permissions);
      return this;
    }
    const body: Record<string, unknown> = {};
    const remove: string[] = [];
    if (data.name !== undefined) body.name = data.name;
    const color =
      data.colors !== undefined
        ? (data.colors?.primaryColor ?? null)
        : data.color;
    if (color === null) remove.push("Colour");
    else if (color !== undefined) body.colour = hexColor(color);
    if (data.hoist !== undefined) body.hoist = data.hoist;
    if (data.icon === null) remove.push("Icon");
    if (remove.length) body.remove = remove;
    if (Object.keys(body).length) {
      const role = await this.client.rest.raw<APIRole>(
        "patch",
        `/servers/${this.guild.id}/roles/${this.id}`,
        body,
        reasonHeader(data.reason),
      );
      this._patch(role);
    }
    if (data.permissions !== undefined)
      await this.setPermissions(data.permissions);
    if (data.position !== undefined) await this.setPosition(data.position);
    return this;
  }
  setName(name: string, reason?: string) {
    return this.edit({ name, reason });
  }
  setColor(color: ColorInput | null, reason?: string) {
    return this.edit({ color, reason });
  }
  setHoist(hoist = true, reason?: string) {
    return this.edit({ hoist, reason });
  }
  /** Set what the role allows server-wide; `deny` is Zrzur's own extra */
  async setPermissions(
    permissions: PermissionResolvable,
    deny: PermissionResolvable = 0n,
  ) {
    const allow = PermissionsBitField.resolve(permissions);
    const denied = PermissionsBitField.resolve(deny);
    if (this.id === this.guild.id) {
      await this.client.rest.put(
        `/servers/${this.guild.id}/permissions/default`,
        {
          permissions: Number(allow),
        },
      );
      this.guild._patch({ default_permissions: Number(allow) });
      return this;
    }
    await this.client.rest.put(
      `/servers/${this.guild.id}/permissions/${this.id}`,
      {
        permissions: { allow: Number(allow), deny: Number(denied) },
      },
    );
    this._patch({ permissions: { a: Number(allow), d: Number(denied) } });
    return this;
  }
  /** Move the role: a larger position is higher, as in discord.js */
  async setPosition(position: number) {
    const others = [...this.guild.roles.cache.values()]
      .filter((r) => r.id !== this.guild.id && r.id !== this.id)
      .sort((a, b) => rankOf(a.raw) - rankOf(b.raw)); // highest first
    const fromTop = Math.max(
      0,
      Math.min(others.length, others.length + 1 - position),
    );
    const ranks = others.map((r) => r.id);
    ranks.splice(fromTop, 0, this.id);
    await this.client.rest.patch(`/servers/${this.guild.id}/roles/ranks`, {
      ranks,
    });
    ranks.forEach((id, rank) =>
      this.guild.roles.cache.get(id)?._patch({ rank }),
    );
    return this;
  }
  async delete(reason?: string) {
    if (this.id === this.guild.id)
      throw new Error("The @everyone role can't be deleted");
    await this.client.rest.raw(
      "delete",
      `/servers/${this.guild.id}/roles/${this.id}`,
      undefined,
      reasonHeader(reason),
    );
    this.guild.roles.cache.delete(this.id);
    return this;
  }
  /** `<%id>` (Zrzur's role mention); `@everyone` for the default */
  toString() {
    return this.id === this.guild.id ? "@everyone" : `<%${this.id}>`;
  }
}

/** A member's roles (an array of ids, as in 2.1.0, with discord.js's manager on it) */
export class GuildMemberRoleManager {
  constructor(readonly member: GuildMember) {}
  get guild() {
    return this.member.guild;
  }
  /** The member's roles, @everyone included */
  get cache() {
    const ids = new Set(this.member.raw.roles ?? []);
    const roles = new Collection<string, Role>();
    for (const role of this.guild.roles.cache.values())
      if (ids.has(role.id) || role.id === this.guild.id)
        roles.set(role.id, role);
    return roles;
  }
  /** The highest role */
  get highest(): Role {
    return this.cache.reduce(
      (top: Role, role: Role): Role =>
        role.comparePositionTo(top) > 0 ? role : top,
      this.guild.roles.everyone,
    );
  }
  get hoist(): Role | null {
    return this.cache
      .filter((r) => r.hoist)
      .reduce<Role | null>(
        (top: Role | null, role: Role): Role | null =>
          !top || role.comparePositionTo(top) > 0 ? role : top,
        null,
      );
  }
  get color(): Role | null {
    return this.cache
      .filter((r) => r.color !== 0)
      .reduce<Role | null>(
        (top: Role | null, role: Role): Role | null =>
          !top || role.comparePositionTo(top) > 0 ? role : top,
        null,
      );
  }
  async add(roles: Resolvable | Resolvable[], reason?: string) {
    const ids = (Array.isArray(roles) ? roles : [roles]).map(idOf);
    const next = new Set(this.member.raw.roles ?? []);
    ids.forEach((id) => next.add(id));
    return this.set([...next], reason);
  }
  async remove(roles: Resolvable | Resolvable[], reason?: string) {
    const ids = new Set((Array.isArray(roles) ? roles : [roles]).map(idOf));
    return this.set(
      (this.member.raw.roles ?? []).filter((id) => !ids.has(id)),
      reason,
    );
  }
  async set(roles: Resolvable[], reason?: string) {
    return this.member.edit({ roles, reason });
  }
}

/**
 * The 2.1.0 `member.roles` array of role ids, which also answers
 * discord.js's `member.roles.cache`, `.add()`, `.remove()` and `.highest`
 */
export class RoleIdList extends Array<string> {
  declare private _manager: GuildMemberRoleManager;
  static from2(ids: string[], manager: GuildMemberRoleManager) {
    const list = new RoleIdList();
    list.push(...ids);
    hidden(list, "_manager", manager);
    return list;
  }
  // Array methods like map() build plain arrays
  static get [Symbol.species]() {
    return Array;
  }
  get cache() {
    return this._manager.cache;
  }
  get highest() {
    return this._manager.highest;
  }
  get hoist() {
    return this._manager.hoist;
  }
  get color() {
    return this._manager.color;
  }
  add(roles: Resolvable | Resolvable[], reason?: string) {
    return this._manager.add(roles, reason);
  }
  remove(roles: Resolvable | Resolvable[], reason?: string) {
    return this._manager.remove(roles, reason);
  }
  set(roles: Resolvable[], reason?: string) {
    return this._manager.set(roles, reason);
  }
}

/** A member's voice state */
export class VoiceState {
  constructor(
    readonly guild: Guild,
    readonly id: string,
    readonly channelId: string | null,
    private readonly state?: {
      is_receiving?: boolean;
      is_publishing?: boolean;
      screensharing?: boolean;
      camera?: boolean;
    },
  ) {}
  get member() {
    return this.guild.members.cache.get(this.id) ?? null;
  }
  get channel() {
    return this.channelId
      ? (this.guild.client.channels.cache.get(this.channelId) ?? null)
      : null;
  }
  /** Not speaking (by choice or by a server mute) */
  get mute() {
    return this.state ? !this.state.is_publishing : null;
  }
  get deaf() {
    return this.state ? !this.state.is_receiving : null;
  }
  get serverMute() {
    return this.member ? this.member.raw.can_publish === false : null;
  }
  get serverDeaf() {
    return this.member ? this.member.raw.can_receive === false : null;
  }
  get streaming() {
    return this.state?.screensharing ?? false;
  }
  get selfVideo() {
    return this.state?.camera ?? false;
  }
  setMute(mute = true, reason?: string) {
    return this.guild.members.edit(this.id, { mute, reason });
  }
  setDeaf(deaf = true, reason?: string) {
    return this.guild.members.edit(this.id, { deaf, reason });
  }
  /** Move the member to another voice channel */
  setChannel(channel: Resolvable, reason?: string) {
    return this.guild.members.edit(this.id, { channel, reason });
  }
  /** Zrzur can't disconnect someone from voice; move them instead */
  disconnect(): never {
    throw new Error(
      "Zrzur bots can't disconnect members from voice; move them with setChannel()",
    );
  }
}

/** A member of a server */
export class GuildMember extends Base<APIMember> {
  declare readonly guild: Guild;

  constructor(client: Client, data: APIMember, guild: Guild) {
    super(client, data);
    hidden(this, "guild", guild);
  }
  get id() {
    return this.raw._id.user;
  }
  get user(): User {
    return this.client.users._get(this.id);
  }
  get nickname() {
    return this.raw.nickname ?? null;
  }
  /** Nickname, else display name, else username */
  get displayName() {
    return this.raw.nickname ?? this.user.displayName;
  }
  get joinedTimestamp() {
    return Date.parse(this.raw.joined_at);
  }
  get joinedAt() {
    return new Date(this.joinedTimestamp);
  }
  /** Id of the member's server avatar file, or null */
  get avatar() {
    return this.raw.avatar?._id ?? null;
  }
  get communicationDisabledUntilTimestamp() {
    const until = this.raw.timeout ? Date.parse(this.raw.timeout) : NaN;
    return Number.isNaN(until) ? null : until;
  }
  get communicationDisabledUntil() {
    const until = this.communicationDisabledUntilTimestamp;
    return until === null ? null : new Date(until);
  }
  isCommunicationDisabled() {
    const until = this.communicationDisabledUntilTimestamp;
    return until !== null && until > Date.now();
  }
  /** Zrzur only: pronouns on this server */
  get pronouns() {
    return this.raw.pronouns ?? null;
  }
  get pending() {
    return false;
  }
  get roles(): GuildMemberRoleManager & RoleIdList {
    return RoleIdList.from2(
      this.raw.roles ?? [],
      new GuildMemberRoleManager(this),
    ) as never;
  }
  get presence() {
    return this.user.presence;
  }
  get voice() {
    for (const [channelId, users] of this.guild.client._voiceStates)
      if (users.has(this.id) && this.guild.channels.cache.has(channelId))
        return new VoiceState(
          this.guild,
          this.id,
          channelId,
          users.get(this.id),
        );
    return new VoiceState(this.guild, this.id, null);
  }
  /** What the member may do server-wide (Administrator counts as everything) */
  get permissions() {
    const server = this.guild.raw;
    const held = new Set(this.raw.roles ?? []);
    const roles = Object.entries(server.roles ?? {})
      .filter(([id]) => held.has(id))
      .map(([, role]) => role)
      .sort((a, b) => rankOf(b) - rankOf(a))
      .map((role) => role.permissions ?? { a: 0, d: 0 });
    return new PermissionsBitField(
      serverPermission({
        isOwner: server.owner === this.id,
        // a bot never masquerades through the server default
        serverDefault: this.user.bot
          ? BigInt(server.default_permissions) & ~Permission.Masquerade
          : server.default_permissions,
        serverRoles: roles,
        timedOut: this.isCommunicationDisabled(),
        canPublish: this.raw.can_publish,
        canReceive: this.raw.can_receive,
      }),
    ).freeze();
  }
  /** What the member may do in a channel */
  permissionsIn(channel: Resolvable) {
    const target = this.guild.channels.resolve(channel);
    if (!target) throw new TypeError("Unknown channel");
    return target.permissionsFor(this);
  }
  /** Zrzur's ranking: the rank of the member's highest role */
  get rank() {
    if (this.id === this.guild.ownerId) return -Infinity;
    const roles = this.guild.raw.roles ?? {};
    return Math.min(
      NO_RANK,
      ...(this.raw.roles ?? []).map((id) => rankOf(roles[id] ?? {})),
    );
  }
  /** Whether the bot outranks this member */
  get manageable() {
    const me = this.guild.members.me;
    if (!me || this.id === this.guild.ownerId || this.id === me.id)
      return false;
    if (me.id === this.guild.ownerId) return true;
    return me.rank < this.rank;
  }
  get kickable() {
    return (
      this.manageable && !!this.guild.members.me?.permissions.has("KickMembers")
    );
  }
  get bannable() {
    return (
      this.manageable && !!this.guild.members.me?.permissions.has("BanMembers")
    );
  }
  get moderatable() {
    return (
      this.manageable &&
      !this.permissions.has("Administrator") &&
      !!this.guild.members.me?.permissions.has("ModerateMembers")
    );
  }
  displayAvatarURL(options?: { size?: number; extension?: string }) {
    return this.avatarURL(options) ?? this.user.displayAvatarURL(options);
  }
  avatarURL(_options?: { size?: number; extension?: string }) {
    return this.raw.avatar
      ? `${this.client.cdnUrl}/avatars/${this.raw.avatar._id}`
      : null;
  }
  edit(data: GuildMemberEditOptions) {
    return this.guild.members.edit(this.id, data);
  }
  setNickname(nick: string | null, reason?: string) {
    return this.edit({ nick, reason });
  }
  /** Time out for `ms` milliseconds (up to 28 days); null ends it */
  timeout(ms: number | null, reason?: string) {
    return this.edit({
      communicationDisabledUntil: ms === null ? null : Date.now() + ms,
      reason,
    });
  }
  disableCommunicationUntil(until: Date | number | null, reason?: string) {
    return this.edit({ communicationDisabledUntil: until, reason });
  }
  kick(reason?: string) {
    return this.guild.members.kick(this.id, reason);
  }
  ban(options?: { reason?: string; deleteMessageSeconds?: number }) {
    return this.guild.members.ban(this.id, options);
  }
  createDM() {
    return this.user.createDM();
  }
  send(options: MessagePayload) {
    return this.user.send(options);
  }
  fetch() {
    return this.guild.members.fetch({ user: this.id, force: true });
  }
  toString() {
    return `<@${this.id}>`;
  }
}

export interface GuildMemberEditOptions {
  nick?: string | null;
  roles?: Resolvable[];
  /** Server mute */
  mute?: boolean;
  /** Server deafen */
  deaf?: boolean;
  /** Move to this voice channel */
  channel?: Resolvable | null;
  communicationDisabledUntil?: Date | number | null;
  reason?: string;
}

/** A ban */
export class GuildBan {
  constructor(
    readonly guild: Guild,
    readonly user: User,
    readonly reason: string | null,
  ) {}
  fetch() {
    return this.guild.bans.fetch(this.user.id);
  }
}

/** A custom emoji of a server */
export class GuildEmoji extends Base<APITypes.Emoji> {
  get id() {
    return this.raw._id;
  }
  get name() {
    return this.raw.name;
  }
  get animated() {
    return this.raw.animated ?? false;
  }
  get guild() {
    const parent = this.raw.parent;
    return parent.type === "Server"
      ? (this.client.guilds.cache.get(parent.id) ?? null)
      : null;
  }
  get guildId() {
    return this.raw.parent.type === "Server" ? this.raw.parent.id : null;
  }
  get author() {
    return this.client.users.cache.get(this.raw.creator_id) ?? null;
  }
  get createdAt() {
    return new Date(ulidTimestamp(this.id));
  }
  get url() {
    return `${this.client.cdnUrl}/emojis/${this.id}`;
  }
  imageURL() {
    return this.url;
  }
  /** Zrzur emojis can't be renamed; delete and add again */
  async delete(reason?: string) {
    await this.client.rest.raw(
      "delete",
      `/custom/emoji/${this.id}`,
      undefined,
      reason
        ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
        : undefined,
    );
    return this;
  }
  /** `:id:`, how Zrzur writes a custom emoji */
  toString() {
    return `:${this.id}:`;
  }
}

/** An invite */
export class Invite {
  constructor(
    readonly client: Client,
    readonly data: {
      _id?: string;
      code?: string;
      channel?: string;
      server?: string;
      creator?: string;
    },
  ) {}
  get code() {
    return this.data._id ?? this.data.code ?? "";
  }
  get channelId() {
    return this.data.channel ?? null;
  }
  get guild() {
    return this.data.server
      ? (this.client.guilds.cache.get(this.data.server) ?? null)
      : null;
  }
  get inviterId() {
    return this.data.creator ?? null;
  }
  get url() {
    return `https://zrzur.com/invite/${this.code}`;
  }
  async delete() {
    await this.client.rest.delete(`/invites/${this.code}`);
    return this;
  }
  toString() {
    return this.url;
  }
  toJSON() {
    return this.data;
  }
}

/** Members of one server */
export class GuildMemberManager {
  readonly cache = new Collection<string, GuildMember>();
  constructor(readonly guild: Guild) {}
  get client() {
    return this.guild.client;
  }
  /** The bot's own membership */
  get me(): GuildMember | null {
    const id = this.client.user?.id;
    return id ? (this.cache.get(id) ?? null) : null;
  }
  async fetchMe() {
    return this.fetch(this.client.user!.id);
  }
  resolve(member: Resolvable | GuildMember | User) {
    return this.cache.get(idOf(member)) ?? null;
  }
  resolveId(member: Resolvable) {
    return idOf(member);
  }
  /** Add or update a member from the API */
  _add(data: APIMember) {
    const existing = this.cache.get(data._id.user);
    if (existing) return existing._patch(data);
    const member = new GuildMember(this.client, data, this.guild);
    this.cache.set(member.id, member);
    return member;
  }
  /**
   * One member (`fetch(id)` or `fetch({ user })`), or every member
   * (`fetch()`, which needs the GuildMembers intent)
   */
  fetch(): Promise<Collection<string, GuildMember>>;
  fetch(
    options:
      Resolvable | { user: Resolvable; force?: boolean; cache?: boolean },
  ): Promise<GuildMember>;
  fetch(
    options:
      | { user: Resolvable[]; force?: boolean }
      | { query?: string; limit?: number },
  ): Promise<Collection<string, GuildMember>>;
  async fetch(
    options?:
      | Resolvable
      | {
          user?: Resolvable | Resolvable[];
          force?: boolean;
          cache?: boolean;
          query?: string;
          limit?: number;
        },
  ): Promise<GuildMember | Collection<string, GuildMember>> {
    const single =
      typeof options === "string" || (options && "id" in options)
        ? idOf(options as Resolvable)
        : options &&
            "user" in options &&
            options.user &&
            !Array.isArray(options.user)
          ? idOf(options.user)
          : undefined;
    if (single) {
      const force =
        typeof options === "object" && "force" in options && options.force;
      const cached = this.cache.get(single);
      if (cached && !force) return cached;
      const member = await this.client.members.fetch(this.guild.id, single);
      return this._add(member);
    }
    const query =
      typeof options === "object" && options && "query" in options
        ? options.query
        : undefined;
    const wanted =
      typeof options === "object" &&
      options &&
      "user" in options &&
      Array.isArray(options.user)
        ? new Set(options.user.map(idOf))
        : undefined;
    // every page (large servers answer in pages)
    const members: APIMember[] = [];
    let after: string | undefined;
    for (;;) {
      const page = (await this.client.members.fetchAll(this.guild.id, {
        after,
      })) as {
        members: APIMember[];
        users: APITypes.User[];
        next?: string | null;
      };
      for (const user of page.users) this.client.users._add(user);
      members.push(...page.members);
      if (!page.next || page.next === after || !page.members.length) break;
      after = page.next;
    }
    const result = new Collection<string, GuildMember>();
    for (const data of members) {
      const member = this._add(data);
      if (wanted && !wanted.has(member.id)) continue;
      if (
        query &&
        !member.displayName.toLowerCase().startsWith(query.toLowerCase()) &&
        !member.user.username.toLowerCase().startsWith(query.toLowerCase())
      )
        continue;
      result.set(member.id, member);
    }
    const limit =
      typeof options === "object" && options && "limit" in options
        ? options.limit
        : undefined;
    return limit ? new Collection([...result].slice(0, limit)) : result;
  }
  /** Members whose name starts with `query` */
  search(options: { query: string; limit?: number }) {
    return this.fetch({ query: options.query, limit: options.limit ?? 1 });
  }
  async edit(member: Resolvable, data: GuildMemberEditOptions) {
    const userId = idOf(member);
    const body: APITypes.DataMemberEdit = {};
    const remove: APITypes.FieldsMember[] = [];
    if (data.nick === null || data.nick === "") remove.push("Nickname");
    else if (data.nick !== undefined) body.nickname = data.nick;
    if (data.roles)
      body.roles = data.roles.map(idOf).filter((id) => id !== this.guild.id);
    if (data.mute !== undefined) body.can_publish = !data.mute;
    if (data.deaf !== undefined) body.can_receive = !data.deaf;
    if (data.channel === null)
      throw new Error(
        "Zrzur bots can't disconnect members from voice; move them instead",
      );
    if (data.channel) body.voice_channel = idOf(data.channel);
    if (data.communicationDisabledUntil === null) remove.push("Timeout");
    else if (data.communicationDisabledUntil !== undefined)
      body.timeout = new Date(data.communicationDisabledUntil).toISOString();
    if (remove.length) body.remove = remove;
    const updated = await this.client.rest.raw<APIMember>(
      "patch",
      `/servers/${this.guild.id}/members/${userId}`,
      body,
      reasonHeader(data.reason),
    );
    return this._add(updated);
  }
  async kick(member: Resolvable, reason?: string) {
    const userId = idOf(member);
    await this.client.rest.raw(
      "delete",
      `/servers/${this.guild.id}/members/${userId}`,
      undefined,
      reasonHeader(reason),
    );
    const gone = this.cache.get(userId);
    this.cache.delete(userId);
    return gone ?? this.client.users._get(userId);
  }
  async ban(
    member: Resolvable,
    options: { reason?: string; deleteMessageSeconds?: number } = {},
  ) {
    return this.guild.bans.create(member, options);
  }
  async unban(user: Resolvable, reason?: string) {
    return this.guild.bans.remove(user, reason);
  }
}

/** Roles of one server */
export class GuildRoleManager {
  readonly cache = new Collection<string, Role>();
  constructor(readonly guild: Guild) {
    this._sync();
  }
  get client() {
    return this.guild.client;
  }
  /** Rebuild from the server object (after a gateway update) */
  _sync() {
    const roles = this.guild.raw.roles ?? {};
    for (const id of [...this.cache.keys()])
      if (id !== this.guild.id && !(id in roles)) this.cache.delete(id);
    const everyone = this.cache.get(this.guild.id);
    const everyoneData = {
      _id: this.guild.id,
      name: "@everyone",
      permissions: { a: this.guild.raw.default_permissions, d: 0 },
    } as APIRole;
    if (everyone) everyone._patch(everyoneData);
    else
      this.cache.set(
        this.guild.id,
        new Role(this.client, everyoneData, this.guild, this.guild.id),
      );
    for (const [id, data] of Object.entries(roles)) {
      const role = this.cache.get(id);
      // replace, so a field the server cleared (a colour, an icon) goes
      if (role) role._replace({ ...data, _id: id });
      else
        this.cache.set(
          id,
          new Role(this.client, { ...data, _id: id }, this.guild, id),
        );
    }
  }
  /** The server's default permissions, as discord.js's @everyone role */
  get everyone(): Role {
    return this.cache.get(this.guild.id)!;
  }
  get highest() {
    return this.cache.reduce(
      (top, role) => (role.comparePositionTo(top) > 0 ? role : top),
      this.everyone,
    );
  }
  get botRoleFor() {
    return () => null;
  }
  resolve(role: Resolvable): Role | null {
    return this.cache.get(idOf(role)) ?? null;
  }
  resolveId(role: Resolvable) {
    return idOf(role);
  }
  async fetch(id?: string, _options?: { force?: boolean }) {
    const server = await this.client.rest.get(`/servers/${this.guild.id}`);
    this.guild._patch(server);
    this._sync();
    if (id) return this.cache.get(id) ?? null;
    return this.cache;
  }
  /** Create a role; `permissions`, `color` and `hoist` are set right after */
  async create(
    options: {
      name?: string;
      color?: ColorInput;
      colors?: { primaryColor: ColorInput };
      hoist?: boolean;
      permissions?: PermissionResolvable;
      position?: number;
      reason?: string;
    } = {},
  ) {
    const created = await this.client.rest.raw<{ id: string; role: APIRole }>(
      "post",
      `/servers/${this.guild.id}/roles`,
      { name: options.name ?? "new role" },
      reasonHeader(options.reason),
    );
    const id = created.id;
    const role =
      this.cache.get(id) ??
      new Role(this.client, { ...created.role, _id: id }, this.guild, id);
    this.cache.set(id, role);
    this.guild._patch({
      roles: { ...(this.guild.raw.roles ?? {}), [id]: role.raw },
    });
    await role.edit({
      color: options.colors?.primaryColor ?? options.color,
      hoist: options.hoist,
      permissions: options.permissions,
      position: options.position,
    });
    return role;
  }
  async edit(role: Resolvable, data: Parameters<Role["edit"]>[0]) {
    const target = this.resolve(role);
    if (!target) throw new TypeError("Unknown role");
    return target.edit(data);
  }
  async delete(role: Resolvable, reason?: string) {
    const target = this.resolve(role);
    if (!target) throw new TypeError("Unknown role");
    await target.delete(reason);
  }
  /** Set the order of several roles at once: `[{ role, position }]` */
  async setPositions(positions: { role: Resolvable; position: number }[]) {
    for (const { role, position } of positions)
      await this.resolve(role)?.setPosition(position);
    return this.guild;
  }
  /** Positive when `a` is higher than `b` */
  comparePositions(a: Resolvable, b: Resolvable) {
    return this.resolve(a)!.comparePositionTo(b);
  }
}

/** Channels of one server */
export class GuildChannelManager {
  constructor(readonly guild: Guild) {}
  get client() {
    return this.guild.client;
  }
  /** The server's channels and its categories */
  get cache() {
    const channels = new Collection<string, GuildBasedChannel>();
    for (const category of this.client._categoriesOf(this.guild))
      channels.set(category.id, category);
    for (const id of this.guild.raw.channels ?? []) {
      const channel = this.client.channels.cache.get(id);
      if (channel) channels.set(id, channel as GuildBasedChannel);
    }
    for (const channel of this.client.channels.cache.values())
      if (
        (channel as { guildId?: string }).guildId === this.guild.id &&
        !channels.has(channel.id)
      )
        channels.set(channel.id, channel as GuildBasedChannel);
    return channels;
  }
  resolve(channel: Resolvable) {
    return this.cache.get(idOf(channel)) ?? null;
  }
  resolveId(channel: Resolvable) {
    return idOf(channel);
  }
  async fetch(id?: string, options: { force?: boolean } = {}) {
    if (id) {
      const cached = this.cache.get(id);
      if (cached && !options.force) return cached;
      return this.client.channels.fetch(id, {
        force: true,
      }) as Promise<GuildBasedChannel>;
    }
    const server = await this.client.rest.get(`/servers/${this.guild.id}`);
    this.guild._patch(server);
    await Promise.all(
      (server.channels ?? [])
        .filter((cid) => !this.client.channels.cache.has(cid))
        .map((cid) => this.client.channels.fetch(cid).catch(() => null)),
    );
    return this.cache;
  }
  /**
   * Create a channel: `{ name, type: ChannelType.GuildText | GuildVoice |
   * GuildForum, topic, nsfw, parent }`. A category (`ChannelType.GuildCategory`)
   * becomes a Zrzur category.
   */
  async create(options: {
    name: string;
    type?: number;
    topic?: string;
    nsfw?: boolean;
    parent?: Resolvable | null;
    rateLimitPerUser?: number;
    permissionOverwrites?: {
      id: Resolvable;
      allow?: PermissionResolvable;
      deny?: PermissionResolvable;
    }[];
    reason?: string;
  }) {
    if (options.type === 4) {
      const id = await this.client.servers.ensureCategory(
        this.guild.id,
        options.name,
      );
      const server = await this.client.rest.get(`/servers/${this.guild.id}`);
      this.guild._patch(server);
      return this.cache.get(id)!;
    }
    const kind =
      options.type === 2 ? "Voice" : options.type === 15 ? "Forum" : "Text";
    if (options.type !== undefined && ![0, 2, 15].includes(options.type))
      throw new RangeError(
        "Zrzur servers have text (0), voice (2) and forum (15) channels and categories (4)",
      );
    const created = await this.client.channels.create(this.guild.id, {
      name: options.name,
      type: kind,
      description: options.topic,
      nsfw: options.nsfw,
      category: options.parent ? idOf(options.parent) : undefined,
    });
    const channel = this.client.channels._add(created as never);
    if (options.rateLimitPerUser)
      await (
        channel as { setRateLimitPerUser(s: number): Promise<unknown> }
      ).setRateLimitPerUser(options.rateLimitPerUser);
    for (const overwrite of options.permissionOverwrites ?? [])
      await (
        channel as { permissionOverwrites: PermissionOverwriteManagerLike }
      ).permissionOverwrites.create(overwrite.id, overwrite);
    return channel as GuildBasedChannel;
  }
  async delete(channel: Resolvable) {
    await this.client.rest.delete(`/channels/${idOf(channel)}`);
  }
  /** Active threads of the server's text channels */
  async fetchActiveThreads() {
    const threads = new Collection<string, GuildBasedChannel>();
    for (const channel of this.cache.values()) {
      const manager = (
        channel as {
          threads?: {
            fetchActive(): Promise<{
              threads: Collection<string, GuildBasedChannel>;
            }>;
          };
        }
      ).threads;
      if (!manager) continue;
      const { threads: found } = await manager.fetchActive();
      for (const [id, thread] of found) threads.set(id, thread);
    }
    return { threads };
  }
}

interface PermissionOverwriteManagerLike {
  create(
    target: Resolvable,
    overwrite: { allow?: PermissionResolvable; deny?: PermissionResolvable },
  ): Promise<unknown>;
}

/** Bans of one server */
export class GuildBanManager {
  readonly cache = new Collection<string, GuildBan>();
  constructor(readonly guild: Guild) {}
  get client() {
    return this.guild.client;
  }
  async fetch(user?: Resolvable) {
    const list = await this.client.rest.get(`/servers/${this.guild.id}/bans`);
    const { bans, users } = list as unknown as {
      bans: { _id: { user: string }; reason?: string }[];
      users: APITypes.User[];
    };
    for (const data of users ?? []) this.client.users._add(data);
    this.cache.clear();
    for (const ban of bans ?? [])
      this.cache.set(
        ban._id.user,
        new GuildBan(
          this.guild,
          this.client.users._get(ban._id.user),
          ban.reason ?? null,
        ),
      );
    if (user) {
      const found = this.cache.get(idOf(user));
      if (!found) throw new Error("The user is not banned");
      return found;
    }
    return this.cache;
  }
  /** Ban a user; Zrzur keeps `reason` with the ban and in the audit log */
  async create(
    user: Resolvable,
    options: { reason?: string; deleteMessageSeconds?: number } = {},
  ) {
    const userId = idOf(user);
    await this.client.rest.raw(
      "put",
      `/servers/${this.guild.id}/bans/${userId}`,
      {
        reason: options.reason,
        delete_message_seconds: options.deleteMessageSeconds,
      },
      reasonHeader(options.reason),
    );
    this.guild.members.cache.delete(userId);
    const ban = new GuildBan(
      this.guild,
      this.client.users._get(userId),
      options.reason ?? null,
    );
    this.cache.set(userId, ban);
    return ban.user;
  }
  async remove(user: Resolvable, reason?: string) {
    const userId = idOf(user);
    await this.client.rest.raw(
      "delete",
      `/servers/${this.guild.id}/bans/${userId}`,
      undefined,
      reasonHeader(reason),
    );
    this.cache.delete(userId);
    return this.client.users._get(userId);
  }
}

/** Custom emojis of one server */
export class GuildEmojiManager {
  constructor(readonly guild: Guild) {}
  get client() {
    return this.guild.client;
  }
  get cache() {
    return this.client.emojis.cache.filter((e) => e.guildId === this.guild.id);
  }
  resolve(emoji: Resolvable) {
    return this.cache.get(idOf(emoji)) ?? null;
  }
  async fetch(id?: string) {
    const list = await this.client.emojis.list(this.guild.id);
    for (const data of list) this.client.emojis._add(data);
    return id ? (this.cache.get(id) ?? null) : this.cache;
  }
  /** Add an emoji: `{ attachment: buffer | path | url, name }` */
  async create(options: {
    attachment: Blob | ArrayBuffer | Uint8Array | string;
    name: string;
    reason?: string;
  }) {
    let bytes = options.attachment;
    if (typeof bytes === "string") {
      if (/^https?:\/\//i.test(bytes))
        bytes = await (await fetch(bytes)).arrayBuffer();
      else bytes = await (await import(NODE_FS)).readFile(bytes);
    }
    const data = await this.client.emojis.create(
      this.guild.id,
      options.name,
      bytes as Uint8Array,
    );
    return this.client.emojis._add(data);
  }
  async delete(emoji: Resolvable) {
    await this.client.rest.delete(`/custom/emoji/${idOf(emoji)}`);
  }
}

/** Invites of one server */
export class GuildInviteManager {
  constructor(readonly guild: Guild) {}
  get client() {
    return this.guild.client;
  }
  async fetch() {
    const list = await this.client.rest.get(
      `/servers/${this.guild.id}/invites`,
    );
    return new Collection(
      (list as { _id: string }[]).map((data) => [
        data._id,
        new Invite(this.client, data),
      ]),
    );
  }
  /** `maxAge` in seconds (0 keeps it until deleted; Zrzur's default is 7 days) */
  async create(
    channel: Resolvable,
    options: { maxAge?: number; maxUses?: number; reason?: string } = {},
  ) {
    const body: Record<string, unknown> = {};
    if (options.maxAge === 0) body.never_expires = true;
    else if (options.maxAge)
      body.expires = new Date(Date.now() + options.maxAge * 1000).toISOString();
    if (options.maxUses) body.max_uses = options.maxUses;
    const data = await this.client.rest.raw<{ _id: string }>(
      "post",
      `/channels/${idOf(channel)}/invites`,
      body,
      reasonHeader(options.reason),
    );
    return new Invite(this.client, data);
  }
  async delete(code: string) {
    await this.client.rest.delete(`/invites/${code}`);
  }
}

/** Commands registered for one server (`guild.commands.set([...])`) */
export class GuildApplicationCommandManager {
  constructor(readonly guild: Guild) {}
  get client() {
    return this.guild.client;
  }
  async fetch() {
    const list = await this.client.fetchCommands({ serverId: this.guild.id });
    return new Collection((list as { _id: string }[]).map((c) => [c._id, c]));
  }
  async set(commands: Parameters<Client["syncCommands"]>[0]) {
    const list = await this.client.syncCommands(commands, {
      serverId: this.guild.id,
    });
    return new Collection((list as { _id: string }[]).map((c) => [c._id, c]));
  }
  create(command: Parameters<Client["createCommand"]>[0]) {
    return this.client.createCommand(command, { serverId: this.guild.id });
  }
  edit(id: string, command: Parameters<Client["editCommand"]>[1]) {
    return this.client.editCommand(id, command, { serverId: this.guild.id });
  }
  delete(id: string) {
    return this.client.deleteCommand(id, { serverId: this.guild.id });
  }
}

/** Permissions of a member or role in a server channel */
export function channelPermissions(
  guild: Guild,
  channel: {
    default_permissions?: { a: number; d: number } | null;
    role_permissions?: Record<string, { a: number; d: number }> | null;
    member_permissions?: Record<string, { a: number; d: number }> | null;
  },
  target: GuildMember | Role,
): bigint {
  const server = guild.raw;
  if (target instanceof Role) {
    const roleOverride =
      target.id === guild.id
        ? undefined
        : channel.role_permissions?.[target.id];
    return serverChannelPermission({
      serverDefault: server.default_permissions,
      channelDefault: channel.default_permissions ?? undefined,
      serverRoles:
        target.id === guild.id
          ? []
          : [target.raw.permissions ?? { a: 0, d: 0 }],
      channelRoles: roleOverride ? [roleOverride] : [],
      timedOut: false,
    });
  }
  // as the server decides it (crates/core/permissions, impl.rs): a bot never
  // masquerades through the server default, and a server mute or deafen
  // takes Speak or Listen in every channel, also from the owner
  const isBot = target.user.bot;
  let held: bigint;
  if (server.owner === target.id) held = Permission.GrantAllSafe;
  else {
    const roleIds = new Set(target.raw.roles ?? []);
    const ordered = Object.entries(server.roles ?? {})
      .filter(([id]) => roleIds.has(id))
      .sort(([, a], [, b]) => rankOf(b) - rankOf(a));
    const serverDefault = isBot
      ? BigInt(server.default_permissions) & ~Permission.Masquerade
      : BigInt(server.default_permissions);
    held = serverChannelPermission({
      serverDefault,
      channelDefault: channel.default_permissions ?? undefined,
      serverRoles: ordered.map(
        ([, role]) => role.permissions ?? { a: 0, d: 0 },
      ),
      channelRoles: ordered
        .map(([id]) => channel.role_permissions?.[id])
        .filter((o): o is { a: number; d: number } => !!o),
      member: channel.member_permissions?.[target.id],
      timedOut: target.isCommunicationDisabled(),
    });
  }
  if (target.raw.can_publish === false) held &= ~Permission.Speak;
  if (target.raw.can_receive === false) held &= ~Permission.Listen;
  return held;
}
