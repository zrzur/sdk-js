// `serveActivity`: what a developer gets for a game, and what a page gets.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, afterEach, before, test } from "node:test";

import { serveActivity } from "../../lib/activities/server.js";
import { come, folder, serve, until, wait, zrzur } from "./helpers/activity.mjs";

let host, page, server;
before(async () => {
  host = await zrzur();
  page = folder({
    "index.html": "<h1>Hello</h1>", "a b/ü.png": "png", "empty.txt": "", "sub/index.html": "sub", ".env": "SECRET", ".git/config": "SECRET",
    "node_modules/x.js": "SECRET", ".well-known/zrzur-verification.txt": "proof",
  });
});
afterEach(async () => {
  await server?.stop();
  server = null;
});
after(async () => {
  page.remove();
  await host.stop();
});
const lina = (extra) => host.token({ sub: "1", name: "Lina", ...extra });
const omar = (extra) => host.token({ sub: "2", name: "Omar", ...extra });

test("people of one session are together, others are not", async () => {
  const heard = [];
  server = await serve(host, page.at, {
    state: () => ({ count: 0 }),
    joined: (room, { name }) => void heard.push(`${name} joined ${room.id}`),
    message(room, person, { add, to }) {
      if (add) room.state.count += add;
      if (to === "one") person.send({ only: person.name });
      if (to === "others") room.send({ from: person.name }, person);
      if (to === "all") room.send({ all: true });
    },
  });
  const a = await come(server, lina());
  const b = await come(server, omar());
  const c = await come(server, omar({ session: "T" }));
  assert.deepEqual(a.got[0], ["welcome", { you: "1", people: [{ id: "1", name: "Lina" }], state: { count: 0 } }]);
  assert.deepEqual(b.of("welcome")[0].people.map((p) => p.name), ["Lina", "Omar"]);
  await until(() => a.of("people").length, "Lina to hear of Omar");
  assert.deepEqual(a.of("people").at(-1), [{ id: "1", name: "Lina" }, { id: "2", name: "Omar" }]);
  a.say({ add: 2 });
  await until(() => b.of("state").at(-1)?.count === 2, "the state");
  for (const to of ["one", "others", "all"]) a.say({ to });
  await until(() => b.of("message").length === 2, "the messages");
  assert.deepEqual(a.of("message"), [{ only: "Lina" }, { all: true }]);
  assert.deepEqual(b.of("message"), [{ from: "Lina" }, { all: true }]);
  assert.deepEqual([c.of("message"), c.of("welcome")[0].state], [[], { count: 0 }]);
  assert.deepEqual(heard, ["Lina joined S", "Omar joined S", "Omar joined T"]);
  // who comes later gets how things are now
  const d = await come(server, host.token({ sub: "3", name: "Mia" }));
  assert.equal(d.of("welcome")[0].state.count, 2);
  assert.equal(server.rooms.size, 2);
});

test("a hundred people in one room: everybody sees the same, also who fell out and came back", async () => {
  server = await serve(host, page.at, {
    state: () => ({ by: {} }),
    message(room, person, { at }) {
      room.state.by[person.id] = at;
    },
  });
  const who = (n) => host.token({ sub: String(n), name: `P${n}` });
  const all = await Promise.all(Array.from({ length: 100 }, (_, n) => come(server, who(n + 1))));
  await until(() => all.every((p) => p.of("people").at(-1)?.length === 100 || p.of("welcome")[0].people.length === 100), "everybody to see everybody");
  for (let at = 1; at <= 20; at++) {
    all.forEach((p) => p.say({ at }));
    await wait(25);
  }
  // thirty lines break at once and come back; the others go on
  all.slice(0, 30).forEach((p) => p.socket.close());
  await Promise.all(all.slice(0, 30).map((p) => p.closed));
  for (let n = 0; n < 30; n++) all[n] = await come(server, who(n + 1));
  all.forEach((p) => p.say({ at: 21 }));
  const state = (p) => p.of("state").at(-1) ?? p.of("welcome")[0].state;
  const done = (p) => Object.values(state(p).by).filter((at) => at === 21).length === 100;
  await until(() => all.every(done), "the last state at everybody");
  assert.equal([...server.rooms.values()][0].people.length, 100);
  assert.ok(Math.max(...all.map((p) => p.of("state").length)) < 60, "2100 changes, few messages");
  all.forEach((p) => p.socket.close());
});

test("many changes are few messages, the last one is right, and secrets stay", async () => {
  server = await serve(host, page.at, {
    state: () => ({ n: 0 }),
    message(room) {
      room.state.n += 1;
      room.secret.card = "queen";
    },
  });
  const a = await come(server, lina());
  for (let i = 0; i < 100; i++) a.say({});
  await until(() => a.of("state").at(-1)?.n === 100, "all of them");
  assert.ok(a.of("state").length < 20, `${a.of("state").length} messages`);
  assert.doesNotMatch(JSON.stringify(a.got), /queen/);
});

