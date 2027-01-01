// The starter as a beginner has it: copied under a new name, `zrzur-activity dev`,
// a real browser, two people who play. Then saving, mistakes and all languages.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { browserPath, openBrowser, until } from "./helpers/browser.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const temp = join(root, "test-results");
const skip = browserPath ? false : "no Chrome or Edge here (BROWSER_PATH)";
const create = (...words) => execFileSync(process.execPath, [join(root, "create-zrzur-activity/index.mjs"), ...words], { encoding: "utf8", stdio: "pipe" });

let folder, project, dev, browser;
let said = "";
const page = (n) => new RegExp(`^http://p${n}\\.activity\\.localhost:\\d+/\\?`);
const room = /^http:\/\/room\./;
const [one, two, three] = [page(1), page(2), page(3)];
const line = (who) => browser.in(who, `document.getElementById("say").textContent.replace(/[\\u2068\\u2069]/g, "")`);
const says = (who, text) => until(async () => (await line(who)) === text, `"${text}"`);
const cells = (who) => browser.in(who, `document.querySelectorAll("i.p0, i.p1").length`);
const drop = async (who, column) => {
  const before = await cells(who);
  await until(() => browser.in(who, `!document.querySelectorAll("#board button")[${column}].disabled`), "my turn");
  await browser.in(who, `document.querySelectorAll("#board button")[${column}].click()`);
  await until(async () => (await cells(who)) === before + 1, "the piece");
};
const control = (person, what) => browser.in(room, `document.querySelector('[data-person="${person}"] [data-do="${what}"]').click()`);
const speak = (person, language) => browser.in(room, `{ const s = document.querySelector('[data-person="${person}"] [data-do="language"]'); s.value = "${language}"; s.dispatchEvent(new Event("change")); }`);

before(() => {
  mkdirSync(temp, { recursive: true });
  folder = mkdtempSync(join(temp, "starter-"));
  project = join(folder, "my-game");
});
after(async () => {
  await browser?.close();
  if (dev && dev.exitCode === null) {
    const gone = new Promise((done) => dev.once("exit", done));
    dev.kill();
    await gone;
  }
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  } catch {
    // Windows may hold a file a little longer; test-results is not in git
  }
});

