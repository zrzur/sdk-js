// Launch tokens on the developer's server, the interaction answer that opens an
// activity, and the events of its sessions.
import assert from "node:assert/strict";
import { createPrivateKey, createPublicKey, sign } from "node:crypto";
import { test } from "node:test";

import { ApplicationCommandType, Events, LaunchTokenError, RoomAppSession, Routes, toCommandJSON, verifyLaunchToken } from "../../lib/bot/index.js";
import { BOT, SAMI, SERVER, VOICE, id, startBot, tick, user } from "./helpers/fake-zrzur.mjs";

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
/** An Ed25519 key from 32 bytes, as the server reads its own */
function keyOf(bytes, kid) {
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), bytes]), format: "der", type: "pkcs8" });
  const { x } = createPublicKey(key).export({ format: "jwk" });
  return { key, jwk: { kty: "OKP", crv: "Ed25519", alg: "EdDSA", use: "sig", kid, x } };
}
const ours = keyOf(Buffer.from(Array.from({ length: 32 }, (_, i) => i)), "k1");
const other = keyOf(Buffer.alloc(32, 7), "k1");
const API = "https://api.example.org";
const NOW = 1_800_000_000;
let n = 0;
const body = (extra) => ({ iss: API, aud: "APP", sub: "7", name: "Lina", session: "S", room: "R", iat: NOW, exp: NOW + 120, jti: `J${n++}`, ...extra });
function token(claims = {}, { key = ours.key, head = {} } = {}) {
  const text = `${b64({ alg: "EdDSA", kid: "k1", typ: "zrzur-launch+jwt", ...head })}.${b64(body(claims))}`;
  return `${text}.${sign(null, Buffer.from(text), key).toString("base64url")}`;
}
const options = (extra) => ({ appId: "APP", apiUrl: API, keys: { keys: [ours.jwk] }, now: NOW * 1000 + 500, ...extra });
const refused = (t, reason, extra) =>
  assert.rejects(verifyLaunchToken(t, options(extra)), (e) => e instanceof LaunchTokenError && (assert.equal(e.reason, reason), true));

test("a good token says who, which activity, session and room, once", async () => {
  const t = token({ jti: "once" });
  const launch = await verifyLaunchToken(t, options());
  assert.deepEqual(launch, { userId: "7", name: "Lina", appId: "APP", sessionId: "S", roomId: "R", test: false, tokenId: "once", issuedAt: new Date(NOW * 1000), expiresAt: new Date((NOW + 120) * 1000) });
  await refused(t, "used");
  await refused(t, "used", { now: (NOW + 119) * 1000 });
});

test("every field is checked", async () => {
  await refused(token({ aud: "OTHER" }), "app");
  await refused(token({ iss: "https://api.evil.org" }), "issuer");
  await refused(token({ iat: NOW - 200, exp: NOW - 80 }), "expired");
  await refused(token({ iat: NOW + 60, exp: NOW + 120 }), "clock");
  await refused(token({ exp: NOW + 3600 }), "malformed");
  await refused(token({ exp: NOW }), "malformed");
  for (const field of ["iss", "aud", "sub", "name", "session", "room", "iat", "exp", "jti"]) await refused(token({ [field]: undefined }), "malformed");
  for (const [field, value] of [["sub", 7], ["sub", ""], ["exp", "soon"], ["iat", 1.5], ["session", {}], ["jti", ""]]) await refused(token({ [field]: value }), "malformed");
});

test("a changed, foreign or unsigned token", async () => {
  const [head, , signature] = token().split(".");
  await refused(`${head}.${b64(body({ sub: "8" }))}.${signature}`, "signature");
  await refused(token({}, { key: other.key }), "signature");
  await refused(token({}, { head: { kid: "k2" } }), "signature");
  // an old trick: name an algorithm that needs no signature, or another kind
  await refused(`${b64({ alg: "none", kid: "k1", typ: "zrzur-launch+jwt" })}.${b64(body())}.`, "malformed");
  await refused(token({}, { head: { alg: "none" } }), "malformed");
  await refused(token({}, { head: { alg: "HS256" } }), "malformed");
  await refused(token({}, { head: { typ: "JWT" } }), "malformed");
  await refused(token({}, { head: { crit: ["x"] } }), "malformed");
  for (const bad of ["", "a", "a.b", "a.b.c", "a.b.c.d", "x".repeat(5000), undefined, null, 5, {}, `${b64("[]")}.${b64("[]")}.AA`]) await refused(bad, "malformed");
});

