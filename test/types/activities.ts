import type {
  ActivityLayout,
  ActivityPermission,
  Participant,
} from "../../src/activities/index.js";
import { RoomApp } from "../../src/activities/index.js";
import type { RoomAppOwned, RoomAppSession } from "../../src/api/types.js";
import type { Interaction, Launch } from "../../src/bot/index.js";
import { Events, verifyLaunchToken } from "../../src/bot/index.js";
import type { Client } from "../../src/bot/index.js";
import type { API } from "../../src/core/API.js";

const app = new RoomApp("01J");
app.on("participants", (people: readonly Participant[]) => people.length);
app.on("layout", (layout: ActivityLayout) => layout);
const stop: () => void = app.on("speaking", ({ id, speaking }) => [
  id.length,
  speaking === true,
]);
stop();
export const more: Promise<readonly ActivityPermission[]> =
  app.askPermissions("voice.read");
// @ts-expect-error no such permission
app.askPermissions("messages.read");
// @ts-expect-error no such event
app.on("messages", () => {});
// @ts-expect-error read only
app.launchToken = "x";

export const launch: Promise<Launch> = verifyLaunchToken("t", { appId: "01J" });
// @ts-expect-error whose activity it is has to be said
verifyLaunchToken("t", {});

declare const interaction: Interaction;
declare const client: Client;
declare const api: API;
void interaction.launchActivity();
client.on(Events.RoomAppSessionUpdate, (before, now) => [
  before?.people.size,
  now.people.get("7")?.name,
]);
export const session: Promise<RoomAppSession> = api.get(
  `/applications/${"a"}/room_sessions/${"s"}`,
);
export const owned: Promise<RoomAppOwned> = api.get(`/bots/${"b"}/room_app`);
