// Client foundation: Collection, bit fields, intents,
// permissions, REST + Routes, formatters and error codes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import {
  ApiError,
  Collection,
  ERROR_CODES,
  GatewayIntentBits,
  Intents,
  IntentsBitField,
  PermissionFlagsBits,
  Permissions,
  PermissionsBitField,
  REST,
  RESTEvents,
  RESTJSONErrorCodes,
  Routes,
  TimestampStyles,
  UNSUPPORTED_PERMISSIONS,
  bold,
  chatInputApplicationCommandMention,
  codeBlock,
  formatEmoji,
  isRequestData,
  roleMention,
  time,
  userMention,
} from "../../lib/bot/index.js";
import { Permission } from "../../lib/index.js";

// --- Collection ---------------------------------------------------------

test("Collection is a Map with the extra helpers", () => {
  const c = new Collection([
    ["a", 1],
    ["b", 2],
    ["c", 3],
  ]);
  assert.ok(c instanceof Map);
  assert.equal(c.first(), 1);
  assert.deepEqual(c.first(2), [1, 2]);
  assert.equal(c.last(), 3);
  assert.deepEqual(c.last(2), [2, 3]);
  assert.equal(c.firstKey(), "a");
  assert.equal(c.lastKey(), "c");
  assert.equal(c.at(-1), 3);
  assert.equal(c.keyAt(1), "b");
  assert.equal(c.find((v) => v > 1), 2);
  assert.equal(c.findKey((v) => v > 1), "b");
  assert.equal(c.findLast((v) => v < 3), 2);
  assert.deepEqual([...c.filter((v) => v !== 2).keys()], ["a", "c"]);
  assert.deepEqual(c.map((v, k) => k + v), ["a1", "b2", "c3"]);
  assert.deepEqual([...c.mapValues((v) => v * 2).values()], [2, 4, 6]);
  assert.equal(c.reduce((sum, v) => sum + v, 0), 6);
  assert.equal(c.reduce((sum, v) => sum + v), 6);
  assert.ok(c.some((v) => v === 3));
  assert.ok(c.every((v) => v > 0));
  const [odd, even] = c.partition((v) => v % 2);
  assert.deepEqual([...odd.values()], [1, 3]);
  assert.deepEqual([...even.values()], [2]);
  assert.ok(c.hasAll("a", "b"));
  assert.ok(c.hasAny("x", "c"));
  assert.ok(!c.hasAll("a", "x"));
  assert.equal(c.ensure("d", () => 4), 4);
  assert.equal(c.size, 4);
  assert.equal(c.sweep((v) => v === 4), 1);
  assert.deepEqual(c.toJSON(), [1, 2, 3]);
  assert.ok(c.clone().equals(c));
  assert.notEqual(c.clone(), c);
  assert.deepEqual([...c.sorted((a, b) => b - a).values()], [3, 2, 1]);
  assert.deepEqual([...c.values()], [1, 2, 3], "sorted() leaves the original");
  assert.deepEqual([...c.clone().reverse().keys()], ["c", "b", "a"]);
  assert.equal(c.random(5).length, 3);
  assert.ok(c.has(c.randomKey()));
  assert.deepEqual(
    [...c.intersect(new Collection([["b", 9]])).entries()],
    [["b", 9]],
  );
  assert.deepEqual(
    [...c.difference(new Collection([["b", 9], ["z", 0]])).keys()].sort(),
    ["a", "c", "z"],
  );
  assert.deepEqual(
    [...c.concat(new Collection([["z", 0]])).keys()],
    ["a", "b", "c", "z"],
  );
  assert.deepEqual(
    [
      ...Collection.combineEntries(
        [
          ["x", 1],
          ["x", 2],
        ],
        (a, b) => a + b,
      ).entries(),
    ],
    [["x", 3]],
  );
  assert.throws(() => new Collection().reduce((a, b) => a + b), TypeError);
  assert.equal(new Collection().first(), undefined);
  assert.deepEqual(new Collection().random(2), []);
});

