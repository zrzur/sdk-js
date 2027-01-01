// The rules of the app (test host), without a window
import assert from "node:assert/strict";
import { test } from "node:test";

import { Bridge, safeLink } from "../../test-room/bridge.js";

function open(extra = {}) {
  const sent = [];
  const asked = [];
  let clock = 0;
  let n = 0;
  const bridge = new Bridge({
    app: "APP", me: { id: "1", name: "Lina" }, people: [{ id: "1", name: "Lina" }], language: "ar", layout: "focused", channelId: "R", registered: ["voice.read"], allowed: [],
    now: () => clock, send: (m) => sent.push(m), launchToken: async () => `T${++n}`,
    askLink: async (url) => (asked.push(url), true), askPermissions: async (list) => (asked.push(list), list), invite: async () => {},
    askSignIn: async (list) => (asked.push(["sign in", ...list]), true), code: async (scopes, challenge) => (asked.push(["code", challenge]), "C"),
    checkToken: async (t) => (t === "good" ? { scopes: ["identify"], user: { _id: "REAL", username: "lina", display_name: "Lina H", discriminator: "0001", avatar: { _id: "pic" } } } : t === "servers" ? { scopes: ["servers.read"] } : null), close: (r) => asked.push(["close", r]), ...extra,
  });
  const cmd = async (name, args = {}, evt) => {
    clock += 1000;
    const from = sent.length;
    await bridge.hear(JSON.stringify([1, { cmd: name, args, evt, nonce: "n" }]));
    return sent.slice(from).map((m) => m[1]);
  };
  return { bridge, sent, asked, cmd, wait: (ms) => (clock += ms), hello: (id = "APP") => bridge.hear(JSON.stringify([0, { v: 1, encoding: "json", client_id: id, frame_id: "f" }])) };
}

test("nothing before the handshake; a new handshake starts from nothing, with a new token", async () => {
  const b = open();
  assert.deepEqual(await b.cmd("GET_PLATFORM_BEHAVIORS"), []);
  await b.hello("OTHER");
  assert.deepEqual(b.sent.at(-1), [2, { code: 4000, message: "Invalid client id: use the id of your Zrzur bot" }]);
  await b.hello();
  const ready = b.sent.at(-1)[1];
  assert.deepEqual([ready.evt, ready.data.user.id, ready.data.zrzur.launch_token, ready.data.zrzur.permissions, "avatar" in ready.data.user], ["READY", "1", "T1", [], false]);
  await b.cmd("SUBSCRIBE", {}, "ZRZUR_LANGUAGE_UPDATE");
  await b.hello();
  assert.equal(b.sent.at(-1)[1].data.zrzur.launch_token, "T2");
  const count = b.sent.length;
  b.bridge.setLanguage("de");
  assert.equal(b.sent.length, count);
});

test("rubbish does nothing, a flood ends the page", async () => {
  const b = open();
  await b.hello();
  const count = b.sent.length;
  for (const r of ["", "null", "[]", "[1]", "[1,2]", "[1,null]", "[1,{}]", '{"a":1}', "[9,{}]", '[1,{"cmd":5,"nonce":"n"}]', "[".repeat(60000), "x".repeat(70000), undefined, {}]) await b.bridge.hear(r);
  assert.equal(b.sent.length, count);
  for (let i = 0; i < 2300; i++) await b.bridge.hear('[1,{"cmd":"X","nonce":"n"}]');
  assert.ok(b.sent.length - count <= 150);
  assert.deepEqual(b.asked.at(-1), ["close", "too many messages"]);
});

test("what is not offered is refused with Discord's numbers", async () => {
  const b = open();
  await b.hello();
  const code = async (...a) => (await b.cmd(...a))[0].data.code;
  for (const c of ["GET_ROLES", "GET_QUEST", "SEND_MESSAGE", "constructor"]) assert.equal(await code(c), 4002, c);
  assert.equal(await code("SUBSCRIBE", {}, "MESSAGE_CREATE"), 4004);
  assert.equal(await code("SUBSCRIBE", {}, "SPEAKING_START"), 4006);
  assert.equal(await code("GET_CHANNEL"), 4006);
  assert.equal(await code("AUTHORIZE", { client_id: "OTHER", scope: ["identify"] }), 4007);
  for (const scope of [["messages.read"], ["identify", "email"], "identify email", [5]]) assert.equal(await code("AUTHORIZE", { client_id: "APP", scope }), 4002, String(scope));
  assert.equal(await code("AUTHORIZE", { client_id: "APP", scope: ["identify"], code_challenge: "short" }), 4000);
  assert.equal(await code("AUTHORIZE", { client_id: "APP", scope: ["identify"], code_challenge: "a".repeat(43), code_challenge_method: "plain" }), 4000);
  assert.deepEqual(b.asked, [], "nobody was asked");
  assert.equal(await code("AUTHENTICATE", { access_token: "bad" }), 4009);
  assert.equal(await code("ZRZUR_LAUNCH_TOKEN"), undefined);
  assert.equal(await code("ZRZUR_LAUNCH_TOKEN"), 4000, "at most one every five seconds");
});

