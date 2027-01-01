/**
 * For a page that was made for a frame in another chat app: the usual commands
 * and events, spoken to Zrzur. Change the import and keep the rest.
 *
 * ```js
 * import { EmbeddedAppSDK as YourOldName, Events } from "@zrzur/sdk/activities/embedded";
 * ```
 *
 * Written for Zrzur. A new page is better off with `RoomApp` from
 * `@zrzur/sdk/activities`. Runs in the browser only, needs nothing else, and is
 * one file.
 */

const HANDSHAKE = 0;
const FRAME = 1;
const CLOSE = 2;
/** The app leaves out longer messages, and more than about 50 a second */
const MAX_MESSAGE = 64 * 1024;
const BURST = 100;
const PER_SECOND = 40;

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A loop, not `/\/+$/`, which is slow on a long run of slashes */
const withoutTrailingSlashes = (address: string) => {
  let end = address.length;
  while (end > 0 && address[end - 1] === "/") end--;
  return address.slice(0, end);
};

/** `{ A: "A", B: "B" }` */
const names = <const T extends readonly string[]>(...all: T) =>
  Object.freeze(Object.fromEntries(all.map((name) => [name, name]))) as {
    readonly [Name in T[number]]: Name;
  };

// ------------------------------------------------------------------- numbers

export const Platform = Object.freeze({
  MOBILE: "mobile",
  DESKTOP: "desktop",
} as const);
export type Platform = (typeof Platform)[keyof typeof Platform];

export const RPCErrorCodes = Object.freeze({
  INVALID_PAYLOAD: 4000,
  INVALID_COMMAND: 4002,
  INVALID_GUILD: 4003,
  INVALID_EVENT: 4004,
  INVALID_CHANNEL: 4005,
  INVALID_PERMISSIONS: 4006,
  INVALID_CLIENTID: 4007,
  INVALID_ORIGIN: 4008,
  INVALID_TOKEN: 4009,
  INVALID_USER: 4010,
} as const);
export type RPCErrorCodes = (typeof RPCErrorCodes)[keyof typeof RPCErrorCodes];

export const RPCCloseCodes = Object.freeze({
  CLOSE_NORMAL: 1000,
  CLOSE_UNSUPPORTED: 1003,
  CLOSE_ABNORMAL: 1006,
  INVALID_CLIENTID: 4000,
  INVALID_ORIGIN: 4001,
  RATELIMITED: 4002,
  TOKEN_REVOKED: 4003,
  INVALID_VERSION: 4004,
  INVALID_ENCODING: 4005,
} as const);
export type RPCCloseCodes = (typeof RPCCloseCodes)[keyof typeof RPCCloseCodes];

const BITS = {
  CREATE_INSTANT_INVITE: 0,
  KICK_MEMBERS: 1,
  BAN_MEMBERS: 2,
  ADMINISTRATOR: 3,
  MANAGE_CHANNELS: 4,
  MANAGE_GUILD: 5,
  ADD_REACTIONS: 6,
  VIEW_AUDIT_LOG: 7,
  PRIORITY_SPEAKER: 8,
  STREAM: 9,
  VIEW_CHANNEL: 10,
  SEND_MESSAGES: 11,
  SEND_TTS_MESSAGES: 12,
  MANAGE_MESSAGES: 13,
  EMBED_LINKS: 14,
  ATTACH_FILES: 15,
  READ_MESSAGE_HISTORY: 16,
  MENTION_EVERYONE: 17,
  USE_EXTERNAL_EMOJIS: 18,
  VIEW_GUILD_INSIGHTS: 19,
  CONNECT: 20,
  SPEAK: 21,
  MUTE_MEMBERS: 22,
  DEAFEN_MEMBERS: 23,
  MOVE_MEMBERS: 24,
  USE_VAD: 25,
  CHANGE_NICKNAME: 26,
  MANAGE_NICKNAMES: 27,
  MANAGE_ROLES: 28,
  MANAGE_WEBHOOKS: 29,
  MANAGE_GUILD_EXPRESSIONS: 30,
  USE_APPLICATION_COMMANDS: 31,
  REQUEST_TO_SPEAK: 32,
  MANAGE_EVENTS: 33,
  MANAGE_THREADS: 34,
  CREATE_PUBLIC_THREADS: 35,
  CREATE_PRIVATE_THREADS: 36,
  USE_EXTERNAL_STICKERS: 37,
  SEND_MESSAGES_IN_THREADS: 38,
  USE_EMBEDDED_ACTIVITIES: 39,
  MODERATE_MEMBERS: 40,
  VIEW_CREATOR_MONETIZATION_ANALYTICS: 41,
  USE_SOUNDBOARD: 42,
  CREATE_GUILD_EXPRESSIONS: 43,
  CREATE_EVENTS: 44,
  USE_EXTERNAL_SOUNDS: 45,
  SEND_VOICE_MESSAGES: 46,
  SEND_POLLS: 49,
  USE_EXTERNAL_APPS: 50,
} as const;

