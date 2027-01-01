// What the desktop app really says (written by its own test,
// `said_for_the_library` in ui/activity/bridge.rs), given to the libraries of a
// page: ours, the adapter, and another platform's, which checks every field. The
// last is not part of this repository: EMBEDDED_LIBRARY is the folder of its built
// files. Without it, that part is skipped.
//
// The file is protocol 1. Published activities read it: fields may be added,
// none may go or change.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { Bridge, plain } from "../../test-room/bridge.js";
import protocol from "../../test-room/protocol.js";
import { answering, fresh, host, say } from "./helpers/framed.mjs";

const said = JSON.parse(readFileSync(new URL("fixtures/activities-protocol-1.json", import.meta.url), "utf8"));
const answers = new Map(said.answers.map(([, frame]) => [frame.cmd, frame]));
const library = process.env.EMBEDDED_LIBRARY ?? fileURLToPath(new URL("../../../activities-lab/vendor/embedded-app-sdk/output", import.meta.url));
const skip = !existsSync(join(library, "index.mjs")) && "no library (EMBEDDED_LIBRARY)";
/** The class of the page's side, whatever a library calls it */
const sdkOf = (all) => Object.values(all).find((v) => typeof v === "function" && v.prototype?.ready && !v.prototype.emitEvent);

/** Commands that Zrzur refuses, for everybody */
const REFUSED = { getQuest: 4002, getRoles: 4002, shareInteraction: 4002, startPurchase: 4000 };
/** Answered with nothing to read, or by the box that opens */
const EMPTY = ["AUTHORIZE", "INVITE_USER_EMBEDDED", "OPEN_INVITE_DIALOG"];
const ARGS = {
  authorize: { client_id: "APP", scope: ["identify"] }, authenticate: { access_token: "zat_1" }, captureLog: { level: "log", message: "x" },
  getQuestEnrollmentStatus: { quest_id: "7" }, questStartTimer: { quest_id: "7" }, setActivity: { activity: { type: 0, details: "Level 3" } }, setOrientationLockState: { lock_state: 1 },
};

function app() {
  fresh();
  answering((message, op) => {
    if (op === 0) return [said.ready];
    const { cmd, nonce, evt } = message;
    if (cmd === "SUBSCRIBE" || cmd === "UNSUBSCRIBE") return [[1, { cmd, evt: null, data: { evt }, nonce }]];
    if (answers.has(cmd)) return [[1, { ...answers.get(cmd), nonce }]];
    if (EMPTY.includes(cmd)) return [[1, { cmd, evt: null, data: cmd === "AUTHORIZE" ? { code: "c" } : null, nonce }]];
    return [[1, { cmd, evt: "ERROR", data: { code: cmd === "START_PURCHASE" ? 4000 : 4002, message: "no" }, nonce }]];
  });
}

async function whole(sdk, { Events }) {
  await sdk.ready();
  const got = {};
  for (const [name, call] of Object.entries(sdk.commands)) {
    const told = call(ARGS[name] ?? { channel_id: "ROOM", guild_id: "SERVER", user_id: "2", id: "2", url: "https://a.example", mediaUrl: "/a.png", message: "x", use_interactive_pip: true, sku_id: "1", quest_id: "7" });
    if (REFUSED[name]) await assert.rejects(told, (e) => e.code === REFUSED[name], name);
    else got[name] = await told.catch((e) => assert.fail(`${name}: ${e.message ?? JSON.stringify(e)}`));
  }
  delete got.getInstanceConnectedParticipants;
  assert.ok(Object.keys(got).length >= 25, "libraries differ in how many commands they have");
  assert.equal(got.getChannelPermissions.permissions, "2097152");
  assert.equal(got.getChannel.voice_states.length, 2);
  assert.equal(got.getRelationships.relationships[0].user.id, "2");
  assert.equal(got.setActivity.details, "Level 3");
  assert.equal(got.authenticate.user.username, "lina");
  // and every event the app sent; one that a library doesn't know is never asked for
  const events = said.events.filter(([, frame]) => frame.evt in Events);
  const kinds = [...new Set(events.map(([, frame]) => frame.evt))];
  const seen = [];
  for (const evt of kinds) await sdk.subscribe(evt, (data) => seen.push([evt, data]), { channel_id: "ROOM", guild_id: "SERVER" });
  for (const event of events) say(event);
  assert.equal(seen.length, events.length, `heard ${seen.map(([evt]) => evt)}`);
  assert.ok(kinds.length >= 8, String(kinds));
}

test("our adapter reads all the app says", async () => {
  app();
  const { EmbeddedAppSDK, Events } = await import("../../lib/activities/embedded.js");
  await whole(new EmbeddedAppSDK("APP"), { Events });
});