test("the script copies the starter under its new name, and never over something", () => {
  assert.match(create(project), /npm run dev/);
  assert.equal(JSON.parse(readFileSync(join(project, "package.json"), "utf8")).name, "my-game");
  assert.match(readFileSync(join(project, ".gitignore"), "utf8"), /node_modules/);
  assert.throws(() => create(project), /is not empty/);
  assert.throws(() => create(join(folder, "My Game")), /can't be the name/);
  assert.throws(() => create(), /create-zrzur-activity <folder>/);
});

test("short enough to read in five minutes, and in seven languages", () => {
  const [server, html] = ["server.mjs", "page/index.html"].map((file) => readFileSync(join(project, file), "utf8"));
  assert.ok(`${server}${html}`.split("\n").length <= 101, "at most 100 lines together");
  const all = [...html.matchAll(/^ {4}"?([a-zA-Z-]+)"?: \{ (.+) \},$/gm)];
  assert.deepEqual(all.map(([, language]) => language), ["en", "ar", "de", "fr", "es", "ru", "zh-Hans"]);
  const words = (text) => [...text.matchAll(/(\w+): "[^"]+"/g)].map(([, word]) => word);
  for (const [, language, text] of all) {
    assert.deepEqual(words(text), words(all[0][2]), language);
    assert.equal(text.split("{name}").length, 3, language);
  }
});

test("npm run dev: two people play until somebody wins", { skip }, async () => {
  mkdirSync(join(project, "node_modules/@zrzur"), { recursive: true });
  symlinkSync(root, join(project, "node_modules/@zrzur/sdk"), "junction");
  dev = spawn(process.execPath, [join(root, "test-room/cli.mjs"), "dev", "--no-open", "--port", "0"], { cwd: project });
  for (const out of [dev.stdout, dev.stderr]) out.on("data", (text) => (said += text));
  const url = await until(() => /Test room: (\S+)/.exec(said)?.[1], "the address");
  // one after the other: who comes first begins
  browser = await openBrowser(`${url}/?people=en`);
  await says(one, "Waiting for a second player");
  await browser.in(room, `document.getElementById("more").click()`);
  await says(two, "Lina plays");
  await speak(1002, "ar");
  await says(one, "Your turn");
  await says(two, "الدور على Lina");
  assert.deepEqual(await browser.in(two, "[document.documentElement.lang, document.documentElement.dir]"), ["ar", "rtl"]);
  // not Omar's turn: his page can't, and a made-up message changes nothing
  assert.equal(await browser.in(two, `document.querySelectorAll("#board button:enabled").length`), 0);
  for (const column of [3, 4, 3, 4, 3, 4]) await drop(column === 3 ? one : two, column);
  await browser.picture("starter-playing");
  await drop(one, 3);
  await says(one, "Lina wins");
  await says(two, "الفائز: Lina");
  assert.equal(await cells(two), 7);
  await browser.picture("starter-won");
  await browser.in(two, `document.getElementById("again").click()`);
  await until(async () => (await cells(one)) === 0, "a new game");
});

test("somebody who comes later sees the game, and gets the seat that is free", { skip }, async () => {
  await drop(one, 0);
  await browser.in(room, `document.getElementById("more").click()`);
  await until(async () => (await cells(three)) === 1, "the piece for the third");
  await says(three, "Omar plays");
  await control(1002, "leave");
  await until(async () => (await browser.in(three, "document.querySelectorAll('i.p0, i.p1').length")) === 0, "Mia on the seat", 15_000);
  await drop(one, 1);
  await says(three, "Your turn");
});

test("another language, while it runs", { skip }, async () => {
  const first = {};
  for (const language of ["en", "ar", "de", "fr", "es", "ru", "zh-Hans"]) {
    await speak(1003, language);
    await until(async () => (await browser.in(three, "document.documentElement.lang")) === language, language);
    first[language] = await line(three);
    assert.equal(await browser.in(three, "document.documentElement.dir"), language === "ar" ? "rtl" : "ltr");
    assert.equal(await browser.in(three, "document.documentElement.scrollWidth > innerWidth"), false, `${language} fits`);
  }
  assert.equal(new Set(Object.values(first)).size, 7, JSON.stringify(first));
});

test("saving the page shows it, and the game goes on; saving the server starts it again", { skip }, async () => {
  const file = join(project, "page/index.html");
  const html = readFileSync(file, "utf8");
  writeFileSync(file, html.replace("Your turn", "It is your turn").replace("<title>", '<link rel="icon" href="data:," /><title>'));
  await speak(1003, "en");
  await says(three, "It is your turn");
  assert.equal(await cells(three), 1, "the piece is still there");

  const main = join(project, "server.mjs");
  const code = readFileSync(main, "utf8");
  writeFileSync(main, code.replace("const WIDTH", "const WIDTH ="));
  await until(() => browser.in(room, `!document.getElementById("problem").hidden`), "the line about the mistake");
  assert.match(said, /SyntaxError/);
  await browser.picture("starter-mistake");
  writeFileSync(main, code);
  await until(() => browser.in(room, `document.getElementById("problem").hidden`), "the line to go");
  await until(async () => (await cells(one)) === 0 && /turn|plays/.test(await line(one)), "the new server");
});

test("the end of the session, and a page opened outside of Zrzur", { skip }, async () => {
  // the server was away for a moment, and Chrome does not know the rule against WebRTC
  assert.deepEqual(browser.problems.filter((text) => !/502|WebSocket|'webrtc'|favicon/.test(text)), []);
  const last = browser.in(one, `new Promise((done) => new MutationObserver(() => done(document.getElementById("say").textContent)).observe(document.getElementById("say"), { childList: true }))`);
  await browser.in(room, `document.getElementById("end").click()`);
  assert.equal(await last, "The game is over");
  await until(() => browser.in(room, `document.querySelectorAll("section").length === 0`), "everybody gone");
  await browser.in(room, `location.href = "http://127.0.0.1:${/listens on port (\d+)/.exec(said)?.[1]}/"`).catch(() => {}); // the old page is gone before it can answer
  await until(() => browser.in(/^http:\/\/127/, `/Zrzur|زرزور/.test(document.body.textContent) && !document.querySelector("#board")`), "a line that says where to open it");
});

test("the starter's board fits every size of the page", { skip }, async () => {
  const { createServer } = await import("node:http");
  const { readFileSync } = await import("node:fs");
  const html = readFileSync(new URL("../../create-zrzur-activity/template/page/index.html", import.meta.url));
  // a round that is over, so that the button below is there too
  const library = `export const APP_ID = "A"; export const joinRoom = async () => ({ on() {}, me: { id: "1" }, people: [{ id: "1", name: "Lina" }], connection: "open", texts: (t) => t.de, state: { cells: Array(42).fill(0), players: ["1", "2"], turn: 0, winner: 0 } });`;
  const sizes = [[488, 564], [320, 200], [360, 640], [1500, 860], [900, 300]];
  const pages = createServer((request, response) => {
    if (request.url === "/zrzur.js") return response.writeHead(200, { "content-type": "text/javascript" }).end(library);
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(request.url.startsWith("/game") ? html : sizes.map(([w, h]) => `<iframe src="/game?${w}x${h}" style="border:0;width:${w}px;height:${h}px"></iframe>`).join(""));
  });
  await new Promise((done) => pages.listen(0, "127.0.0.1", done));
  const small = await openBrowser(`http://127.0.0.1:${pages.address().port}/`);
  try {
    for (const [w, h] of sizes) {
      const at = new RegExp(`/game\\?${w}x${h}$`);
      await until(() => small.in(at, "again.textContent !== '' && !again.hidden"), "the board");
      const [right, bottom, cell] = await small.in(at, "[document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight, document.querySelector('i').offsetWidth]");
      assert.ok(right <= 0 && bottom <= 0, `${w}x${h}: ${right} ${bottom} too much`);
      assert.ok(cell >= 8, `${w}x${h}: a cell of ${cell}`);
    }
  } finally {
    await small.close();
    pages.close();
  }
});
