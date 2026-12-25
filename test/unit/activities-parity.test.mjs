// What the desktop app really says (written by its own test,
// `said_for_the_library` in ui/activity/bridge.rs), given to the libraries of a
// page: ours, the adapter, and Discord's own, which checks every field. The
// last is not part of this repository: DISCORD_SDK is the folder of its built
// files. Without it, that part is skipped.
//
// The file is protocol 1. Published activities read it: fields may be added,
// none may go or change.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { answering, host, say } from "./helpers/framed.mjs";

const said = JSON.parse(readFileSync(new URL("fixtures/activities-protocol-1.json", import.meta.url), "utf8"));
const answers = new Map(said.answers.map(([, frame]) => [frame.cmd, frame]));
const library = process.env.DISCORD_SDK ?? fileURLToPath(new URL("../../../activities-lab/vendor/embedded-app-sdk/output", import.meta.url));
const skip = !existsSync(join(library, "index.mjs")) && "no library (DISCORD_SDK)";

/** Commands that Zrzur refuses, for everybody */
const REFUSED = { getQuest: 4002, getRoles: 4002, startPurchase: 4000 };
/** Answered with nothing to read, or by the box that opens */
const EMPTY = ["AUTHORIZE", "INVITE_USER_EMBEDDED", "OPEN_INVITE_DIALOG"];
const ARGS = {
  authorize: { client_id: "APP", scope: ["identify"] }, authenticate: { access_token: "zat_1" }, captureLog: { level: "log", message: "x" },
  getQuestEnrollmentStatus: { quest_id: "7" }, questStartTimer: { quest_id: "7" }, setActivity: { activity: { type: 0, details: "Level 3" } }, setOrientationLockState: { lock_state: 1 },
};

function app() {
  answering((message, op) => {
    if (op === 0) return [said.ready];
    const { cmd, nonce, evt } = message;
    if (cmd === "SUBSCRIBE" || cmd === "UNSUBSCRIBE") return [[1, { cmd, evt: null, data: { evt }, nonce }]];
    if (answers.has(cmd)) return [[1, { ...answers.get(cmd), nonce }]];
    if (EMPTY.includes(cmd)) return [[1, { cmd, evt: null, data: cmd === "AUTHORIZE" ? { code: "c" } : null, nonce }]];
    return [[1, { cmd, evt: "ERROR", data: { code: cmd === "START_PURCHASE" ? 4000 : 4002, message: "no" }, nonce }]];
  });
}

async function whole(sdk) {
  await sdk.ready();
  const got = {};
  for (const [name, call] of Object.entries(sdk.commands)) {
    const told = call(ARGS[name] ?? { channel_id: "ROOM", guild_id: "SERVER", user_id: "2", id: "2", url: "https://a.example", mediaUrl: "/a.png", message: "x", use_interactive_pip: true, sku_id: "1", quest_id: "7" });
    if (REFUSED[name]) await assert.rejects(told, (e) => e.code === REFUSED[name], name);
    else got[name] = await told.catch((e) => assert.fail(`${name}: ${e.message ?? JSON.stringify(e)}`));
  }
  delete got.getInstanceConnectedParticipants;
  assert.equal(Object.keys(got).length, 32);
  assert.equal(got.getChannelPermissions.permissions, "2097152");
  assert.equal(got.getChannel.voice_states.length, 2);
  assert.equal(got.getRelationships.relationships[0].user.id, "2");
  assert.equal(got.setActivity.details, "Level 3");
  assert.equal(got.authenticate.user.username, "lina");
  // and every event the app sent
  const kinds = [...new Set(said.events.map(([, frame]) => frame.evt))];
  const seen = [];
  for (const evt of kinds) await sdk.subscribe(evt, (data) => seen.push([evt, data]), { channel_id: "ROOM", guild_id: "SERVER" });
  for (const event of said.events) say(event);
  assert.equal(seen.length, said.events.length, `heard ${seen.map(([evt]) => evt)}`);
  assert.equal(kinds.length, 10);
}

test("our adapter reads all the app says", async () => {
  app();
  const { DiscordSDK } = await import("../../lib/activities/embedded.js");
  await whole(new DiscordSDK("APP"));
});

test("Discord's own library reads all the app says", { skip }, async (t) => {
  app();
  const failed = t.mock.method(console, "error", () => {});
  const { DiscordSDK, Commands, Events } = await import(pathToFileURL(join(library, "index.mjs")));
  await whole(new DiscordSDK("APP", { disableConsoleLogOverride: true }));
  assert.deepEqual(failed.mock.calls.map((c) => String(c.arguments[1] ?? c.arguments[0]).slice(0, 300)), [], "nothing it could not read");
  // the adapter has its names, all of them
  const ours = await import("../../lib/activities/embedded.js");
  for (const [name, value] of Object.entries(Commands)) assert.equal(ours.Commands[name], value, name);
  for (const [name, value] of Object.entries(Events)) assert.equal(ours.Events[name], value, name);
  const theirs = await import(pathToFileURL(join(library, "index.mjs")));
  for (const name of ["Permissions", "RPCErrorCodes", "RPCCloseCodes", "Platform"])
    for (const [key, value] of Object.entries(theirs[name])) if (Number.isNaN(Number(key))) assert.equal(ours[name][key], value, `${name}.${key}`);
  for (const [name, value] of Object.entries(theirs.Common)) if (name.endsWith("TypeObject") || name === "ChannelTypesObject") if (ours.Common[name]) assert.deepEqual({ ...ours.Common[name] }, { ...value }, name);
  const missing = Object.keys(theirs).filter((name) => !(name in ours));
  assert.deepEqual(missing, ["Responses"], "its checkers for answers are not ours to copy");
});

test("our own library's calls", async () => {
  app();
  const { RoomApp } = await import("../../lib/activities/index.js");
  const room = new RoomApp("APP");
  await room.ready();
  assert.equal(room.user.id, "1");
  assert.deepEqual(await room.place(), { server: { id: "SERVER", name: "Friends" }, room: { id: "ROOM", name: "Games", topic: "Fridays" }, nickname: "Lin" });
  const voices = [];
  const stop = await room.followVoice((voice) => voices.push(voice));
  for (const event of said.events) say(event);
  assert.deepEqual(voices.at(-1), { id: "2", muted: false, deafened: false });
  assert.ok(voices.some((v) => v.id === "2" && v.muted));
  stop();
  await room.setPlaying({ details: "Level 3", party: [1, 4] });
  assert.deepEqual(host.posted.at(-1).message[1].args.activity.party, { size: [1, 4] });
  await room.setPlaying(null);
  assert.equal(host.posted.at(-1).message[1].args.activity, null);
  assert.match(await room.choosePicture(), /^data:image\/png/);
  assert.equal(await room.sharePicture("/a.png"), true);
  assert.equal(await room.share("Come"), true);
  await room.openProfile("2");
});

test("a no of the person is an answer; anything else is an error", async () => {
  const { RoomApp } = await import("../../lib/activities/index.js");
  let why = "No picture was chosen";
  answering((message, op) => (op === 0 ? [said.ready] : message.cmd === "SUBSCRIBE" ? [[1, { cmd: message.cmd, evt: null, data: {}, nonce: message.nonce }]] : [[1, { cmd: message.cmd, evt: "ERROR", data: { code: 4000, message: why }, nonce: message.nonce }]]));
  const room = new RoomApp("APP");
  assert.equal(await room.choosePicture(), null);
  why = "The person didn't share it";
  assert.equal(await room.sharePicture("/a.png"), false);
  why = "This picture can't be shared";
  await assert.rejects(room.sharePicture("/a.png"), { code: 4000 });
});
