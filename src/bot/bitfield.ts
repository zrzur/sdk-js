/**
 * Bit fields in the discord.js style: `PermissionsBitField`,
 * `PermissionFlagsBits`, `IntentsBitField` and `GatewayIntentBits`.
 *
 * The names are discord.js's, the values are Zrzur's: Zrzur numbers its
 * permissions and intents differently from Discord, so code that uses the
 * names (`PermissionFlagsBits.BanMembers`) works unchanged, while a number
 * copied from Discord would mean something else. Names Discord has and
 * Zrzur doesn't are left out; passing one by name throws an error that
 * says what to use instead.
 */
import { Intents } from "../core/Gateway.js";
import { DEFAULT_PERMISSION_SERVER, Permission } from "../core/permissions.js";

/** A thing a bit field accepts: a number, a name, a field or a list of them */
export type BitFieldResolvable<
  Name extends string,
  Bits extends number | bigint,
> =
  | Name
  | Bits
  | `${bigint}`
  | { bitfield: Bits }
  | readonly BitFieldResolvable<Name, Bits>[];

/** Discord flags Zrzur doesn't have, with what to use instead */
export const UNSUPPORTED_PERMISSIONS: Readonly<Record<string, string>> = {
  SendTTSMessages: "Zrzur has no text-to-speech messages",
  PrioritySpeaker: "Zrzur has no priority speaker",
  UseVAD: "Zrzur has no separate voice-activity permission (Speak covers it)",
  RequestToSpeak:
    "Zrzur stages use raised hands without a permission (see the voice guide)",
  ViewGuildInsights: "Zrzur has no insights permission",
  UseApplicationCommands:
    "every member may use commands on Zrzur; hide one with setDefaultMemberPermissions",
  CreatePrivateThreads: "Zrzur has no private threads",
  UseExternalStickers: "Zrzur has no stickers",
  CreateGuildExpressions: "use ManageGuildExpressions (Manage Customisation)",
  UseEmbeddedActivities: "Zrzur has no embedded activities",
  SendVoiceMessages: "Zrzur has no separate voice-message permission",
  SendPolls: "Zrzur has no separate poll permission",
  UseExternalApps: "Zrzur has no user-installed apps",
  UseExternalSounds: "use UseSoundboard",
  ViewCreatorMonetizationAnalytics: "Zrzur has no monetization analytics",
  ManageEmojisAndStickers: "use ManageGuildExpressions (Manage Customisation)",
};

/**
 * Permission flags under discord.js names, with Zrzur's bits.
 *
 * Several names have a Zrzur name of their own (`ManageGuild` is Zrzur's
 * Manage Server). `ManageThreads` and `PinMessages` are Manage Messages,
 * which is what Zrzur checks for those actions; `CreateEvents` is Manage
 * Events. Names only Zrzur has (`AssignRoles`, `Masquerade`, …) are
 * included as well.
 */
