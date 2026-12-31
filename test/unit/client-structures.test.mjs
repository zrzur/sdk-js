// Structures, caches and events, against a fake Zrzur
// whose API is checked against the OpenAPI document.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  AttachmentBuilder,
  CategoryChannel,
  ChannelType,
  Collection,
  DMChannel,
  EmbedBuilder,
  Events,
  ForumChannel,
  GatewayIntentBits,
  Guild,
  GuildMember,
  Message,
  MessageFlags,
  PermissionFlagsBits,
  Role,
  TextChannel,
  ThreadChannel,
  User,
  VoiceChannel,
  resetUnsupportedWarnings,
} from "../../lib/bot/index.js";
import {
  BOT,
  CATEGORY,
  CDN,
  DM,
  FORUM,
  GENERAL,
  MEMBER_ROLE,
  MOD_ROLE,
  OWNER,
  SAMI,
  SERVER,
  THREAD,
  VOICE,
  id,
  member,
  startBot,
  tick,
  user,
} from "./helpers/fake-zrzur.mjs";

const sentMessage = (extra = {}) => ({ _id: id(500), channel: GENERAL, author: BOT, content: "hi", ...extra });

test("Ready fills the caches", async () => {
  const seen = [];
  const { Client } = await import("../../lib/bot/index.js");
  // listeners added before login
  const { client } = await startBot({
    options: { intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] },
  });
  assert.ok(client instanceof Client);
  assert.ok(client.isReady());
  assert.ok(client.readyAt instanceof Date);
  assert.ok(client.uptime >= 0);
  assert.equal(client.guilds.cache.size, 1);
  const guild = client.guilds.cache.get(SERVER);
  assert.ok(guild instanceof Guild);
  assert.equal(guild.name, "Zrzur HQ");
  assert.equal(guild.ownerId, OWNER);
  assert.equal(guild.memberCount, 3);
  assert.equal(guild.members.cache.size, 3);
  assert.ok(client.channels.cache.get(GENERAL) instanceof TextChannel);
  assert.ok(client.channels.cache.get(VOICE) instanceof VoiceChannel);
  assert.ok(client.channels.cache.get(FORUM) instanceof ForumChannel);
  assert.ok(client.channels.cache.get(THREAD) instanceof ThreadChannel);
  assert.ok(client.channels.cache.get(DM) instanceof DMChannel);
  assert.equal(client.users.cache.get(SAMI).displayName, "Sami");
  assert.equal(client.emojis.cache.size, 1);
  assert.equal(client.user.id, BOT);
  assert.equal(client.user._id, BOT, "client.user keeps the API's fields");
  assert.equal(client.application.id, BOT);
  assert.equal(seen.length, 0);
  client.destroy();
});

test("clientReady fires once, with the client", async () => {
  let ready = 0;
  let readyAlias = 0;
  const { Client } = await import("../../lib/bot/index.js");
  const { fakeApi, FakeSocket, readyPacket, API } = await import("./helpers/fake-zrzur.mjs");
  const client = new Client({ token: "t", apiUrl: API, wsUrl: "ws://x", fetch: fakeApi({ "GET /users/@me": user(BOT) }), WebSocket: FakeSocket });
  client.once(Events.ClientReady, (c) => {
    assert.equal(c, client);
    ready++;
  });
  client.on("ready", () => readyAlias++);
  const loggedIn = client.login();
  await tick(0);
  FakeSocket.last.push({ type: "Authenticated" });
  FakeSocket.last.push(readyPacket());
  await loggedIn;
  await tick();
  assert.equal(ready, 1);
  assert.equal(readyAlias, 1);
  client.destroy();
});

