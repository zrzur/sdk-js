/**
 * A web page inside Zrzur: who has it open, in which language, and the few
 * things it may ask the app for. Runs in the browser only, needs nothing else,
 * and is one file, so a page without a build step can load it as it is.
 *
 * It speaks the same messages as Discord's Embedded App SDK (`[op, { cmd, args,
 * evt, nonce }]` between the page and the window around it) and contains none
 * of its code.
 *
 * ```js
 * import { RoomApp } from "@zrzur/sdk/activities";
 *
 * const app = new RoomApp("01J…"); // the bot's id
 * await app.ready();
 * app.on("participants", (people) => draw(people));
 * ```
 */

const HANDSHAKE = 0;
const FRAME = 1;
const CLOSE = 2;

/** The app leaves out longer messages, and more than about 50 a second */
const MAX_MESSAGE = 64 * 1024;
const BURST = 100;
const PER_SECOND = 40;

/** What a person can allow the activity, besides their name and picture */
export type ActivityPermission =
  "voice.read" | "place.read" | "presence.write" | "friends.read";

/** Someone in the activity */
export interface Participant {
  /** Their id in this activity: the same every time, another one elsewhere */
  readonly id: string;
  readonly name: string;
  /** Address of their picture, or `null`. It works inside the activity only. */
  readonly avatar: string | null;
}

/** How much room the page has: all of it, a small picture, or one tile of several */
export type ActivityLayout = "focused" | "small" | "grid";

export interface ActivityEvents {
  /** Who has it open now, after somebody came or left */
  participants: readonly Participant[];
  layout: ActivityLayout;
  /** The person's language in Zrzur changed (`ar`, `de`, `zh-Hans` …) */
  language: string;
  /** What the person allows now: they can take it back at any time */
  permissions: readonly ActivityPermission[];
  /**
   * Somebody starts or stops speaking. Only with `voice.read`, and only about
   * people who allowed it themselves; without it, nothing comes.
   */
  speaking: { id: string; speaking: boolean };
  /** Zrzur ends the page: save now. No command works after this. */
  close: { code: number; message: string };
  /** Any event as it came, for those this class has no name for */
  event: { evt: string; data: unknown };
}

/**
 * What signing in tells: `identify` who the person is on Zrzur, `servers.read`
 * the list of their servers
 */
export type ActivityScope = "identify" | "servers.read";

/** For your own server: only it can turn the code into who somebody is */
export interface SignInCode {
  /** Good for a minute, once */
  code: string;
  /** `code_verifier` of the exchange (PKCE) */
  codeVerifier: string;
}

/** Numbers in `ActivityError.code` that Zrzur answers (as on Discord) */
export const ActivityErrorCode = {
  /** Something in the command is wrong, or another question is still open */
  InvalidPayload: 4000,
  /** Zrzur doesn't have this command: roles, quests … */
  InvalidCommand: 4002,
  /** Zrzur doesn't have this event */
  InvalidEvent: 4004,
  /** Another server than the one the activity is in */
  InvalidServer: 4003,
  /** Another room than the one the activity is in */
  InvalidRoom: 4005,
  /** The person has not allowed it */
  NotAllowed: 4006,
  /** The id is not this activity's bot */
  InvalidApp: 4007,
  InvalidToken: 4009,
  /** Nobody in the activity has this id */
  InvalidUser: 4010,
} as const;

/** A friend who plays the activity too */
export interface ActivityFriend {
  /** Their number in this activity */
  id: string;
  name: string;
  /** In this session now */
  here: boolean;
}

/** The room the activity is in, for who allowed `place.read` */
export interface ActivityPlace {
  /** `null` in a private chat or group */
  readonly server: { readonly id: string; readonly name: string } | null;
  readonly room: {
    readonly id: string;
    readonly name: string;
    readonly topic: string | null;
  };
  /** The person's name in this server, if they have one there */
  readonly nickname: string | null;
}

/** Somebody's microphone and sound, for who allowed `voice.read` */
export interface ActivityVoice {
  readonly id: string;
  readonly muted: boolean;
  readonly deafened: boolean;
}

/** What the person's profile shows of the game: plain text, no addresses */
export interface Playing {
  /** What is played: "Dungeon 3" */
  details?: string;
  /** How it stands: "In a group" */
  state?: string;
  since?: Date;
  until?: Date;
  /** How many of how many: `[2, 4]` */
  party?: readonly [number, number];
}

/** Why a command failed */
export class ActivityError extends Error {
  override name = "ActivityError";
  constructor(
    /**
     * A number from Zrzur (`ActivityErrorCode`), or `"NotInside"` (the page is
     * not open in Zrzur), `"Timeout"` (no answer to the handshake, or no launch
     * token), `"TooLarge"` (the command is over 64 KB) or `"Closed"` (the activity is over)
     */
    readonly code: number | "NotInside" | "Timeout" | "TooLarge" | "Closed",
    message: string,
    /** The command that failed */
    readonly command?: string,
  ) {
    super(message);
  }
}