export const PermissionFlagsBits = Object.freeze({
  CreateInstantInvite: Permission.InviteOthers,
  KickMembers: Permission.KickMembers,
  BanMembers: Permission.BanMembers,
  Administrator: Permission.Administrator,
  ManageChannels: Permission.ManageChannel,
  ManageGuild: Permission.ManageServer,
  AddReactions: Permission.React,
  ViewAuditLog: Permission.ViewAuditLogs,
  Stream: Permission.Video,
  ViewChannel: Permission.ViewChannel,
  SendMessages: Permission.SendMessage,
  ManageMessages: Permission.ManageMessages,
  EmbedLinks: Permission.SendEmbeds,
  AttachFiles: Permission.UploadFiles,
  ReadMessageHistory: Permission.ReadMessageHistory,
  MentionEveryone: Permission.MentionEveryone,
  UseExternalEmojis: Permission.UseExternalEmojis,
  Connect: Permission.Connect,
  Speak: Permission.Speak,
  MuteMembers: Permission.MuteMembers,
  DeafenMembers: Permission.DeafenMembers,
  MoveMembers: Permission.MoveMembers,
  ChangeNickname: Permission.ChangeNickname,
  ManageNicknames: Permission.ManageNicknames,
  /** Create, edit and delete roles. Giving roles to members is `AssignRoles` on Zrzur. */
  ManageRoles: Permission.ManageRole,
  ManageWebhooks: Permission.ManageWebhooks,
  /** Emojis and the rest of the server's look (Zrzur's Manage Customisation) */
  ManageGuildExpressions: Permission.ManageCustomisation,
  ManageEvents: Permission.ManageEvents,
  CreateEvents: Permission.ManageEvents,
  /** Zrzur checks Manage Messages to rename, archive and lock others' threads */
  ManageThreads: Permission.ManageMessages,
  /** Zrzur checks Manage Messages to pin */
  PinMessages: Permission.ManageMessages,
  CreatePublicThreads: Permission.CreateThreads,
  SendMessagesInThreads: Permission.SendMessageInThreads,
  /** Time members out */
  ModerateMembers: Permission.TimeoutMembers,
  UseSoundboard: Permission.UseSoundboard,
  BypassSlowmode: Permission.BypassSlowmode,
  // Zrzur only
  ManagePermissions: Permission.ManagePermissions,
  AssignRoles: Permission.AssignRoles,
  ChangeAvatar: Permission.ChangeAvatar,
  RemoveAvatars: Permission.RemoveAvatars,
  Masquerade: Permission.Masquerade,
  Video: Permission.Video,
  Listen: Permission.Listen,
  MentionRoles: Permission.MentionRoles,
  ManageJoinRequests: Permission.ManageJoinRequests,
  CreateForumPosts: Permission.CreateForumPosts,
  ManageSoundboard: Permission.ManageSoundboard,
} as const);

export type PermissionsString = keyof typeof PermissionFlagsBits;
export type PermissionResolvable = BitFieldResolvable<
  PermissionsString,
  bigint
>;

/** Discord intents Zrzur doesn't have */
export const UNSUPPORTED_INTENTS: Readonly<Record<string, string>> = {
  AutoModerationConfiguration:
    "Zrzur sends no automod gateway events (rules are REST only)",
  AutoModerationExecution: "Zrzur sends no automod gateway events",
};

/**
 * Gateway intents under discord.js names, with Zrzur's bits. Zrzur has
 * fewer intents than Discord, so some names share a bit: `Guilds`,
 * `GuildModeration`, `GuildExpressions`, `GuildWebhooks`, `GuildInvites`,
 * `GuildIntegrations` and `GuildScheduledEvents` are all Zrzur's Servers
 * intent. `MessageContent`, `GuildMembers` and `GuildPresences` are
 * privileged: switch them on for the bot in the developer portal.
 */
export const GatewayIntentBits = Object.freeze({
  Guilds: Intents.Servers,
  GuildModeration: Intents.Servers,
  /** @deprecated discord.js's old name of `GuildModeration` */
  GuildBans: Intents.Servers,
  GuildExpressions: Intents.Servers,
  /** @deprecated discord.js's old name of `GuildExpressions` */
  GuildEmojisAndStickers: Intents.Servers,
  GuildIntegrations: Intents.Servers,
  GuildWebhooks: Intents.Servers,
  GuildInvites: Intents.Servers,
  GuildScheduledEvents: Intents.Servers,
  GuildMessages: Intents.ServerMessages,
  GuildMessageTyping: Intents.ServerMessages,
  GuildMessagePolls: Intents.ServerMessages,
  DirectMessages: Intents.DirectMessages,
  DirectMessageTyping: Intents.DirectMessages,
  DirectMessagePolls: Intents.DirectMessages,
  GuildMessageReactions: Intents.Reactions,
  DirectMessageReactions: Intents.Reactions,
  GuildVoiceStates: Intents.VoiceStates,
  /** Slash commands, buttons and forms; always added by `Client` */
  Interactions: Intents.Interactions,
  /** Privileged */
  MessageContent: Intents.MessageContent,
  /** Privileged */
  GuildMembers: Intents.ServerMembers,
  /** Privileged */
  GuildPresences: Intents.Presence,
} as const);

export type GatewayIntentsString = keyof typeof GatewayIntentBits;
export type IntentsResolvable = BitFieldResolvable<
  GatewayIntentsString,
  number
