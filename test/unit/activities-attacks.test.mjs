// What a stranger can send to `serveActivity`, on a bare connection and without
// a launch token, and what somebody can who has one. After every attack the
// server still has to answer, and who plays goes on playing.
import assert from "node:assert/strict";
import { get } from "node:http";
import { connect } from "node:net";
import { after, afterEach, before, test } from "node:test";

import { startHost } from "../../test-room/index.mjs";
import { come, folder, serve, until, wait, zrzur } from "./helpers/activity.mjs";

let api, page, server, room, player;
const heard = [];
const quiet = () => {};
before(async () => {
  api = await zrzur();
  page = folder({ "index.html": "Hello", "large.bin": "x".repeat(20 << 20) });
  room = await startHost({ appId: "APP", target: "http://127.0.0.1:1", port: 0, log: quiet });
  server = await serve(api, page.at, { state: () => ({ n: 0 }), message: (r, _, message) => void (heard.push(message), message.add && (r.state.n += 1)) });
  player = await come(server, api.token({ sub: "9", name: "Player", session: "GAME" }));
});
after(async () => {
  await server.stop();
  await room.stop();
  await api.stop();
  page.remove();
});
/** On a connection of its own: a reused one may just be closing */
const status = (address) => new Promise((done, fail) => get(address, { agent: false }, (answer) => (answer.resume(), done(answer.statusCode))).on("error", fail));
afterEach(async () => {
  assert.equal(await status(server.address), 200, "the server still answers");
  assert.equal(await status(`${room.api}/activities/keys`), 200, "the test room still answers");
  const n = player.of("state").at(-1)?.n ?? 0;
  player.say({ add: true });
  await until(() => player.of("state").at(-1)?.n > n, "the one who plays");
});

/** A bare connection; `got()` is all that came, `closed` resolves with how long it lived */
function raw(address, text) {
  const { port } = new URL(address);
  const io = connect({ port, host: "127.0.0.1", allowHalfOpen: true });
  const start = Date.now();
  let got = Buffer.alloc(0);
  io.on("data", (d) => (got = Buffer.concat([got, d])));
  io.on("error", quiet);
  // a rude one: it never hangs up by itself, and goes on writing after the
  // goodbye. Only a connection that is really gone at the server resets that.
  io.on("end", () => {
    const more = setInterval(() => io.write("x"), 50);
    io.on("close", () => clearInterval(more));
  });
  const closed = new Promise((r) => io.on("close", () => r(Date.now() - start)));
  if (text) io.write(text);
  return { io, closed, got: () => got.toString("latin1"), bytes: () => got };
}
const within = (promise, ms, what) => Promise.race([promise, wait(ms).then(() => assert.fail(`${what}: still open after ${ms} ms`))]);
const UPGRADE = "Connection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n";
const BAD = ["//", "///", "//:0", "//[", "http://[", "*", "//a:99999/live", "/%", "/%ff"];

/** A masked frame, as a browser sends it (the mask is all zero) */
const frame = (op, body = "", last = true) => Buffer.concat([Buffer.from([(last ? 0x80 : 0) | op, 0x80 | body.length, 0, 0, 0, 0]), Buffer.from(body)]);
async function live() {
  const line = raw(server.address, `GET /live HTTP/1.1\r\nHost: x\r\n${UPGRADE}\r\n`);
  await until(() => line.got().includes("\r\n\r\n"), "an answer");
  assert.match(line.got(), /^HTTP\/1\.1 101/);
  /** Number in the close frame that ends what came */
  line.code = () => {
    const all = line.bytes();
    const at = all.lastIndexOf(0x88);
    return at < 0 ? null : all.readUInt16BE(at + 2);
  };
  return line;
}

test("paths that are no address, asked for normally and as an upgrade", async () => {
  const names = [[server.address, "x"], [room.api, new URL(room.api).host], [room.api, new URL(room.room).host], [room.api, `p1.activity.localhost:${new URL(room.api).port}`]];
  const all = names.flatMap((at) => BAD.flatMap((path) => ["Connection: close\r\n", UPGRADE].map((extra) => [...at, path, extra])));
  await Promise.all(
    all.map(async ([address, name, path, extra]) => {
      const line = raw(address, `GET ${path} HTTP/1.1\r\nHost: ${name}\r\n${extra}\r\n`);
      await within(line.closed, 5000, path);
      assert.match(line.got(), /^HTTP\/1\.1 4\d\d/, `${name} ${path}`);
    }),
  );
});

