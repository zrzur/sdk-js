import type { CommandResponse } from "../../src/activities/embedded.js";
import { EmbeddedAppSDK, Events } from "../../src/activities/embedded.js";
import { RoomApp } from "../../src/activities/index.js";

const sdk = new EmbeddedAppSDK("01J");
void sdk.subscribe(Events.SPEAKING_START, ({ user_id }) => user_id.length);
void sdk.subscribe("ACTIVITY_LAYOUT_MODE_UPDATE", (e) => e.layout_mode + 1);
export const people: Promise<string[]> = sdk.commands
  .getActivityInstanceConnectedParticipants()
  .then((r) => r.participants.map((p) => p.username));
export const rights: CommandResponse<"getChannelPermissions"> = {
  permissions: "0",
};
// @ts-expect-error no such event
void sdk.subscribe("MESSAGE_CREATE", () => {});
// @ts-expect-error an address is needed
void sdk.commands.openExternalLink({});

const app = new RoomApp("01J");
void app.setPlaying({ details: "Level 3", party: [1, 4], since: new Date() });
void app.followVoice(({ id, muted }) => [id.length, muted === true]);
// @ts-expect-error text only
void app.setPlaying({ details: 3 });