test("permissions: registered ones only, and taken back at once", async () => {
  const b = open();
  await b.hello();
  assert.deepEqual((await b.cmd("ZRZUR_ASK_PERMISSIONS", { permissions: ["place.read", "x"] }))[0].data, { permissions: [] });
  assert.deepEqual(b.asked, []);
  assert.deepEqual((await b.cmd("ZRZUR_ASK_PERMISSIONS", { permissions: ["voice.read", "place.read"] })).at(-1).data, { permissions: ["voice.read"] });
  assert.deepEqual(b.asked, [["voice.read"]]);
  await b.cmd("ZRZUR_ASK_PERMISSIONS", { permissions: ["voice.read"] });
  assert.equal(b.asked.length, 1, "not asked twice");
  await b.cmd("SUBSCRIBE", {}, "SPEAKING_START");
  b.bridge.setSpeaking("2", true);
  assert.deepEqual(b.sent.at(-1)[1].data, { channel_id: "R", user_id: "2" });
  b.bridge.setAllowed([]);
  const count = b.sent.length;
  b.bridge.setSpeaking("2", true);
  assert.equal(b.sent.length, count);
});

test("signing in: our box, once, and a no is a no", async () => {
  let yes = false;
  const b = open();
  const no = open({ askSignIn: async () => yes });
  await no.hello();
  const sign = (o, scope) => o.cmd("AUTHORIZE", { client_id: "APP", scope, code_challenge: "a".repeat(43), code_challenge_method: "S256" });
  assert.equal((await sign(no, ["identify"]))[0].data.code, 4000);
  no.wait(3000);
  yes = true;
  assert.deepEqual((await sign(no, ["identify"]))[0].data, { code: "C" });
  await b.hello();
  assert.deepEqual((await sign(b, ["guilds", "identify", "rpc.voice.read", "applications.commands"]))[0].data, { code: "C" });
  assert.deepEqual(b.asked, [["sign in", "identify", "servers.read"], ["code", "a".repeat(43)]]);
  await sign(b, ["rpc.voice.read"]);
  assert.equal(b.asked.length, 3, "allowed before: no box");
  b.bridge.signOut();
  b.wait(3000);
  await sign(b, []);
  assert.deepEqual(b.asked.at(-2), ["sign in", "identify"], "taken back: asked again, and nothing asked for is who they are");
  const { user, scopes } = (await b.cmd("AUTHENTICATE", { access_token: "good" }))[0].data;
  assert.deepEqual([user.id, user.global_name, scopes], ["REAL", "Lina H", ["identify"]]);
  const other = (await b.cmd("AUTHENTICATE", { access_token: "servers" }))[0].data;
  assert.deepEqual([other.user.id, other.scopes], ["1", ["servers.read", "guilds"]], "not asked for: only the number here");
});

test("one question at a time, and only real web addresses", async () => {
  let answer;
  const b = open({ askLink: () => new Promise((r) => (answer = r)) });
  await b.hello();
  const first = b.cmd("OPEN_EXTERNAL_LINK", { url: "https://a.com" });
  assert.equal((await b.cmd("OPEN_EXTERNAL_LINK", { url: "https://b.com" }))[0].data.code, 4000);
  assert.equal((await b.cmd("ZRZUR_ASK_PERMISSIONS", { permissions: ["voice.read"] }))[0].data.code, 4000);
  answer(false);
  await first;
  assert.deepEqual(b.sent.at(-1)[1].data, { opened: false });
  for (const l of ["https://zrzur.com/a?b=1", "http://example.com"]) assert.ok(safeLink(l), l);
  for (const l of ["javascript:alert(1)", "file:///c:/", "zrzur://x", "https://", "https://zrzur.com@evil.com", "https://a b", "https://пример.рф", "HTTPS://x", "https://a\\b", null, {}]) assert.equal(safeLink(l), null, String(l));
});