/** Rights in a room, as `getChannelPermissions()` tells them */
export const Permissions = Object.freeze(
  Object.fromEntries(
    Object.entries(BITS).map(([name, bit]) => [name, 1n << BigInt(bit)]),
  ),
) as { readonly [Name in keyof typeof BITS]: bigint };

export const PermissionUtils = Object.freeze({
  /** Whether `permissions` (text or number) holds all of `permission` */
  can(permission: bigint, permissions: bigint | string): boolean {
    const all = BigInt(permissions);
    return (all & permission) === permission;
  },
});

export const PriceUtils = Object.freeze({
  /** `{ amount: 499, currency: "usd" }` as people read it */
  formatPrice(
    price: { amount: number; currency: string },
    locale = "en-US",
  ): string {
    const format = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: price.currency,
    });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(price.amount / 10 ** digits);
  },
});

// --------------------------------------------------------- commands and events

export const Commands = names(
  "SUBSCRIBE",
  "UNSUBSCRIBE",
  "AUTHENTICATE",
  "AUTHORIZE",
  "CAPTURE_LOG",
  "ENCOURAGE_HW_ACCELERATION",
  "GET_ACTIVITY_INSTANCE_CONNECTED_PARTICIPANTS",
  "GET_CHANNEL",
  "GET_CHANNELS",
  "GET_CHANNEL_PERMISSIONS",
  "GET_CONTEXT",
  "GET_CURRENT_USER",
  "GET_CURRENT_USER_GUILD_MEMBER",
  "GET_ENTITLEMENTS_EMBEDDED",
  "GET_GUILD",
  "GET_GUILD_MEMBER",
  "GET_PLATFORM_BEHAVIORS",
  "GET_QUEST",
  "GET_QUEST_ENROLLMENT_STATUS",
  "GET_RELATIONSHIPS",
  "GET_ROLES",
  "SHARE_INTERACTION",
  "GET_SKUS_EMBEDDED",
  "GET_USER",
  "INITIATE_IMAGE_UPLOAD",
  "INVITE_USER_EMBEDDED",
  "OPEN_EXTERNAL_LINK",
  "OPEN_INVITE_DIALOG",
  "OPEN_SHARE_MOMENT_DIALOG",
  "OPEN_USER_PROFILE",
  "QUEST_START_TIMER",
  "REQUEST_PROXY_TICKET_REFRESH",
  "SET_ACTIVITY",
  "SET_CONFIG",
  "SET_ORIENTATION_LOCK_STATE",
  "SHARE_LINK",
  "START_PURCHASE",
  "USER_SETTINGS_GET_LOCALE",
);

export const Events = names(
  "READY",
  "VOICE_STATE_UPDATE",
  "SPEAKING_START",
  "SPEAKING_STOP",
  "ACTIVITY_LAYOUT_MODE_UPDATE",
  "ORIENTATION_UPDATE",
  "CURRENT_USER_UPDATE",
  "CURRENT_GUILD_MEMBER_UPDATE",
  "ENTITLEMENT_CREATE",
  "THERMAL_STATE_UPDATE",
  "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE",
  "RELATIONSHIP_UPDATE",
  "ACTIVITY_JOIN",
  "QUEST_ENROLLMENT_STATUS_UPDATE",
);

export interface User {
  /** In the activity's own list this is a number made for it, not an account */
  id: string;
  username: string;
  global_name?: string | null;
  discriminator: string;
  /** Always `null`: use `avatar_url` */
  avatar?: string | null;
  /** Their picture, at the activity's own address (only Zrzur has this) */
  avatar_url?: string;
  avatar_decoration_data?: null;
  /** Only Zrzur, after `authenticate`: the id this account has in the list of people */
  activity_user_id?: string;
  bot?: boolean;
  flags?: number | null;
  public_flags?: number | null;
}
export interface VoiceState {
  mute: boolean;
  nick: string;
  user: User;
  voice_state: {
    mute: boolean;
    deaf: boolean;
    self_mute: boolean;
    self_deaf: boolean;
    suppress: boolean;
  };
  volume: number;
}
export interface GuildMember {
  user_id: string;
  guild_id: string;
  nick?: string | null;
  avatar?: string | null;
  roles?: string[];
  color_string?: string | null;
}
export interface Relationship {
  /** 1: a friend */
  type: number;
  user: User;
  /** Only Zrzur: in this session now */
  here?: boolean;
}
export interface Activity {
  name?: string;
  type?: number;
  state?: string | null;
  details?: string | null;
  timestamps?: { start?: number; end?: number };
  party?: { id?: string | null; size?: number[] | null };
  [other: string]: unknown;
}

