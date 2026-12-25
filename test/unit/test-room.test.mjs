// The test room never allows a page more than Zrzur does: the rules of the real
// gateway (`crates/services/activities`, `wrapper` and `page_rules`), and full
// screen, which a page only gets from Zrzur after a press of the person.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

import { startHost } from "../../test-room/index.mjs";
import { browserPath, openBrowser, until } from "./helpers/browser.mjs";

const skip = browserPath ? false : "no Chrome or Edge here (BROWSER_PATH)";
const SANDBOX = "allow-scripts allow-same-origin allow-forms allow-pointer-lock";
const PAGE = `<!DOCTYPE html><title>x</title><style>body{margin:0}#game{width:300px;height:200px}#ask{width:300px;height:100px}</style><div id="game">ü</div><button id="ask">x</button>
<script type="module">
import { RoomApp } from "/lib.js";
window.log = [];
for (const type of ["fullscreenchange", "fullscreenerror"]) document.addEventListener(type, () => log.push(type));
window.app = await new RoomApp("APP").ready();
window.wish = () => game.requestFullscreen().then(() => log.push("yes"), (e) => log.push("no: " + e.message));
ask.onclick = () => wish();
</script>`;
const page = /^http:\/\/p1\.activity\.localhost:\d+\/\?/;
const room = /^http:\/\/room\./;
let developer, host, browser;
const answers = new Map();
if (!skip) {
  before(async () => {
    const { readFileSync } = await import("node:fs");
    const library = readFileSync(new URL("../../lib/activities/index.js", import.meta.url));
    developer = createServer((request, response) => {
      const lib = request.url === "/lib.js";
      response.writeHead(200, { "content-type": lib ? "text/javascript" : "text/html; charset=utf-8", "permissions-policy": "fullscreen=*", "content-security-policy": "default-src *" }).end(lib ? library : PAGE);
    });
    await new Promise((done) => developer.listen(0, "127.0.0.1", done));
    host = await startHost({ appId: "APP", target: `http://127.0.0.1:${developer.address().port}`, port: 0, log: () => {} });
    browser = await openBrowser(`${host.room}/?people=en`);
    await until(() => browser.in(page, "!!window.wish"), "the page");
    for (const [name, path] of [["window", "/.zrzur/frame"], ["page", "/"]])
      answers.set(name, await browser.in(page, `fetch("${path}").then(async (r) => ({ csp: r.headers.get("content-security-policy"), policy: r.headers.get("permissions-policy"), text: await r.text() }))`));
  });
  after(async () => {
    await browser?.close();
    await host?.stop();
    developer?.close();
  });
}
const click = async () => {
  const frame = await browser.in(room, `(({ x, y }) => ({ x, y }))(document.querySelector("iframe").getBoundingClientRect())`);
  for (const type of ["mousePressed", "mouseReleased"]) await browser.mouse(type, frame.x + 100, frame.y + 250);
};
const log = () => browser.in(page, "log.splice(0)");
const full = () => browser.in(room, "!!document.querySelector('.page.full')");

test("the rules of the gateway, whatever the developer's server says", { skip }, () => {
  for (const [name, { csp, policy }] of answers) {
    assert.equal(/sandbox ([^;]+)/.exec(csp)[1], SANDBOX, name);
    assert.match(csp, /webrtc 'block'/);
    assert.doesNotMatch(csp, /\*|https:/);
    assert.deepEqual(policy.split(", ").filter((one) => !one.endsWith("=()")).sort(), ["autoplay=(self)", "gamepad=(self)"], name);
    for (const closed of ["fullscreen", "keyboard-lock", "camera", "microphone", "display-capture", "clipboard-write"]) assert.ok(policy.includes(`${closed}=()`), closed);
  }
  assert.match(answers.get("window").csp, /script-src 'nonce-[\w-]+';/);
  assert.equal(answers.get("page").text, PAGE, "only a page is given the script, not what a page fetches");
});

test("the page's own words stay as they are, and the engine's full screen is closed", { skip }, async () => {
  assert.deepEqual(await browser.in(page, `[document.compatMode, game.textContent, document.fullscreenEnabled, document.fullscreenElement]`), ["CSS1Compat", "ü", true, null]);
  assert.equal(await browser.in(page, `window.open("about:blank") === null`), true, "no windows");
  assert.equal(await browser.in(page, `document.featurePolicy?.allowsFeature("fullscreen") ?? false`), false);
});

test("full screen: refused without a press, granted after one, and the page hears when it ends", { skip }, async () => {
  await browser.in(page, "wish()");
  await until(async () => (await browser.in(page, "log.length")) === 2, "the no");
  assert.deepEqual((await log()).sort(), ["fullscreenerror", "no: Full screen needs a press of the person"]);
  assert.equal(await full(), false);

  await click();
  await until(full, "full screen");
  await until(async () => (await browser.in(page, "log.length")) === 2, "the yes");
  assert.deepEqual(await log(), ["fullscreenchange", "yes"]);
  assert.deepEqual(await browser.in(page, `[document.fullscreenElement.id, game.offsetWidth === innerWidth, game.offsetHeight === innerHeight]`), ["game", true, true]);

  await browser.in(page, "document.exitFullscreen()");
  await until(async () => !(await full()), "the end");
  await until(async () => (await browser.in(page, "log.length")) === 1, "the page to hear it");
  assert.deepEqual(await log(), ["fullscreenchange"]);
  assert.deepEqual(await browser.in(page, `[document.fullscreenElement, game.offsetWidth]`), [null, 300]);
  // the same press is none for a new wish
  await browser.in(page, "wish()");
  assert.match((await log()).join(), /no: Full/);
});

test("a box of Zrzur leaves full screen first, and goes when the page is loaded again", { skip }, async () => {
  await click();
  await until(full, "full screen");
  await browser.in(page, `void app.askPermissions("voice.read").catch(() => {})`);
  await until(() => browser.in(room, `!!document.querySelector(".ask")`), "the box");
  await until(async () => !(await full()), "full screen to end");
  await browser.in(room, `document.querySelector('[data-do="reload"]').click()`);
  await until(() => browser.in(room, `!document.querySelector(".ask")`), "the box to go");
  await until(() => browser.in(page, "!!window.wish"), "the page");
  assert.deepEqual(await browser.in(page, "app.permissions"), []);
});
