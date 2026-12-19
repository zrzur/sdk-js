// Behaviour found in review, kept from coming back.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  Events,
  REST,
  SlashCommandBuilder,
  isRequestData,
} from "../../lib/bot/index.js";
import {
  BOT,
  FORUM,
  GENERAL,
  MEMBER_ROLE,
  MOD_ROLE,
  SAMI,
  SERVER,
  THREAD,
  VOICE,
  id,
  member,
  readyPacket,
  startBot,
  tick,
  user,
} from "./helpers/fake-zrzur.mjs";

test("a role's cleared colour is gone from the structure", async () => {
  const { client, push } = await startBot();
  const role = client.guilds.cache.get(SERVER).roles.cache.get(MOD_ROLE);
  assert.equal(role.colour, "#E0195F");
  let updated;
  client.on(Events.GuildRoleUpdate, (old, now) => (updated = [old.colour, now.colour]));
  push({ type: "ServerRoleUpdate", id: SERVER, role_id: MOD_ROLE, data: {}, clear: ["Colour"] });
  await tick();
  assert.equal(role.colour, null);
  assert.deepEqual(updated, ["#E0195F", null]);
  client.destroy();
});

test("a role's name style comes with an update and goes with its clear", async () => {
  const { client, push } = await startBot();
  const role = client.guilds.cache.get(SERVER).roles.cache.get(MOD_ROLE);
  const style = { name_font: "kufi", name_colour: ["#ff7a45"], name_effect: "halo" };
  push({ type: "ServerRoleUpdate", id: SERVER, role_id: MOD_ROLE, data: { name_style: style }, clear: [] });
  await tick();
  assert.deepEqual(role.raw.name_style, style);
  push({ type: "ServerRoleUpdate", id: SERVER, role_id: MOD_ROLE, data: {}, clear: ["NameStyle"] });
  await tick();
  assert.equal(role.raw.name_style, undefined);
  assert.equal(role.colour, "#E0195F");
  client.destroy();
});

test("voice limit 0 removes the limit; new forum tags get an id", async () => {
  const { client, fetch } = await startBot({
    routes: {
      [`PATCH /channels/${VOICE}`]: (call) => ({ channel_type: "TextChannel", _id: VOICE, server: SERVER, name: "Voice", voice: call.body.voice }),
      [`PATCH /channels/${FORUM}`]: (call) => ({ channel_type: "TextChannel", _id: FORUM, server: SERVER, name: "help", forum: { tags: call.body.forum_tags } }),
    },
  });
  await client.channels.cache.get(VOICE).setUserLimit(0);
  assert.equal(fetch.calls.at(-1).body.voice.max_users, 0);
  await client.channels.cache.get(FORUM).setAvailableTags([{ name: "Question" }]);
  assert.match(fetch.calls.at(-1).body.forum_tags[0].id, /^[0-9A-Z]{26}$/);
  client.destroy();
});

test("once on two events with the same function, and once next to on", async () => {
  const { client } = await startBot();
  let calls = 0;
  const f = () => calls++;
  client.once("warn", f);
  client.once("debug", f);
  client.on("shardError", f);
  client.once("shardError", f);
  client.emit("warn");
  client.emit("warn");
  client.emit("debug");
  client.emit("debug");
  client.emit("shardError");
  client.emit("shardError");
  // warn once, debug once, shardError: on twice + once once
  assert.equal(calls, 5);
  assert.equal(client.listenerCount("shardError"), 1);
  client.destroy();
});

test("the REST timeout covers every request", async () => {
  const slow = (url, init) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(Response.json({})), 300);
      init.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(init.signal.reason);
      });
    });
  const rest = new REST({ api: "http://api.test", timeout: 20, fetch: slow }).setToken("T");
  await assert.rejects(() => rest.req("get", "/users/@me"), /TimeoutError|aborted|timeout/i);
  await assert.rejects(() => rest.get("/users/@me"), /TimeoutError|aborted|timeout/i);
});

test("a negative messageCacheSize keeps every message instead of hanging", async () => {
  const { client, push } = await startBot({ options: { messageCacheSize: -1 } });
  for (let n = 0; n < 5; n++) push({ type: "Message", _id: id(700 + n), channel: GENERAL, author: SAMI, content: "x" });
  await tick();
  assert.equal(client.channels.cache.get(GENERAL).messages.cache.size, 5);
  client.destroy();
});

test("channel permissions as the server computes them: bots and Masquerade, server mute", async () => {
  const ready = readyPacket();
  ready.servers[0].default_permissions |= 2 ** 28; // Masquerade for everyone
  ready.members[2] = member(SAMI, { roles: [MEMBER_ROLE], can_publish: false });
  const { client } = await startBot({ ready });
  const guild = client.guilds.cache.get(SERVER);
  const general = guild.channels.cache.get(GENERAL);
  assert.ok(!general.permissionsFor(guild.members.me).has("Masquerade"), "a bot never masquerades through the default");
  assert.ok(!guild.members.me.permissions.has("Masquerade"));
  const sami = guild.members.cache.get(SAMI);
  assert.ok(general.permissionsFor(sami).has("Masquerade"));
  assert.ok(!sami.permissionsIn(VOICE).has("Speak"), "a server mute takes Speak in channels");
  client.destroy();
});