export interface RoomAppOptions {
  /** Milliseconds `ready()` waits for Zrzur (default 15000) */
  timeout?: number;
}

type Listener<E extends keyof ActivityEvents> = (
  value: ActivityEvents[E],
) => unknown;
type Waiting = {
  cmd: string;
  resolve(data: unknown): void;
  reject(error: ActivityError): void;
};
type Fields = Record<string, unknown>;

const LAYOUTS: readonly ActivityLayout[] = ["focused", "small", "grid"];
const RIGHT_TO_LEFT = /^(ar|arc|ckb|dv|fa|he|iw|ps|sd|ug|ur|yi)\b/i;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textOf = (value: unknown) =>
  typeof value === "string" && value ? value : null;
const permissionsOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (p): p is ActivityPermission => typeof p === "string",
  );

/** A picture, only from the activity's own address */
function pictureOf(value: unknown): string | null {
  const path = textOf(value);
  if (!path) return null;
  try {
    const url = new URL(path, location.origin);
    return url.origin === location.origin ? url.href : null;
  } catch {
    return null;
  }
}

function personOf(value: unknown): Participant | null {
  if (!isFields(value)) return null;
  const id = textOf(value.id);
  if (!id) return null;
  return Object.freeze({
    id,
    name: textOf(value.global_name) ?? textOf(value.username) ?? "",
    avatar: pictureOf(value.avatar_url),
  });
}

const peopleOf = (value: unknown): readonly Participant[] =>
  Object.freeze(
    (Array.isArray(value) ? value : [])
      .map(personOf)
      .filter((person) => person !== null),
  );

/** The page's side of an activity. Make one, as early as possible. */
export class RoomApp {
  /** Whether the page is open in Zrzur. Otherwise `ready()` fails at once. */
  readonly inside: boolean;
  /** The session: people with the same one are together */
  readonly instanceId: string | null;
  /** Where it runs: a voice room or text channel. In a private chat or group a number made for your activity */
  readonly channelId: string | null;
  /** The server's id; `null` in a private chat or group */
  readonly serverId: string | null;
  /** From a shared link: what your page gave `share()`. Anybody can write one: check it */
  readonly customId: string | null;
  /** From a shared link: who shared it, by their number here. `null` when the link is older than 7 days */
  readonly referrerId: string | null;
  readonly platform: "desktop" | "mobile";

  #user: Participant | null = null;
  #launchToken: string | null = null;
  #participants: readonly Participant[] = Object.freeze([]);
  #permissions: readonly ActivityPermission[] = Object.freeze([]);
  #language: string;
  #layout: ActivityLayout = "focused";

  #state: "waiting" | "ready" | "closed" = "waiting";
  #ready: Promise<this>;
  #settle!: { resolve(app: RoomApp): void; reject(error: Error): void };
  #timer: ReturnType<typeof setTimeout> | undefined;
  #listeners = new Map<string, Set<(value: never) => unknown>>();
  #waiting = new Map<string, Waiting>();
  #host = window.parent;
  #hearsSpeaking = false;
  #speaking = new Set<string>();
  #tokens = BURST;
  #paid = Date.now();