test("a library that checks every field reads all the app says", { skip }, async (t) => {
  app();
  const failed = t.mock.method(console, "error", () => {});
  const { Commands, Events, ...all } = await import(pathToFileURL(join(library, "index.mjs")));
  const Sdk = sdkOf(all);
  await whole(new Sdk("APP", { disableConsoleLogOverride: true }), { Events });
  assert.deepEqual(failed.mock.calls.map((c) => String(c.arguments[1] ?? c.arguments[0]).slice(0, 300)), [], "nothing it could not read");
  // the adapter has its names, all of them
  const ours = await import("../../lib/activities/embedded.js");
  for (const [name, value] of Object.entries(Commands)) assert.equal(ours.Commands[name], value, name);
  for (const [name, value] of Object.entries(Events)) assert.equal(ours.Events[name], value, name);
  const theirs = await import(pathToFileURL(join(library, "index.mjs")));
  for (const name of ["Permissions", "RPCErrorCodes", "RPCCloseCodes", "Platform"])
    for (const [key, value] of Object.entries(theirs[name])) if (Number.isNaN(Number(key))) assert.equal(ours[name][key], value, `${name}.${key}`);
  for (const [name, value] of Object.entries(theirs.Common)) if (name.endsWith("TypeObject") || name === "ChannelTypesObject") if (ours.Common[name]) assert.deepEqual({ ...ours.Common[name] }, { ...value }, name);
  const missing = Object.keys(theirs).filter((name) => !(name in ours) && !/SDK(Mock)?$/.test(name)); // the class has a name of our own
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
  assert.equal(await room.share("Come", { customId: "level-3" }), true);
  assert.equal(host.posted.at(-1).message[1].args.custom_id, "level-3");
  assert.equal(await room.share("Come", { linkId: "01J0000000000000000000000A" }), true);
  assert.equal(host.posted.at(-1).message[1].args.link_id, "01J0000000000000000000000A");
  assert.deepEqual((await room.friends())[0], { id: "2", name: "Omar", here: true });
  let friends;
  await room.followFriends((all) => (friends = all));
  assert.deepEqual(friends[0], { id: "2", name: "Omar", here: true });
  say([1, { cmd: "DISPATCH", evt: "RELATIONSHIP_UPDATE", data: { type: 1, user: { id: "2", global_name: "Omar" }, here: false }, nonce: null }]);
  assert.equal(friends.find((f) => f.id === "2").here, false);
  say([1, { cmd: "DISPATCH", evt: "RELATIONSHIP_UPDATE", data: { type: 0, user: { id: "2", global_name: "Omar" }, here: false }, nonce: null }]);
  assert.equal(friends.some((f) => f.id === "2"), false);
  await room.openProfile("2");
});

test("a no of the person is an answer; anything else is an error", async () => {
  const { RoomApp } = await import("../../lib/activities/index.js");
  fresh();
  let why = "No picture was chosen";
  answering((message, op) => (op === 0 ? [said.ready] : message.cmd === "SUBSCRIBE" ? [[1, { cmd: message.cmd, evt: null, data: {}, nonce: message.nonce }]] : [[1, { cmd: message.cmd, evt: "ERROR", data: { code: 4000, message: why }, nonce: message.nonce }]]));
  const room = new RoomApp("APP");
  assert.equal(await room.choosePicture(), null);
  why = "The person didn't share it";
  assert.equal(await room.sharePicture("/a.png"), false);
  why = "This picture can't be shared";
  await assert.rejects(room.sharePicture("/a.png"), { code: 4000 });
});

/** `{ a: "x", b: [1] }` as `{ a: "string", b: ["number"] }` */
const shape = (v) => (v === null ? "null" : Array.isArray(v) ? v.slice(0, 1).map(shape) : typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, shape(x)])) : typeof v);

test("the test room says it in the same shape as the app", async () => {
  let clock = 1e9;
  const sent = [];
  const room = new Bridge({
    app: "draw", name: "Sketch", me: { id: "1", name: "Lina" }, people: [{ id: "1", name: "Lina" }, { id: "2", name: "Omar", avatar: "/.zrzur/avatar/2" }], language: "en", layout: "focused", channelId: "ROOM",
    registered: protocol.permissions, allowed: protocol.permissions, launch: { custom_id: "x" }, friends: () => ["2"], awayFriends: [{ id: "3", name: "Sami" }], address: "https://page.example/",
    place: { server: { id: "SERVER", name: "Friends" }, room: { id: "ROOM", name: "Games", topic: "Fridays" }, nick: "Lin", color: "#ff8800", rights: "2097152" },
    now: () => (clock += 5000), send: (m) => sent.push(m), launchToken: async () => "T", askLink: async () => true, invite: async () => {}, checkToken: async () => ({ scopes: ["identify"], user: { _id: "01L", username: "lina", discriminator: "0001" } }),
    choosePicture: async () => "data:image/png;base64,AA==", sharePicture: async () => true, share: async () => true, openProfile: async () => {},
  });
  await room.hear('[0,{"v":1,"encoding":"json","client_id":"draw","frame_id":"f"}]');
  assert.deepEqual(shape(sent[0]), shape(said.ready));
  const args = { access_token: "zat_1", channel_id: "ROOM", guild_id: "SERVER", user_id: "2", id: "2", url: "https://a.example", mediaUrl: "/a.png", message: "x", quest_id: "7", activity: { details: "Level 3", party: { size: [1, 4] } } };
  const ask = async (cmd, evt) => {
    const from = sent.length;
    await room.hear(JSON.stringify([1, { cmd, evt, nonce: "n", args }]));
    return sent.slice(from);
  };
  room.setVoice("1", {});
  room.setVoice("2", { muted: true });
  const mine = new Map();
  for (const cmd of answers.keys()) {
    const [frame] = await ask(cmd);
    if (cmd !== "GET_CURRENT_USER" && cmd !== "GET_CURRENT_USER_GUILD_MEMBER") assert.deepEqual(shape(frame[1].data), shape(answers.get(cmd).data), cmd);
    assert.equal(frame[1].evt, null, cmd);
    mine.set(cmd, frame);
  }
  const first = new Map();
  for (const evt of Object.keys(protocol.events)) for (const [, frame] of (await ask("SUBSCRIBE", evt)).slice(1)) if (!first.has(evt)) first.set(evt, frame);
  for (const [evt, frame] of first) {
    const theirs = said.events.find(([, f]) => f.evt === evt);
    assert.ok(theirs, `the app says nothing about ${evt}`);
    if (evt !== "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE") assert.deepEqual(shape(frame), shape(theirs[1]), evt);
  }
  assert.equal(first.size, 6);
});

