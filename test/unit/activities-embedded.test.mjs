// The adapter for pages made for another platform: its names, spoken
// to Zrzur.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { ORIGIN, answering, host, say } from "./helpers/framed.mjs";

const { Common, EmbeddedAppSDK, EmbeddedAppSDKMock, Events, PermissionUtils, Permissions, PriceUtils, RPCErrorCodes, attemptRemap, patchUrlMappings } = await import("../../lib/activities/embedded.js");

const READY = [1, { cmd: "DISPATCH", evt: "READY", data: { v: 1, config: { api_endpoint: "", environment: "production" } }, nonce: null }];
let answers;
beforeEach(() => {
  answers = {};
  answering((said, op) => {
    if (op === 0) return [READY];
    const [evt, data] = answers[said.cmd] ?? [null, {}];
    return [[1, { cmd: said.cmd, evt, data, nonce: said.nonce }]];
  });
});

test("says hello as the bridge wants it, and reads the page's address", async () => {
  const sdk = new EmbeddedAppSDK("APP");
  await sdk.ready();
  const [{ message, to }] = host.posted;
  assert.equal(to, ORIGIN);
  assert.deepEqual([message[0], message[1].v, message[1].encoding, message[1].client_id, message[1].frame_id], [0, 1, "json", "APP", "f"]);
  assert.deepEqual([sdk.instanceId, sdk.channelId, sdk.guildId, sdk.platform, sdk.customId], ["S", "ROOM", "SERVER", "desktop", null]);
});

test("every command goes out under its own name", async () => {
  const sdk = new EmbeddedAppSDK("APP");
  for (const call of Object.values(sdk.commands)) await call({});
  const sent = host.posted.filter(({ message }) => message[0] === 1).map(({ message }) => message[1].cmd);
  assert.equal(sent.length, 37);
  assert.equal(new Set(sent).size, 36);
  assert.ok(sent.includes("GET_SKUS_EMBEDDED") && sent.includes("ENCOURAGE_HW_ACCELERATION"));
});

test("a refusal has its number and says of what", async () => {
  const sdk = new EmbeddedAppSDK("APP");
  answers.START_PURCHASE = ["ERROR", { code: 4000, message: "Nothing is for sale" }];
  await assert.rejects(sdk.commands.startPurchase({ sku_id: "1" }), (e) => e instanceof Error && e.code === RPCErrorCodes.INVALID_PAYLOAD && /START_PURCHASE: Nothing is for sale/.test(e.message));
  await assert.rejects(sdk.commands.captureLog({ level: "log", message: "x".repeat(70_000) }), /64 KB/);
});

test("events: asked for once, tried again after a no, ended with the last", async () => {
  const sdk = new EmbeddedAppSDK("APP");
  const seen = [];
  const hear = (e) => seen.push(e.user_id);
  answers.SUBSCRIBE = ["ERROR", { code: 4006, message: "Not allowed" }];
  await assert.rejects(sdk.subscribe(Events.SPEAKING_START, hear), { code: 4006 });
  answers = {};
  await sdk.subscribe(Events.SPEAKING_START, hear, { channel_id: "ROOM" });
  await sdk.subscribe(Events.SPEAKING_START, () => { throw new Error("one of them fails"); });
  say([1, { cmd: "DISPATCH", evt: "SPEAKING_START", data: { user_id: "2" }, nonce: null }]);
  assert.deepEqual(seen, ["2"]);
  assert.equal(host.failed.splice(0).length, 1);
  const count = (cmd) => host.posted.filter(({ message }) => message[1].cmd === cmd).length;
  assert.equal(count("SUBSCRIBE"), 2, "the refused one and one more");
  await sdk.unsubscribe(Events.SPEAKING_START, hear);
  assert.equal(count("UNSUBSCRIBE"), 0, "somebody still listens");
});

test("only the window around the page is heard", async () => {
  answering(() => []);
  const sdk = new EmbeddedAppSDK("APP");
  let ready = false;
  sdk.ready().then(() => (ready = true));
  say(READY, { origin: "https://evil.example" });
  say(READY, { source: {} });
  await new Promise(setImmediate);
  assert.equal(ready, false);
  say(READY);
  await sdk.ready();
});