/** What each event brings */
export interface EventPayloads {
  READY: {
    v: number;
    config: { cdn_host?: string; api_endpoint: string; environment: string };
    user?: User;
  };
  VOICE_STATE_UPDATE: VoiceState;
  SPEAKING_START: { channel_id?: string | null; user_id: string };
  SPEAKING_STOP: { channel_id?: string | null; user_id: string };
  ACTIVITY_LAYOUT_MODE_UPDATE: { layout_mode: number };
  ORIENTATION_UPDATE: { screen_orientation: number };
  CURRENT_USER_UPDATE: User;
  CURRENT_GUILD_MEMBER_UPDATE: GuildMember;
  ENTITLEMENT_CREATE: { entitlement: unknown };
  THERMAL_STATE_UPDATE: { thermal_state: number };
  ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE: { participants: User[] };
  RELATIONSHIP_UPDATE: Relationship;
  ACTIVITY_JOIN: { secret: string };
  QUEST_ENROLLMENT_STATUS_UPDATE: {
    quest_id: string;
    is_enrolled: boolean;
    enrolled_at?: string | null;
  };
}
export type EventName = keyof EventPayloads;
export type EventPayloadData<E extends EventName> = EventPayloads[E];

interface Channel {
  id: string;
  type: number;
  guild_id?: string | null;
  name?: string | null;
  topic?: string | null;
  voice_states: VoiceState[];
  messages: unknown[];
}

/** The commands with what they take and give */
export interface CommandTypes {
  authenticate(args: { access_token?: string | null }): Promise<{
    access_token: string;
    user: User;
    scopes: string[];
    expires: string;
    application: {
      id: string;
      name: string;
      description: string;
      icon?: string | null;
      rpc_origins?: string[];
    };
  }>;
  authorize(args: {
    client_id: string;
    scope?: string | readonly string[];
    scopes?: readonly string[];
    response_type?: "code";
    code_challenge?: string;
    code_challenge_method?: "S256";
    state?: string;
    prompt?: "none";
  }): Promise<{ code: string }>;
  captureLog(args: { level: string; message: string }): Promise<null>;
  encourageHardwareAcceleration(): Promise<{ enabled: boolean }>;
  getActivityInstanceConnectedParticipants(): Promise<{ participants: User[] }>;
  /** Its name in older versions */
  getInstanceConnectedParticipants(): Promise<{ participants: User[] }>;
  getChannel(args: { channel_id: string }): Promise<Channel>;
  getChannels(args?: { guild_id?: string | null }): Promise<{
    channels: { id: string; name: string; type: number }[];
  }>;
  getChannelPermissions(): Promise<{ permissions: string }>;
  getContext(): Promise<{
    surface: { type: number; channel_id?: string; guild_id?: string };
    launch: { custom_id?: string; referrer_id?: string };
    platform: string;
  }>;
  getCurrentUser(): Promise<User | null>;
  getCurrentUserGuildMember(args: {
    guild_id: string;
  }): Promise<GuildMember | null>;
  /** Always empty: nothing is for sale on Zrzur */
  getEntitlements(): Promise<{ entitlements: never[] }>;
  getGuild(args: { guild_id: string }): Promise<{
    id: string;
    name: string;
    icon_url?: string | null;
  }>;
  getGuildMember(args: {
    guild_id: string;
    user_id: string;
  }): Promise<GuildMember | null>;
  getPlatformBehaviors(): Promise<{ iosKeyboardResizesView?: boolean }>;
  /** Refused with 4002: Zrzur has no quests */
  getQuest(args: { quest_id: string }): Promise<never>;
  getQuestEnrollmentStatus(args: { quest_id: string }): Promise<{
    quest_id: string;
    is_enrolled: boolean;
    enrolled_at?: string | null;
  }>;
  getRelationships(): Promise<{ relationships: Relationship[] }>;
  /** Refused with 4002: Zrzur does not tell a server's roles */
  getRoles(args: { guild_id: string }): Promise<never>;
  /** Refused with 4002: use `shareLink` */
  shareInteraction(args: {
    command: string;
    [field: string]: unknown;
  }): Promise<never>;
  /** Always empty: nothing is for sale on Zrzur */
  getSkus(): Promise<{ skus: never[] }>;
  getUser(args: { id: string }): Promise<User | null>;
  initiateImageUpload(): Promise<{ image_url: string }>;
  inviteUserEmbedded(args: {
    user_id: string;
    content?: string;
  }): Promise<null>;
  openExternalLink(args: { url: string }): Promise<{ opened: boolean | null }>;
  openInviteDialog(): Promise<null>;
  openShareMomentDialog(args: { mediaUrl: string }): Promise<null>;
  openUserProfile(args: { user_id: string }): Promise<{ opened: boolean }>;
  questStartTimer(args: { quest_id: string }): Promise<{ success: boolean }>;
  requestProxyTicketRefresh(): Promise<{ ticket: string }>;
  setActivity(args: { activity: Activity | null }): Promise<Activity | null>;
  setConfig(args: {
    use_interactive_pip: boolean;
  }): Promise<{ use_interactive_pip: boolean }>;
  setOrientationLockState(args: {
    lock_state: number;
    picture_in_picture_lock_state?: number | null;
    grid_lock_state?: number | null;
  }): Promise<null>;
  shareLink(args: {
    message: string;
    custom_id?: string;
    link_id?: string;
    referrer_id?: string;
  }): Promise<{
    success: boolean;
    didCopyLink: boolean;
    didSendMessage: boolean;
  }>;
  /** Refused with 4000: nothing is for sale on Zrzur */
  startPurchase(args: { sku_id: string; pid?: number }): Promise<null>;
  userSettingsGetLocale(): Promise<{ locale: string }>;
}
export type CommandInput<K extends keyof CommandTypes> = Parameters<
  CommandTypes[K]