>;

const or = <T extends number | bigint>(a: T, b: T): T =>
  (typeof a === "bigint"
    ? a | (b as bigint)
    : (a as number) | (b as number)) as T;
const andNot = <T extends number | bigint>(a: T, b: T): T =>
  (typeof a === "bigint"
    ? a & ~(b as bigint)
    : (a as number) & ~(b as number)) as T;

/** A bit field (`has`, `add`, `toArray`, …), as in discord.js */
export class BitField<Name extends string, Bits extends number | bigint> {
  /** The bits by name; set by subclasses */
  static Flags: Record<string, number | bigint> = {};
  static DefaultBit: number | bigint = 0;
  /** What a name that is not in `Flags` means, if anything */
  static Unsupported: Readonly<Record<string, string>> = {};

  bitfield: Bits;

  constructor(bits?: BitFieldResolvable<Name, Bits>) {
    this.bitfield = (this.constructor as typeof BitField).resolve(
      bits ?? (this.constructor as typeof BitField).DefaultBit,
    ) as Bits;
  }

  /** Whether any of the bits are set */
  any(bits: BitFieldResolvable<Name, Bits>) {
    const wanted = this.#resolve(bits);
    return (this.bitfield & wanted) !== this.#zero();
  }

  /** Whether every bit is set */
  has(bits: BitFieldResolvable<Name, Bits>) {
    const wanted = this.#resolve(bits);
    return (this.bitfield & wanted) === wanted;
  }

  /** The names of the given bits that are not set */
  missing(bits: BitFieldResolvable<Name, Bits>): Name[] {
    const Field = this.constructor as new (bits: Bits) => BitField<Name, Bits>;
    // `false`: a missing Administrator is one name, not every permission
    return new Field(this.#resolve(bits)).remove(this).toArray(false);
  }

  equals(bits: BitFieldResolvable<Name, Bits>) {
    return this.bitfield === this.#resolve(bits);
  }

  /** Freezes the field; `add` and `remove` then return new ones */
  freeze() {
    return Object.freeze(this);
  }

  add(...bits: BitFieldResolvable<Name, Bits>[]) {
    let total: Bits = this.#zero();
    for (const bit of bits) total = or(total, this.#resolve(bit));
    const next = or(this.bitfield, total);
    if (Object.isFrozen(this)) {
      const Field = this.constructor as new (bits: Bits) => this;
      return new Field(next);
    }
    this.bitfield = next;
    return this;
  }

  remove(...bits: BitFieldResolvable<Name, Bits>[]) {
    let total: Bits = this.#zero();
    for (const bit of bits) total = or(total, this.#resolve(bit));
    const next = andNot(this.bitfield, total);
    if (Object.isFrozen(this)) {
      const Field = this.constructor as new (bits: Bits) => this;
      return new Field(next);
    }
    this.bitfield = next;
    return this;
  }

  /** Each name with whether it is set */
  serialize(..._hasParams: unknown[]): Record<Name, boolean> {
    const result = {} as Record<Name, boolean>;
    for (const name of Object.keys(
      (this.constructor as typeof BitField).Flags,
    ) as Name[])
      result[name] = this.has(name);
    return result;
  }

  /**
   * The names of the bits that are set. Names that share a bit (aliases)
   * are listed once, under the first name.
   */
  toArray(..._hasParams: unknown[]): Name[] {
    const seen = new Set<number | bigint>();
    const names: Name[] = [];
    for (const [name, bit] of Object.entries(
      (this.constructor as typeof BitField).Flags,
    )) {
      if (seen.has(bit)) continue;
      seen.add(bit);
      if (this.#holds(bit as Bits)) names.push(name as Name);
    }
    return names;
  }

  toJSON() {
    return typeof this.bitfield === "number"
      ? this.bitfield
      : this.bitfield.toString();
  }

  valueOf() {
    return this.bitfield;
  }

  *[Symbol.iterator]() {
    yield* this.toArray();
  }

  /** Whether every bit is set, without subclass rules (Administrator) */
  #holds(bits: Bits) {
    return (this.bitfield & bits) === bits;
  }

  #zero(): Bits {
    return (typeof this.bitfield === "bigint" ? 0n : 0) as Bits;
  }

  #resolve(bits: BitFieldResolvable<Name, Bits>): Bits {
    return (this.constructor as typeof BitField).resolve(bits) as Bits;
  }

  /** Turns names, numbers, fields and lists into bits */
  static resolve(bits: unknown): number | bigint {
    const zero = typeof this.DefaultBit === "bigint" ? 0n : 0;
    const big = typeof zero === "bigint";
    if (bits instanceof BitField) return bits.bitfield;
    if (typeof bits === "bigint") return big ? bits : Number(bits);
    if (typeof bits === "number") return big ? BigInt(bits) : bits;
    if (Array.isArray(bits)) {
      let total: number | bigint = zero;
      for (const bit of bits)
        total = big
          ? (total as bigint) | (this.resolve(bit) as bigint)
          : (total as number) | (this.resolve(bit) as number);
      return total;
    }
    if (bits && typeof bits === "object" && "bitfield" in bits)
      return this.resolve((bits as { bitfield: unknown }).bitfield);
    if (typeof bits === "string") {
      if (bits in this.Flags) return this.Flags[bits];
      if (/^\d+$/.test(bits)) return big ? BigInt(bits) : Number(bits);
      const instead = this.Unsupported[bits];
      throw new RangeError(
        instead
          ? `${bits} does not exist on Zrzur: ${instead}`
          : `Unknown bit name "${bits}"`,
      );
    }
    throw new RangeError(`Cannot read ${String(bits)} as bits`);
  }
}

/**
 * Permissions as a bit field. `has` and `any` count Administrator as every
 * permission, unless the second argument is `false`, as in discord.js.
 */
export class PermissionsBitField extends BitField<PermissionsString, bigint> {
  static override Flags: typeof PermissionFlagsBits = PermissionFlagsBits;
  static override DefaultBit = 0n;
  static override Unsupported = UNSUPPORTED_PERMISSIONS;
  /** Every permission */
  static All = Permission.GrantAllSafe;
  /** What a new member of a new server has in its channels */
  static Default = DEFAULT_PERMISSION_SERVER;

