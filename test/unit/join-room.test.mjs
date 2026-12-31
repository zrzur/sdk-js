// `joinRoom()`, the page's side of `serveActivity`: a window that plays Zrzur,
// and the real server. Lost connections come back without the page doing anything.
import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";

import { joinRoom, textsFor } from "../../lib/activities/index.js";
import { folder, serve, until, wait, zrzur } from "./helpers/activity.mjs";

let api, files, server, rooms = [];
const errors = [];
const warnings = [];
const real = { warn: console.warn, error: console.error };
before(async () => {
  api = await zrzur();
  files = folder({ "index.html": "x" });
  console.warn = (text) => warnings.push(text);
  console.error = (text) => errors.push(text);
});
afterEach(async () => {
  for (const { page } of rooms) page.end();
  rooms = [];
  await server?.stop();
  server = null;
  errors.length = warnings.length = 0;
});
after(async () => {
  Object.assign(console, real);
  for (const k of ["window", "location", "document", "addEventListener", "removeEventListener", "reportError"]) delete globalThis[k];
  files.remove();
  await api.stop();
});

/** A page of its own, open in Zrzur */
function open(address, { claims = {}, inside = true, tokens = () => ({}) } = {}) {
  let hear;
  const token = () => api.token(claims);
  const asked = [];
  const answered = [];
  const user = { id: claims.sub ?? "1", username: "x", global_name: claims.name ?? "Lina", avatar_url: "/.zrzur/avatar/1" };
  const push = (data) => queueMicrotask(() => hear?.({ data, source: host, origin: address }));
  const event = (evt, data) => push([1, { cmd: "DISPATCH", evt, data, nonce: null }]);
  const host = {
    postMessage([op, data]) {
      if (op === 0) event("READY", { user, zrzur: { launch_token: token(), language: "ar", participants: [user], permissions: [] } });
      if (op !== 1) return;
      if (data.cmd === "ZRZUR_LAUNCH_TOKEN") {
        asked.push(Date.now());
        // `none`: Zrzur says nothing. `late`: it takes so long
        const { none, late = 0 } = tokens(asked.length);
        if (none) return;
        const answer = [1, { cmd: data.cmd, evt: null, nonce: data.nonce, data: { launch_token: token() } }];
        setTimeout(() => (answered.push(Date.now()), push(answer)), late);
        return;
      }
      push([1, { cmd: data.cmd, evt: null, nonce: data.nonce, data: {} }]);
    },
  };
  const window = inside ? { parent: host } : {};
  if (!inside) window.parent = window;
  const document = { documentElement: {}, body: {} };
  Object.assign(globalThis, {
    window, document, location: { search: "?frame_id=f&instance_id=S", origin: address, href: `${address}/?frame_id=f` },
    addEventListener: (_, f) => (hear = f), removeEventListener: () => {}, reportError: (e) => errors.push(e.message),
  });
  return { document, asked, answered, event, end: () => push([2, { code: 1000, message: "over" }]) };
}
async function join(options) {
  const page = open(server.address, options);
  const room = await joinRoom("APP");
  rooms.push({ page, room });
  return { page, room };
}

test("in the room: me, people with pictures, state, words, direction", async () => {
  server = await serve(api, files.at, { state: () => ({ n: 0 }), message: (room, person, { add }) => { room.state.n += add; person.send({ thanks: add }); } });
  const { page, room } = await join();
  assert.deepEqual([room.me.id, room.me.name, room.connection, room.state], ["1", "Lina", "open", { n: 0 }]);
  assert.match(room.me.avatar, /\/\.zrzur\/avatar\/1$/);
  assert.deepEqual([page.document.documentElement.lang, page.document.documentElement.dir], ["ar", "rtl"]);
  assert.equal(room.texts({ en: "Hello", ar: "مرحبا" }), "مرحبا");
  const seen = [];
  const stop = room.on("change", () => seen.push(room.state.n));
  const messages = [];
  room.on("message", (message) => messages.push(message));
  assert.equal(room.send({ add: 3 }), true);
  await until(() => seen.at(-1) === 3 && messages.length);
  assert.deepEqual(messages, [{ thanks: 3 }]);
  const before = seen.length;
  page.event("ZRZUR_LANGUAGE_UPDATE", { language: "de" });
  await until(() => seen.length > before, "change with the language");
  assert.deepEqual([page.document.documentElement.lang, page.document.documentElement.dir], ["de", "ltr"]);
  stop();
  assert.throws(() => room.send({ text: "ü".repeat(9000) }), { code: "TooLarge" });
});

test("much at once goes out slowly enough, and in order", async () => {
  const got = [];
  server = await serve(api, files.at, { message: (_, __, { i }) => void got.push(i) });
  const { room } = await join();
  let taken = 0;
  for (let i = 0; i < 900; i++) taken += room.send({ i });
  assert.ok(taken >= 400 && taken < 900, `${taken} taken`);
  await until(() => got.length === taken, "all that were taken", 10_000);
  assert.deepEqual(got, Array.from({ length: taken }, (_, i) => i));
  assert.equal(room.connection, "open", "the server never had to say too fast");
});