// --- permissions ----------------------------------------------------------

test("every permission name maps to the Zrzur bit of the same action", () => {
  const expected = {
    CreateInstantInvite: "InviteOthers",
    KickMembers: "KickMembers",
    BanMembers: "BanMembers",
    Administrator: "Administrator",
    ManageChannels: "ManageChannel",
    ManageGuild: "ManageServer",
    AddReactions: "React",
    ViewAuditLog: "ViewAuditLogs",
    Stream: "Video",
    ViewChannel: "ViewChannel",
    SendMessages: "SendMessage",
    ManageMessages: "ManageMessages",
    EmbedLinks: "SendEmbeds",
    AttachFiles: "UploadFiles",
    ReadMessageHistory: "ReadMessageHistory",
    MentionEveryone: "MentionEveryone",
    UseExternalEmojis: "UseExternalEmojis",
    Connect: "Connect",
    Speak: "Speak",
    MuteMembers: "MuteMembers",
    DeafenMembers: "DeafenMembers",
    MoveMembers: "MoveMembers",
    ChangeNickname: "ChangeNickname",
    ManageNicknames: "ManageNicknames",
    ManageRoles: "ManageRole",
    ManageWebhooks: "ManageWebhooks",
    ManageGuildExpressions: "ManageCustomisation",
    ManageEvents: "ManageEvents",
    CreateEvents: "ManageEvents",
    ManageThreads: "ManageMessages",
    PinMessages: "ManageMessages",
    CreatePublicThreads: "CreateThreads",
    SendMessagesInThreads: "SendMessageInThreads",
    ModerateMembers: "TimeoutMembers",
    UseSoundboard: "UseSoundboard",
    SendPolls: "CreatePolls",
    CreatePolls: "CreatePolls",
    BypassSlowmode: "BypassSlowmode",
    ManagePermissions: "ManagePermissions",
    AssignRoles: "AssignRoles",
    ChangeAvatar: "ChangeAvatar",
    RemoveAvatars: "RemoveAvatars",
    Masquerade: "Masquerade",
    Video: "Video",
    Listen: "Listen",
    MentionRoles: "MentionRoles",
    ManageJoinRequests: "ManageJoinRequests",
    CreateForumPosts: "CreateForumPosts",
    ManageSoundboard: "ManageSoundboard",
    ManageStickers: "ManageStickers",
  };
  assert.deepEqual(Object.keys(PermissionFlagsBits).sort(), Object.keys(expected).sort());
  for (const [name, zrzur] of Object.entries(expected)) {
    assert.equal(PermissionFlagsBits[name], Permission[zrzur], name);
    assert.equal(typeof PermissionFlagsBits[name], "bigint", name);
  }
  // every Zrzur permission is reachable under some name
  const reachable = new Set(Object.values(PermissionFlagsBits));
  for (const [name, bit] of Object.entries(Permission)) {
    if (name === "GrantAllSafe") continue;
    assert.ok(reachable.has(bit), `Zrzur's ${name} has no flag name`);
  }
  assert.ok(Object.isFrozen(PermissionFlagsBits));
});

test("PermissionsBitField works as a bit field", () => {
  const p = new PermissionsBitField([
    PermissionFlagsBits.SendMessages,
    "ViewChannel",
  ]);
  assert.ok(p.has(PermissionFlagsBits.SendMessages));
  assert.ok(p.has(["SendMessages", "ViewChannel"]));
  assert.ok(!p.has("BanMembers"));
  assert.ok(p.any(["BanMembers", "ViewChannel"]));
  assert.deepEqual(p.missing(["BanMembers", "SendMessages"]), ["BanMembers"]);
  assert.deepEqual(p.toArray(), ["ViewChannel", "SendMessages"]);
  assert.equal(p.serialize().SendMessages, true);
  assert.equal(p.serialize().KickMembers, false);
  p.add("KickMembers").remove("ViewChannel");
  assert.ok(p.has("KickMembers") && !p.has("ViewChannel"));
  assert.equal(
    p.bitfield,
    Permission.KickMembers | Permission.SendMessage,
  );
  assert.equal(p.toJSON(), String(p.bitfield));
  assert.ok(p.equals(new PermissionsBitField(p)));
  assert.equal(new PermissionsBitField(`${Permission.React}`).bitfield, Permission.React);
  assert.equal(new PermissionsBitField(Number(Permission.React)).bitfield, Permission.React);
  assert.equal(new PermissionsBitField().bitfield, 0n);
  assert.deepEqual([...new PermissionsBitField("BanMembers")], ["BanMembers"]);
});

