// End-to-end encryption hook (0023): the SDK holds no key; the app's codec
// encrypts what is sent in a DM or group and fills in what is received.
import assert from "node:assert/strict";
import { test } from "node:test";

import { Client } from "../../lib/solid/index.js";

const ID = (n) => `01ARZ3NDEKTSV4RRFFQ69G5F${n}`;
const ME = ID("AA");
const OTHER = ID("BB");
const GROUP = ID("G1");
const TEXT = ID("C1");
const E2EE = { epoch: 3, device: ID("S1"), data: "Y2lwaGVy" };

async function readyClient(answer) {
  const realFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : undefined;
    requests.push({ method: init?.method ?? "GET", url: String(url), body });
    return new Response(JSON.stringify(answer(body)), { status: 200 });
  };
  const client = new Client({ baseURL: "http://localhost:1", autoReconnect: false });
  await client.events.emit("event", {
    type: "Ready",
    users: [
      { _id: ME, username: "me", discriminator: "0001", relationship: "User" },
      { _id: OTHER, username: "other", discriminator: "0002", relationship: "Friend" },
    ],
    servers: [{ _id: ID("SV"), owner: ME, name: "S", channels: [TEXT], default_permissions: 0 }],
    channels: [
      { channel_type: "Group", _id: GROUP, name: "g", owner: ME, recipients: [ME, OTHER] },
      { channel_type: "TextChannel", _id: TEXT, server: ID("SV"), name: "general" },
    ],
    members: [],
    emojis: [],
  });
  return { client, requests, restore: () => (globalThis.fetch = realFetch) };
}

function codec() {
  const calls = { encode: [], decode: [], sent: [] };
  return {
    calls,
    async encode(channel, data) {
      calls.encode.push(channel.id);
      const { content, ...rest } = data;
      return { data: { ...rest, e2ee: E2EE }, text: content };
    },
    async encodeEdit() {
      return { e2ee: E2EE };
    },
    sent(message, text) {
      calls.sent.push([message.id, text]);
    },
    decode(message) {
      calls.decode.push(message.id);
      message.setDecrypted(message.id === ID("M2") ? "decrypted" : undefined);
    },
  };
}

test("a group message leaves as ciphertext; this device keeps its text", async () => {
  const { client, requests, restore } = await readyClient(() => ({
    _id: ID("M1"), channel: GROUP, author: ME, e2ee: E2EE,
  }));
  try {
    const hook = codec();
    client.messageCodec = hook;
    await client.channels.get(GROUP).sendMessage({ content: "secret" });
    const post = requests.find((r) => r.method === "POST");
    assert.equal(post.body.content, undefined);
    assert.deepEqual(post.body.e2ee, E2EE);
    assert.deepEqual(hook.calls.sent, [[ID("M1"), "secret"]]);
    const message = client.messages.get(ID("M1"));
    assert.equal(message.content, "secret");
    assert.equal(message.e2eeState, "ok");
  } finally {
    restore();
  }
});

test("server channels never go through the codec", async () => {
  const { client, requests, restore } = await readyClient(() => ({
    _id: ID("M3"), channel: TEXT, author: ME, content: "plain",
  }));
  try {
    const hook = codec();
    client.messageCodec = hook;
    await client.channels.get(TEXT).sendMessage({ content: "plain" });
    assert.deepEqual(hook.calls.encode, []);
    assert.equal(requests.find((r) => r.method === "POST").body.content, "plain");
  } finally {
    restore();
  }
});

test("received encrypted messages are pending until decoded", async () => {
  const { client, restore } = await readyClient(() => ({}));
  try {
    const hook = codec();
    client.messageCodec = hook;
    for (const id of [ID("M2"), ID("M4")]) {
      await client.events.emit("event", {
        type: "Message", _id: id, channel: GROUP, author: OTHER, e2ee: E2EE,
      });
    }
    assert.deepEqual(hook.calls.decode, [ID("M2"), ID("M4")]);
    assert.equal(client.messages.get(ID("M2")).content, "decrypted");
    assert.equal(client.messages.get(ID("M2")).e2eeState, "ok");
    assert.equal(client.messages.get(ID("M4")).content, "");
    assert.equal(client.messages.get(ID("M4")).e2eeState, "failed");
  } finally {
    restore();
  }
});

test("without a codec an encrypted message stays pending", async () => {
  const { client, restore } = await readyClient(() => ({}));
  try {
    await client.events.emit("event", {
      type: "Message", _id: ID("M5"), channel: GROUP, author: OTHER, e2ee: E2EE,
    });
    assert.equal(client.messages.get(ID("M5")).e2eeState, "pending");
    assert.equal(client.messages.get(ID("M5")).content, "");
  } finally {
    restore();
  }
});
