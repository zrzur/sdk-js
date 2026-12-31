// The page of posts of a forum, in the client for apps (@zrzur/sdk/solid)
import assert from "node:assert/strict";
import test from "node:test";

import { Client } from "../../lib/solid/index.js";

const post = (id, thread = {}) => ({
  _id: id,
  channel_type: "TextChannel",
  server: "S",
  name: id,
  parent: "F",
  thread: { owner: "U", message_count: 1, ...thread },
});

test("a page of posts comes with its first messages", async () => {
  const client = new Client({
    baseURL: "http://localhost:1",
    autoReconnect: false,
  });
  const forum = client.channels.getOrCreate("F", {
    _id: "F",
    channel_type: "TextChannel",
    server: "S",
    name: "help",
    forum: { tags: [], require_tag: false },
  });
  const asked = [];
  client.api.raw = async (...args) => {
    asked.push(args);
    return {
      posts: [post("P1", { pinned: true }), post("P2")],
      first_messages: [
        { _id: "M1", channel: "P1", author: "U", content: "hello" },
      ],
      users: [
        {
          _id: "U",
          username: "adam",
          discriminator: "0001",
          relationship: "None",
          online: false,
        },
      ],
      members: [],
      next: "P2",
    };
  };
  const page = await forum.fetchPosts({ tags: ["a", "b"], query: " crash " });
  assert.deepEqual(asked[0].slice(0, 2), ["get", "/channels/F/posts"]);
  assert.equal(asked[0][2].tags, "a,b");
  assert.equal(asked[0][2].query, "crash");
  assert.equal(asked[0][2].archived, undefined);
  assert.deepEqual(
    page.posts.map((p) => [p.id, p.thread.pinned]),
    [
      ["P1", true],
      ["P2", false],
    ],
  );
  assert.equal(page.firstMessages[0].content, "hello");
  assert.equal(client.users.get("U").username, "adam");
  assert.equal(page.next, "P2");
});