test("every command of the table is known, nothing else", async () => {
  const sent = [];
  const room = new Bridge({ app: "draw", me: { id: "1", name: "Lina" }, people: [], language: "en", layout: "focused", channelId: "ROOM", registered: [], allowed: [], send: (m) => sent.push(m), launchToken: async () => "T", askLink: async () => true, invite: async () => {}, askSignIn: async () => false, checkToken: async () => null });
  await room.hear('[0,{"v":1,"encoding":"json","client_id":"draw","frame_id":"f"}]');
  for (const [cmd, rule] of Object.entries(protocol.commands)) {
    if (cmd.endsWith("SUBSCRIBE")) continue;
    await room.hear(JSON.stringify([1, { cmd, nonce: "n", args: {} }]));
    const { evt, data } = sent.at(-1)[1];
    const code = evt === "ERROR" ? data.code : null;
    if (rule.refused) assert.equal(code, rule.refused, cmd);
    else assert.equal(code === 4006, !!rule.needs, `${cmd} ${code}`);
    if (!rule.refused) assert.notEqual(code, 4002, cmd);
  }
  for (const [text, line] of protocol.plainText) assert.equal(plain(text), line, text);
});

const desktop = new URL("../../../act-bridge/apps/desktop/src/ui/activity/protocol-1.json", import.meta.url);
const table = process.env.ZRZUR_PROTOCOL ?? fileURLToPath(desktop);
test("the app is tested against the same table", { skip: !existsSync(table) && "no desktop repository (ZRZUR_PROTOCOL)" }, () => {
  assert.deepEqual(protocol, JSON.parse(readFileSync(table, "utf8")));
});

test("in a private chat the libraries of a page read what is said, and miss no server", async (t) => {
  const usual = globalThis.location;
  t.after(() => (globalThis.location = usual));
  globalThis.location = new URL(`${usual.origin}/?frame_id=f&instance_id=S&platform=desktop&channel_id=42&lang=ar`);
  const begin = async () => {
    fresh();
    const chat = new Bridge({
      app: "APP", me: { id: "1", name: "Lina" }, people: [{ id: "1", name: "Lina" }], language: "ar", layout: "focused", channelId: "42", registered: protocol.permissions, allowed: protocol.permissions,
      place: { server: null, room: { id: "42", name: "", topic: null, type: 1 } }, send: (m) => say(m), launchToken: async () => "T",
    });
    host.postMessage = (message, to) => (host.posted.push({ message, to }), void chat.hear(JSON.stringify(message)));
  };
  await begin();
  const { RoomApp } = await import("../../lib/activities/index.js");
  const room = await new RoomApp("APP").ready();
  assert.deepEqual([room.channelId, room.serverId], ["42", null]);
  assert.deepEqual(await room.place(), { server: null, room: { id: "42", name: "", topic: null }, nickname: null });
  const libraries = [await import("../../lib/activities/embedded.js")];
  if (!skip) libraries.push(await import(pathToFileURL(join(library, "index.mjs"))));
  for (const all of libraries) {
    await begin();
    const sdk = new (sdkOf(all))("APP", { disableConsoleLogOverride: true });
    await sdk.ready();
    assert.deepEqual([sdk.channelId, sdk.guildId], ["42", null]);
    const chat = await sdk.commands.getChannel({ channel_id: "42" });
    assert.deepEqual([chat.type, chat.guild_id, chat.voice_states], [1, null, []]);
    assert.equal((await sdk.commands.getChannels({})).channels[0].id, "42");
    await assert.rejects(sdk.commands.getGuild({ guild_id: "SERVER" }), (e) => e.code === 4003);
  }
});