test("the same moment twice: one of them wins", async () => {
  const t = token();
  const all = await Promise.allSettled(Array.from({ length: 5 }, () => verifyLaunchToken(t, options())));
  assert.equal(all.filter((r) => r.status === "fulfilled").length, 1);
});

test("a bad token is not remembered, and an own store decides", async () => {
  const asked = [];
  const claim = async (jti, until) => (asked.push([jti, until.getTime() / 1000]), asked.length === 1);
  await refused(token({ aud: "X" }), "app", { claim });
  assert.equal(asked.length, 0);
  const t = token({ jti: "mine" });
  await verifyLaunchToken(t, options({ claim }));
  await refused(t, "used", { claim });
  assert.deepEqual(asked[0], ["mine", NOW + 125]);
});

test("the keys come from the API, are kept, and strangers can't make us ask again and again", async () => {
  let asked = 0;
  let down = true;
  const load = async (url, init) => {
    asked++;
    assert.equal(url, "https://keys.example.org/activities/keys");
    assert.equal(init.redirect, "error");
    return down ? new Response("", { status: 503 }) : Response.json({ keys: [ours.jwk, { kty: "RSA", kid: "r" }] });
  };
  const o = options({ apiUrl: "https://keys.example.org/", keys: undefined, fetch: load });
  const good = () => token({ iss: "https://keys.example.org" });
  await assert.rejects(verifyLaunchToken(good(), o), { reason: "keys" });
  down = false;
  await Promise.all([good(), good(), good()].map((t) => verifyLaunchToken(t, o)));
  assert.equal(asked, 2, "one more, together");
  for (let i = 0; i < 20; i++) await assert.rejects(verifyLaunchToken(token({}, { head: { kid: `x${i}` } }), o), { reason: "signature" });
  await verifyLaunchToken(good(), o);
  assert.equal(asked, 2);
});

/* the bot */

const press = (extra) => ({
  type: "InteractionCreate",
  interaction: {
    _id: id(400), version: 1, application_id: BOT, type: "Command", token: "TOKEN", user: user(SAMI), server_id: SERVER, channel_id: VOICE,
    user_permissions: 0, app_permissions: 0, respond_by: new Date(Date.now() + 3000).toISOString(), expires_at: new Date(Date.now() + 900000).toISOString(),
    command: { id: id(401), name: "draw", type: "ChatInput", version: "1", options: [] }, ...extra,
  },
});

test("launchActivity answers a command or a button", async () => {
  const { client, fetch, push } = await startBot();
  const results = [];
  client.on(Events.InteractionCreate, async (i) => {
    results.push(await i.launchActivity().then(() => "ok", (e) => e.name));
    results.push(await i.launchActivity().then(() => "ok", (e) => e.name));
  });
  push(press());
  push(press({ _id: id(402), type: "Component", command: undefined, message_id: id(403), component: { custom_id: "open", component_type: "Button" } }));
  push(press({ _id: id(404), type: "Autocomplete" }));
  await tick(20);
  assert.equal(results.filter((r) => r === "ok").length, 2);
  assert.equal(results.filter((r) => r === "TypeError").length, 2, "not for an autocomplete");
  const calls = fetch.calls.filter((c) => c.path.endsWith("/callback"));
  assert.deepEqual(calls.map((c) => c.body), [{ type: "LaunchActivity" }, { type: "LaunchActivity" }]);
});