test("guild channels, categories and parents", async () => {
  const { client } = await startBot();
  const guild = client.guilds.cache.get(SERVER);
  const general = guild.channels.cache.get(GENERAL);
  assert.equal(general.type, ChannelType.GuildText);
  assert.equal(general.name, "general");
  assert.equal(general.topic, "Hello");
  assert.equal(general.guild, guild);
  assert.equal(general.guildId, SERVER);
  assert.equal(general.parentId, CATEGORY);
  assert.ok(general.parent instanceof CategoryChannel);
  assert.equal(general.parent.name, "Main");
  assert.equal(general.parent.type, ChannelType.GuildCategory);
  assert.deepEqual([...general.parent.children.keys()], [GENERAL, VOICE]);
  assert.equal(general.position, 0);
  assert.equal(String(general), `<#${GENERAL}>`);
  assert.ok(general.isTextBased() && !general.isVoiceBased() && !general.isDMBased());
  const voice = guild.channels.cache.get(VOICE);
  assert.equal(voice.type, ChannelType.GuildVoice);
  assert.equal(voice.userLimit, 10);
  assert.deepEqual([...voice.members.keys()], [SAMI]);
  const thread = client.channels.cache.get(THREAD);
  assert.equal(thread.type, ChannelType.PublicThread);
  assert.equal(thread.parentId, GENERAL);
  assert.equal(thread.parent, general);
  assert.equal(thread.ownerId, SAMI);
  assert.ok(thread.isThread());
  assert.deepEqual([...general.threads.cache.keys()], [THREAD]);
  const forum = client.channels.cache.get(FORUM);
  assert.deepEqual(forum.availableTags, [{ id: "t1", name: "Bug", emoji: { id: null, name: "🐛" }, moderated: false }]);
  assert.equal(guild.systemChannel, general);
  // managers and caches stay out of the JSON
  void guild.members;
  void general.permissionOverwrites;
  void general.messages;
  assert.deepEqual(JSON.parse(JSON.stringify(guild)), guild.raw);
  assert.deepEqual(JSON.parse(JSON.stringify(general)), general.raw);
  assert.deepEqual(Object.keys(guild), []);
  client.destroy();
});

test("roles: positions from Zrzur ranks, @everyone from the default permissions", async () => {
  const { client } = await startBot();
  const guild = client.guilds.cache.get(SERVER);
  const mods = guild.roles.cache.get(MOD_ROLE);
  const members = guild.roles.cache.get(MEMBER_ROLE);
  const everyone = guild.roles.everyone;
  assert.ok(mods instanceof Role);
  assert.equal(everyone.id, SERVER);
  assert.equal(everyone.name, "@everyone");
  assert.equal(everyone.position, 0);
  assert.ok(mods.position > members.position, "a smaller Zrzur rank is a higher role");
  assert.ok(mods.comparePositionTo(members) > 0);
  assert.equal(mods.rawPosition, 1);
  assert.equal(mods.color, 0xe0195f);
  assert.equal(mods.hexColor, "#e0195f");
  assert.ok(mods.hoist);
  assert.ok(mods.permissions.has(PermissionFlagsBits.BanMembers));
  assert.ok(everyone.permissions.has(PermissionFlagsBits.SendMessages));
  assert.equal(String(mods), `<%${MOD_ROLE}>`);
  assert.equal(String(everyone), "@everyone");
  assert.equal(guild.roles.highest, mods);
  assert.deepEqual([...mods.members.keys()], [BOT]);
  client.destroy();
});

test("members: roles (an id array that is also a manager), permissions and rank checks", async () => {
  const { client } = await startBot();
  const guild = client.guilds.cache.get(SERVER);
  const sami = guild.members.cache.get(SAMI);
  assert.ok(sami instanceof GuildMember);
  assert.equal(sami.displayName, "Sami N");
  assert.equal(sami.user.username, client.users.cache.get(SAMI).username);
  assert.ok(Array.isArray(sami.roles), "2.1.0 code reads roles as an array");
  assert.deepEqual([...sami.roles], [MEMBER_ROLE]);
  assert.ok(sami.roles.includes(MEMBER_ROLE));
  assert.ok(sami.roles.cache.has(MEMBER_ROLE));
  assert.ok(sami.roles.cache.has(SERVER), "the cache includes @everyone");
  assert.equal(sami.roles.highest.id, MEMBER_ROLE);
  assert.equal(JSON.stringify(sami.roles), JSON.stringify([MEMBER_ROLE]));
  assert.ok(sami.permissions.has(PermissionFlagsBits.SendMessages));
  assert.ok(!sami.permissions.has(PermissionFlagsBits.BanMembers));
  // channel override: Members may not react in #general
  assert.ok(!sami.permissionsIn(GENERAL).has(PermissionFlagsBits.AddReactions));
  assert.ok(guild.channels.cache.get(VOICE).permissionsFor(sami).has("AddReactions"));
  const me = guild.members.me;
  assert.equal(me.id, BOT);
  assert.ok(me.permissions.has("BanMembers"));
  assert.ok(sami.manageable && sami.bannable && sami.kickable && sami.moderatable);
  const owner = guild.members.cache.get(OWNER);
  assert.ok(owner.permissions.has("Administrator"), "the owner holds everything");
  assert.ok(!owner.manageable, "nobody outranks the owner");
  assert.equal(sami.voice.channelId, VOICE);
  assert.equal(sami.voice.channel, guild.channels.cache.get(VOICE));
  client.destroy();
});