test("upgrades that are none, and headers that are too large", async () => {
  for (const text of [`GET /live HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`, `POST /live HTTP/1.1\r\nHost: x\r\n${UPGRADE}\r\n`, `GET /nothing HTTP/1.1\r\nHost: x\r\n${UPGRADE}\r\n`, `GET / HTTP/1.1\r\nHost: x\r\nA: ${"a".repeat(100_000)}\r\n\r\n`]) {
    const line = raw(server.address, text);
    await within(line.closed, 5000, text.slice(0, 20));
    assert.match(line.got(), /^(HTTP\/1\.1 4\d\d|$)/);
  }
});

test("a connection that is cut in the middle of the upgrade", async () => {
  for (const address of [server.address, room.api])
    for (const path of ["/live", "/nothing", "//"]) {
      const line = raw(address, `GET ${path} HTTP/1.1\r\nHost: x\r\n${UPGRADE}\r\n`);
      line.io.on("connect", () => setTimeout(() => line.io.resetAndDestroy(), 1));
      await line.closed;
    }
  await wait(50);
});

test("a message in endless empty pieces", async () => {
  const line = await live();
  line.io.write(frame(1, "", false));
  for (let i = 0; i < 40; i++) line.io.write(frame(0, "", false));
  await within(line.closed, 3000, "empty pieces");
  assert.equal(line.code(), 1009);
});

test("floods of frames, pings too, in one packet or many", async () => {
  for (const [name, one] of [["pings", frame(9)], ["pongs", frame(10)], ["pieces", Buffer.concat([frame(1, "", false), frame(0)])]]) {
    const line = await live();
    line.io.write(Buffer.concat(Array(50_000).fill(one)));
    await within(line.closed, 3000, name);
    // all it could make the server do is the burst
    assert.ok(line.bytes().length < 3000, `${name}: ${line.bytes().length} bytes back`);
  }
});

test("frames that no browser sends", async () => {
  const large = Buffer.from([0x81, 0x80 | 126, 0x40, 0x01, 0, 0, 0, 0]); // says 16385 bytes
  const huge = Buffer.from([0x81, 0x80 | 127, 0, 0, 0, 0, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0]);
  for (const [bytes, code] of [[large, 1009], [huge, 1009], [Buffer.from([0x81, 1, 65]), 1002], [Buffer.concat([Buffer.from([0xc1]), frame(1, "a").subarray(1)]), 1002], [frame(2, "a"), 1003], [frame(0, "a"), 1002], [frame(1, Buffer.from([0xff, 0xfe])), 1007], [frame(9, "a", false), 1002]]) {
    const line = await live();
    line.io.write(bytes);
    await within(line.closed, 3000, String(code));
    assert.equal(line.code(), code);
  }
});

test("messages before the launch token, and tokens that are none", async () => {
  const before = heard.length;
  for (const text of ["", "x", "null", "1", "{}", "[]", '["message",{"add":true}]', '["hello"]', '["hello",null]', '["hello",{"a":1}]', '["hello","a.b.c"]', `["hello","${"a".repeat(100)}"]`, "[".repeat(120)]) {
    const line = await live();
    line.io.write(frame(1, text));
    await within(line.closed, 3000, text);
    assert.ok([1008, 4401].includes(line.code()), `${text}: ${line.code()}`);
  }
  // impatient: a message right behind a good token, before it is checked
  const line = await live();
  const token = Buffer.from(JSON.stringify(["hello", api.token({ session: "HASTY" })]));
  line.io.write(Buffer.concat([Buffer.from([0x81, 0x80 | 126, token.length >> 8, token.length & 255, 0, 0, 0, 0]), token, frame(1, '["message",{}]')]));
  await within(line.closed, 3000, "too early");
  assert.equal(line.code(), 1008);
  assert.equal(heard.length, before);
  assert.equal(server.rooms.has("HASTY"), false);
});

test("strangers can't fill the log, the memory or the places of others", async () => {
  const lines = server.log.length;
  const many = [];
  while (many.length < 500) many.push(...(await Promise.all(Array.from({ length: 25 }, () => live()))));
  const refused = raw(server.address, `GET /live HTTP/1.1\r\nHost: x\r\n${UPGRADE}\r\n`);
  await within(refused.closed, 3000, "number 501");
  assert.match(refused.got(), /^HTTP\/1\.1 503/);
  for (const line of many) line.io.write(frame(1, '["hello","a.b.c"]'));
  await within(Promise.all(many.map((line) => line.closed)), 8000, "all of them");
  assert.ok(server.log.length - lines <= 5, `${server.log.length - lines} lines`);
  await wait(50);
  const next = await come(server, api.token({ sub: "5" }));
  assert.equal(next.got[0][0], "welcome", "the places are free again");
  next.socket.close();
});

