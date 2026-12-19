// A bot's own activity (source `Bot`): sent over the gateway, shown under
// the bot's name, the status text only where the server does not show it,
// and sent again after a new connection.
import assert from "node:assert/strict";
import { test } from "node:test";

import { ActivityType } from "../../lib/bot/index.js";
import { BOT, startBot, tick, user } from "./helpers/fake-zrzur.mjs";

const patchMe = (call) => user(BOT, { status: call.body.status });
const lastSet = (socket) => socket.sent.filter((m) => m.type === "SetActivity").at(-1);
const shown = (activity) => ({
  type: "UserUpdate",
  id: BOT,
  data: { activities: activity ? [{ source: "Bot", application_id: BOT, ...activity }] : [] },
  clear: [],
});

test("setActivity sends a Listening activity and clears the status text", async () => {
  const { client, fetch, socket, push } = await startBot({ routes: { "PATCH /users/@me": patchMe } });
  const startedAt = new Date("2026-12-13T10:00:00Z");
  const setting = client.user.setActivity("القرآن الكريم", {
    type: ActivityType.Listening,
    details: "سورة الكهف",
    state: "مشاري العفاسي",
    startedAt,
  });
  await tick();
  const sent = lastSet(socket);
  assert.deepEqual(sent, {
    type: "SetActivity",
    source: "Bot",
    activity: {
      type: "Listening",
      name: "القرآن الكريم",
      details: "سورة الكهف",
      state: "مشاري العفاسي",
      started_at: "2026-12-13T10:00:00.000Z",
    },
  });
  push(shown(sent.activity));
  const presence = await setting;
  assert.deepEqual(fetch.calls.at(-1).body, { remove: ["StatusText"] }, "no status text over the activity");
  assert.equal(presence.activities[0].type, ActivityType.Listening);
  assert.equal(presence.activities[0].name, "القرآن الكريم");
  assert.equal(presence.activities[0].details, "سورة الكهف");

  // the same again sends nothing new
  const before = socket.sent.length;
  await client.user.setActivity("القرآن الكريم", {
    type: ActivityType.Listening,
    details: "سورة الكهف",
    state: "مشاري العفاسي",
    startedAt,
  });
  assert.equal(socket.sent.filter((m) => m.type === "SetActivity").length, socket.sent.slice(0, before).filter((m) => m.type === "SetActivity").length);

  // a new connection forgets it on the server: sent again
  push({ type: "Resumed" });
  await tick();
  assert.equal(lastSet(socket).activity.name, "القرآن الكريم");
  push(shown(sent.activity));

  // and it goes with an empty call
  const clearing = client.user.setActivity();
  await tick();
  assert.deepEqual(lastSet(socket), { type: "SetActivity", source: "Bot", activity: null });
  push(shown(null));
  await clearing;
  assert.deepEqual(fetch.calls.at(-1).body, { remove: ["StatusText"] });
  client.destroy();
});

test("a refused activity falls back to the status text and warns", async () => {
  const { client, fetch, push } = await startBot({ routes: { "PATCH /users/@me": patchMe } });
  const warnings = [];
  client.on("warn", (message) => warnings.push(message));
  const setting = client.user.setActivity("Quran", { type: ActivityType.Listening, state: "Surah Al-Kahf" });
  await tick();
  push({ type: "ActivityRefused", source: "Bot", error: { type: "ProfileTextFiltered", category: "x" } });
  await setting;
  assert.deepEqual(fetch.calls.at(-1).body, { status: { text: "Surah Al-Kahf" } });
  assert.ok(warnings.some((w) => w.includes("ProfileTextFiltered")));
  client.destroy();
});

test("Custom and Streaming stay a status text and clear the activity", async () => {
  const { client, fetch, socket } = await startBot({ routes: { "PATCH /users/@me": patchMe } });
  const original = process.emitWarning;
  process.emitWarning = () => {};
  await client.user.setPresence({ activities: [{ name: "x", state: "Helping", type: ActivityType.Custom }] });
  assert.deepEqual(fetch.calls.at(-1).body, { status: { text: "Helping" } });
  await client.user.setPresence({ activities: [{ name: "Live", type: ActivityType.Streaming }] });
  process.emitWarning = original;
  assert.deepEqual(fetch.calls.at(-1).body, { status: { text: "Live" } });
  assert.equal(lastSet(socket), undefined, "nothing was set, so nothing to clear");
  client.destroy();
});