test("member moderation goes to Zrzur's routes with the audit-log reason", async () => {
  const until = Date.now() + 60_000;
  const { client, fetch } = await startBot({
    routes: {
      [`PATCH /servers/${SERVER}/members/${SAMI}`]: (call) => member(SAMI, { roles: call.body.roles ?? [MEMBER_ROLE], timeout: call.body.timeout, nickname: call.body.nickname }),
    },
  });
  const guild = client.guilds.cache.get(SERVER);
  const sami = guild.members.cache.get(SAMI);
  await sami.roles.add(MOD_ROLE, "promoted");
  let call = fetch.calls.at(-1);
  assert.equal(call.method, "PATCH");
  assert.deepEqual(call.body, { roles: [MEMBER_ROLE, MOD_ROLE] });
  assert.equal(call.headers["x-audit-log-reason"], "promoted");
  await sami.timeout(60_000, "calm down");
  call = fetch.calls.at(-1);
  assert.ok(Math.abs(Date.parse(call.body.timeout) - until) < 2000);
  await sami.timeout(null);
  assert.deepEqual(fetch.calls.at(-1).body, { remove: ["Timeout"] });
  await sami.setNickname("S");
  assert.deepEqual(fetch.calls.at(-1).body, { nickname: "S" });
  await sami.voice.setMute(true);
  assert.deepEqual(fetch.calls.at(-1).body, { can_publish: false });
  await sami.kick("bye");
  call = fetch.calls.at(-1);
  assert.equal(call.method, "DELETE");
  assert.equal(call.path, `/servers/${SERVER}/members/${SAMI}`);
  assert.equal(call.headers["x-audit-log-reason"], "bye");
  await guild.members.ban(SAMI, { reason: "spam", deleteMessageSeconds: 3600 });
  call = fetch.calls.at(-1);
  assert.equal(call.method, "PUT");
  assert.deepEqual(call.body, { reason: "spam", delete_message_seconds: 3600 });
  await guild.bans.remove(SAMI);
  assert.equal(fetch.calls.at(-1).method, "DELETE");
  assert.throws(() => sami.voice.disconnect(), /move them/);
  client.destroy();
});

test("channel.send takes message options and returns a Message", async () => {
  const { client, fetch } = await startBot({
    routes: { [`POST /channels/${GENERAL}/messages`]: (call) => sentMessage({ content: call.body.content, embeds: call.body.embeds }) },
  });
  const channel = client.channels.cache.get(GENERAL);
  const message = await channel.send({
    content: "Hello",
    embeds: [new EmbedBuilder().setTitle("Hi").setColor(0x00ff00)],
    flags: MessageFlags.SuppressNotifications,
  });
  assert.ok(message instanceof Message);
  assert.equal(message.content, "Hello");
  assert.equal(message.author.id, BOT);
  assert.equal(message.channel, channel);
  assert.equal(message.guild.id, SERVER);
  assert.deepEqual(fetch.calls.at(-1).body, {
    content: "Hello",
    embeds: [{ title: "Hi", colour: "#00FF00" }],
    flags: 2,
  });
  assert.equal(channel.messages.cache.get(message.id), message);
  await channel.send("plain");
  assert.deepEqual(fetch.calls.at(-1).body, { content: "plain" });
  client.destroy();
});