  /** `appId` is the bot's id */
  constructor(
    readonly appId: string,
    options: RoomAppOptions = {},
  ) {
    const query = new URLSearchParams(location.search);
    const frame = query.get("frame_id");
    this.instanceId = query.get("instance_id");
    this.channelId = query.get("channel_id");
    this.serverId = query.get("guild_id");
    this.customId = query.get("custom_id");
    this.referrerId = query.get("referrer_id");
    this.platform = query.get("platform") === "mobile" ? "mobile" : "desktop";
    this.#language = query.get("lang") || navigator.language || "en";
    this.inside = !!frame && this.#host !== window;

    this.#ready = new Promise<this>((resolve, reject) => {
      this.#settle = { resolve: resolve as (app: RoomApp) => void, reject };
    });
    // a page that never calls ready() has no unhandled rejection
    this.#ready.catch(() => {});

    if (!this.inside) {
      this.#end("NotInside", "This page is not open in Zrzur");
      return;
    }
    addEventListener("message", this.#hear);
    this.#timer = setTimeout(
      () => this.#end("Timeout", "Zrzur did not answer"),
      options.timeout ?? 15_000,
    );
    this.#post(HANDSHAKE, {
      v: 1,
      encoding: "json",
      client_id: appId,
      frame_id: frame,
      sdk_version: "zrzur-1",
    });
  }

  /** Resolves once Zrzur answered: `user`, `launchToken` and the rest are there */
  ready(): Promise<this> {
    return this.#ready;
  }

  /** The person at this screen */
  get user() {
    return this.#user;
  }
  /**
   * A signed statement of who this is, for your own server: valid two minutes
   * and once (`verifyLaunchToken` in `@zrzur/sdk/bot`). Never trust a name or an
   * id the page sends without it.
   */
  get launchToken() {
    return this.#launchToken;
  }
  /** Everybody who has it open, this person too */
  get participants() {
    return this.#participants;
  }
  get permissions() {
    return this.#permissions;
  }
  get layout() {
    return this.#layout;
  }
  /** The person's language in Zrzur, such as `ar` or `zh-Hans` */
  get language() {
    return this.#language;
  }
  /** Where a line starts in that language: `<html dir>` */
  get direction(): "ltr" | "rtl" {
    return RIGHT_TO_LEFT.test(this.#language) ? "rtl" : "ltr";
  }

  /** Whether the person allowed this */
  has(permission: ActivityPermission) {
    return this.#permissions.includes(permission);
  }

  /** Listen; returns a function that stops it */
  on<E extends keyof ActivityEvents>(event: E, listener: Listener<E>) {
    let all = this.#listeners.get(event);
    if (!all) this.#listeners.set(event, (all = new Set()));
    all.add(listener as (value: never) => unknown);
    if (event === "speaking") this.#followSpeaking();
    return () => this.off(event, listener);
  }

  off<E extends keyof ActivityEvents>(event: E, listener: Listener<E>) {
    this.#listeners.get(event)?.delete(listener as (value: never) => unknown);
    if (event === "speaking") this.#followSpeaking();
  }

  /**
   * Ask the person for more, with Zrzur's own box. Only what the activity
   * registered. Resolves with everything they allow now; a no is no error.
   * Ask when it is needed, not at the start.
   */
  async askPermissions(...permissions: ActivityPermission[]) {
    const data = await this.command("ZRZUR_ASK_PERMISSIONS", { permissions });
    this.#allow(isFields(data) ? data.permissions : []);
    return this.#permissions;
  }

  /**
   * A new launch token, when the first is used or too old: your server started
   * again, or the connection to it was lost. At most one every five seconds,
   * counted from the last answer. Throws `"Timeout"` without one.
   */
  async newLaunchToken(): Promise<string> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new ActivityError(
              "Timeout",
              "Zrzur gave no token in time",
              "ZRZUR_LAUNCH_TOKEN",
            ),
          ),
        TOKEN_WAIT_MS,
      );
    });
    const data = await Promise.race([
      this.command("ZRZUR_LAUNCH_TOKEN"),
      late,
    ]).finally(() => clearTimeout(timer));
    const token = isFields(data) ? textOf(data.launch_token) : null;
    if (!token)
      throw new ActivityError(
        ActivityErrorCode.InvalidPayload,
        "Zrzur sent no token",
        "ZRZUR_LAUNCH_TOKEN",
      );
    return (this.#launchToken = token);
  }

  /**
   * Sign the person in with their Zrzur account: Zrzur asks in its own box,
   * once. Call it from a button. You get a code for your own server, which
   * exchanges it at `/oauth2/token`. Throws with code 4000 when the person said
   * no: the activity goes on without.
   */
  async signIn(...scopes: ActivityScope[]): Promise<SignInCode> {
    const base64url = (bytes: Uint8Array) =>
      btoa(String.fromCharCode(...bytes))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replaceAll("=", "");
    const codeVerifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(codeVerifier),
    );
    const data = await this.command("AUTHORIZE", {
      client_id: this.appId,
      response_type: "code",
      scope: scopes.length ? scopes : ["identify"],
      code_challenge: base64url(new Uint8Array(digest)),
      code_challenge_method: "S256",
    });
    const code = isFields(data) ? textOf(data.code) : null;
    if (!code)
      throw new ActivityError(
        ActivityErrorCode.InvalidPayload,
        "Zrzur sent no code",
        "AUTHORIZE",
      );
    return { code, codeVerifier };
  }

  /** Open a web page outside. Zrzur asks the person; `false` when they said no. */
  async openLink(url: string | URL): Promise<boolean> {
    const data = await this.command("OPEN_EXTERNAL_LINK", { url: String(url) });
    return isFields(data) && data.opened === true;
  }

  /** The server and the room. Needs `place.read`. */
  async place(): Promise<ActivityPlace> {
    const [room, server, member] = (
      await Promise.all([
        this.command("GET_CHANNEL", { channel_id: this.channelId }),
        // there is none in a private chat
        this.serverId
          ? this.command("GET_GUILD", { guild_id: this.serverId })
          : null,
        this.serverId
          ? this.command("GET_CURRENT_USER_GUILD_MEMBER", {
              guild_id: this.serverId,
            })
          : null,
      ])
    ).map((data) => (isFields(data) ? data : {}));
    return {
      server: this.serverId
        ? { id: textOf(server.id) ?? "", name: textOf(server.name) ?? "" }
        : null,
      room: {
        id: textOf(room.id) ?? "",
        name: textOf(room.name) ?? "",
        topic: textOf(room.topic),
      },
      nickname: textOf(member.nick),
    };
  }

  /**
   * Follow microphones and sound: called with everybody now, and with each one
   * that changes. Needs `voice.read`, and is only about people who allowed it
   * themselves. Returns a function that stops it.
   */
  async followVoice(listener: (voice: ActivityVoice) => unknown) {
    const tell = (value: unknown) => {
      if (!isFields(value) || !isFields(value.user)) return;
      const id = textOf(value.user.id);
      const state = isFields(value.voice_state) ? value.voice_state : {};
      if (id)
        listener({
          id,
          muted: state.self_mute === true || state.mute === true,
          deafened: state.self_deaf === true || state.deaf === true,
        });
    };
    const args = { channel_id: this.channelId };
    const stop = this.on("event", ({ evt, data }) => {
      if (evt === "VOICE_STATE_UPDATE") tell(data);
    });
    try {
      await this.command("SUBSCRIBE", args, "VOICE_STATE_UPDATE");
    } catch (error) {
      stop();
      throw error;
    }
    return stop;
  }

  /**
   * Say on the person's profile what they play; `null` takes it away. Needs
   * `presence.write`. It ends by itself with the activity. Addresses and
   * mentions are left out, longer text is cut at 128 letters.
   */
  async setPlaying(playing: Playing | null): Promise<void> {
    const { details, state, since, until, party } = playing ?? {};
    await this.command("SET_ACTIVITY", {
      activity: playing && {
        details,
        state,
        timestamps: { start: since?.getTime(), end: until?.getTime() },
        party: party && { size: party },
      },
    });
  }

  /**
   * Let the person choose a picture from their computer, in Zrzur's own box.
   * `null` when they don't. It is a `data:` address: show it as it is, or send
   * `await (await fetch(address)).blob()` to your server.
   */
  async choosePicture(): Promise<string | null> {
    const data = await this.#orNo("INITIATE_IMAGE_UPLOAD", {});
    return isFields(data) ? textOf(data.image_url) : null;
  }

  /**
   * Offer to send a picture of the game to a chat: a path of your own address
   * (`/shots/7.png`), or a small `data:` one. The person sees it and chooses
   * where to; `false` when they don't.
   */
  async sharePicture(address: string): Promise<boolean> {
    const args = { mediaUrl: address };
    return (await this.#orNo("OPEN_SHARE_MOMENT_DIALOG", args)) !== false;
  }

  /**
   * Offer to send an invite with these words; `false` when the person doesn't.
   * Whoever comes by it has your `customId` and the sender's number in
   * `app.customId` and `app.referrerId`. `linkId`: a link with a title and a
   * picture of its own, which your server made with
   * `client.createActivityLink()`; it opens the activity wherever they are.
   */
  async share(
    message: string,
    options: { customId?: string; linkId?: string } = {},
  ): Promise<boolean> {
    const data = await this.command("SHARE_LINK", {
      message,
      custom_id: options.customId,
      link_id: options.linkId,
    });
    return isFields(data) && data.success === true;
  }

  /** Show the Zrzur profile of somebody in the activity */
  async openProfile(id: string): Promise<void> {
    await this.command("OPEN_USER_PROFILE", { user_id: id });
  }

  /** Friends who play it too and allowed `friends.read` as well: often nobody. Needs `friends.read` */
  async friends(): Promise<ActivityFriend[]> {
    const data = await this.command("GET_RELATIONSHIPS");
    const all: unknown = isFields(data) ? data.relationships : null;
    return (Array.isArray(all) ? all : []).flatMap(
      (one: unknown) => friendOf(one) ?? [],
    );
  }

  /**
   * The same list now, and again after every change: a friend came, went, or
   * allowed it since. Returns a function that stops it. Needs `friends.read`
   */
  async followFriends(listener: (friends: ActivityFriend[]) => unknown) {
    let all: ActivityFriend[] | null = null;
    const stop = this.on("event", ({ evt, data }) => {
      const friend = evt === "RELATIONSHIP_UPDATE" ? friendOf(data) : null;
      if (!all || !friend) return;
      all = all.filter((f) => f.id !== friend.id);
      // 0: no friend any more, or they took it back
      if (isFields(data) && data.type !== 0) all.push(friend);
      listener(all);
    });
    try {
      await this.command("SUBSCRIBE", {}, "RELATIONSHIP_UPDATE");
      all = await this.friends();
    } catch (error) {
      stop();
      throw error;
    }
    listener(all);
    return stop;
  }

  /** A no of the person is an answer, not an error */
  async #orNo(cmd: string, args: object): Promise<unknown> {
    try {
      return await this.command(cmd, args);
    } catch (error) {
      const no =
        error instanceof ActivityError &&
        /^(No picture was chosen|The person didn't)/.test(error.message);
      if (no) return false;
      throw error;
    }
  }

  /** Show Zrzur's box to invite others. Who is invited stays with the person. */
  async invite(): Promise<void> {
    await this.command("OPEN_INVITE_DIALOG");
  }

  /** Leave the activity, for this person. The page is closed. */
  close(message = "") {
    if (this.#state === "closed") return;
    if (this.inside)
      this.#post(CLOSE, { code: 1000, message: message.slice(0, 120) });
    this.#end("Closed", "The page left the activity");
  }

  /**
   * Any command by its name, for those this class has no method for. What Zrzur
   * doesn't have is refused with error 4002. Waits until the page is ready.
   */
  async command(cmd: string, args: object = {}, evt?: string) {
    await this.#ready;
    const nonce = crypto.randomUUID();
    const message = { cmd, args, evt, nonce };
    // the app would leave it out, and this would wait for ever
    if (new Blob([JSON.stringify([FRAME, message])]).size > MAX_MESSAGE)
      throw new ActivityError("TooLarge", `${cmd} is over 64 KB`, cmd);
    await this.#turn();
    if (this.#state === "closed")
      throw new ActivityError("Closed", "The activity is over", cmd);
    return new Promise<unknown>((resolve, reject) => {
      this.#waiting.set(nonce, { cmd, resolve, reject });
      this.#post(FRAME, message);
    });
  }

  /** Not faster than the app reads */
  #turn(): Promise<void> | undefined {
    const now = Date.now();
    this.#tokens = Math.min(
      BURST,
      this.#tokens + (Math.max(0, now - this.#paid) / 1000) * PER_SECOND,
    );
    this.#paid = now;
    this.#tokens -= 1;
    if (this.#tokens >= 0) return undefined;
    const wait = (-this.#tokens / PER_SECOND) * 1000;
    return new Promise((resolve) => setTimeout(resolve, wait));
  }

  #post(op: number, data: object) {
    // only to the window of our own address around this page
    this.#host.postMessage([op, data], location.origin);
  }

  #tell<E extends keyof ActivityEvents>(event: E, value: ActivityEvents[E]) {
    for (const listener of [...(this.#listeners.get(event) ?? [])]) {
      try {
        (listener as Listener<E>)(value);
      } catch (error) {
        // a listener that fails doesn't stop the others
        reportError(error);
      }
    }
  }

  #end(code: "NotInside" | "Timeout" | "Closed", message: string) {
    this.#state = "closed";
    clearTimeout(this.#timer);
    removeEventListener("message", this.#hear);
    this.#settle.reject(new ActivityError(code, message));
    for (const { cmd, reject } of this.#waiting.values())
      reject(new ActivityError(code, message, cmd));
    this.#waiting.clear();
  }

  #hear = (event: MessageEvent) => {
    // only the window around this page, and only from our own address: a frame
    // inside the page, or another site, could send the same words
    if (event.source !== this.#host || event.origin !== location.origin) return;
    if (!Array.isArray(event.data)) return;
    const [op, message] = event.data as unknown[];
    if (!isFields(message)) return;
    if (op === CLOSE) {
      const code = typeof message.code === "number" ? message.code : 1006;
      const reason = textOf(message.message) ?? "The activity is over";
      this.#end("Closed", `${reason} (${code})`);
      this.#tell("close", { code, message: reason });
    } else if (op === FRAME) {
      if (message.cmd === "DISPATCH")
        this.#dispatch(textOf(message.evt) ?? "", message.data);
      else this.#answer(message);
    }
  };

  #answer({ cmd, evt, data, nonce }: Fields) {
    const waiting =
      typeof nonce === "string" ? this.#waiting.get(nonce) : undefined;
    if (!waiting || waiting.cmd !== cmd) return;
    this.#waiting.delete(nonce as string);
    if (evt !== "ERROR") return waiting.resolve(data);
    const error = isFields(data) ? data : {};
    waiting.reject(
      new ActivityError(
        typeof error.code === "number" ? error.code : 4000,
        textOf(error.message) ?? "Zrzur refused the command",
        waiting.cmd,
      ),
    );
  }

  #dispatch(evt: string, value: unknown) {
    const data = isFields(value) ? value : {};
    if (evt === "READY") return this.#start(data);
    if (this.#state !== "ready") return;
    this.#tell("event", { evt, data: value });
    switch (evt) {
      case "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE":
        this.#participants = peopleOf(data.participants);
        this.#tell("participants", this.#participants);
        // who left no longer speaks
        for (const id of this.#speaking)
          if (!this.#participants.some((person) => person.id === id))
            this.#speaks(id, false);
        return;
      case "ACTIVITY_LAYOUT_MODE_UPDATE": {
        const layout = LAYOUTS[data.layout_mode as number];
        if (!layout || layout === this.#layout) return;
        this.#layout = layout;
        return this.#tell("layout", layout);
      }
      case "ZRZUR_LANGUAGE_UPDATE": {
        const language = textOf(data.language);
        if (!language || language === this.#language) return;
        this.#language = language;
        return this.#tell("language", language);
      }
      case "ZRZUR_PERMISSIONS_UPDATE":
        return this.#allow(data.permissions);
      case "SPEAKING_START":
      case "SPEAKING_STOP": {
        const id = textOf(data.user_id);
        if (id && this.#hearsSpeaking)
          this.#speaks(id, evt === "SPEAKING_START");
      }
    }
  }

  #start(data: Fields) {
    if (this.#state !== "waiting") return;
    const zrzur = isFields(data.zrzur) ? data.zrzur : {};
    this.#participants = peopleOf(zrzur.participants);
    const user = personOf(data.user);
    // the list has the picture, READY's `user` doesn't
    this.#user = this.#participants.find((p) => p.id === user?.id) ?? user;
    this.#launchToken = textOf(zrzur.launch_token);
    this.#language = textOf(zrzur.language) ?? this.#language;
    this.#permissions = Object.freeze(permissionsOf(zrzur.permissions));
    this.#state = "ready";
    clearTimeout(this.#timer);
    this.#settle.resolve(this);
    for (const evt of [
      "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE",
      "ACTIVITY_LAYOUT_MODE_UPDATE",
      "ZRZUR_LANGUAGE_UPDATE",
      "ZRZUR_PERMISSIONS_UPDATE",
    ])
      this.command("SUBSCRIBE", {}, evt).catch(() => {});
    this.#followSpeaking();
  }

  #allow(value: unknown) {
    const now = permissionsOf(value);
    const before = this.#permissions;
    if (now.length === before.length && now.every((p) => before.includes(p)))
      return;
    this.#permissions = Object.freeze(now);
    this.#tell("permissions", this.#permissions);
    this.#followSpeaking();
  }

  #speaks(id: string, speaking: boolean) {
    if (this.#speaking.has(id) === speaking) return;
    if (speaking) this.#speaking.add(id);
    else this.#speaking.delete(id);
    this.#tell("speaking", { id, speaking });
  }

  /** Asks for the speaking events while somebody listens and the person allows it */
  #followSpeaking() {
    if (this.#state !== "ready") return;
    const wanted =
      !!this.#listeners.get("speaking")?.size && this.has("voice.read");
    if (wanted === this.#hearsSpeaking) return;
    this.#hearsSpeaking = wanted;
    const args = { channel_id: this.channelId };
    for (const evt of ["SPEAKING_START", "SPEAKING_STOP"])
      this.command(wanted ? "SUBSCRIBE" : "UNSUBSCRIBE", args, evt).catch(
        () => {},
      );
    // taken back: nobody is left as "speaking" on the screen
    if (!wanted) for (const id of [...this.#speaking]) this.#speaks(id, false);
  }
}

/* The live connection to the developer's own server: serveActivity() */

/** As in `serveActivity`: bytes of one message, and Zrzur's gateway takes 150 a second */
const LIVE_MAX = 16 * 1024;
const LIVE_BURST = 200;
const LIVE_PER_SECOND = 125;
/** More than this waits for its turn: something sends far too much */
const LIVE_QUEUE = 400;
/** The server says something every 25 seconds: this long nothing is a dead line */
const LIVE_SILENCE_MS = 60_000;
/** A friend as `GET_RELATIONSHIPS` and `RELATIONSHIP_UPDATE` say them */
function friendOf(one: unknown): ActivityFriend | null {
  const user = isFields(one) ? one.user : null;
  const id = isFields(user) ? textOf(user.id) : null;
  if (!isFields(one) || !isFields(user) || !id) return null;
  const name = textOf(user.global_name) ?? textOf(user.username) ?? id;
  return { id, name, here: one.here === true };
}

/** Zrzur gives a new launch token at most this often */
const TOKEN_EVERY_MS = 5_000;
/** The app gives up on its own question after 15 seconds */
const TOKEN_WAIT_MS = 20_000;
const AGAIN_MS = [1000, 2000, 5000, 10_000, 20_000];

/**
 * The words of the person's language, out of `{ en: …, ar: …, "zh-Hans": … }`.
 * `de-AT` finds `de`, `zh-CN` finds `zh-Hans`, and everything else `en`.
 */
export function textsFor<T>(
  all: Record<string, T>,
  language: string = navigator.language,
): T {
  const short = language.toLowerCase().split(/[-_]/)[0];
  const names = [language, short, short === "zh" ? "zh-Hans" : "en", "en"];
  const found = names.find((name) => Object.hasOwn(all, name));
  return all[found ?? Object.keys(all)[0]];
}

const OUTSIDE = {
  en: "Open this in a voice room on Zrzur",
  ar: "افتح هذه الصفحة في غرفة صوتية على زرزور",
  de: "Öffne das in einem Sprachraum auf Zrzur",
  fr: "Ouvre ceci dans un salon vocal sur Zrzur",
  es: "Abre esto en una sala de voz de Zrzur",
  ru: "Открой это в голосовой комнате Zrzur",
  "zh-Hans": "请在 Zrzur 的语音房间中打开",
};

/** `open`, `lost` (it comes back by itself), or `over` for good */
export type LiveConnection = "open" | "lost" | "over";

export interface ActivityRoomEvents<S> {
  /**
   * Anything to draw changed: the state, the people, the connection or the
   * language. One listener for this is enough for most pages.
   */
  change: void;
  state: S;
  people: readonly Participant[];
  connection: LiveConnection;
  /** What the server sent with `room.send()` or `person.send()` */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  message: any;
}

/** The page's side of a room of `serveActivity`. Made by `joinRoom()` */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export class ActivityRoom<S = any> {
  #you = "";
  #people: readonly { id: string; name: string }[] = [];
  #state!: S;
  #connection: LiveConnection = "lost";
  #listeners = new Map<string, Set<(value: never) => unknown>>();
  #socket: WebSocket | null = null;
  #token: string | null;
  #tokenAt = Date.now();
  #tries = 0;
  #again: ReturnType<typeof setTimeout> | undefined;
  #silence: ReturnType<typeof setTimeout> | undefined;
  #queue: string[] = [];
  #left = LIVE_BURST;
  #since = Date.now();
  #sending: ReturnType<typeof setTimeout> | undefined;
  #entered!: { resolve(): void; reject(error: ActivityError): void };
  /** @internal */
  readonly entered = new Promise<void>((resolve, reject) => {
    this.#entered = { resolve, reject };
  });

  /** @internal */
  constructor(
    /** Zrzur's side: `signIn()`, `invite()`, `layout` and the rest */
    readonly app: RoomApp,
    readonly address: string,
  ) {
    this.#token = app.launchToken;
    app.on("close", () => this.#over("The activity is over"));
    app.on("participants", () => {
      if (this.#connection !== "open") return;
      this.#tell("people", this.people); // a picture may have come
      this.#changed();
    });
    app.on("language", () => this.#changed());
    void this.#connect();
  }

  /** The person at this screen */
  get me(): Participant {
    return this.people.find(({ id }) => id === this.#you) ?? this.app.user!;
  }
  /** Who is in the room, in the order they came, as the server sees it */
  get people(): readonly Participant[] {
    return this.#people.map(({ id, name }) => ({
      id,
      name,
      avatar: this.app.participants.find((p) => p.id === id)?.avatar ?? null,
    }));
  }
  /** `room.state` of the server. A copy: changing it here changes nothing */
  get state(): S {
    return this.#state;
  }
  get connection() {
    return this.#connection;
  }

  /** The words of the person's language in Zrzur: see `textsFor` */
  texts<T>(all: Record<string, T>): T {
    return textsFor(all, this.app.language);
  }

  /** Listen; returns a function that stops it */
  on<E extends keyof ActivityRoomEvents<S>>(
    event: E,
    listener: (value: ActivityRoomEvents<S>[E]) => unknown,
  ) {
    let all = this.#listeners.get(event);
    if (!all) this.#listeners.set(event, (all = new Set()));
    all.add(listener);
    return () => void all.delete(listener);
  }

  /**
   * Send an object to the server: `message(room, person, …)` gets it. `false`
   * when it was not sent, because the connection is lost or far too much is
   * waiting. Nothing is sent later on its own: the state shows what counts.
   */
  send(message: object): boolean {
    const text = JSON.stringify(["message", message]);
    if (new Blob([text]).size > LIVE_MAX)
      throw new ActivityError("TooLarge", "The message is over 16 KB");
    if (this.#connection !== "open" || this.#queue.length >= LIVE_QUEUE)
      return false;
    this.#queue.push(text);
    this.#flush();
    return true;
  }

  /** Not faster than the server and Zrzur's gateway take it */
  #flush() {
    const now = Date.now();
    this.#left = Math.min(
      LIVE_BURST,
      this.#left + (Math.max(0, now - this.#since) / 1000) * LIVE_PER_SECOND,
    );
    this.#since = now;
    while (this.#queue.length && this.#left >= 1) {
      this.#left -= 1;
      this.#socket?.send(this.#queue.shift()!);
    }
    clearTimeout(this.#sending);
    if (this.#queue.length)
      this.#sending = setTimeout(() => this.#flush(), 1000 / LIVE_PER_SECOND);
  }

  #tell(event: string, value?: unknown) {
    for (const listener of [...(this.#listeners.get(event) ?? [])]) {
      try {
        (listener as (value: unknown) => unknown)(value);
      } catch (error) {
        reportError(error);
      }
    }
  }
  #changed() {
    this.#tell("change");
  }
  #connected(now: LiveConnection) {
    if (this.#connection === now) return;
    this.#connection = now;
    this.#tell("connection", now);
    this.#changed();
  }

  async #connect() {
    let token = this.#token;
    this.#token = null; // good for one connection
    if (!token) {
      const wait = this.#tokenAt + TOKEN_EVERY_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      if (this.#connection === "over") return;
      try {
        token = await this.app.newLaunchToken();
      } catch (error) {
        if ((error as ActivityError).code === "Closed")
          return this.#over("The activity is over");
        return this.#lost("Zrzur gave no new launch token");
      } finally {
        // the app counts from its answer
        this.#tokenAt = Date.now();
      }
    }
    // it may have ended while Zrzur made the token
    if ((this.#connection as LiveConnection) === "over") return;
    const socket = new WebSocket(this.address);
    this.#socket = socket;
    const mine = () => this.#socket === socket;
    this.#listen();
    socket.onopen = () => socket.send(JSON.stringify(["hello", token]));
    socket.onmessage = ({ data }) => mine() && this.#hear(data as string);
    socket.onclose = ({ code, reason }) => {
      if (!mine()) return;
      if (code === 4410) return this.#over("The session is over");
      if (code === 4409) return this.#over("It was opened in another window");
      if (code === 4403) {
        console.error(
          `Your server refuses every launch token (${reason}): check ZRZUR_BOT_ID and ZRZUR_API_URL`,
        );
        return this.#over("The server is not set up");
      }
      this.#lost(
        `The connection to your server ended (${code}${reason && ` ${reason}`})`,
      );
    };
  }

  /** Nothing heard for long: the line is dead, though nobody hung up */
  #listen() {
    clearTimeout(this.#silence);
    this.#silence = setTimeout(
      () => this.#lost("Your server says nothing"),
      LIVE_SILENCE_MS,
    );
  }

  #hear(text: string) {
    this.#listen();
    const [kind, value] = JSON.parse(text) as [string, never];
    switch (kind) {
      case "welcome": {
        const { you, people, state } = value as Fields;
        this.#you = you as string;
        this.#people = people as { id: string; name: string }[];
        this.#state = state as S;
        this.#tries = 0;
        this.#left = Math.min(this.#left, LIVE_BURST - 1);
        this.#entered.resolve();
        // the same news as always, for a page that listens to one thing only
        this.#tell("people", this.people);
        this.#tell("state", this.#state);
        return this.#connected("open");
      }
      case "people":
        this.#people = value;
        this.#tell("people", this.people);
        return this.#changed();
      case "state":
        this.#state = value;
        this.#tell("state", value);
        return this.#changed();
      case "message":
        return this.#tell("message", value);
    }
  }

  #drop() {
    clearTimeout(this.#silence);
    clearTimeout(this.#sending);
    clearTimeout(this.#again);
    this.#queue = [];
    const socket = this.#socket;
    this.#socket = null;
    socket?.close();
  }

  #lost(why: string) {
    if (this.#connection === "over") return;
    this.#drop();
    const wait = AGAIN_MS[Math.min(this.#tries++, AGAIN_MS.length - 1)];
    // not everybody at the same moment, after a server came back
    const after = wait * (1 + Math.random() * 0.3);
    console.warn(`${why}. Trying again in ${Math.round(after / 1000)} s`);
    this.#again = setTimeout(() => void this.#connect(), after);
    this.#connected("lost");
  }

  #over(why: string) {
    if (this.#connection === "over") return;
    this.#drop();
    this.#entered.reject(new ActivityError("Closed", why));
    this.#connected("over");
  }
}

/**
 * Everything a page needs for a game on `serveActivity`: starts Zrzur's side,
 * connects to your server, and connects again when the line is lost. The page's
 * `lang` and `dir` follow the person's language. Resolves once the room is there.
 * Somebody who opens your address in a browser reads where to open it instead.
 *
 * ```js
 * import { APP_ID, joinRoom } from "./zrzur.js";
 *
 * const room = await joinRoom(APP_ID);
 * room.on("change", draw);
 * draw();
 * ```
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function joinRoom<S = any>(
  appId: string,
): Promise<ActivityRoom<S>> {
  const page = document.documentElement;
  const zrzur = new RoomApp(appId);
  if (!zrzur.inside) {
    document.body.textContent = textsFor(OUTSIDE);
    page.dir = RIGHT_TO_LEFT.test(navigator.language) ? "rtl" : "ltr";
  }
  const app = await zrzur.ready();
  const speak = () => {
    page.lang = app.language;
    page.dir = app.direction;
  };
  speak();
  app.on("language", speak);
  // beside the page, wherever that is; `ws` and `http` go together
  const live = new URL("live", location.href);
  live.protocol = live.protocol === "https:" ? "wss:" : "ws:";
  const room = new ActivityRoom<S>(app, live.href);
  await room.entered;
  return room;
}
