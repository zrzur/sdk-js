// `zrzur-activity dev` with a page made for another platform: once with the
// library it came with, unchanged (skipped without it, see activities-parity), and once with
// our adapter, where only the import is another one.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { browserPath, openBrowser, until } from "./helpers/browser.mjs";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const library = process.env.EMBEDDED_LIBRARY ?? here("../../../activities-lab/vendor/embedded-app-sdk/output");
const page = /^http:\/\/p1\.activity\.localhost:\d+\/\?/;
const room = /^http:\/\/room\./;
const results = here("../../test-results");
mkdirSync(results, { recursive: true });

// as such a page comes: its own small server, the id from the environment
const server = (folder, file) => `
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
const html = \`<!doctype html><meta charset="utf-8"><title>Game</title><script type="module">
import * as all from "/lib/${file}";
const { Events, PermissionUtils, Permissions } = all;
const Sdk = Object.values(all).find((v) => typeof v === "function" && v.prototype?.ready && !v.prototype.emitEvent);
const sdk = window.sdk = new Sdk("\${process.env.ZRZUR_BOT_ID}");
window.seen = [];
await sdk.ready();
for (const evt of ["ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", "VOICE_STATE_UPDATE", "THERMAL_STATE_UPDATE", "ENTITLEMENT_CREATE"])
  await sdk.subscribe(Events[evt], (data) => seen.push([evt, data]), { channel_id: sdk.channelId });
window.speak = () => sdk.commands.getChannelPermissions().then(({ permissions }) => PermissionUtils.can(Permissions.SPEAK, permissions));
window.listening = true;
</script>\`;
createServer((request, response) => {
  const path = new URL(request.url, "http://x").pathname;
  if (path === "/") return response.writeHead(200, { "content-type": "text/html" }).end(html);
  const file = ${JSON.stringify(folder)} + path.replace("/lib", "");
  if (!path.startsWith("/lib/") || path.includes("..") || !existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(file));
}).listen(process.env.PORT, process.env.HOST);
`;

for (const [name, folder, file] of [["the library it came with", library, "index.mjs"], ["our adapter", here("../../lib/activities"), "embedded.js"]]) {
  const skip = !browserPath ? "no browser" : !existsSync(join(folder, file)) ? "no library (EMBEDDED_LIBRARY)" : false;
  test(`dev with a page that moved here: ${name}`, { skip, timeout: 60_000 }, async () => {
    const at = mkdtempSync(join(results, "page-"));
    writeFileSync(join(at, "server.mjs"), server(folder, file));
    let said = "";
    const dev = spawn(process.execPath, [here("../../test-room/cli.mjs"), "dev", "--no-open", "--port", "0"], { cwd: at });
    dev.stdout.on("data", (text) => (said += text));
    dev.stderr.on("data", (text) => (said += text));
    let browser;
    try {
      const address = await until(() => /Test room: (\S+)/.exec(said)?.[1], "the test room");
      browser = await openBrowser(`${address.replace(/\/$/, "")}/?people=ar,de&allow=voice.read,place.read,presence.write,friends.read&custom=level-3&referrer=1002`);
      await until(() => browser.in(page, "window.listening === true"), "ready()");
      const call = (code) => browser.in(page, `sdk.commands.${code}.then((v) => v ?? "null", (e) => e.code)`);
      const press = async (button) => {
        await until(() => browser.in(room, `!!document.querySelector('[data-person="1001"] .ask .${button}')`), "the box");
        await browser.in(room, `document.querySelector('[data-person="1001"] .ask .${button}').click()`);
      };
      assert.equal((await call("getActivityInstanceConnectedParticipants()")).participants.length, 2);
      assert.equal((await call("getGuild({ guild_id: sdk.guildId })")).name, "Test server");
      assert.equal((await call("getChannel({ channel_id: sdk.channelId })")).name, "Test room");
      assert.equal(await browser.in(page, "speak()"), true);
      assert.deepEqual(await call("getSkus()"), { skus: [] });
      assert.equal(await call('startPurchase({ sku_id: "1" })'), 4000);
      const friends = async () => (await call("getRelationships()")).relationships.map((r) => r.user.id); // that library drops `here`
      assert.deepEqual(await friends(), ["1002", "2001"]);
      await browser.in(room, `document.querySelector('[data-person="1002"] [data-do="forget"]').click()`);
      assert.deepEqual(await friends(), ["2001"], "a friend who took it back is not named, though here");
      assert.deepEqual(await browser.in(page, "[sdk.customId, sdk.referrerId]"), ["level-3", "1002"]);
      const playing = await call('setActivity({ activity: { type: 0, details: "Level 3 evil.example", party: { size: [1, 4] } } })');
      assert.deepEqual([playing.details, playing.party.size], ["Level 3", [1, 4]]);
      assert.equal(await browser.in(room, `document.querySelector('[data-person="1001"] .playing').textContent`), "On the profile: Level 3 · 1/4");
      const kinds = await browser.in(page, "[...new Set(seen.map(([evt]) => evt))].sort()");
      assert.ok(kinds.includes("ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE") && kinds.includes("THERMAL_STATE_UPDATE"), String(kinds));
      await browser.in(room, `document.querySelector('[data-person="1001"] [data-do="mute"]').click()`);
      await until(() => browser.in(page, `seen.some(([evt, d]) => evt === "VOICE_STATE_UPDATE" && d.voice_state.self_mute)`), "the microphone");
      await browser.in(page, `window.picture = sdk.commands.initiateImageUpload(), 0`);
      await press("yes");
      assert.match(await browser.in(page, "picture.then((r) => r.image_url)"), /^data:image\/png/);
      // a page can read what it was given
      assert.equal(await browser.in(page, "picture.then((r) => fetch(r.image_url)).then((r) => r.blob()).then((b) => b.type)"), "image/png");
      await new Promise((r) => setTimeout(r, 3200));
      await browser.in(page, `window.shared = sdk.commands.shareLink({ message: "Come", custom_id: "level-4" }), 0`);
      await press("no");
      assert.equal((await browser.in(page, "shared")).success, false);
    } finally {
      await browser?.close();
      const gone = new Promise((done) => dev.once("exit", done));
      dev.kill();
      await gone;
      try {
        rmSync(at, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
      } catch {
        // Windows may hold the folder a little longer; test-results is not in git
      }
    }
  });
}