test("files: uploaded first, attachment:// in embeds and blocks points at them", async () => {
  const { client, fetch } = await startBot({
    routes: { [`POST /channels/${GENERAL}/messages`]: () => sentMessage() },
  });
  const channel = client.channels.cache.get(GENERAL);
  await channel.send({
    files: [
      new AttachmentBuilder(new Uint8Array([1, 2, 3]), { name: "chart.png" }),
      { attachment: new Uint8Array([4]), name: "notes.txt" },
    ],
    embeds: [new EmbedBuilder().setImage("attachment://chart.png")],
  });
  const uploads = fetch.calls.filter((c) => c.path === "/attachments");
  assert.equal(uploads.length, 2);
  const send = fetch.calls.at(-1);
  // chart.png is only in the embed: it is the embed's media, not an attachment
  assert.equal(send.body.attachments.length, 1);
  assert.match(send.body.embeds[0].media, /^FILE/);
  assert.notEqual(send.body.embeds[0].media, send.body.attachments[0]);
  await assert.rejects(() => channel.send({ embeds: [new EmbedBuilder().setImage("attachment://missing.png")] }), /names no file/);
  client.destroy();
});

test("message.reply, edit, react, pin, delete and fetchReference", async () => {
  const original = sentMessage({ _id: id(600), author: SAMI, content: "question" });
  const { client, fetch, push } = await startBot({
    routes: {
      [`POST /channels/${GENERAL}/messages`]: (call) => sentMessage({ _id: id(601), content: call.body.content, replies: [id(600)] }),
      [`PATCH /channels/${GENERAL}/messages/${id(601)}`]: (call) => sentMessage({ _id: id(601), content: call.body.content }),
      [`GET /channels/${GENERAL}/messages/${id(600)}`]: original,
    },
  });
  let received;
  client.on(Events.MessageCreate, (m) => (received = m));
  push({ type: "Message", ...original });
  await tick();
  assert.ok(received instanceof Message);
  assert.equal(received.author.id, SAMI);
  assert.equal(received.member.id, SAMI);
  const reply = await received.reply({ content: "answer", allowedMentions: { repliedUser: false } });
  assert.deepEqual(fetch.calls.at(-1).body, { content: "answer", replies: [{ id: id(600), mention: false, fail_if_not_exists: true }] });
  await reply.edit("better answer");
  assert.equal(fetch.calls.at(-1).method, "PATCH");
  assert.deepEqual(fetch.calls.at(-1).body, { content: "better answer" });
  await received.react("👍");
  assert.equal(fetch.calls.at(-1).method, "PUT");
  assert.equal(fetch.calls.at(-1).path, `/channels/${GENERAL}/messages/${id(600)}/reactions/${encodeURIComponent("👍")}`);
  await received.react(`:${id(40)}:`);
  assert.equal(fetch.calls.at(-1).path, `/channels/${GENERAL}/messages/${id(600)}/reactions/${id(40)}`);
  await received.pin();
  assert.equal(fetch.calls.at(-1).path, `/channels/${GENERAL}/messages/${id(600)}/pin`);
  assert.ok(received.pinned);
  const ref = await reply.fetchReference();
  assert.equal(ref.id, id(600));
  await reply.delete();
  assert.equal(fetch.calls.at(-1).method, "DELETE");
  client.destroy();
});

test("messageCreate gives mentions, attachments and embeds as structures", async () => {
  const { client, push } = await startBot();
  let message;
  client.on("messageCreate", (m) => (message = m));
  push({
    type: "Message",
    _id: id(700),
    channel: GENERAL,
    author: SAMI,
    content: `hi <@${BOT}> in <#${VOICE}> <%${MOD_ROLE}>`,
    mentions: [BOT],
    role_mentions: [MOD_ROLE],
    attachments: [{ _id: "F1", tag: "attachments", filename: "a b.png", metadata: { type: "Image", width: 10, height: 20 }, content_type: "image/png", size: 42 }],
    embeds: [{ type: "Text", title: "T", colour: "#112233", fields: [{ name: "n", value: "v" }] }],
  });
  await tick();
  assert.ok(message.mentions.users.has(BOT));
  assert.ok(message.mentions.has(client.user));
  assert.ok(message.mentions.roles.has(MOD_ROLE));
  assert.ok(message.mentions.channels.has(VOICE));
  assert.equal(message.cleanContent, "hi @user01 in #Voice @Mods");
  const file = message.attachments.first();
  assert.equal(file.name, "a b.png");
  assert.equal(file.url, `${CDN}/attachments/F1/a%20b.png`);
  assert.equal(file.width, 10);
  assert.equal(message.embeds[0].title, "T");
  assert.equal(message.embeds[0].color, 0x112233);
  assert.ok(message.createdAt instanceof Date);
  client.destroy();
});