test("Administrator counts as every permission unless checkAdmin is false", () => {
  const admin = new PermissionsBitField(PermissionFlagsBits.Administrator);
  assert.ok(admin.has("BanMembers"));
  assert.ok(!admin.has("BanMembers", false));
  assert.deepEqual(admin.missing(["BanMembers"]), []);
  assert.deepEqual(admin.missing(["BanMembers"], false), ["BanMembers"]);
  assert.deepEqual(
    new PermissionsBitField("ViewChannel").missing(["Administrator", "ViewChannel"]),
    ["Administrator"],
  );
  assert.ok(admin.toArray().includes("ManageGuild"));
  assert.deepEqual(admin.toArray(false), ["Administrator"]);
  assert.equal(admin.serialize().Masquerade, true);
  assert.equal(PermissionsBitField.All, Permission.GrantAllSafe);
  assert.equal(PermissionsBitField.Flags, PermissionFlagsBits);
  assert.ok(new PermissionsBitField(PermissionsBitField.Default).has("ViewChannel"));
});

test("a frozen field returns new fields from add and remove", () => {
  const frozen = new PermissionsBitField("ViewChannel").freeze();
  const more = frozen.add("SendMessages");
  assert.notEqual(more, frozen);
  assert.ok(more.has("SendMessages"));
  assert.ok(!frozen.has("SendMessages"));
  assert.ok(!frozen.remove("ViewChannel").has("ViewChannel"));
  assert.ok(frozen.has("ViewChannel"));
});

test("unsupported permission names throw an error that says what to do", () => {
  for (const name of Object.keys(UNSUPPORTED_PERMISSIONS)) {
    assert.throws(
      () => new PermissionsBitField(name),
      (error) =>
        error instanceof RangeError &&
        error.message.includes(name) &&
        error.message.includes("Zrzur"),
      name,
    );
  }
  assert.throws(() => new PermissionsBitField("Nonsense"), /Unknown bit name/);
  assert.throws(() => new PermissionsBitField({}), RangeError);
});

test("the numeric Permissions of 2.1.0 are unchanged", () => {
  assert.equal(Permissions.BanMembers, Number(Permission.BanMembers));
  assert.equal(Permissions.SendMessage, 2 ** 22);
});

// --- intents ----------------------------------------------------------------

test("GatewayIntentBits uses flag names and Zrzur bits", () => {
  assert.equal(GatewayIntentBits.Guilds, Intents.Servers);
  assert.equal(GatewayIntentBits.GuildMessages, Intents.ServerMessages);
  assert.equal(GatewayIntentBits.DirectMessages, Intents.DirectMessages);
  assert.equal(GatewayIntentBits.GuildMessageReactions, Intents.Reactions);
  assert.equal(GatewayIntentBits.DirectMessageReactions, Intents.Reactions);
  assert.equal(GatewayIntentBits.GuildVoiceStates, Intents.VoiceStates);
  assert.equal(GatewayIntentBits.MessageContent, Intents.MessageContent);
  assert.equal(GatewayIntentBits.GuildMembers, Intents.ServerMembers);
  assert.equal(GatewayIntentBits.GuildPresences, Intents.Presence);
  assert.equal(GatewayIntentBits.GuildModeration, Intents.Servers);
  assert.equal(GatewayIntentBits.GuildExpressions, Intents.Servers);
  const known = new Set(Object.values(Intents));
  for (const [name, bit] of Object.entries(GatewayIntentBits))
    assert.ok(known.has(bit), `${name} is not a Zrzur intent`);
});

