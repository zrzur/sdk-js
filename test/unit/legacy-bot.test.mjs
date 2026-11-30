// A bot written for 2.1.0, unchanged, must work the same on 2.2.0: the
// router, the 2.1.0 listeners (plain API objects), the managers, the short
// builders, syncCommands and the core Api / Gateway.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Intents,
  Permissions,
  SlashCommandBuilder,
  contextCommand,
} from "../../lib/bot/index.js";
import { Api, Gateway, Permission } from "../../lib/index.js";
import {
  BOT,
  GENERAL,
  MEMBER_ROLE,
  MOD_ROLE,
  SAMI,
  SERVER,
  id,
  member,
  startBot,
  tick,
  user,
} from "./helpers/fake-zrzur.mjs";

const interaction = (extra) => ({
  _id: id(400),
  version: 1,
  application_id: BOT,
  token: "TOKEN",
  user: user(SAMI),
  member: member(SAMI, { roles: [MEMBER_ROLE] }),
  server_id: SERVER,
  channel_id: GENERAL,
  user_permissions: Permissions.SendMessage,
  app_permissions: 0,
  respond_by: new Date(Date.now() + 3000).toISOString(),
  expires_at: new Date(Date.now() + 900000).toISOString(),
  ...extra,
});

test("a 2.1.0 bot: router, listeners and managers behave as before", async () => {
  const { client, fetch, push } = await startBot({
    options: { intents: [Intents.Default, Intents.MessageContent] },
    routes: {
      [`POST /channels/${GENERAL}/messages`]: (call) => ({ _id: id(401), channel: GENERAL, author: BOT, content: call.body.content }),
      [`PUT /applications/${BOT}/commands`]: (call) => call.body.map((c, n) => ({ _id: id(450 + n), ...c })),
      [`GET /servers/${SERVER}/members/${SAMI}`]: member(SAMI, { roles: [MEMBER_ROLE] }),
      [`PATCH /servers/${SERVER}/members/${SAMI}`]: (call) => member(SAMI, { roles: call.body.roles }),
    },
  });

  // the gateway got the 2.1.0 intents (and interactions, which always arrive)
  const auth = (await import("./helpers/fake-zrzur.mjs")).FakeSocket.last.sent[0];
  assert.equal(auth.intents & (Intents.Default | Intents.MessageContent), Intents.Default | Intents.MessageContent);

  const seen = [];
  client.command("hello", async (i) => {
    // same values and JSON as 2.1.0 (the objects now have the structures' methods too)
    seen.push(["command", i.option("name"), i.user._id, Array.isArray(i.member.roles), JSON.parse(JSON.stringify(i.member))]);
    await i.reply({ content: "Hello!", ephemeral: true });
  });
  client.component("ticket:", async (i) => {
    seen.push(["component", i.customId]);
    await i.update({ content: "closed", components: [] });
  });
  client.autocomplete("city", "name", (i) => [{ name: i.focused.value, value: "x" }]);
  client.onMessage((message) => seen.push(["message", message]));
  client.onMemberJoin((event) => seen.push(["join", event.serverId, event.userId]));
  client.onReaction((event) => seen.push(["reaction", event.emoji]));
  client.on("Message", (packet) => seen.push(["packet", packet.type]));

  push({ type: "InteractionCreate", interaction: interaction({ type: "Command", command: { id: id(402), name: "hello", type: "ChatInput", version: "1", options: [{ name: "name", type: "String", value: "Sami" }] } }) });
  push({ type: "InteractionCreate", interaction: interaction({ _id: id(403), type: "Component", message_id: id(401), component: { custom_id: "ticket:close:1", component_type: "Button" } }) });
  push({ type: "InteractionCreate", interaction: interaction({ _id: id(404), type: "Autocomplete", command: { id: id(402), name: "city", type: "ChatInput", version: "1", focused: "name", options: [{ name: "name", type: "String", value: "da" }] } }) });
  const wire = { _id: id(405), channel: GENERAL, author: SAMI, content: "hi" };
  push({ type: "Message", ...wire });
  push({ type: "Message", _id: id(406), channel: GENERAL, author: BOT, content: "own message, skipped" });
  push({ type: "ServerMemberJoin", id: SERVER, user: id(407), member: member(id(407)) });
  push({ type: "MessageReact", id: id(405), channel_id: GENERAL, user_id: SAMI, emoji_id: "👍" });
  await tick(20);

  assert.deepEqual(seen.find((s) => s[0] === "command"), ["command", "Sami", SAMI, true, member(SAMI, { roles: [MEMBER_ROLE] })]);
  assert.deepEqual(seen.find((s) => s[0] === "component"), ["component", "ticket:close:1"]);
  // onMessage still gives the plain API object, without the type
  const message = seen.find((s) => s[0] === "message")[1];
  assert.deepEqual(message, wire);
  assert.equal(Object.getPrototypeOf(message), Object.prototype);
  assert.equal(seen.filter((s) => s[0] === "message").length, 1, "the bot's own message is skipped");
  assert.equal(seen.filter((s) => s[0] === "packet").length, 2);
  assert.deepEqual(seen.find((s) => s[0] === "join"), ["join", SERVER, id(407)]);
  assert.deepEqual(seen.find((s) => s[0] === "reaction"), ["reaction", "👍"]);

  const callbacks = fetch.calls.filter((c) => c.path.endsWith("/callback")).map((c) => c.body);
  assert.deepEqual(callbacks[0], { type: "Message", data: { content: "Hello!", ephemeral: true } });
  assert.deepEqual(callbacks[1], { type: "UpdateMessage", data: { content: "closed", components: [] } });
  assert.deepEqual(callbacks[2], { type: "AutocompleteResult", choices: [{ name: "da", value: "x" }] });

  // managers take ids and return the API's objects, as before
  const sent = await client.messages.send(GENERAL, { content: "Report", embeds: [new EmbedBuilder().title("T")] });
  assert.equal(sent._id, id(401));
  assert.deepEqual(fetch.calls.at(-1).body, { content: "Report", embeds: [{ title: "T" }] });
  await client.messages.react(GENERAL, id(405), "👍");
  assert.equal(fetch.calls.at(-1).method, "PUT");
  await client.members.addRole(SERVER, SAMI, MOD_ROLE);
  assert.deepEqual(fetch.calls.at(-1).body, { roles: [MEMBER_ROLE, MOD_ROLE] });

  // client.send keeps its collector helpers and plain JSON
  const viaSend = await client.send(GENERAL, {
    content: "Pick",
    components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("a").setLabel("A").setStyle(ButtonStyle.Primary))],
  });
  assert.equal(viaSend.id, id(401));
  assert.equal(typeof viaSend.createMessageComponentCollector, "function");
  assert.ok(!Object.keys(viaSend).includes("createMessageComponentCollector"));

  // short builders and syncCommands
  const registered = await client.syncCommands([
    new SlashCommandBuilder("hello", "Say hello").string("name", "Who", { maxLength: 32 }).permissions(Permissions.SendMessage),
    contextCommand("User", "Report"),
  ]);
  assert.equal(registered.length, 2);
  const put = fetch.calls.findLast((c) => c.method === "PUT" && c.path.endsWith("/commands"));
  assert.deepEqual(put.body[0], {
    type: "ChatInput",
    name: "hello",
    description: "Say hello",
    options: [{ type: "String", name: "name", description: "Who", max_length: 32 }],
    default_member_permissions: Permissions.SendMessage,
  });
  assert.deepEqual(put.body[1], { type: "User", name: "Report" });

  // client.user keeps the API's fields and id
  assert.equal(client.user._id, BOT);
  assert.equal(client.user.id, BOT);
  assert.equal(JSON.parse(JSON.stringify(client.user)).id, BOT);
  client.destroy();
});

test("the core Api and Gateway are unchanged", async () => {
  const calls = [];
  const api = new Api({
    baseURL: "http://api.test",
    authentication: { bot: "T" },
    fetch: async (url, init) => {
      calls.push([init.method, String(url), init.headers["x-bot-token"]]);
      return Response.json({ _id: BOT, username: "bot" });
    },
  });
  const me = await api.get("/users/@me");
  assert.equal(me._id, BOT);
  assert.deepEqual(calls[0], ["GET", "http://api.test/users/@me", "T"]);
  assert.equal(typeof Gateway, "function");
  assert.equal(Permission.SendMessage, 2n ** 22n);
  assert.equal(Permissions.SendMessage, 2 ** 22);
});
