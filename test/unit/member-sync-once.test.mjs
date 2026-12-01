// A server's members load once per connection: visiting the server again
// asks nothing (it used to load every member again, up to 10,000, on
// every visit). Two visits at once share one load, a reconnect loads again,
// and a full load after an online-only one still happens.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Client } from "../../lib/solid/index.js";

const ID = (n) => `01ARZ3NDEKTSV4RRFFQ69G5F${n}`;
const ME = ID("AA");
const SERVER = ID("SV");
const CHANNEL = ID("CH");

async function readyClient() {
  const client = new Client({ baseURL: "http://localhost:1", autoReconnect: false });
  await client.events.emit("event", {
    type: "Ready",
    users: [{ _id: ME, username: "me", discriminator: "0001", relationship: "User", online: true }],
    servers: [{ _id: SERVER, owner: ME, name: "S", channels: [CHANNEL], roles: {}, default_permissions: 0 }],
    channels: [],
    members: [],
    emojis: [],
  });
  const asked = [];
  client.api.get = async (path, params) => {
    asked.push({ path, params });
    const n = asked.length;
    return {
      members: [{ _id: { server: SERVER, user: ID(`M${n}`) }, joined_at: "2026-11-01T00:00:00.000Z" }],
      users: [{ _id: ID(`M${n}`), username: `m${n}`, discriminator: "0002", relationship: "None", online: true }],
    };
  };
  return { client, asked, server: client.servers.get(SERVER) };
}

test("a second visit asks nothing", async () => {
  const { asked, server } = await readyClient();
  await server.syncMembers(true);
  await server.syncMembers(true);
  await server.syncMembers(true);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].path, `/servers/${SERVER}/members`);
});

test("two visits at once share one load", async () => {
  const { asked, server } = await readyClient();
  await Promise.all([server.syncMembers(true), server.syncMembers(true)]);
  assert.equal(asked.length, 1);
});

test("a full load after an online-only one still loads", async () => {
  const { asked, server } = await readyClient();
  await server.syncMembers(true);
  await server.syncMembers(false);
  await server.syncMembers(false);
  await server.syncMembers(true);
  assert.equal(asked.length, 2);
  assert.equal(asked[1].params.exclude_offline, undefined);
});

test("a full load asked for while an online-only one runs waits, then loads", async () => {
  const { asked, server } = await readyClient();
  await Promise.all([server.syncMembers(true), server.syncMembers(false)]);
  assert.equal(asked.length, 2);
});

test("a reconnect loads again", async () => {
  const { asked, server } = await readyClient();
  await server.syncMembers(true);
  server.resetSyncStatus();
  await server.syncMembers(true);
  assert.equal(asked.length, 2);
});

test("a failed load is not remembered", async () => {
  const { client, asked, server } = await readyClient();
  const ok = client.api.get;
  client.api.get = async () => {
    asked.push({});
    throw new Error("offline");
  };
  await assert.rejects(server.syncMembers(true));
  client.api.get = ok;
  await server.syncMembers(true);
  assert.equal(asked.length, 2);
});