test("messageUpdate and messageDelete give the old message", async () => {
  const { client, push } = await startBot();
  const events = [];
  client.on("messageUpdate", (old, now) => events.push(["update", old.content, now.content]));
  client.on("messageDelete", (m) => events.push(["delete", m.content, m.partial]));
  client.on("messageDeleteBulk", (ms) => events.push(["bulk", ms.size]));
  push({ type: "Message", _id: id(800), channel: GENERAL, author: SAMI, content: "v1" });
  push({ type: "MessageUpdate", id: id(800), channel: GENERAL, data: { content: "v2" } });
  push({ type: "MessageDelete", id: id(800), channel: GENERAL });
  push({ type: "MessageDelete", id: id(801), channel: GENERAL });
  push({ type: "BulkMessageDelete", channel: GENERAL, ids: [id(802), id(803)] });
  await tick();
  assert.deepEqual(events, [
    ["update", "v1", "v2"],
    ["delete", "v2", false],
    ["delete", "", true],
    ["bulk", 2],
  ]);
  client.destroy();
});

test("reactions: events, counts and collectors", async () => {
  const { client, push } = await startBot();
  push({ type: "Message", _id: id(900), channel: GENERAL, author: BOT, content: "vote" });
  await tick();
  const message = client.channels.cache.get(GENERAL).messages.cache.get(id(900));
  const added = [];
  client.on(Events.MessageReactionAdd, (reaction, u) => added.push([reaction.emoji.name, u.id, reaction.count]));
  const collector = message.createReactionCollector({ filter: (r, u) => u.id !== BOT, max: 2 });
  let ended;
  collector.on("end", (collected, reason) => (ended = [collected.size, reason]));
  push({ type: "MessageReact", id: id(900), channel_id: GENERAL, user_id: SAMI, emoji_id: "👍" });
  push({ type: "MessageReact", id: id(900), channel_id: GENERAL, user_id: BOT, emoji_id: "👎" });
  push({ type: "MessageReact", id: id(900), channel_id: GENERAL, user_id: OWNER, emoji_id: "👎" });
  await tick();
  assert.deepEqual(added, [["👍", SAMI, 1], ["👎", BOT, 1], ["👎", OWNER, 2]]);
  assert.deepEqual(ended, [2, "limit"]);
  const reaction = message.reactions.cache.get("👎");
  assert.equal(reaction.count, 2);
  assert.ok(reaction.me);
  assert.deepEqual([...reaction.users.cache.keys()], [BOT, OWNER]);
  client.destroy();
});

test("message collectors and awaitMessages", async () => {
  const { client, push } = await startBot();
  const channel = client.channels.cache.get(GENERAL);
  const wait = channel.awaitMessages({ filter: (m) => m.author.id === SAMI, max: 1, time: 1000, errors: ["time"] });
  push({ type: "Message", _id: id(950), channel: GENERAL, author: OWNER, content: "not me" });
  push({ type: "Message", _id: id(951), channel: GENERAL, author: SAMI, content: "yes" });
  const collected = await wait;
  assert.ok(collected instanceof Collection);
  assert.equal(collected.first().content, "yes");
  await assert.rejects(channel.awaitMessages({ max: 1, time: 10, errors: ["time"] }), (c) => c instanceof Collection && c.size === 0);
  client.destroy();
});

test("members join and leave; a ban also emits guildBanAdd", async () => {
  const NEW = id(77);
  const { client, push } = await startBot({ routes: { [`GET /users/${NEW}`]: user(NEW, { username: "newbie" }) } });
  const events = [];
  client.on("guildMemberAdd", (m) => events.push(["add", m.user.username, m.guild.id]));
  client.on("guildMemberRemove", (m) => events.push(["remove", m.id]));
  client.on("guildBanAdd", (ban) => events.push(["ban", ban.user.id, ban.guild.id]));
  client.on("guildMemberUpdate", (old, now) => events.push(["update", old.nickname, now.nickname]));
  push({ type: "ServerMemberJoin", id: SERVER, user: NEW, member: member(NEW) });
  await tick(20);
  push({ type: "ServerMemberUpdate", id: { server: SERVER, user: NEW }, data: { nickname: "N" } });
  push({ type: "ServerMemberLeave", id: SERVER, user: NEW, reason: "Ban" });
  await tick();
  assert.deepEqual(events, [
    ["add", "newbie", SERVER],
    ["update", null, "N"],
    ["remove", NEW],
    ["ban", NEW, SERVER],
  ]);
  assert.ok(!client.guilds.cache.get(SERVER).members.cache.has(NEW));
  client.destroy();
});