test("a game that sends every picture of a fast screen stays connected", async () => {
  let got = 0;
  server = await serve(api, files.at, { message: () => void got++ });
  const { room } = await join();
  const began = performance.now();
  let sent = 0;
  while (performance.now() - began < 5000) {
    // 120 pictures a second, whatever the timer of this computer does
    for (const due = ((performance.now() - began) / 1000) * 120; sent < due; sent++) assert.ok(room.send({ sent }));
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  await until(() => got === sent, "every one arrived", 10_000);
  assert.ok(sent > 550, `${sent} sent`);
  assert.equal(room.connection, "open");
});

test("the server starts again: the page is back by itself, with a new token, and nobody asks for one too often", async () => {
  server = await serve(api, files.at, { state: () => ({ from: "first" }) });
  const { page, room } = await join();
  const opened = Date.now();
  const seen = [];
  room.on("connection", (now) => seen.push(now));
  const port = Number(new URL(server.address).port);
  await server.stop();
  await until(() => room.connection === "lost");
  assert.equal(room.send({}), false);
  assert.deepEqual(room.state, { from: "first" }, "the last state stays on the screen");
  server = await serve(api, files.at, { port, state: () => ({ from: "second" }) });
  await until(() => room.connection === "open", "coming back", 12_000);
  assert.deepEqual(room.state, { from: "second" });
  assert.deepEqual(seen, ["lost", "open"]);
  assert.equal(page.asked.length, 1);
  assert.ok(page.asked[0] - opened > 4500, "Zrzur gives one every five seconds");
  assert.match(warnings[0], /connection to your server ended .+Trying again in \d+ s/);
});

test("Zrzur never answers for a new token: the page asks again", { timeout: 60_000 }, async () => {
  server = await serve(api, files.at, { state: () => ({}) });
  const { page, room } = await join({ tokens: (n) => ({ none: n === 1 }) });
  const port = Number(new URL(server.address).port);
  await server.stop();
  server = await serve(api, files.at, { port, state: () => ({}) });
  await until(() => room.connection === "lost");
  await until(() => room.connection === "open", "coming back", 45_000);
  assert.equal(page.asked.length, 2);
});

test("the five seconds until the next token count from the answer", { timeout: 60_000 }, async () => {
  let refused = 0;
  server = await serve(api, files.at, { state: () => ({}) });
  const { page, room } = await join({ tokens: () => ({ late: 3000 }) });
  const port = Number(new URL(server.address).port);
  await server.stop();
  // the first token comes while the server is still away
  await until(() => page.answered.length === 1, "the first token", 12_000);
  await wait(500);
  server = await serve(api, files.at, { port, state: () => ({}) });
  await until(() => room.connection === "open", "coming back", 30_000);
  for (let i = 1; i < page.asked.length; i++) refused += page.asked[i] - page.answered[i - 1] < 5000;
  assert.ok(page.asked.length > 1);
  assert.equal(refused, 0, "asked too soon after an answer");
});

test("when it is over it stays over", async () => {
  server = await serve(api, files.at, { state: () => ({}) });
  const a = await join();
  const b = await join({ claims: { sub: "2", name: "Omar" } });
  await until(() => a.room.people.length === 2);
  const c = await join({ claims: { sub: "2", name: "Omar" } });
  await until(() => b.room.connection === "over", "the first window");
  a.page.end();
  await until(() => a.room.connection === "over", "Zrzur's goodbye");
  server.end("S");
  await until(() => c.room.connection === "over", "the end of the session");
  await wait(1500);
  assert.deepEqual([a, b, c].map(({ page }) => page.asked.length), [0, 0, 0]);
});

test("a server for another bot, and a page outside of Zrzur", async () => {
  server = await serve(api, files.at);
  open(server.address, { claims: { aud: "OTHER" } });
  await assert.rejects(joinRoom("APP"), { code: "Closed" });
  assert.match(errors[0], /refuses every launch token \(app\): check ZRZUR_BOT_ID/);
  const { document } = open(server.address, { inside: false });
  await assert.rejects(joinRoom("APP"), { code: "NotInside" });
  assert.match(document.body.textContent, /Zrzur|زرزور/);
});

test("the words for a language", () => {
  const all = { en: 1, ar: 2, de: 3, "zh-Hans": 4 };
  for (const [language, found] of [["ar", 2], ["ar-SY", 2], ["de_AT", 3], ["zh-CN", 4], ["zh-Hans", 4], ["pt", 1], ["", 1], ["constructor", 1]]) assert.equal(textsFor(all, language), found, language);
  assert.equal(textsFor({ de: 3 }, "ru"), 3);
});