test("after it was refused, nothing more is kept", async () => {
  const line = await live();
  line.io.write(frame(1, "not json"));
  const before = process.memoryUsage().arrayBuffers;
  const more = setInterval(() => line.io.write(Buffer.alloc(1 << 20)), 20);
  const lived = await within(line.closed, 4000, "a refused one that goes on");
  clearInterval(more);
  assert.ok(lived < 3000);
  assert.ok(process.memoryUsage().arrayBuffers - before < 150 << 20);
});

test("half open, and refused without hanging up", async () => {
  const half = await live();
  half.io.end();
  await within(half.closed, 2000, "half open");
  const stays = raw(server.address, `GET /nothing HTTP/1.1\r\nHost: x\r\n${UPGRADE}\r\n`);
  await within(stays.closed, 3000, "refused");
});

test("somebody with a good token who does not behave", async () => {
  const cheat = async (session) => come(server, api.token({ sub: "6", name: "Cheat", session }));
  for (const [text, code] of [["x", "1008 not our page"], ['["message",1]', "1008 not our page"], ['["message",[1]]', "1008 not our page"], ['["message",null]', "1008 not our page"], ['["hello","a.b.c"]', "1008 not our page"], [`["message",{"a":"${"x".repeat(20_000)}"}]`, "1009"]]) {
    const one = await cheat("C");
    one.socket.send(text);
    assert.equal(await one.closed, code, text.slice(0, 30));
  }
  const fast = await cheat("C");
  for (let i = 0; i < 500; i++) fast.say({ i });
  assert.equal(await fast.closed, "1008 too fast");

  const one = await cheat("C");
  heard.length = 0;
  one.socket.send('["message",{"__proto__":{"admin":true},"a":{"__proto__":{"admin":true}},"\\u005f_proto__":{"admin":true}}]');
  one.socket.send(`["message",{"deep":${"[".repeat(7000)}${"]".repeat(7000)}}]`);
  one.say({ last: true });
  await until(() => heard.some((m) => m.last) || one.socket.readyState > 1, "what came through");
  assert.deepEqual(Object.keys(heard[0]), ["a"]);
  assert.equal({ ...heard[0], ...heard[0].a }.admin, undefined);
  assert.equal(Object.assign({}, heard[0]).admin, undefined);
});

test("one who takes nothing: neither files nor messages fill the memory", async () => {
  const lazy = raw(server.address, "GET /large.bin HTTP/1.1\r\nHost: x\r\n\r\n".repeat(20));
  lazy.io.pause();
  const token = Buffer.from(JSON.stringify(["hello", api.token({ sub: "7", session: "LAZY" })]));
  const sleeper = await live();
  sleeper.io.write(Buffer.concat([Buffer.from([0x81, 0x80 | 126, token.length >> 8, token.length & 255, 0, 0, 0, 0]), token]));
  await until(() => server.rooms.has("LAZY"));
  sleeper.io.pause();
  const before = process.memoryUsage();
  for (let i = 0; i < 400 && server.rooms.get("LAZY").people[0].connected; i++) {
    server.rooms.get("LAZY").send({ text: "x".repeat(100_000) });
    if (i % 10 === 0) await wait(5);
  }
  assert.equal(server.rooms.get("LAZY").people[0].connected, false, "let go");
  const now = process.memoryUsage();
  assert.ok(now.arrayBuffers - before.arrayBuffers < 60 << 20, `${(now.arrayBuffers - before.arrayBuffers) >> 20} MB`);
  // the files: 15 to 30 seconds after the last byte that was taken, the server hangs up
  await wait(33_000);
  lazy.io.resume();
  await within(lazy.closed, 3000, "files that nobody takes");
  assert.ok(lazy.bytes().length < 20 << 20, `${lazy.bytes().length >> 20} MB of 400`);
});

test("a body that is too large for the test room", async () => {
  const answer = await fetch(`${room.api}/oauth2/token`, { method: "POST", body: "x".repeat(200_000) }).catch(() => ({ status: 400 }));
  assert.equal(answer.status, 400);
});

test("slow ones: half a request, and a connection without a token", async () => {
  const [slow, slowRoom, silent] = [raw(server.address, "GET / HTTP/1.1\r\nHost: x\r\n"), raw(room.api, "GET / HTTP/1.1\r\nHost: x\r\n"), await live()];
  await Promise.all([within(slow.closed, 16_000, "half a request"), within(slowRoom.closed, 16_000, "half a request at the test room"), within(silent.closed, 14_000, "no token")]);
  assert.equal(silent.code(), 4401);
});