test("the bot leaving a server removes its caches and emits guildDelete once", async () => {
  const { client, push } = await startBot();
  const events = [];
  client.on("guildMemberRemove", (m) => events.push(["remove", m.id]));
  client.on("guildDelete", (guild) => events.push(["delete", guild.id]));
  push({ type: "ServerMemberLeave", id: SERVER, user: BOT, reason: "Leave" });
  await tick();
  assert.deepEqual(events, [
    ["remove", BOT],
    ["delete", SERVER],
  ]);
  assert.equal(client.guilds.cache.has(SERVER), false);
  assert.equal([...client.channels.cache.values()].some((channel) => channel.guildId === SERVER), false);
  assert.equal([...client.emojis.cache.values()].some((emoji) => emoji.guildId === SERVER), false);
  push({ type: "ServerDelete", id: SERVER });
  await tick();
  assert.equal(events.filter(([name]) => name === "delete").length, 1);
  client.destroy();
});

test("roles, channels, threads and servers: create, update, delete events", async () => {
  const NEW_ROLE = id(25);
  const NEW_CHANNEL = id(26);
  const NEW_THREAD = id(27);
  const { client, push } = await startBot();
  const events = [];
  for (const name of ["roleCreate", "roleUpdate", "roleDelete", "channelCreate", "channelUpdate", "channelDelete", "threadCreate", "guildUpdate"])
    client.on(name, (...args) => events.push([name, ...args.map((a) => a?.name ?? a)]));
  push({ type: "ServerRoleUpdate", id: SERVER, role_id: NEW_ROLE, data: { name: "VIP", permissions: { a: 0, d: 0 }, rank: 3 } });
  push({ type: "ServerRoleUpdate", id: SERVER, role_id: NEW_ROLE, data: { name: "VIP+" } });
  push({ type: "ServerRoleDelete", id: SERVER, role_id: NEW_ROLE });
  push({ type: "ChannelCreate", channel_type: "TextChannel", _id: NEW_CHANNEL, server: SERVER, name: "new" });
  push({ type: "ChannelUpdate", id: NEW_CHANNEL, data: { name: "renamed" } });
  push({ type: "ChannelCreate", channel_type: "TextChannel", _id: NEW_THREAD, server: SERVER, name: "t", parent: NEW_CHANNEL, thread: { owner: SAMI, archived: false, locked: false, tags: [], message_count: 0 } });
  push({ type: "ChannelDelete", id: NEW_CHANNEL });
  push({ type: "ServerUpdate", id: SERVER, data: { name: "HQ" } });
  await tick();
  assert.deepEqual(events, [
    ["roleCreate", "VIP"],
    ["roleUpdate", "VIP", "VIP+"],
    ["roleDelete", "VIP+"],
    ["channelCreate", "new"],
    ["channelUpdate", "new", "renamed"],
    ["threadCreate", "t", true],
    ["channelDelete", "renamed"],
    ["guildUpdate", "Zrzur HQ", "HQ"],
  ]);
  client.destroy();
});

test("typing, presence, user and voice events", async () => {
  const { client, push } = await startBot();
  const events = [];
  client.on("typingStart", (t) => events.push(["typing", t.user.id, t.channel.id, t.member?.id]));
  client.on("presenceUpdate", (old, now) => events.push(["presence", old.status, now.status]));
  client.on("userUpdate", (old, now) => events.push(["user", old.username, now.username]));
  client.on("voiceStateUpdate", (old, now) => events.push(["voice", old.channelId, now.channelId]));
  push({ type: "ChannelStartTyping", id: GENERAL, user: SAMI });
  push({ type: "UserUpdate", id: SAMI, data: { status: { presence: "Busy" } } });
  push({ type: "UserUpdate", id: SAMI, data: { username: "sam" } });
  push({ type: "VoiceChannelLeave", id: VOICE, user: SAMI });
  await tick();
  assert.deepEqual(events, [
    ["typing", SAMI, GENERAL, SAMI],
    ["presence", "online", "dnd"],
    ["user", "user03", "sam"],
    ["voice", VOICE, null],
  ]);
  client.destroy();
});