test("a refused hello ends the waiting with its reason", async (t) => {
  t.mock.method(console, "error", () => {});
  answering((_, op) => (op === 0 ? [[2, { code: 4000, message: "Invalid client id" }]] : []));
  const sdk = new EmbeddedAppSDK("OTHER");
  await assert.rejects(sdk.ready(), { code: 4000, message: "Invalid client id" });
  await assert.rejects(sdk.commands.getSkus(), { code: 4000 });
});

test("outside of Zrzur it says what is missing", () => {
  const inside = globalThis.location;
  globalThis.location = new URL(`${ORIGIN}/`);
  assert.throws(() => new EmbeddedAppSDK("APP"), /frame_id.*test room/);
  globalThis.location = inside;
});

test("rights, prices and numbers", () => {
  assert.equal(PermissionUtils.can(Permissions.SPEAK, "2097152"), true);
  assert.equal(PermissionUtils.can(Permissions.SPEAK | Permissions.CONNECT, "2097152"), false);
  assert.equal(Permissions.USE_EXTERNAL_APPS, 1n << 50n);
  assert.equal(PriceUtils.formatPrice({ amount: 499, currency: "usd" }), "$4.99");
  assert.equal(PriceUtils.formatPrice({ amount: 499, currency: "jpy" }), "¥499");
  assert.equal(Common.LayoutModeTypeObject.PIP, 1);
});

test("the stand-in answers, takes own answers and plays events", async () => {
  const mock = new EmbeddedAppSDKMock("APP", "SERVER", "ROOM");
  await mock.ready();
  assert.equal((await mock.commands.getActivityInstanceConnectedParticipants()).participants.length, 1);
  mock._updateCommandMocks({ getSkus: async () => ({ skus: [1] }) });
  assert.deepEqual(await mock.commands.getSkus(), { skus: [1] });
  let layout;
  await mock.subscribe("ACTIVITY_LAYOUT_MODE_UPDATE", (e) => (layout = e.layout_mode));
  mock.emitEvent("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: 2 });
  assert.equal(layout, 2);
});

test("addresses of other hosts become paths of the page's own", () => {
  const mappings = [
    { prefix: "/api", target: "api.example.com" },
    { prefix: "/cdn/{name}", target: "{name}.cdn.example.com/v1" },
  ];
  const to = (address) => attemptRemap({ url: new URL(address), mappings }).href;
  assert.equal(to("https://api.example.com/score?x=1#a"), `${ORIGIN}/api/score?x=1#a`);
  assert.equal(to("wss://api.example.com/live"), "wss://01k.play.example/api/live");
  assert.equal(to("https://eu-1.cdn.example.com/v1/a.png"), `${ORIGIN}/cdn/eu-1/a.png`);
  assert.equal(to("https://api.example.com:443/x"), `${ORIGIN}/api/x`);
  // no part of a name, no other path, nothing of its own
  for (const same of ["https://api.example.com.evil.example/x", "https://notapi.example.com/", "https://a.cdn.example.com/v2/x", `${ORIGIN}/api/x`, "blob:https://api.example.com/1", "data:text/plain,x"]) assert.equal(to(same), same);
});

test("fetch and sockets of a library go there too", async () => {
  const asked = [];
  const before = [globalThis.fetch, globalThis.WebSocket];
  globalThis.fetch = async (input) => asked.push(input instanceof Request ? input.url : input);
  globalThis.WebSocket = class { constructor(address) { asked.push(address); } };
  patchUrlMappings([{ prefix: "/api", target: "api.example.com" }], { patchXhr: false });
  await fetch("https://api.example.com/a");
  await fetch(new Request("https://api.example.com/b", { method: "POST", body: "x" }));
  await fetch("/own");
  new WebSocket("wss://api.example.com/c");
  [globalThis.fetch, globalThis.WebSocket] = before;
  assert.deepEqual(asked, [`${ORIGIN}/api/a`, `${ORIGIN}/api/b`, `${ORIGIN}/own`, "wss://01k.play.example/api/c"]);
});