test("a reaction collector disposes an emoji only when nobody reacts with it", async () => {
  const { client, push } = await startBot();
  push({ type: "Message", _id: id(710), channel: GENERAL, author: BOT, content: "vote" });
  await tick();
  const message = client.channels.cache.get(GENERAL).messages.cache.get(id(710));
  const collector = message.createReactionCollector({ dispose: true });
  const disposed = [];
  collector.on("dispose", (reaction) => disposed.push(reaction.emojiId));
  push({ type: "MessageReact", id: id(710), channel_id: GENERAL, user_id: SAMI, emoji_id: "👍" });
  push({ type: "MessageReact", id: id(710), channel_id: GENERAL, user_id: BOT, emoji_id: "👍" });
  push({ type: "MessageUnreact", id: id(710), channel_id: GENERAL, user_id: SAMI, emoji_id: "👍" });
  await tick();
  assert.deepEqual(disposed, []);
  push({ type: "MessageUnreact", id: id(710), channel_id: GENERAL, user_id: BOT, emoji_id: "👍" });
  await tick();
  assert.deepEqual(disposed, ["👍"]);
  collector.stop();
  client.destroy();
});

test("Zrzur bodies made only of reason or body text stay bodies", () => {
  assert.ok(!isRequestData({ reason: "spam" }, "post", "/plugins/X/report"));
  assert.ok(isRequestData({ reason: "spam" }, "put", "/servers/S/bans/U"));
  assert.ok(isRequestData({ reason: "spam" }, "delete", "/servers/S/members/U"));
  assert.ok(!isRequestData({ body: "hello" }, "post", "/support/tickets/T/messages"));
  assert.ok(isRequestData({ body: { content: "hi" } }, "post", "/channels/C/messages"));
});

test("the short form's nested sub-commands take an empty description, as in 2.1.0", () => {
  const json = new SlashCommandBuilder("config", "Settings").subcommand("show", "", (s) => s.string("key", "Key")).toJSON();
  assert.equal(json.options[0].description, "");
});

test("thread edits keep slowmode and other channel fields", async () => {
  const { client, fetch } = await startBot({
    routes: {
      [`PATCH /channels/${THREAD}`]: (call) => ({ channel_type: "TextChannel", _id: THREAD, server: SERVER, name: "A thread", parent: GENERAL, slowmode: call.body.slowmode, thread: { owner: SAMI, archived: false, locked: false, tags: [], message_count: 0 } }),
    },
  });
  await client.channels.cache.get(THREAD).setRateLimitPerUser(30);
  assert.deepEqual(fetch.calls.at(-1).body, { slowmode: 30 });
  assert.equal(client.channels.cache.get(THREAD).rateLimitPerUser, 30);
  client.destroy();
});

test("guild.members.fetch() reads every page", async () => {
  const pages = {
    undefined: { members: [member(id(801))], users: [user(id(801))], next: id(801) },
    [id(801)]: { members: [member(id(802))], users: [user(id(802))] },
  };
  const { client } = await startBot({
    routes: { [`GET /servers/${SERVER}/members`]: (call) => pages[call.query.after] },
  });
  const all = await client.guilds.cache.get(SERVER).members.fetch();
  assert.ok(all.has(id(801)) && all.has(id(802)));
  client.destroy();
});

test("application.commands.set takes a server id", async () => {
  const { client, fetch } = await startBot({
    routes: { [`PUT /applications/${BOT}/servers/${SERVER}/commands`]: [] },
  });
  await client.application.commands.set([{ name: "a", description: "b" }], SERVER);
  assert.equal(fetch.calls.at(-1).path, `/applications/${BOT}/servers/${SERVER}/commands`);
  client.destroy();
});

test("awaitModalSubmit on an interaction waits for that person's form only", async () => {
  const { client, push } = await startBot();
  const IID = id(900);
  const base = (extra) => ({
    _id: IID,
    version: 1,
    application_id: BOT,
    type: "Command",
    token: "T",
    user: user(SAMI),
    server_id: SERVER,
    channel_id: GENERAL,
    user_permissions: 0,
    app_permissions: 0,
    respond_by: new Date(Date.now() + 3000).toISOString(),
    expires_at: new Date(Date.now() + 900000).toISOString(),
    ...extra,
  });
  let submitted;
  client.once(Events.InteractionCreate, async (interaction) => {
    submitted = await interaction.awaitModalSubmit({ time: 500 });
  });
  push({ type: "InteractionCreate", interaction: base({ command: { id: id(901), name: "f", type: "ChatInput", version: "1" } }) });
  await tick();
  push({ type: "InteractionCreate", interaction: base({ _id: id(902), type: "ModalSubmit", user: user(id(3000)), modal: { custom_id: "f", fields: [] } }) });
  push({ type: "InteractionCreate", interaction: base({ _id: id(903), type: "ModalSubmit", modal: { custom_id: "f", fields: [] } }) });
  await tick(20);
  assert.equal(submitted.id, id(903));
  client.destroy();
});

