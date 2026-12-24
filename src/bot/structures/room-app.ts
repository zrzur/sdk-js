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
  get channelId() {
    return this._data.channel_id;
  }
  /** The voice room */
  get channel(): Channel {
    return this._client.channels._get(this._data.channel_id);
  }
  get guildId() {
    return this._data.server_id ?? null;
  }
  get guild(): Guild | null {
    return this._data.server_id
      ? this._client.guilds._get(this._data.server_id)
      : null;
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
