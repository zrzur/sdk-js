// The page's side of an activity (`@zrzur/sdk/activities`), against a window
// that plays the Zrzur app.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";

import { ActivityError, RoomApp } from "../../lib/activities/index.js";

const ORIGIN = "https://bot.apps.test";
const LINA = { id: "7", username: "lina", global_name: "Lina", avatar: null, avatar_url: "/.zrzur/avatar/7" };
const OMAR = { id: "8", username: "omar", global_name: null };
const settle = () => new Promise((r) => setTimeout(r, 2));

/** A page in a frame; `answer` maps a command to its data (or an Error) */
function open({ search = "?frame_id=f&instance_id=S&channel_id=R&guild_id=G&platform=desktop&lang=de", answers = {}, zrzur = {}, hello = true, inside = true } = {}) {
  const heard = new Set();
  const sent = [];
  const host = {
    postMessage(message, target) {
      assert.equal(target, ORIGIN, "only to our own address");
      const [op, data] = structuredClone(message);
      sent.push([op, data]);
      if (op === 0 && hello) push([1, { cmd: "DISPATCH", evt: "READY", nonce: null, data: { v: 1, config: {}, user: { id: "7", username: "lina", discriminator: "0" }, zrzur: { launch_token: "T1", language: "ar", participants: [LINA], permissions: [], ...zrzur } } }]);
      if (op !== 1) return;
      let answer = data.cmd in answers ? answers[data.cmd] : data.cmd.endsWith("SUBSCRIBE") ? { evt: data.evt } : Object.assign(new Error("Invalid command"), { code: 4002 });
      if (typeof answer === "function") answer = answer(data);
      if (answer === undefined) return;
      if (answer instanceof Error) push([1, { cmd: data.cmd, evt: "ERROR", nonce: data.nonce, data: { code: answer.code, message: answer.message } }]);
      else push([1, { cmd: data.cmd, evt: null, nonce: data.nonce, data: answer }]);
    },
  };
  const push = (data, { source = host, origin = ORIGIN } = {}) =>
    queueMicrotask(() => { for (const f of [...heard]) f({ data, source, origin }); });
  const window = { parent: host };
  if (!inside) window.parent = window;
  Object.assign(globalThis, {
    window, location: { search, origin: ORIGIN },
    addEventListener: (type, f) => type === "message" && heard.add(f),
    removeEventListener: (type, f) => heard.delete(f),
    reportError: (e) => sent.push(["reported", e.message]),
  });
  const event = (evt, data) => push([1, { cmd: "DISPATCH", evt, data, nonce: null }]);
  return { push, event, sent, heard, commands: () => sent.filter(([op]) => op === 1).map(([, d]) => d) };
}
afterEach(() => { for (const k of ["window", "location", "addEventListener", "removeEventListener", "reportError"]) delete globalThis[k]; });

