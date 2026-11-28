// A reconnect without a page reload: the second Ready is the truth. A room
// the member lost access to while away is gone, a known room takes its new
// permissions, a server left while away is gone; direct messages stay.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Client } from "../../lib/solid/index.js";

const ID = (n) => `01ARZ3NDEKTSV4RRFFQ69G5F${n}`;
const ME = ID("AA"), OWNER = ID("BB"), FRIEND = ID("CC");
const S1 = ID("S1"), S2 = ID("S2");
const GENERAL = ID("C1"), STAFF = ID("C2"), OTHER = ID("C3"), DM = ID("D1"), THREAD = ID("T1");
const VIEW = 1 << 20, SEND = 1 << 22;

const server = (id, channels) => ({ _id: id, owner: OWNER, name: id, channels, default_permissions: VIEW | SEND | (1 << 21), roles: {} });
const room = (id, serverId, extra = {}) => ({ _id: id, channel_type: "TextChannel", server: serverId, name: id, ...extra });
const ready = (servers, channels) => ({
  type: "Ready",
  users: [{ _id: ME, username: "me", discriminator: "0001", relationship: "User" }],
  servers,
  channels,
  members: servers.map((s) => ({ _id: { server: s._id, user: ME }, joined_at: new Date(0).toISOString(), roles: [] })),
  emojis: [],
});

test("a room locked while away disappears on the next Ready, a known room takes its new rights", async () => {
  const client = new Client({ baseURL: "http://localhost:1", autoReconnect: false });
  const dm = { _id: DM, channel_type: "DirectMessage", active: true, recipients: [ME, FRIEND] };
  // first connection: the staff room was briefly open
  await client.events.emit("event", ready(
    [server(S1, [GENERAL, STAFF]), server(S2, [OTHER])],
    [room(GENERAL, S1), room(STAFF, S1), room(THREAD, S1, { parent: STAFF }), room(OTHER, S2), dm],
  ));
  assert.ok(client.channels.get(STAFF));
  assert.ok(client.channels.get(THREAD));
  const general = client.channels.get(GENERAL);
  assert.ok(general.havePermission("SendMessage"));

  // away: the staff room was locked, #general made read-only, S2 left
  await client.events.emit("event", ready(
    [server(S1, [GENERAL, STAFF])],
    [room(GENERAL, S1, { default_permissions: { a: 0, d: SEND } }), dm],
  ));

  assert.equal(client.channels.get(STAFF), undefined, "the locked room is gone");
  assert.equal(client.channels.get(THREAD), undefined, "its thread goes with it");
  assert.equal(client.servers.get(S2), undefined, "the server left while away is gone");
  assert.equal(client.channels.get(OTHER), undefined, "with its rooms");
  assert.ok(client.channels.get(DM), "direct messages are left alone");
  // the same object the app holds, with the new rights
  assert.equal(client.channels.get(GENERAL), general);
  assert.equal(general.havePermission("SendMessage"), false);
  assert.ok(general.havePermission("ViewChannel"));
});

test("a cleared override on a known room is cleared by the next Ready", async () => {
  const client = new Client({ baseURL: "http://localhost:1", autoReconnect: false });
  await client.events.emit("event", ready([server(S1, [GENERAL])], [room(GENERAL, S1, { default_permissions: { a: 0, d: SEND } })]));
  assert.equal(client.channels.get(GENERAL).havePermission("SendMessage"), false);
  await client.events.emit("event", ready([server(S1, [GENERAL])], [room(GENERAL, S1)]));
  assert.ok(client.channels.get(GENERAL).havePermission("SendMessage"));
});