test("IntentsBitField resolves lists and refuses unknown bits", () => {
  const field = new IntentsBitField([
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    "MessageContent",
  ]);
  assert.equal(field.bitfield, 1 | 2 | 1024);
  assert.ok(field.has("Guilds"));
  assert.equal(new IntentsBitField(63).bitfield, 63);
  // 1 << 9 is not a Zrzur intent bit
  assert.throws(() => new IntentsBitField(1 << 9), /Name intents/);
  assert.throws(
    () => new IntentsBitField("AutoModerationExecution"),
    /does not exist on Zrzur/,
  );
});

// --- REST -------------------------------------------------------------------

function recordingFetch(answer = () => ({ status: 200, body: {} })) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    calls.push({
      url: String(url),
      method: init.method,
      headers: init.headers ?? {},
      body: init.body,
    });
    const { status, body, headers } = answer(String(url), init);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: headers ?? {},
    });
  };
  return { calls, fetch };
}

test("rest.put(Routes.applicationCommands(id), { body }) registers commands", async () => {
  const { calls, fetch } = recordingFetch(() => ({ status: 200, body: [] }));
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("TOKEN");
  const commands = [{ name: "ping", description: "Replies with Pong!" }];
  await rest.put(Routes.applicationCommands("BOT"), { body: commands });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "PUT");
  assert.equal(calls[0].url, "http://api.test/applications/BOT/commands");
  assert.equal(calls[0].headers["x-bot-token"], "TOKEN");
  assert.deepEqual(JSON.parse(calls[0].body), commands);
});

test("REST defaults to api.zrzur.com and keeps the 2.1.0 form", async () => {
  const { calls, fetch } = recordingFetch();
  const rest = new REST({ fetch }).setToken("T");
  await rest.patch("/users/@me", { display_name: "Bot" });
  assert.equal(calls[0].url, "https://api.zrzur.com/users/@me");
  assert.deepEqual(JSON.parse(calls[0].body), { display_name: "Bot" });
  await rest.put("/applications/B/commands", [{ name: "a", description: "b" }]);
  assert.deepEqual(JSON.parse(calls[1].body), [{ name: "a", description: "b" }]);
});

test("reason, query, headers and auth: false are honoured", async () => {
  const { calls, fetch } = recordingFetch();
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("T");
  await rest.delete(Routes.guildMember("S", "U"), { reason: "سبام" });
  assert.equal(calls[0].method, "DELETE");
  assert.equal(calls[0].headers["x-audit-log-reason"], encodeURIComponent("سبام"));
  await rest.get(Routes.channelMessages("C"), {
    query: new URLSearchParams({ limit: "10" }),
  });
  assert.equal(calls[1].url, "http://api.test/channels/C/messages?limit=10");
  await rest.get(Routes.root(), { auth: false, headers: { "x-extra": "1" } });
  assert.equal(calls[2].headers["x-bot-token"], undefined);
  assert.equal(calls[2].headers["x-extra"], "1");
});

test("a ban's reason goes into the ban as well as the audit log", async () => {
  const { calls, fetch } = recordingFetch();
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("T");
  await rest.put(Routes.guildBan("S", "U"), {
    body: { delete_message_seconds: 60 },
    reason: "spam",
  });
  assert.deepEqual(JSON.parse(calls[0].body), {
    reason: "spam",
    delete_message_seconds: 60,
  });
  assert.equal(calls[0].headers["x-audit-log-reason"], "spam");
});

test("files are uploaded first and sent as attachments", async () => {
  const { calls, fetch } = recordingFetch((url) =>
    url.endsWith("/attachments")
      ? { status: 200, body: { id: "FILE1" } }
      : url === "http://api.test/"
        ? { status: 200, body: { features: { autumn: { url: "http://cdn.test" } } } }
        : { status: 200, body: { _id: "M1" } },
  );
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("T");
  await rest.post(Routes.channelMessages("C"), {
    body: { content: "here" },
    files: [{ name: "a.txt", data: "hello" }],
  });
  const send = calls.at(-1);
  assert.equal(send.url, "http://api.test/channels/C/messages");
  assert.deepEqual(JSON.parse(send.body), { content: "here", attachments: ["FILE1"] });
  assert.ok(calls.some((c) => c.url === "http://cdn.test/attachments"));
});