test("listening to an event Zrzur never sends warns once", async () => {
  const { client } = await startBot();
  const warnings = [];
  const original = process.emitWarning;
  process.emitWarning = (message) => warnings.push(message);
  resetUnsupportedWarnings();
  client.on("inviteCreate", () => {});
  client.on("inviteCreate", () => {});
  process.emitWarning = original;
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /invite/);
  client.destroy();
});

test("errors from listeners go to an error listener when there is no onError", async () => {
  const { client, push } = await startBot();
  const errors = [];
  client.on("error", (e) => errors.push(e.message));
  client.on("messageCreate", () => {
    throw new Error("boom");
  });
  client.on("messageCreate", async () => {
    throw new Error("async boom");
  });
  push({ type: "Message", _id: id(990), channel: GENERAL, author: SAMI, content: "x" });
  await tick();
  assert.deepEqual(errors.sort(), ["async boom", "boom"]);
  client.destroy();
});

test("client.channels.fetch and client.users.fetch keep the 2.1.0 fields and add the structure", async () => {
  const { client, fetch } = await startBot({
    routes: {
      [`GET /channels/${GENERAL}`]: { channel_type: "TextChannel", _id: GENERAL, server: SERVER, name: "general" },
      [`GET /users/${SAMI}`]: user(SAMI),
      [`POST /channels/${GENERAL}/messages`]: () => sentMessage(),
      [`GET /users/${SAMI}/dm`]: { channel_type: "DirectMessage", _id: DM, active: true, recipients: [BOT, SAMI] },
      [`POST /channels/${DM}/messages`]: () => sentMessage({ channel: DM }),
    },
  });
  const channel = await client.channels.fetch(GENERAL);
  assert.equal(channel._id, GENERAL);
  assert.equal(channel.channel_type, "TextChannel");
  assert.deepEqual(JSON.parse(JSON.stringify(channel)), { channel_type: "TextChannel", _id: GENERAL, server: SERVER, name: "general" });
  assert.ok(channel instanceof TextChannel);
  await channel.send("hi");
  assert.equal(fetch.calls.at(-1).path, `/channels/${GENERAL}/messages`);
  const u = await client.users.fetch(SAMI);
  assert.equal(u._id, SAMI);
  assert.ok(u instanceof User);
  assert.equal(u.tag, "user03#0001");
  await u.send("hello");
  assert.equal(fetch.calls.at(-1).path, `/channels/${DM}/messages`);
  client.destroy();
});

test("permission overwrites become Zrzur's allow / deny overrides", async () => {
  const { client, fetch } = await startBot();
  const channel = client.channels.cache.get(GENERAL);
  const overwrites = channel.permissionOverwrites.cache;
  assert.ok(overwrites.get(MEMBER_ROLE).deny.has("AddReactions"));
  await channel.permissionOverwrites.edit(MEMBER_ROLE, { SendMessages: false, ViewChannel: true, AddReactions: null });
  let call = fetch.calls.at(-1);
  assert.equal(call.method, "PUT");
  assert.equal(call.path, `/channels/${GENERAL}/permissions/${MEMBER_ROLE}`);
  assert.deepEqual(call.body, { permissions: { allow: Number(PermissionFlagsBits.ViewChannel), deny: Number(PermissionFlagsBits.SendMessages) } });
  await channel.permissionOverwrites.edit(channel.guild.roles.everyone, { SendMessages: false });
  assert.equal(fetch.calls.at(-1).path, `/channels/${GENERAL}/permissions/default`);
  await channel.permissionOverwrites.create(SAMI, { ViewChannel: true }, { type: 1 });
  call = fetch.calls.at(-1);
  assert.equal(call.path, `/channels/${GENERAL}/permissions/members/${SAMI}`);
  client.destroy();
});