>;
export type CommandResponse<K extends keyof CommandTypes> = Awaited<
  ReturnType<CommandTypes[K]>
>;

const COMMANDS: {
  readonly [K in keyof CommandTypes]: keyof typeof Commands;
} = {
  authenticate: "AUTHENTICATE",
  authorize: "AUTHORIZE",
  captureLog: "CAPTURE_LOG",
  encourageHardwareAcceleration: "ENCOURAGE_HW_ACCELERATION",
  getActivityInstanceConnectedParticipants:
    "GET_ACTIVITY_INSTANCE_CONNECTED_PARTICIPANTS",
  getInstanceConnectedParticipants:
    "GET_ACTIVITY_INSTANCE_CONNECTED_PARTICIPANTS",
  getChannel: "GET_CHANNEL",
  getChannels: "GET_CHANNELS",
  getChannelPermissions: "GET_CHANNEL_PERMISSIONS",
  getContext: "GET_CONTEXT",
  getCurrentUser: "GET_CURRENT_USER",
  getCurrentUserGuildMember: "GET_CURRENT_USER_GUILD_MEMBER",
  getEntitlements: "GET_ENTITLEMENTS_EMBEDDED",
  getGuild: "GET_GUILD",
  getGuildMember: "GET_GUILD_MEMBER",
  getPlatformBehaviors: "GET_PLATFORM_BEHAVIORS",
  getQuest: "GET_QUEST",
  getQuestEnrollmentStatus: "GET_QUEST_ENROLLMENT_STATUS",
  getRelationships: "GET_RELATIONSHIPS",
  getRoles: "GET_ROLES",
  shareInteraction: "SHARE_INTERACTION",
  getSkus: "GET_SKUS_EMBEDDED",
  getUser: "GET_USER",
  initiateImageUpload: "INITIATE_IMAGE_UPLOAD",
  inviteUserEmbedded: "INVITE_USER_EMBEDDED",
  openExternalLink: "OPEN_EXTERNAL_LINK",
  openInviteDialog: "OPEN_INVITE_DIALOG",
  openShareMomentDialog: "OPEN_SHARE_MOMENT_DIALOG",
  openUserProfile: "OPEN_USER_PROFILE",
  questStartTimer: "QUEST_START_TIMER",
  requestProxyTicketRefresh: "REQUEST_PROXY_TICKET_REFRESH",
  setActivity: "SET_ACTIVITY",
  setConfig: "SET_CONFIG",
  setOrientationLockState: "SET_ORIENTATION_LOCK_STATE",
  shareLink: "SHARE_LINK",
  startPurchase: "START_PURCHASE",
  userSettingsGetLocale: "USER_SETTINGS_GET_LOCALE",
};