test("builders inside a REST body become JSON", async () => {
  const { calls, fetch } = recordingFetch();
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("T");
  const embed = { toJSON: () => ({ title: "Hi" }) };
  await rest.post(Routes.channelMessages("C"), { body: { embeds: [embed] } });
  assert.deepEqual(JSON.parse(calls[0].body), { embeds: [{ title: "Hi" }] });
});

test("rateLimited is emitted for a 429", async () => {
  let first = true;
  const { fetch } = recordingFetch(() => {
    if (!first) return { status: 200, body: {} };
    first = false;
    return {
      status: 429,
      body: { retry_after: 5, global: false },
      headers: { "x-ratelimit-bucket": "messaging", "x-ratelimit-limit": "10" },
    };
  });
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("T");
  const seen = [];
  rest.on(RESTEvents.RateLimited, (data) => seen.push(data));
  await rest.post(Routes.channelMessages("C"), { body: { content: "x" } });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].hash, "messaging");
  assert.equal(seen[0].limit, 10);
  assert.equal(seen[0].global, false);
  assert.equal(seen[0].retryAfter, 5);
});

test("rest.request({ fullRoute, method, body }) works", async () => {
  const { calls, fetch } = recordingFetch();
  const rest = new REST({ fetch, api: "http://api.test" }).setToken("T");
  await rest.request({ fullRoute: Routes.channel("C"), method: "PATCH", body: { name: "x" } });
  assert.equal(calls[0].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[0].body), { name: "x" });
});