test("a change in a timer goes out with share(), a promise by itself", async () => {
  server = await serve(host, page.at, {
    state: () => ({ n: 0 }),
    joined: (room) => void setTimeout(() => ((room.state.n = 1), room.share()), 20),
    async message(room) {
      await wait(20);
      room.state.n = 2;
    },
  });
  const a = await come(server, lina());
  await until(() => a.of("state").at(-1)?.n === 1, "the timer");
  a.say({});
  await until(() => a.of("state").at(-1)?.n === 2, "the promise");
});

test("a lost connection is not leaving; staying away is", async () => {
  const heard = [];
  server = await serve(host, page.at, {
    graceSeconds: 1,
    keepSeconds: 0.2,
    state: () => ({}),
    joined: (_, { name }) => void heard.push(`+${name}`),
    left: (room, { name }) => void heard.push(`-${name} ${room.people.length}`),
    closed: ({ id }) => void heard.push(`closed ${id}`),
  });
  const a = await come(server, lina());
  const b = await come(server, omar());
  b.socket.close();
  await until(() => !server.rooms.get("S").people[1].connected, "Omar's loss");
  const again = await come(server, omar());
  assert.deepEqual(heard, ["+Lina", "+Omar"]);
  assert.equal(server.rooms.get("S").people[1].connected, true);
  await wait(1200);
  assert.equal(heard.length, 2, "the old timer does not throw him out");
  again.socket.close();
  await until(() => heard.length === 3);
  await until(() => a.of("people").at(-1).length === 1, "Lina hears it");
  assert.deepEqual(a.of("people").at(-1), [{ id: "1", name: "Lina" }]);
  a.socket.close();
  await until(() => heard.length === 5);
  assert.deepEqual(heard, ["+Lina", "+Omar", "-Omar 1", "-Lina 0", "closed S"]);
  assert.equal(server.rooms.size, 0);
});

test("a second window takes the place of the first", async () => {
  const heard = [];
  server = await serve(host, page.at, { message: (_, person, { n }) => void heard.push(`${person.name} ${n}`), left: () => void heard.push("left"), graceSeconds: 0.05 });
  const first = await come(server, lina());
  const second = await come(server, lina());
  assert.equal(await first.closed, "4409 elsewhere");
  second.say({ n: 1 });
  await until(() => heard.length);
  await wait(120);
  assert.deepEqual(heard, ["Lina 1"]);
});

test("the end of a session", async () => {
  const heard = [];
  server = await serve(host, page.at, { state: () => ({}), closed: ({ id, people }) => void heard.push(`${id} ${people.length}`), left: () => void heard.push("left"), graceSeconds: 0.05 });
  const a = await come(server, lina());
  server.end("nothing here");
  server.end("S");
  assert.equal(await a.closed, "4410 over");
  await wait(120);
  assert.deepEqual(heard, ["S 1"]);
  assert.equal(server.rooms.size, 0);
});

test("an error in the developer's code ends nothing, and says where it is", async () => {
  server = await serve(host, page.at, {
    state: () => ({ n: 0 }),
    message(room, _, { how }) {
      if (how === "throw") throw new Error("first");
      if (how === "promise") return Promise.reject(new Error("second"));
      if (how === "large") room.state.big = "x".repeat(300_000);
      if (how === "circle") room.state.big = room;
      if (how === "good") room.state = { n: 1 };
    },
  });
  const a = await come(server, lina());
  for (const [how, line] of [["throw", /Error in message\(\): Error: first[^]+activities-server\.test/], ["promise", /second/], ["large", /state is over 250 KB/], ["circle", /circular/]]) {
    a.say({ how });
    await until(() => server.log.some((l) => line.test(l)), String(line));
    await wait(1010); // one line a second
  }
  a.say({ how: "good" });
  await until(() => a.of("state").at(-1)?.n === 1, "it goes on");
});

test("who is not let in", async () => {
  server = await serve(host, page.at);
  const used = lina();
  await come(server, used);
  for (const [token, answer] of [[used, "4401 used"], ["x.y.z", "4401 malformed"], [lina({ exp: 1000, iat: 900 }), "4401 expired"], [lina({ aud: "OTHER" }), "4403 app"], [lina({ iss: "https://other.example" }), "4403 issuer"], [{ sub: "1" }, "4401 malformed"]])
    assert.equal(await (await come(server, token)).closed, answer);
  assert.equal(server.rooms.get("S").people.length, 1);
});

