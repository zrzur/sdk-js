// Invites to play and Ask to Join (Zrzur, P7-08): a message carries its
// invite (never the join secret), and requests and answers reach the app as
// `gameJoinEvent`, as they are.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Client } from "../../lib/solid/index.js";

const ID = (n) => `01ARZ3NDEKTSV4RRFFQ69G5F${n}`;
const ME = ID("AA");
const C1 = ID("C1");
const M1 = "01ARZ3NDEKTSV4RRFFQ69G5M01";

const readyEvent = {
  type: "Ready",
  users: [{ _id: ME, username: "me", discriminator: "0001", relationship: "User" }],
  servers: [],
  channels: [{ channel_type: "Group", _id: C1, name: "squad", owner: ME, recipients: [ME] }],
  members: [],
  emojis: [],
};

const invite = {
  _id: "01INVITE",
  game: { name: "Moon Cats", application_id: "1234567890", game_id: "game.moon-cats" },
  party: { size: 2, max: 4 },
  joinable: true,
  expires_at: new Date(Date.now() + 900_000).toISOString(),
};

async function ready() {
  const client = new Client({ baseURL: "http://localhost:1", autoReconnect: false });
  await client.events.emit("event", readyEvent);
  return client;
}

test("a message carries its invite to play", async () => {
  const client = await ready();
  await client.events.emit("event", { type: "Message", _id: M1, channel: C1, author: ME, game_invite: invite });
  const message = client.messages.get(M1);
  assert.deepEqual(message.gameInvite, invite);
  assert.equal(message.gameInvite.secret, undefined);
});

test("a message without one has none", async () => {
  const client = await ready();
  await client.events.emit("event", { type: "Message", _id: M1, channel: C1, author: ME, content: "hi" });
  assert.equal(client.messages.get(M1).gameInvite, undefined);
});

test("join requests and answers are handed on as they are, and nothing else is", async () => {
  const client = await ready();
  const seen = [];
  const design = [];
  client.on("gameJoinEvent", (event) => seen.push(event));
  client.on("designEvent", (event) => design.push(event));
  const events = [
    {
      type: "GameJoinRequest",
      _id: "01REQUEST",
      user: ID("BB"),
      host: ME,
      game: { name: "Moon Cats" },
      expires_at: new Date(Date.now() + 120_000).toISOString(),
    },
    {
      type: "GameJoinAnswer",
      id: "01REQUEST",
      accepted: true,
      join: { game: { name: "Moon Cats" }, secret: "party:77" },
    },
    { type: "GameJoinAnswer", id: "01OTHER", accepted: false },
  ];
  for (const event of events) await client.events.emit("event", event);
  await client.events.emit("event", { type: "CommunityItemDelete", id: "01DESIGN" });
  assert.deepEqual(seen, events);
  assert.equal(design.length, 1, "a design event is still a design event");
});