/** The numbers that stand in answers and events */
export const Common = Object.freeze({
  Commands,
  ChannelTypesObject: Object.freeze({
    UNHANDLED: -1,
    DM: 1,
    GROUP_DM: 3,
    GUILD_TEXT: 0,
    GUILD_VOICE: 2,
    GUILD_CATEGORY: 4,
    GUILD_ANNOUNCEMENT: 5,
    GUILD_STORE: 6,
    ANNOUNCEMENT_THREAD: 10,
    PUBLIC_THREAD: 11,
    PRIVATE_THREAD: 12,
    GUILD_STAGE_VOICE: 13,
    GUILD_DIRECTORY: 14,
    GUILD_FORUM: 15,
    GUILD_MEDIA: 16,
    GUILD_APP: 21,
  } as const),
  LayoutModeTypeObject: Object.freeze({
    UNHANDLED: -1,
    FOCUSED: 0,
    PIP: 1,
    GRID: 2,
  } as const),
  OrientationLockStateTypeObject: Object.freeze({
    UNHANDLED: -1,
    UNLOCKED: 1,
    PORTRAIT: 2,
    LANDSCAPE: 3,
  } as const),
  OrientationTypeObject: Object.freeze({
    UNHANDLED: -1,
    PORTRAIT: 0,
    LANDSCAPE: 1,
  } as const),
  ThermalStateTypeObject: Object.freeze({
    UNHANDLED: -1,
    NOMINAL: 0,
    FAIR: 1,
    SERIOUS: 2,
    CRITICAL: 3,
  } as const),
});

/** Why a command failed: `code` is one of `RPCErrorCodes`, or a close code */
export class SDKError extends Error {
  override name = "SDKError";
  constructor(
    readonly code: number,
    message = "",
  ) {
    super(message);
  }
}

// ------------------------------------------------------------------ the page

export interface SdkConfiguration {
  /** Taken and not needed: the console of your page stays in your page */
  disableConsoleLogOverride?: boolean;
}

type Listener<E extends EventName> = (data: EventPayloads[E]) => unknown;

/** The names and members such a page uses */
export interface IEmbeddedAppSDK {
  readonly clientId: string;
  readonly instanceId: string;
  readonly customId: string | null;
  readonly referrerId: string | null;
  readonly platform: Platform;
  readonly guildId: string | null;
  readonly channelId: string | null;
  readonly locationId: string | null;
  readonly commands: CommandTypes;
  ready(): Promise<void>;
  subscribe<E extends EventName>(
    event: E,
    listener: Listener<E>,
    args?: object,
  ): Promise<unknown>;
  unsubscribe<E extends EventName>(
    event: E,
    listener: Listener<E>,
    args?: object,
  ): Promise<unknown>;
  close(code: number, message: string): void;
}

class Listeners {
  #all = new Map<string, Set<(data: never) => unknown>>();

  /** Whether it is the first for this event */
  add(event: string, listener: (data: never) => unknown): boolean {
    let set = this.#all.get(event);
    if (!set) this.#all.set(event, (set = new Set()));
    set.add(listener);
    return set.size === 1;
  }
  /** Whether it was the last for this event */
  remove(event: string, listener: (data: never) => unknown): boolean {
    const set = this.#all.get(event);
    return !!set?.delete(listener) && set.size === 0;
  }
  tell(event: string, data: unknown) {
    for (const listener of [...(this.#all.get(event) ?? [])]) {
      try {
        (listener as (data: unknown) => unknown)(data);
      } catch (error) {
        // a listener that fails doesn't stop the others
        reportError(error);
      }
    }
  }
}

function commandsOf(send: (cmd: string, args: unknown) => Promise<unknown>) {
  return Object.freeze(
    Object.fromEntries(
      Object.entries(COMMANDS).map(([name, cmd]) => [
        name,
        (args: unknown) => send(cmd, args),
      ]),
    ),
  ) as unknown as CommandTypes;
}

/** The page's side. Make one, as early as possible, with your bot's id. */
export class EmbeddedAppSDK implements IEmbeddedAppSDK {
  readonly instanceId: string = "";
  readonly customId: string | null = null;
  readonly referrerId: string | null = null;
  readonly platform: Platform = Platform.DESKTOP;
  readonly guildId: string | null = null;
  readonly channelId: string | null = null;
  readonly locationId: string | null = null;
  readonly mobileAppVersion: string | null = null;
  readonly sdkVersion = "zrzur-embedded-1";
  readonly configuration: SdkConfiguration;
  readonly commands: CommandTypes;

  #host: Window | null = null;
  #listeners = new Listeners();
  #waiting = new Map<
    string,
    {
      cmd: string;
      resolve(data: unknown): void;
      reject(error: SDKError): void;
    }
  >();
  #ready: Promise<void>;
  #settle!: { resolve(): void; reject(error: SDKError): void };
  #over: SDKError | null = null;
  #tokens = BURST;
  #paid = Date.now();

  constructor(
    readonly clientId: string,
    configuration: SdkConfiguration = {},
  ) {
    this.configuration = configuration;
    this.commands = commandsOf((cmd, args) => this.#send(cmd, args ?? {}));
    this.#ready = new Promise((resolve, reject) => {
      this.#settle = { resolve, reject };
    });
    this.#ready.catch(() => {});
    // a page that is made on a server first
    if (typeof window === "undefined") return;

    const query = new URLSearchParams(location.search);
    const needed = (name: string) => {
      const value = query.get(name);
      if (!value)
        throw new Error(
          `${name} is missing in the page's address: open the page in Zrzur, or in the test room (docs/guide/activities.md)`,
        );
      return value;
    };
    const frame = needed("frame_id");
    this.instanceId = needed("instance_id");
    const platform = needed("platform");
    if (platform !== Platform.DESKTOP && platform !== Platform.MOBILE)
      throw new Error(`platform is "${platform}": only desktop or mobile`);
    this.platform = platform;
    this.customId = query.get("custom_id");
    this.referrerId = query.get("referrer_id");
    this.guildId = query.get("guild_id");
    this.channelId = query.get("channel_id");
    this.locationId = query.get("location_id");
    this.mobileAppVersion = query.get("mobile_app_version");

    this.#host = window.parent;
    addEventListener("message", this.#hear);
    this.#post(HANDSHAKE, {
      v: 1,
      encoding: "json",
      client_id: clientId,
      frame_id: frame,
      sdk_version: this.sdkVersion,
    });
  }

