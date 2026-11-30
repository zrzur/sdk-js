import type * as APITypes from "../../api/types.js";
import type { Client } from "../client.js";
import { warnUnsupported } from "../unsupported.js";

import { Base, ulidTimestamp } from "./base.js";
import type { MessagePayload } from "./payload.js";

/** Read through a variable so bundlers for browsers leave it alone */
const NODE_FS = "node:fs/promises";

/** discord.js's statuses */
export type PresenceStatus =
  "online" | "idle" | "dnd" | "invisible" | "offline";

/** discord.js's activity types; Zrzur shows the text only */
export const ActivityType = {
  Playing: 0,
  Streaming: 1,
  Listening: 2,
  Watching: 3,
  Custom: 4,
  Competing: 5,
} as const;
export type ActivityType = (typeof ActivityType)[keyof typeof ActivityType];

const TO_ZRZUR: Record<string, APITypes.Presence> = {
  online: "Online",
  idle: "Idle",
  dnd: "Busy",
  invisible: "Invisible",
  offline: "Invisible",
};

/** Zrzur's presence in discord.js's words (Focus and Busy are both `dnd`) */
export function statusOf(
  user: Pick<APITypes.User, "online" | "status">,
): PresenceStatus {
  if (!user.online) return "offline";
  switch (user.status?.presence) {
    case "Idle":
      return "idle";
    case "Busy":
    case "Focus":
      return "dnd";
    case "Invisible":
      return "offline";
    default:
      return "online";
  }
}

/** A user's presence: status and status text (needs the GuildPresences intent) */
export class Presence {
  constructor(
    readonly user: User,
    readonly status: PresenceStatus,
    /** The status text as a custom activity, as discord.js shows it */
    readonly activities: {
      name: string;
      type: ActivityType;
      state: string;
      emoji: string | null;
    }[],
  ) {}
  get userId() {
    return this.user.id;
  }
  /** Zrzur's own value: Online, Idle, Focus, Busy or Invisible */
  get zrzurPresence() {
    return this.user.raw.status?.presence ?? null;
  }
  equals(other: Presence | null) {
    return (
      !!other &&
      other.status === this.status &&
      other.activities[0]?.state === this.activities[0]?.state
    );
  }
}

/** A Zrzur user */
export class User extends Base<APITypes.User> {
  get id() {
    return this.raw._id;
  }
  get username() {
    return this.raw.username;
  }
  get discriminator() {
    return this.raw.discriminator;
  }
  /** The display name the user chose (discord.js's `globalName`) */
  get globalName() {
    return this.raw.display_name ?? null;
  }
  /** Display name, else username */
  get displayName() {
    return this.raw.display_name ?? this.raw.username;
  }
  /** `username#discriminator`, as Zrzur shows a full name */
  get tag() {
    return `${this.raw.username}#${this.raw.discriminator}`;
  }
  get bot() {
    return !!this.raw.bot;
  }
  /** Zrzur's official accounts */
  get system() {
    return !!this.raw.official;
  }
  /** Id of the avatar file, or null */
  get avatar() {
    return this.raw.avatar?._id ?? null;
  }
  get flags() {
    return this.raw.flags ?? 0;
  }
  get createdTimestamp() {
    return ulidTimestamp(this.id);
  }
  get createdAt() {
    return new Date(this.createdTimestamp);
  }
  /** The user's presence (offline without the GuildPresences intent) */
  get presence() {
    const text = this.raw.status?.text;
    return new Presence(
      this,
      statusOf(this.raw),
      text
        ? [
            {
              name: "Custom Status",
              type: ActivityType.Custom,
              state: text,
              emoji: this.raw.status?.emoji ?? null,
            },
          ]
        : [],
    );
  }
  /** Whether this is only an id (the API object was not seen) */
  get partial() {
    return !this.raw.username;
  }
  avatarURL(_options?: { size?: number; extension?: string }) {
    return this.raw.avatar
      ? `${this.client.cdnUrl}/avatars/${this.raw.avatar._id}`
      : null;
  }
  get defaultAvatarURL() {
    return `${this.client.rest.baseURL}/users/${this.id}/default_avatar`;
  }
  displayAvatarURL(options?: { size?: number; extension?: string }) {
    return this.avatarURL(options) ?? this.defaultAvatarURL;
  }
  /** The direct message with this user, if the bot opened it before */
  get dmChannel(): import("./channel.js").Channel | null {
    return (
      this.client.channels.cache.find(
        (c) =>
          c.type === 1 &&
          (c as { recipientId?: string }).recipientId === this.id,
      ) ?? null
    );
  }
  /** Open the direct message with this user */
  createDM(_force?: boolean) {
    return this.client.users.createDM(this.id);
  }
  /** Send a direct message (they must allow messages from the bot) */
  async send(options: MessagePayload) {
    const dm = await this.createDM();
    return dm.send(options);
  }
  fetch(_force?: boolean) {
    return this.client.users.fetch(this.id, { force: true }).then(() => this);
  }
  toString() {
    return `<@${this.id}>`;
  }
  equals(user: User) {
    return user?.id === this.id && user.username === this.username;
  }
}