test("poll counts follow the gateway, and a closed poll is an update", async () => {
  const { client, push } = await startBot();
  push({
    type: "Message",
    _id: id(950),
    channel: GENERAL,
    author: BOT,
    poll: { question: "Q", answers: [{ id: 1, text: "A", count: 0 }, { id: 2, text: "B", count: 0 }], expires_at: new Date().toISOString() },
  });
  await tick();
  const message = client.channels.cache.get(GENERAL).messages.cache.get(id(950));
  push({ type: "MessagePollVoteAdd", id: id(950), channel_id: GENERAL, answer_id: 1, answers: [{ id: 1, count: 1 }, { id: 2, count: 0 }], total: 1, version: 2 });
  await tick();
  assert.equal(message.poll.answers[0].count, 1);
  let ended;
  client.on("messageUpdate", (_old, now) => (ended = now.poll.ended));
  push({ type: "MessagePollEnd", id: id(950), channel_id: GENERAL, answers: [{ id: 1, count: 1 }, { id: 2, count: 3 }], total: 4, version: 3 });
  await tick();
  assert.equal(ended, true);
  assert.equal(message.poll.answers[1].count, 3);
  client.destroy();
});

test("clearing every reaction emits messageReactionRemoveAll", async () => {
  const { client, push } = await startBot();
  push({ type: "Message", _id: id(960), channel: GENERAL, author: BOT, content: "x", reactions: { "👍": [SAMI], "🎉": [BOT] } });
  await tick();
  let seen;
  client.on(Events.MessageReactionRemoveAll, (message, reactions) => (seen = [message.id, [...reactions.keys()].sort()]));
  push({ type: "MessageUpdate", id: id(960), channel: GENERAL, data: { reactions: {} } });
  await tick();
  assert.deepEqual(seen, [id(960), ["🎉", "👍"]]);
  client.destroy();
});

test("unsupported options are also emitted as warn", async () => {
  const { client } = await startBot();
  const { resetUnsupportedWarnings } = await import("../../lib/bot/index.js");
  const original = process.emitWarning;
  process.emitWarning = () => {};
  resetUnsupportedWarnings();
  const warnings = [];
  client.on(Events.Warn, (message) => warnings.push(message));
  new SlashCommandBuilder().setName("a").setDescription("b").setDMPermission(false);
  process.emitWarning = original;
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /setDMPermission/);
  client.destroy();
});

test("webhook messages, audit-log reasons on emoji and webhook removal", async () => {
  const HOOK = id(970);
  const { client, fetch } = await startBot({
    routes: {
      [`POST /channels/${GENERAL}/webhooks`]: { id: HOOK, name: "Hook", creator_id: BOT, channel_id: GENERAL, permissions: 0, token: "zrzur_wh_x" },
      [`POST /webhooks/${HOOK}/zrzur_wh_x`]: { _id: id(971), channel: GENERAL, author: HOOK, content: "via hook", webhook: { name: "Hook" } },
    },
  });
  const webhook = await client.channels.cache.get(GENERAL).createWebhook({ name: "Hook", reason: "logs" });
  assert.equal(fetch.calls.at(-1).headers["x-audit-log-reason"], "logs");
  const sent = await webhook.send({ content: "via hook", username: "Logger" });
  assert.equal(sent.content, "via hook");
  assert.equal(sent.webhookId, HOOK);
  assert.equal(typeof sent.edit, "function");
  await webhook.delete("cleanup");
  assert.equal(fetch.calls.at(-1).headers["x-audit-log-reason"], "cleanup");
  await client.emojis.cache.first().delete("old");
  assert.equal(fetch.calls.at(-1).method, "DELETE");
  assert.equal(fetch.calls.at(-1).headers["x-audit-log-reason"], "old");
  client.destroy();
});

test("the person behind an interaction is cached: member.displayName and member.user work", async () => {
  // found live: "Hello !" for a member the bot had never seen
  const { client, push } = await startBot();
  const STRANGER = id(980);
  let seen;
  client.once(Events.InteractionCreate, (i) => {
    seen = [i.member.displayName, i.member.user.username, client.users.cache.has(STRANGER), i.guild.members.cache.has(STRANGER)];
  });
  push({
    type: "InteractionCreate",
    interaction: {
      _id: id(981), version: 1, application_id: BOT, type: "Command", token: "T",
      user: user(STRANGER, { username: "stranger", display_name: "Stranger" }),
      member: member(STRANGER),
      server_id: SERVER, channel_id: GENERAL, user_permissions: 0, app_permissions: 0,
      respond_by: new Date(Date.now() + 3000).toISOString(), expires_at: new Date(Date.now() + 900000).toISOString(),
      command: { id: id(982), name: "x", type: "ChatInput", version: "1" },
    },
  });
  await tick();
  assert.deepEqual(seen, ["Stranger", "stranger", true, true]);
  client.destroy();
});