  /** Resolves once Zrzur answered. Fails with a reason where it refused. */
  ready(): Promise<void> {
    return this.#ready;
  }

  async subscribe<E extends EventName>(
    event: E,
    listener: Listener<E>,
    args: object = {},
  ): Promise<this> {
    const first = this.#listeners.add(event, listener as never);
    if (first && event !== "READY") {
      try {
        await this.#send("SUBSCRIBE", args, event);
      } catch (error) {
        // so that trying again, once it is allowed, asks again
        this.#listeners.remove(event, listener as never);
        throw error;
      }
    }
    return this;
  }

  async unsubscribe<E extends EventName>(
    event: E,
    listener: Listener<E>,
    args: object = {},
  ): Promise<this> {
    const last = this.#listeners.remove(event, listener as never);
    if (last && event !== "READY") await this.#send("UNSUBSCRIBE", args, event);
    return this;
  }

  /** Leave the activity, for this person. The page is closed. */
  close(code: number, message: string) {
    if (this.#over) return;
    this.#post(CLOSE, { code, message: message.slice(0, 120) });
    this.#end(new SDKError(code, "The page left the activity"));
  }

  async #send(cmd: string, args: unknown, evt?: string): Promise<unknown> {
    if (!this.#host)
      throw new SDKError(
        RPCErrorCodes.INVALID_COMMAND,
        `${cmd}: only in a browser`,
      );
    await this.#ready;
    const nonce = crypto.randomUUID();
    const message = { cmd, args, evt, nonce };
    // the app would leave it out, and this would wait for ever
    if (new Blob([JSON.stringify([FRAME, message])]).size > MAX_MESSAGE)
      throw new SDKError(
        RPCErrorCodes.INVALID_PAYLOAD,
        `${cmd} is over 64 KB: send less, or send it to your own server`,
      );
    await this.#turn();
    if (this.#over) throw this.#over;
    return new Promise((resolve, reject) => {
      this.#waiting.set(nonce, { cmd, resolve, reject });
      this.#post(FRAME, message);
    });
  }

  /** Not faster than the app reads */
  #turn(): Promise<void> | undefined {
    const now = Date.now();
    const paid = (Math.max(0, now - this.#paid) / 1000) * PER_SECOND;
    this.#tokens = Math.min(BURST, this.#tokens + paid) - 1;
    this.#paid = now;
    if (this.#tokens >= 0) return undefined;
    const wait = (-this.#tokens / PER_SECOND) * 1000;
    return new Promise((resolve) => setTimeout(resolve, wait));
  }

  #post(op: number, data: object) {
    // only to the window of our own address around this page
    this.#host?.postMessage([op, data], location.origin);
  }

  #end(why: SDKError) {
    this.#over = why;
    removeEventListener("message", this.#hear);
    this.#settle.reject(why);
    for (const { reject } of this.#waiting.values()) reject(why);
    this.#waiting.clear();
  }

  #hear = (event: MessageEvent) => {
    // only the window around this page, and only from our own address
    if (event.source !== this.#host || event.origin !== location.origin) return;
    if (!Array.isArray(event.data)) return;
    const [op, message] = event.data as unknown[];
    if (!isFields(message)) return;
    if (op === CLOSE) {
      const code = typeof message.code === "number" ? message.code : 1006;
      const error = new SDKError(code, String(message.message ?? ""));
      // a page that only waits would never learn why
      console.error(`Zrzur closed the activity: ${error.message} (${code})`);
      return this.#end(error);
    }
    if (op !== FRAME) return;
    if (message.cmd === "DISPATCH") {
      const evt = String(message.evt);
      if (evt === "READY") this.#settle.resolve();
      return this.#listeners.tell(evt, message.data);
    }
    const waiting = this.#waiting.get(message.nonce as string);
    if (!waiting || waiting.cmd !== message.cmd) return;
    this.#waiting.delete(message.nonce as string);
    if (message.evt !== "ERROR") return waiting.resolve(message.data);
    const error = isFields(message.data) ? message.data : {};
    const code =
      typeof error.code === "number"
        ? error.code
        : RPCErrorCodes.INVALID_PAYLOAD;
    waiting.reject(
      new SDKError(code, `${waiting.cmd}: ${String(error.message ?? "")}`),
    );
  };
}

// ------------------------------------------------------- without Zrzur around

const PLAYER: User = Object.freeze({
  id: "1",
  username: "Player",
  global_name: "Player",
  discriminator: "0",
  avatar: null,
  avatar_decoration_data: null,
  flags: 0,
  public_flags: 0,
  bot: false,
});

/**
 * Stands in for the app while you work on the page alone in a browser: answers
 * with harmless values. `emitEvent` plays an event. The test room is closer to
 * the real thing.
 */
export class EmbeddedAppSDKMock implements IEmbeddedAppSDK {
  readonly platform: Platform = Platform.DESKTOP;
  readonly instanceId = "mock-instance";
  readonly customId = null;
  readonly referrerId = null;
  readonly configuration: SdkConfiguration = {};
  readonly source = null;
  readonly sourceOrigin = "";
  readonly sdkVersion = "mock";
  readonly mobileAppVersion = null;
  commands!: CommandTypes;
  #listeners = new Listeners();

  constructor(
    readonly clientId: string,
    readonly guildId: string | null,
    readonly channelId: string | null,
    readonly locationId: string | null = null,
  ) {
    this._updateCommandMocks({});
  }

  /** Your own answers for some commands */
  _updateCommandMocks(own: Partial<CommandTypes>): CommandTypes {
    const { guildId, channelId, clientId } = this;
    const answers: Record<string, unknown> = {
      authenticate: {
        access_token: "mock",
        user: PLAYER,
        scopes: ["identify"],
        expires: "2100-01-01T00:00:00.000Z",
        application: {
          id: clientId,
          name: "Mock",
          description: "",
          icon: null,
        },
      },
      authorize: { code: "mock" },
      encourageHardwareAcceleration: { enabled: true },
      getActivityInstanceConnectedParticipants: { participants: [PLAYER] },
      getInstanceConnectedParticipants: { participants: [PLAYER] },
      getChannel: {
        id: channelId ?? "",
        type: 2,
        guild_id: guildId,
        name: "Room",
        voice_states: [],
        messages: [],
      },
      getChannels: { channels: [] },
      getChannelPermissions: { permissions: "0" },
      getContext: { surface: { type: 0 }, launch: {}, platform: "desktop" },
      getCurrentUser: PLAYER,
      getEntitlements: { entitlements: [] },
      getGuild: { id: guildId ?? "", name: "Server", icon_url: null },
      getPlatformBehaviors: {},
      getQuestEnrollmentStatus: { quest_id: "", is_enrolled: false },
      getRelationships: { relationships: [] },
      getSkus: { skus: [] },
      initiateImageUpload: {
        image_url: "data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=",
      },
      openExternalLink: { opened: false },
      openUserProfile: { opened: false },
      questStartTimer: { success: false },
      requestProxyTicketRefresh: { ticket: "mock" },
      setConfig: { use_interactive_pip: false },
      shareLink: { success: false, didCopyLink: false, didSendMessage: false },
      userSettingsGetLocale: { locale: "en" },
    };
    this.commands = {
      ...(Object.fromEntries(
        Object.keys(COMMANDS).map((name) => [
          name,
          async () => answers[name] ?? null,
        ]),
      ) as unknown as CommandTypes),
      ...own,
    };
    return this.commands;
  }

  ready() {
    return Promise.resolve();
  }
  async subscribe<E extends EventName>(event: E, listener: Listener<E>) {
    this.#listeners.add(event, listener as never);
    return this;
  }
  async unsubscribe<E extends EventName>(event: E, listener: Listener<E>) {
    this.#listeners.remove(event, listener as never);
    return this;
  }
  emitEvent(event: string, data: unknown) {
    this.#listeners.tell(event, data);
  }
  emitReady() {
    this.emitEvent("READY", undefined);
  }
  close(code: number, message: string) {
    console.info(`The page would close: ${message} (${code})`);
  }
}

// ----------------------------------------------- addresses of other servers

export interface Mapping {
  /** A path of your own address: `/api`, `/cdn/{name}` */
  prefix: string;
  /** The host it stands for: `api.example.com`, `{name}.example.com/v1` */
  target: string;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `url` where a mapping has its host, at the page's own address; else as it is */
export function attemptRemap({
  url,
  mappings,
}: {
  url: URL;
  mappings: readonly Mapping[];
}): URL {
  const socket = url.protocol === "ws:" || url.protocol === "wss:";
  if (!socket && url.protocol !== "http:" && url.protocol !== "https:")
    return url;
  if (url.host === location.host) return url;
  for (const { prefix, target } of mappings) {
    const bare = withoutTrailingSlashes(target.replace(/^[a-z]+:\/\//i, ""));
    const slash = bare.indexOf("/");
    const host = slash < 0 ? bare : bare.slice(0, slash);
    const path = slash < 0 ? "" : bare.slice(slash);
    const found: string[] = [];
    // the whole host, not a part of it
    const pattern = host
      .split(/(\{[a-z]+\})/i)
      .map((part) => {
        if (!/^\{[a-z]+\}$/i.test(part)) return escape(part);
        found.push(part);
        return "([\\w-]+)";
      })
      .join("");
    const match = new RegExp(`^${pattern}$`, "i").exec(url.host);
    if (!match) continue;
    if (path && url.pathname !== path && !url.pathname.startsWith(`${path}/`))
      continue;
    let own = prefix;
    found.forEach((name, i) => {
      own = own.replaceAll(name, match[i + 1]);
    });
    const mapped = new URL(url.href);
    mapped.protocol = socket
      ? location.protocol === "https:"
        ? "wss:"
        : "ws:"
      : location.protocol;
    mapped.host = location.host;
    if (!location.port) mapped.port = "";
    mapped.username = mapped.password = "";
    mapped.pathname = `/${own}/${url.pathname.slice(path.length)}`.replace(
      /\/{2,}/g,
      "/",
    );
    return mapped;
  }
  return url;
}

export interface PatchUrlMappingsConfig {
  patchFetch?: boolean;
  patchWebSocket?: boolean;
  patchXhr?: boolean;
  patchSrcAttributes?: boolean;
}

/**
 * Sends what the page asks of other hosts to your own address instead: for
 * libraries that write such addresses themselves. Enter the same mappings for
 * your activity in Zrzur; no other host is ever reached from the page.
 */
export function patchUrlMappings(
  mappings: readonly Mapping[],
  {
    patchFetch = true,
    patchWebSocket = true,
    patchXhr = true,
    patchSrcAttributes = false,
  }: PatchUrlMappingsConfig = {},
) {
  if (typeof window === "undefined") return;
  const own = (address: string | URL) => {
    try {
      return attemptRemap({
        url: new URL(address, document.baseURI),
        mappings,
      }).href;
    } catch {
      // not an address: whoever gets it says so
      return String(address);
    }
  };

  if (patchFetch) {
    const real = window.fetch;
    window.fetch = (input, init) => {
      if (!(input instanceof Request)) return real(own(input), init);
      const to = own(input.url);
      return real(to === input.url ? input : new Request(to, input), init);
    };
  }
  if (patchWebSocket) {
    window.WebSocket = class extends WebSocket {
      constructor(address: string | URL, protocols?: string | string[]) {
        super(own(address), protocols);
      }
    };
  }
  if (patchXhr) {
    const real = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (
      this: XMLHttpRequest,
      method: string,
      address: string | URL,
      ...rest: unknown[]
    ) {
      // left out is not the same as undefined: that would be a waiting request
      const all = rest.length ? rest : [true];
      return (real as (...all: unknown[]) => void).call(
        this,
        method,
        own(address),
        ...all,
      );
    };
  }
  if (patchSrcAttributes) {
    const change = (node: Node) => {
      if (!(node instanceof HTMLElement)) return;
      const now = node.getAttribute("src");
      const to = now && own(now);
      if (!to || new URL(now, document.baseURI).href === to) return;
      if (!(node instanceof HTMLScriptElement))
        return node.setAttribute("src", to);
      // a script loads once; with another address it has to be a new one
      const again = document.createElement("script");
      for (const { name, value } of node.attributes)
        if (name !== "src") again.setAttribute(name, value);
      again.src = to;
      node.replaceWith(again);
    };
    const all = (node: Node) => {
      change(node);
      if (node instanceof Element)
        node.querySelectorAll("[src]").forEach(change);
    };
    new MutationObserver((news) => {
      for (const { type, target, addedNodes } of news)
        if (type === "attributes") change(target);
        else addedNodes.forEach(all);
    }).observe(document, {
      attributeFilter: ["src"],
      childList: true,
      subtree: true,
    });
    document.querySelectorAll("[src]").forEach(change);
  }
}