test("the page's folder: what is in it, and nothing else", async () => {
  server = await serve(host, page.at);
  const get = async (path, options) => {
    const answer = await fetch(server.address + path, options);
    return `${answer.status} ${(await answer.text()).slice(0, 20)}`;
  };
  assert.equal(await get("/"), "200 <h1>Hello</h1>");
  assert.equal(await get("/index.html?x=1"), "200 <h1>Hello</h1>");
  assert.equal(await get("/a%20b/%C3%BC.png"), "200 png");
  assert.equal(await get("/empty.txt"), "200 ");
  assert.equal(await get("/sub/"), "200 sub");
  assert.equal(await get("/.well-known/zrzur-verification.txt"), "200 proof");
  assert.equal(await get("/", { method: "HEAD" }), "200 ");
  for (const path of ["/.env", "/.git/config", "/node_modules/x.js", "/sub", "/nothing", "/%2e%2e/package.json", "/..%2f..%2fpackage.json", "/..%5c..%5cpackage.json", "/%00", "/index.html%00.png", "/INDEX.HTML/", "/__proto__", "/constructor"])
    assert.match(await get(path), /^404/, path);
  assert.match(await get("/%zz"), /^400/);
  assert.match(await get("/", { method: "POST", body: "x" }), /^405/);
  const { headers } = await fetch(`${server.address}/`);
  assert.equal(headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(await get("/", { headers: { "if-none-match": headers.get("etag") } }), "304 ");
  writeFileSync(join(page.at, "later.txt"), "later");
  assert.match(await get("/later.txt"), /^404/, "only what was there at the start");
});

const kept = async (path, options) => (await fetch(server.address + path, options)).headers.get("cache-control");
const forever = "public, max-age=31536000, immutable";

test("what may be kept, and for how long", async () => {
  const names = {
    [forever]: ["game.3f9a1c7b.js", "a/level-0b5de4710c22.glb", "engine_9b1c2d3e4f5a6b7c.wasm", "3f9a1c7b/x.3f9a1c7b.data"],
    "public, max-age=300": ["ball.png", "hit.mp3", "font.woff2", "ship.glb"],
    "no-cache": ["index.html", "game.js", "game.wasm", "levels.json", "level.bin", "style.css"],
  };
  const files = folder(Object.fromEntries(Object.values(names).flat().map((name) => [name, name])));
  server = await serve(host, files.at);
  for (const [says, all] of Object.entries(names)) for (const name of all) assert.equal(await kept(`/${name}`), says, name);
  assert.equal(await kept("/"), "no-cache");
  assert.equal(await kept("/zrzur.js"), "no-cache");
  // the check says the same
  const { headers } = await fetch(`${server.address}/ball.png`);
  const again = await fetch(`${server.address}/ball.png`, { headers: { "if-none-match": headers.get("etag") } });
  assert.deepEqual([again.status, again.headers.get("cache-control")], [304, "public, max-age=300"]);
  assert.equal(headers.get("set-cookie"), null, "or Zrzur keeps none of it");
  files.remove();
});

test("a name that only looks like a hash freezes nothing", async () => {
  const pages = ["index.3f9a1c7b.html", "3f9a1c7b/index.html", "a.3f9a1c7b.HTML", ".well-known/proof.3f9a1c7b.txt"];
  const others = ["map-20261225.js", "menu-cafe2026.js", "x-2026cafe.js", "x-deadbeef.js", "level-Map2Final.js", "x.3F9A1C7B.js", "x.3f9a1c7.js", "3f9a1c7b.js", "3f9a1c7b/x.js", "x.3f9a1c7b", "x.3f9a1c7b.min.js", "x3f9a1c7b.js", `x.${"3f".repeat(33)}.js`];
  const files = folder({ "index.html": "x", ...Object.fromEntries([...pages, ...others].map((name) => [name, "x"])) });
  server = await serve(host, files.at);
  for (const name of [...pages, ...others]) assert.equal(await kept(`/${name}`), "no-cache", name);
  // nor does an address: only what the file is called counts
  for (const path of ["/?a.3f9a1c7b.js", "/index.html?v.3f9a1c7b.js", "/index%2e3f9a1c7b%2ehtml", "/3f9a1c7b/"]) assert.equal(await kept(path), "no-cache", path);
  assert.equal(await kept("/nothing.3f9a1c7b.js"), null, "a 404 is not kept");
  files.remove();
});

test("while developing nothing is kept", async () => {
  const files = folder({ "index.html": "x", "game.3f9a1c7b.js": "x", "ball.png": "x" });
  process.env.ZRZUR_DEV = "1";
  try {
    server = await serve(host, files.at);
  } finally {
    delete process.env.ZRZUR_DEV;
  }
  for (const path of ["/game.3f9a1c7b.js", "/ball.png"]) assert.equal(await kept(path), "no-cache", path);
  files.remove();
});

test("the library comes with the bot's id", async () => {
  server = await serve(host, page.at);
  const answer = await fetch(`${server.address}/zrzur.js`);
  assert.match(answer.headers.get("content-type"), /javascript/);
  const library = await import(`data:text/javascript,${encodeURIComponent(await answer.text())}`);
  assert.equal(library.APP_ID, "APP");
  for (const name of ["joinRoom", "RoomApp", "textsFor", "ActivityError"]) assert.equal(typeof library[name], "function");
});

test("mistakes at the start are explained", async () => {
  const start = (options) => serveActivity({ page: page.at, appId: "APP", port: 0, log: () => {}, ...options });
  await assert.rejects(start({ appId: "" }), /ZRZUR_BOT_ID.+npm run dev/);
  await assert.rejects(start({ page: join(page.at, "sub/nothing") }), /no index\.html/);
  const project = folder({ "index.html": "x", "package.json": "{}" });
  await assert.rejects(start({ page: project.at }), /Everybody can read/);
  project.remove();
  server = await serve(host, page.at);
  await assert.rejects(start({ port: Number(new URL(server.address).port) }), /already used by another program/);
});