test("no Zrzur route a bot may call takes a body that looks like RequestData", () => {
  const doc = JSON.parse(readFileSync(new URL("../../api/openapi.json", import.meta.url)));
  const schemas = doc.components.schemas;
  // routes that refuse bots (IsBot) may have such bodies
  const refusesBots = [/^\/support\//];
  const offenders = [];
  for (const [path, ops] of Object.entries(doc.paths)) {
    if (refusesBots.some((re) => re.test(path))) continue;
    for (const [method, op] of Object.entries(ops)) {
      const schema = op.requestBody?.content?.["application/json"]?.schema;
      if (!schema) continue;
      const target = schema.$ref ? schemas[schema.$ref.split("/").pop()] : schema;
      const props = Object.keys(target?.properties ?? {});
      if (!props.length) continue;
      const looksLike = props.every((k) =>
        ["body", "files", "query", "reason", "headers", "auth", "signal"].includes(k),
      );
      if (looksLike && props.some((k) => k !== "reason")) offenders.push(`${method} ${path}`);
    }
  }
  assert.deepEqual(offenders, []);
  assert.ok(!isRequestData({ content: "hi" }));
  assert.ok(!isRequestData([{ body: 1 }]));
  assert.ok(!isRequestData({ query: "text" }), "a search query string is a Zrzur body");
  assert.ok(isRequestData({ body: {} }));
  assert.ok(isRequestData({ reason: "x" }));
});

test("Routes point at Zrzur's paths and every one is in the API document", () => {
  const doc = JSON.parse(readFileSync(new URL("../../api/openapi.json", import.meta.url)));
  const templates = Object.keys(doc.paths).map(
    (p) => new RegExp("^" + p.replace(/\{[^}]+\}/g, "[^/]+") + "$"),
  );
  const sample = {
    applicationCommands: ["A"],
    applicationCommand: ["A", "C"],
    applicationGuildCommands: ["A", "S"],
    applicationGuildCommand: ["A", "S", "C"],
    guildApplicationCommandsPermissions: ["A", "S"],
    applicationCommandPermissions: ["A", "S", "C"],
    botRoomApp: ["B"],
    botRoomAppLinks: ["B"],
    botRoomAppLink: ["B", "L"],
    applicationRoomSession: ["A", "S"],
    interactionCallback: ["I", "T"],
    webhookMessage: ["I", "T"],
    interactionFollowups: ["I", "T"],
    channel: ["C"],
    channelMessages: ["C"],
    channelMessage: ["C", "M"],
    channelBulkDelete: ["C"],
    channelPin: ["C", "M"],
    channelTyping: ["C"],
    channelInvites: ["C"],
    channelWebhooks: ["C"],
    channelPermission: ["C", "R"],
    channelMemberPermission: ["C", "U"],
    channelMessageReaction: ["C", "M", "👍"],
    channelMessageOwnReaction: ["C", "M", "👍"],
    channelMessageUserReaction: ["C", "M", "👍", "U"],
    channelMessageAllReactions: ["C", "M"],
    threads: ["C"],
    thread: ["C"],
    guild: ["S"],
    guildChannels: ["S"],
    guildMembers: ["S"],
    guildMember: ["S", "U"],
    guildBans: ["S"],
    guildBan: ["S", "U"],
    guildRoles: ["S"],
    guildRole: ["S", "R"],
    guildRolePermissions: ["S", "R"],
    guildEmojis: ["S"],
    guildEmoji: ["S", "E"],
    guildInvites: ["S"],
    guildWebhooks: ["S"],
    guildAuditLog: ["S"],
    guildScheduledEvents: ["S"],
    guildScheduledEvent: ["S", "E"],
    user: [],
    userDM: ["U"],
    userChannels: [],
    invite: ["X"],
    webhook: ["W", "T"],
    root: [],
  };
  assert.deepEqual(Object.keys(sample).sort(), Object.keys(Routes).sort());
  for (const [name, args] of Object.entries(sample)) {
    const path = Routes[name](...args).split("?")[0];
    assert.ok(
      templates.some((re) => re.test(path)),
      `Routes.${name} → ${path} is not a Zrzur route`,
    );
  }
  assert.equal(Routes.webhookMessage("I", "T", "M"), "/interactions/I/T/messages/M");
  assert.equal(Routes.webhook("W"), "/webhooks/W");
  assert.equal(Routes.channelPermission("C", "default"), "/channels/C/permissions/default");
  assert.equal(
    Routes.channelMessageOwnReaction("C", "M", "👍"),
    `/channels/C/messages/M/reactions/${encodeURIComponent("👍")}`,
  );
});

// --- formatters and errors --------------------------------------------------

test("formatters write Zrzur markdown", () => {
  assert.equal(bold("x"), "**x**");
  assert.equal(userMention("U"), "<@U>");
  assert.equal(roleMention("R"), "<%R>");
  assert.equal(formatEmoji("E"), ":E:");
  assert.equal(codeBlock("js", "a()"), "```js\na()\n```");
  assert.equal(codeBlock("a()"), "```\na()\n```");
  assert.equal(time(new Date(1_000_000), TimestampStyles.RelativeTime), "<t:1000:R>");
  assert.equal(time(1000), "<t:1000>");
  assert.equal(chatInputApplicationCommandMention("config", "roles", "ID"), "</config roles:ID>");
});

test("ApiError has a code and RESTJSONErrorCodes are real Zrzur codes", () => {
  const error = new ApiError(404, "GET", "/channels/x/messages/y", { type: "UnknownMessage" });
  assert.equal(error.code, RESTJSONErrorCodes.UnknownMessage);
  assert.deepEqual(error.rawError, { type: "UnknownMessage" });
  for (const [name, code] of Object.entries(RESTJSONErrorCodes))
    assert.ok(ERROR_CODES.includes(code), `${name} → ${code} is not a Zrzur error code`);
  // a body with a field called code doesn't break the error
  const odd = new ApiError(400, "GET", "/", { type: "X", code: 5 });
  assert.equal(odd.code, "X");
  assert.equal(odd.body.code, 5);
});