test("it is one file without imports, so a page can load it as it is", () => {
  const source = readFileSync(new URL("../../lib/activities/index.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^\s*(import|export)\b[^\n]*\bfrom\b/m);
  assert.doesNotMatch(source, /\bimport\s*\(/);
});

test("the handshake, and what is there afterwards", async () => {
  const page = open();
  const app = new RoomApp("BOT");
  assert.equal(app.language, "de", "from the address until Zrzur answers");
  assert.equal(await app.ready(), app);
  assert.deepEqual(page.sent[0], [0, { v: 1, encoding: "json", client_id: "BOT", frame_id: "f", sdk_version: "zrzur-1" }]);
  assert.deepEqual({ ...app.user }, { id: "7", name: "Lina", avatar: `${ORIGIN}/.zrzur/avatar/7` });
  assert.equal(app.launchToken, "T1");
  assert.deepEqual([app.instanceId, app.channelId, app.serverId, app.platform], ["S", "R", "G", "desktop"]);
  assert.deepEqual([app.language, app.direction], ["ar", "rtl"]);
  await settle();
  assert.deepEqual(page.commands().map((c) => [c.cmd, c.evt]), [
    ["SUBSCRIBE", "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE"], ["SUBSCRIBE", "ACTIVITY_LAYOUT_MODE_UPDATE"],
    ["SUBSCRIBE", "ZRZUR_LANGUAGE_UPDATE"], ["SUBSCRIBE", "ZRZUR_PERMISSIONS_UPDATE"],
  ]);
});

test("people, layout and language, with their events", async () => {
  const page = open();
  const app = new RoomApp("BOT");
  await app.ready();
  const seen = [];
  app.on("participants", (p) => seen.push(p.map((x) => x.name)));
  const stop = app.on("layout", (l) => seen.push(l));
  app.on("language", (l) => seen.push([l, app.direction]));
  page.event("ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", { participants: [LINA, OMAR, { nonsense: 1 }, null] });
  page.event("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: 1 });
  page.event("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: 1 });
  page.event("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: 77 });
  page.event("ZRZUR_LANGUAGE_UPDATE", { language: "zh-Hans" });
  await settle();
  stop();
  page.event("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: 0 });
  await settle();
  assert.deepEqual(seen, [["Lina", "omar"], "small", ["zh-Hans", "ltr"]]);
  assert.equal(app.layout, "focused");
});

test("messages from elsewhere are not heard", async () => {
  const page = open({ hello: false });
  const app = new RoomApp("BOT", { timeout: 60 });
  const ready = [1, { cmd: "DISPATCH", evt: "READY", data: { user: { id: "evil", username: "evil" }, zrzur: { launch_token: "EVIL" } } }];
  page.push(ready, { origin: "https://evil.test" });
  page.push(ready, { source: {} });
  page.push(ready, { source: globalThis.window });
  page.push([2, { code: 1000, message: "bye" }], { origin: "null" });
  for (const rubbish of [null, "x", [], [1], [1, null], [1, []], [9, {}], [1, { cmd: 5 }], { op: 1 }]) page.push(rubbish);
  await assert.rejects(app.ready(), (e) => e instanceof ActivityError && e.code === "Timeout");
  assert.equal(app.user, null);
  assert.equal(page.heard.size, 0, "and it stops listening");
});

test("a second READY changes nothing", async () => {
  const page = open();
  const app = new RoomApp("BOT");
  await app.ready();
  page.event("READY", { user: { id: "9", username: "x" }, zrzur: { launch_token: "T9" } });
  await settle();
  assert.deepEqual([app.user.id, app.launchToken], ["7", "T1"]);
});

test("clear errors", async () => {
  open({ inside: false });
  await assert.rejects(new RoomApp("BOT").ready(), { code: "NotInside" });

  let page = open({ answers: { SLOW: undefined } });
  const app = new RoomApp("BOT");
  await app.ready();
  await assert.rejects(app.command("GET_RELATIONSHIPS"), { name: "ActivityError", code: 4002, command: "GET_RELATIONSHIPS" });
  await assert.rejects(app.command("X", { text: "ا".repeat(40_000) }), { code: "TooLarge" });
  let closed;
  app.on("close", (c) => (closed = c));
  const waiting = app.command("SLOW");
  await settle();
  page.push([2, { code: 1000, message: "The session is over" }]);
  await assert.rejects(waiting, { code: "Closed", command: "SLOW" });
  assert.deepEqual(closed, { code: 1000, message: "The session is over" });
  await assert.rejects(app.openLink("https://zrzur.com"), { code: "Closed" });

  // the id is not this activity's bot
  page = open({ hello: false });
  const other = new RoomApp("OTHER");
  page.push([2, { code: 4001, message: "Invalid client id" }]);
  await assert.rejects(other.ready(), /Invalid client id \(4001\)/);
});

test("an answer for another command, or a made-up one, is not taken", async () => {
  const page = open({ answers: { OPEN_EXTERNAL_LINK: undefined } });
  const app = new RoomApp("BOT");
  await app.ready();
  let done = false;
  const asked = app.openLink("https://zrzur.com").then((v) => ((done = true), v));
  await settle();
  const { nonce } = page.commands().at(-1);
  page.push([1, { cmd: "OTHER", evt: null, nonce, data: { opened: true } }]);
  page.push([1, { cmd: "OPEN_EXTERNAL_LINK", evt: null, nonce: "guess", data: { opened: true } }]);
  await settle();
  assert.equal(done, false);
  page.push([1, { cmd: "OPEN_EXTERNAL_LINK", evt: null, nonce, data: { opened: false } }]);
  assert.equal(await asked, false);
});

test("speaking is heard with consent only, and stops when it is taken back", async () => {
  const page = open({ answers: { ZRZUR_ASK_PERMISSIONS: { permissions: ["voice.read"] } } });
  const app = new RoomApp("BOT");
  await app.ready();
  const seen = [];
  app.on("speaking", (s) => seen.push([s.id, s.speaking]));
  await settle();
  const asked = () => page.commands().filter((c) => c.evt?.startsWith("SPEAKING")).map((c) => c.cmd);
  assert.deepEqual(asked(), [], "nothing is asked for without permission");
  page.event("SPEAKING_START", { user_id: "8" });
  await settle();
  assert.deepEqual(seen, []);

  assert.deepEqual([...(await app.askPermissions("voice.read"))], ["voice.read"]);
  await settle();
  assert.deepEqual(asked(), ["SUBSCRIBE", "SUBSCRIBE"]);
  assert.deepEqual(page.commands().at(-1).args, { channel_id: "R" });
  page.event("ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", { participants: [LINA, OMAR] });
  page.event("SPEAKING_START", { user_id: "8" });
  page.event("SPEAKING_START", { user_id: "8" });
  page.event("SPEAKING_START", { user_id: "7" });
  page.event("ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", { participants: [LINA] });
  page.event("ZRZUR_PERMISSIONS_UPDATE", { permissions: [] });
  await settle();
  assert.deepEqual(seen, [["8", true], ["7", true], ["8", false], ["7", false]]);
  assert.deepEqual(asked().slice(2), ["UNSUBSCRIBE", "UNSUBSCRIBE"]);
  assert.equal(app.has("voice.read"), false);
});

test("a no is no error; a new launch token; invite; leave", async () => {
  const page = open({ answers: { ZRZUR_ASK_PERMISSIONS: { permissions: [] }, ZRZUR_LAUNCH_TOKEN: { launch_token: "T2" }, OPEN_INVITE_DIALOG: null } });
  const app = new RoomApp("BOT");
  await app.ready();
  assert.deepEqual([...(await app.askPermissions("place.read"))], []);
  assert.equal(await app.newLaunchToken(), "T2");
  assert.equal(app.launchToken, "T2");
  assert.equal(await app.invite(), undefined);
  app.close("done");
  assert.deepEqual(page.sent.at(-1), [2, { code: 1000, message: "done" }]);
  assert.equal(page.heard.size, 0);
});

test("signing in: a code and the word that proves it, or a no", async () => {
  const { createHash } = await import("node:crypto");
  let answer = { code: "zac_1" };
  const page = open({ answers: { AUTHORIZE: () => answer } });
  const app = await new RoomApp("BOT").ready();
  const { code, codeVerifier } = await app.signIn();
  const { args } = page.commands().at(-1);
  assert.equal(code, "zac_1");
  assert.match(codeVerifier, /^[\w-]{43}$/);
  assert.deepEqual(args, { client_id: "BOT", response_type: "code", scope: ["identify"], code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"), code_challenge_method: "S256" });
  assert.notEqual((await app.signIn("identify", "servers.read")).codeVerifier, codeVerifier);
  assert.deepEqual(page.commands().at(-1).args.scope, ["identify", "servers.read"]);
  answer = Object.assign(new Error("The person did not sign in"), { code: 4000 });
  await assert.rejects(app.signIn("identify"), (e) => e instanceof ActivityError && e.code === 4000);
  answer = {};
  await assert.rejects(app.signIn("identify"), ActivityError);
});

test("a picture comes from the activity's own address only", async () => {
  open({ zrzur: { participants: [{ ...LINA, avatar_url: "https://evil.test/spy.png" }, { ...OMAR, avatar_url: "javascript:alert(1)" }] } });
  const app = new RoomApp("BOT");
  await app.ready();
  assert.deepEqual(app.participants.map((p) => p.avatar), [null, null]);
});

test("a listener that fails does not stop the others", async () => {
  const page = open();
  const app = new RoomApp("BOT");
  await app.ready();
  let heard = 0;
  app.on("language", () => { throw new Error("mine"); });
  app.on("language", () => heard++);
  page.event("ZRZUR_LANGUAGE_UPDATE", { language: "fr" });
  await settle();
  assert.equal(heard, 1);
  assert.deepEqual(page.sent.filter(([op]) => op === "reported"), [["reported", "mine"]]);
});

test("many commands at once wait instead of being left out", async () => {
  const page = open({ answers: { PING: 1 } });
  const app = new RoomApp("BOT");
  await app.ready();
  await settle();
  const from = Date.now();
  await Promise.all(Array.from({ length: 116 }, () => app.command("PING")));
  assert.ok(Date.now() - from >= 400, `${Date.now() - from} ms for 20 more than the burst`);
  assert.equal(page.commands().filter((c) => c.cmd === "PING").length, 116);
});
