import type * as APITypes from "../../api/types.js";
import type { Client } from "../client.js";
import { Collection } from "../collection.js";

import { Base } from "./base.js";
import type { Channel } from "./channel.js";
import type { Guild } from "./guild.js";

/** Someone in a session of the bot's activity */
export type RoomAppPerson = APITypes.RoomAppPerson;

/**
 * A running session of the bot's activity: where it runs and who is in it.
 * People have the id the activity knows them by (the same as in the page and
 * in the launch token), never their Zrzur id.
 */
export class RoomAppSession extends Base<APITypes.RoomAppSession> {
  constructor(client: Client, data: APITypes.RoomAppSession) {
    super(client, data);
  }
  /** The session's id: `sessionId` in a launch token, `instanceId` in the page */
  get id() {
    return this._data._id;
  }
  /**
   * Where it runs. In a private chat or group this is a number made for your
   * activity and this chat, not a channel of the bot.
   */
  get channelId() {
    return this._data.channel_id;
  }
  /** The voice room or text channel; in a private chat it knows only its id */
  get channel(): Channel {
    return this._client.channels._get(this._data.channel_id);
  }
  /** `null` in a private chat or group */
  get guildId(): string | null {
    return this._data.server_id ?? null;
  }
  get guild(): Guild | null {
    return this._data.server_id
      ? this._client.guilds._get(this._data.server_id)
      : null;
  }
  /** A session of your test version: only you and your testers are in it */
  get test(): boolean {
    return (this._data as { test?: boolean }).test === true;
  }
  get startedAt() {
    return new Date(this._data.started_at);
  }
  /** Who is in it, by the id the activity knows them by */
  get people(): Collection<string, RoomAppPerson> {
    return new Collection(this._data.people.map((p) => [p.id, p]));
  }
  /** Ask the server how the session stands now; it throws once it is over */
  fetch(): Promise<RoomAppSession> {
    return this._client.fetchRoomAppSession(this.id);
  }
}