  override has(permission: PermissionResolvable, checkAdmin = true) {
    if (checkAdmin && this.#admin()) return true;
    return super.has(permission);
  }

  override any(permission: PermissionResolvable, checkAdmin = true) {
    if (checkAdmin && this.#admin()) return true;
    return super.any(permission);
  }

  override missing(permissions: PermissionResolvable, checkAdmin = true) {
    return checkAdmin && this.#admin() ? [] : super.missing(permissions);
  }

  override serialize(checkAdmin = true) {
    const result = {} as Record<PermissionsString, boolean>;
    for (const name of Object.keys(PermissionFlagsBits) as PermissionsString[])
      result[name] = this.has(name, checkAdmin);
    return result;
  }

  override toArray(checkAdmin = true): PermissionsString[] {
    if (checkAdmin && this.#admin()) {
      return new PermissionsBitField(PermissionsBitField.All).toArray(false);
    }
    return super.toArray();
  }

  #admin() {
    return (
      (this.bitfield & Permission.Administrator) === Permission.Administrator
    );
  }

  static override resolve(permission?: unknown): bigint {
    return super.resolve(permission ?? 0n) as bigint;
  }
}

/** Intents as a bit field (what `Client` accepts as `intents`) */
export class IntentsBitField extends BitField<GatewayIntentsString, number> {
  static override Flags: typeof GatewayIntentBits = GatewayIntentBits;
  static override DefaultBit = 0;
  static override Unsupported = UNSUPPORTED_INTENTS;

  static override resolve(intents?: unknown): number {
    if (typeof intents === "number" && intents & ~ZRZUR_INTENT_MASK) {
      throw new RangeError(
        `Intents ${intents} has bits Zrzur doesn't use. Name intents (GatewayIntentBits.Guilds, …) instead of copying numbers from Discord.`,
      );
    }
    return super.resolve(intents ?? 0) as number;
  }
}

/** Every bit Zrzur's gateway knows */
const ZRZUR_INTENT_MASK = Object.values(Intents).reduce((a, b) => a | b, 0);