test("the page says hello again while a box is open: the box goes as a no, no second one, no late answer", async () => {
  const answers = [];
  let closed = 0;
  const b = open({ askPermissions: () => new Promise((r) => answers.push(r)), askSignIn: () => new Promise((r) => answers.push(r)), closeBox: () => (closed += 1) });
  await b.hello();
  const old = b.cmd("ZRZUR_ASK_PERMISSIONS", { permissions: ["voice.read"] });
  await b.hello();
  assert.equal(closed, 1);
  assert.equal((await b.cmd("AUTHORIZE", { client_id: "APP" }))[0].data.code, 4000, "not over the box that is still there");
  assert.equal(answers.length, 1);
  const before = b.sent.length;
  answers[0](["voice.read"]); // too late
  await old;
  assert.equal(b.sent.length, before, "the new page hears nothing of it");
  b.wait(3000);
  const again = b.cmd("ZRZUR_ASK_PERMISSIONS", { permissions: ["voice.read"] });
  assert.equal(answers.length, 2, "nothing was allowed: asked again");
  answers[1](["voice.read"]);
  await again;
  assert.deepEqual(b.sent.at(-1)[1].data, { permissions: ["voice.read"] });
  await b.hello();
  assert.equal(closed, 1, "no box, nothing to close");
});

test("three seconds between two boxes, and after two no's it does not come again", async () => {
  let asked = 0;
  const b = open({ askLink: async () => (asked++, false), askSignIn: async () => true });
  await b.hello();
  const link = async () => (await b.cmd("OPEN_EXTERNAL_LINK", { url: "https://a.com" }))[0].data;
  assert.deepEqual(await link(), { opened: false });
  assert.match((await link()).message, /Another question/);
  b.wait(3000);
  assert.deepEqual(await link(), { opened: false });
  b.wait(3000);
  await b.hello();
  assert.match((await link()).message, /said no/);
  assert.equal(asked, 2);
  assert.deepEqual((await b.cmd("AUTHORIZE", { client_id: "APP" }))[0].data, { code: "C" }, "another kind of box may");
});

test("a private chat has no server, and nobody is heard in it", async () => {
  const b = open({ channelId: "42", registered: ["place.read", "voice.read"], allowed: ["place.read", "voice.read"], place: { server: null, room: { id: "42", name: "", topic: null, type: 1 } } });
  await b.hello();
  const data = async (...a) => (await b.cmd(...a))[0].data;
  assert.deepEqual((await data("GET_CONTEXT")).surface, { type: 1, channel_id: "42", guild_id: null });
  b.bridge.setVoice("1", { muted: false, deafened: false });
  const chat = await data("GET_CHANNEL", { channel_id: "42" });
  assert.deepEqual([chat.guild_id, chat.type, chat.name, chat.voice_states], [null, 1, "", []]);
  assert.deepEqual((await data("GET_CHANNELS")).channels, [{ id: "42", name: "", type: 1 }]);
  assert.equal((await data("GET_GUILD")).code, 4003);
  assert.equal((await data("GET_GUILD", { guild_id: "SERVER" })).code, 4003);
  assert.equal((await data("GET_CURRENT_USER_GUILD_MEMBER")).guild_id, null);
  await b.cmd("SUBSCRIBE", {}, "SPEAKING_START");
  const count = b.sent.length;
  b.bridge.setSpeaking("1", true);
  assert.equal(b.sent.length, count);
});

test("the page hears by which link somebody came, and shares one its server made", async () => {
  const shared = [];
  const b = open({ launch: { custom_id: "x", referrer_id: "2" }, share: (words, more) => shared.push([words, more]) });
  await b.hello();
  assert.deepEqual((await b.cmd("GET_CONTEXT"))[0].data.launch, { custom_id: "x", referrer_id: "2" });
  assert.equal((await b.cmd("SHARE_LINK", { message: "", link_id: "x" }))[0].data.code, 4000);
  await b.cmd("SHARE_LINK", { message: "Your turn", link_id: "01J0000000000000000000000A" });
  assert.equal(shared[0][1].link_id, "01J0000000000000000000000A");
  assert.equal(shared[0][1].custom_id, null);
});

test("a friend who comes or goes is told to a page that listens", async () => {
  let friends = ["2"];
  const people = [{ id: "1", name: "Lina" }, { id: "2", name: "Omar" }, { id: "3", name: "Sami" }];
  const b = open({ people, registered: ["friends.read"], allowed: ["friends.read"], friends: () => friends, awayFriends: [] });
  await b.hello();
  assert.deepEqual((await b.cmd("GET_RELATIONSHIPS"))[0].data.relationships.map((r) => r.user.id), ["2"]);
  await b.cmd("SUBSCRIBE", {}, "RELATIONSHIP_UPDATE");
  const count = b.sent.length;
  friends = ["3"];
  b.bridge.setPeople(people);
  assert.deepEqual(b.sent.slice(count).map((m) => [m[1].evt, m[1].data.user.id, m[1].data.type, m[1].data.here]), [["RELATIONSHIP_UPDATE", "2", 0, true], ["RELATIONSHIP_UPDATE", "3", 1, true]]);
  b.bridge.setPeople(people);
  assert.equal(b.sent.length, count + 2, "nothing new");
});