test("a session of the test version says so", async () => {
  const of = async (claims) => (await verifyLaunchToken(token(claims), options())).test;
  assert.deepEqual([await of({ test: true }), await of({}), await of({ test: "yes" })], [true, false, false]);
  const { client } = await startBot();
  const session = (extra) => new RoomAppSession(client, { _id: id(501), app_id: BOT, channel_id: "42", started_at: 5, revision: 1, people: [], ...extra });
  assert.deepEqual([session({ test: true }).test, session({}).test], [true, false]);
  assert.deepEqual([session({}).channelId, session({}).guildId], ["42", null], "a private chat is a number");
});

test("sessions: start, update, end", async () => {
  const { client, push } = await startBot();
  const session = (revision, ...names) => ({ _id: id(500), app_id: BOT, channel_id: VOICE, server_id: SERVER, started_at: 1000, revision, people: names.map((name, i) => ({ id: String(7 + i), name })) });
  const seen = [];
  const names = (s) => s && [...s.people.values()].map((p) => p.name);
  client.on(Events.RoomAppSessionStart, (s) => seen.push(["start", names(s), s.channel.id, s.guild.id, s.startedAt.getTime()]));
  client.on(Events.RoomAppSessionUpdate, (old, now) => seen.push(["update", names(old), names(now)]));
  client.on(Events.RoomAppSessionEnd, (s) => seen.push(["end", s instanceof RoomAppSession, s.id, s.startedAt.getTime(), s.people.size]));
  push({ type: "RoomAppSessionStart", session: session(1, "Lina") });
  push({ type: "RoomAppSessionUpdate", session: session(3, "Lina", "Omar") });
  push({ type: "RoomAppSessionUpdate", session: session(2, "nobody") });
  push({ type: "RoomAppSessionEnd", id: id(500), app_id: BOT, channel_id: VOICE, server_id: SERVER });
  await tick();
  assert.deepEqual(seen, [
    ["start", ["Lina"], VOICE, SERVER, 1000],
    ["update", ["Lina"], ["Lina", "Omar"]],
    ["end", true, id(500), 1000, 0],
  ]);
  assert.equal(client._roomAppSessions.size, 0, "nothing stays in memory");
});

test("a link with a title and a picture of its own", async () => {
  const path = `/bots/${BOT}/room_app_links`;
  const { client, fetch } = await startBot({
    routes: {
      [`POST ${path}`]: { _id: id(700), app: BOT, title: "Your turn", custom_id: "game-7", created_at: 5, until: 9 },
      [`DELETE ${path}/${id(700)}`]: null,
    },
  });
  const link = await client.createActivityLink({ title: "Your turn", customId: "game-7" });
  assert.deepEqual(link, { id: id(700), path: `/activities/${BOT}?link=${id(700)}`, title: "Your turn", description: "", customId: "game-7", createdAt: new Date(5), expiresAt: new Date(9) });
  await client.deleteActivityLink(link.id);
  assert.deepEqual(fetch.calls.at(-2).body, { title: "Your turn", description: "", picture: null, custom_id: "game-7" });
  assert.equal(fetch.calls.at(-1).method, "DELETE");
});

test("a session by its id, the routes and the entry command", async () => {
  const path = `/applications/${BOT}/room_sessions/${id(500)}`;
  const { client } = await startBot({ routes: { [`GET ${path}`]: { _id: id(500), app_id: BOT, channel_id: VOICE, started_at: 5, revision: 1, people: [{ id: "7", name: "Lina" }] } } });
  const session = await client.fetchRoomAppSession(id(500));
  assert.deepEqual([session.people.get("7").name, session.guild, session.guildId], ["Lina", null, null]);
  assert.equal(Routes.applicationRoomSession(BOT, id(500)), path);
  assert.equal(Routes.botRoomApp(BOT), `/bots/${BOT}/room_app`);
  assert.equal(ApplicationCommandType.EntryPoint, "EntryPoint");
  assert.equal(toCommandJSON({ name: "launch", type: 4 }).type, "EntryPoint");
});