test("guild.channels.create, roles.create, role edits and categories", async () => {
  const ROLE = id(60);
  const { client, fetch } = await startBot({
    routes: {
      [`POST /servers/${SERVER}/channels`]: (call) => ({ channel_type: "TextChannel", _id: id(61), server: SERVER, name: call.body.name }),
      [`POST /servers/${SERVER}/roles`]: (call) => ({ id: ROLE, role: { name: call.body.name, permissions: { a: 0, d: 0 }, rank: 9 } }),
      [`PATCH /servers/${SERVER}/roles/${ROLE}`]: (call) => ({ name: "VIP", permissions: { a: 0, d: 0 }, rank: 9, ...call.body }),
    },
  });
  const guild = client.guilds.cache.get(SERVER);
  const channel = await guild.channels.create({ name: "tickets", type: ChannelType.GuildText, topic: "Help", parent: CATEGORY });
  assert.equal(channel.name, "tickets");
  assert.deepEqual(fetch.calls.find((c) => c.path === `/servers/${SERVER}/channels`).body, { type: "Text", name: "tickets", description: "Help", category: CATEGORY });
  await assert.rejects(() => guild.channels.create({ name: "x", type: 13 }), /text \(0\), voice \(2\) and forum \(15\)/);
  const role = await guild.roles.create({ name: "VIP", color: 0xff0000, hoist: true, permissions: [PermissionFlagsBits.SendMessages] });
  assert.equal(role.id, ROLE);
  const patch = fetch.calls.find((c) => c.method === "PATCH" && c.path.endsWith(ROLE));
  assert.deepEqual(patch.body, { colour: "#FF0000", hoist: true });
  const perms = fetch.calls.find((c) => c.method === "PUT" && c.path === `/servers/${SERVER}/permissions/${ROLE}`);
  assert.deepEqual(perms.body, { permissions: { allow: Number(PermissionFlagsBits.SendMessages), deny: 0 } });
  await guild.roles.everyone.setPermissions(["ViewChannel"]);
  assert.deepEqual(fetch.calls.at(-1).body, { permissions: Number(PermissionFlagsBits.ViewChannel) });
  client.destroy();
});

test("presence: setPresence and setActivity set Zrzur's status", async () => {
  const { client, fetch, push } = await startBot({ routes: { "PATCH /users/@me": (call) => user(BOT, { status: call.body.status }) } });
  // a server that does not show bot activities: the name becomes the status text
  const setting = client.user.setPresence({ status: "dnd", activities: [{ name: "with Zrzur", type: 0 }] });
  await tick();
  push({ type: "ActivityRefused", source: "Bot", error: { type: "FeatureDisabled", feature: "rich_presence" } });
  await setting;
  assert.deepEqual(fetch.calls.at(-1).body, { status: { presence: "Busy", text: "with Zrzur" } });
  await client.user.setActivity({ name: "x", state: "Helping people", type: 4 });
  assert.deepEqual(fetch.calls.at(-1).body, { status: { text: "Helping people" } });
  await client.user.setStatus("idle");
  assert.deepEqual(fetch.calls.at(-1).body, { status: { presence: "Idle" } });
  assert.equal(client.user.presence.status, "idle");
  client.destroy();
});

test("threads: create in a channel and a forum, archive and lock", async () => {
  const { client, fetch } = await startBot({
    routes: {
      [`POST /channels/${GENERAL}/threads`]: (call) => ({ channel_type: "TextChannel", _id: id(70), server: SERVER, name: call.body.name, parent: GENERAL, thread: { owner: BOT, archived: false, locked: false, tags: [], message_count: 0 } }),
      [`POST /channels/${FORUM}/threads`]: (call) => ({ channel_type: "TextChannel", _id: id(71), server: SERVER, name: call.body.name, parent: FORUM, thread: { owner: BOT, archived: false, locked: false, tags: call.body.tags, message_count: 1 } }),
      [`PATCH /channels/${id(70)}/thread`]: (call) => ({ channel_type: "TextChannel", _id: id(70), server: SERVER, name: "t", parent: GENERAL, thread: { owner: BOT, archived: !!call.body.archived, locked: !!call.body.locked, tags: [], message_count: 0 } }),
    },
  });
  const general = client.channels.cache.get(GENERAL);
  const thread = await general.threads.create({ name: "Discussion" });
  assert.ok(thread instanceof ThreadChannel);
  await thread.setArchived(true);
  assert.deepEqual(fetch.calls.at(-1).body, { archived: true });
  assert.ok(thread.archived);
  const forum = client.channels.cache.get(FORUM);
  const post = await forum.threads.create({ name: "Bug report", message: { content: "It broke" }, appliedTags: ["t1"] });
  assert.deepEqual(post.appliedTags, ["t1"]);
  assert.deepEqual(fetch.calls.at(-1).body, { name: "Bug report", content: "It broke", tags: ["t1"] });
  client.destroy();
});