export interface PresenceData {
  status?: PresenceStatus;
  activities?: {
    name?: string;
    state?: string;
    type?: ActivityType;
    url?: string;
  }[];
  afk?: boolean;
  shardId?: number | number[];
}

/** The bot's own user */
export class ClientUser extends User {
  get verified() {
    return !!this.raw.bot?.verified;
  }
  /**
   * Set the bot's status and status text. Zrzur shows a status text, not
   * an activity: `{ name: "chess", type: ActivityType.Playing }` shows
   * "chess" (a Custom activity's `state` is used as is).
   */
  async setPresence(presence: PresenceData) {
    const activity = presence.activities?.[0];
    if (
      activity &&
      activity.type !== undefined &&
      activity.type !== ActivityType.Custom
    )
      warnUnsupported(
        "activity type",
        "Zrzur shows a status text without an activity type (Playing, Watching, …)",
      );
    const text = activity ? (activity.state ?? activity.name ?? "") : undefined;
    const body: Record<string, unknown> = {};
    const status: Record<string, unknown> = {};
    if (presence.status) status.presence = TO_ZRZUR[presence.status];
    if (text) status.text = text;
    if (Object.keys(status).length) body.status = status;
    if (presence.activities && !text) body.remove = ["StatusText"];
    const user = await this.client.rest.req(
      "patch",
      "/users/@me",
      body as never,
    );
    this._patch(user as APITypes.User);
    return this.presence;
  }
  /** `setActivity("chess", { type: ActivityType.Playing })` */
  setActivity(
    name?: string | { name?: string; state?: string; type?: ActivityType },
    options: { type?: ActivityType; state?: string; url?: string } = {},
  ) {
    if (name === undefined) return this.setPresence({ activities: [] });
    const activity = typeof name === "string" ? { name, ...options } : name;
    return this.setPresence({ activities: [activity] });
  }
  setStatus(status: PresenceStatus) {
    return this.setPresence({ status });
  }
  setAFK(afk = true) {
    return this.setPresence({ status: afk ? "idle" : "online" });
  }
  /** Change the bot's display name */
  async setUsername(username: string) {
    return this.edit({ username });
  }
  /** Change the avatar: bytes, a path or an https address, or null to remove it */
  async setAvatar(avatar: Blob | ArrayBuffer | Uint8Array | string | null) {
    return this.edit({ avatar });
  }
  async edit(data: {
    username?: string;
    avatar?: Blob | ArrayBuffer | Uint8Array | string | null;
  }) {
    const body: Record<string, unknown> = {};
    if (data.username !== undefined) body.display_name = data.username;
    if (data.avatar === null) body.remove = ["Avatar"];
    else if (data.avatar !== undefined) {
      let bytes = data.avatar;
      if (typeof bytes === "string") {
        if (/^https?:\/\//i.test(bytes))
          bytes = await (await fetch(bytes)).arrayBuffer();
        else bytes = await (await import(NODE_FS)).readFile(bytes);
      }
      body.avatar = await this.client.rest.uploadFile(
        "avatars",
        bytes as Uint8Array,
        "avatar",
      );
    }
    const user = await this.client.rest.req(
      "patch",
      "/users/@me",
      body as never,
    );
    this._patch(user as APITypes.User);
    return this;
  }
}

/** For type checks without importing the class */
export type AnyUser = User | ClientUser;
export type { Client };
