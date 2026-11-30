# Events

Listen with `client.on(event, listener)`, `client.once(...)` and
`client.off(...)`. Use the `Events` names or the strings:

```js
import { Events } from "@zrzur/sdk/bot";

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  if (message.content === "!ping") await message.reply("Pong!");
});
```

`addListener`, `removeListener`, `removeAllListeners(event?)` and
`listenerCount(event)` work as on an `EventEmitter`.

For each gateway packet the client first updates its caches. Then it emits
the discord.js event with structures (`Message`, `GuildMember`, …).

## Events the client emits

| `Events` name | Event string | Listener arguments | From the Zrzur packet |
|---|---|---|---|
| `ClientReady` | `clientReady` | `client` | `Ready` (first time only) |
| `Ready` | `ready` | `client` | `Ready` (first time only; discord.js's old name) |
| `ShardReady` | `shardReady` | `0, undefined` | every `Ready`, including after a reconnect without resume |
| `ShardResume` | `shardResume` | `0, 0` | `Resumed` |
| `ShardDisconnect` | `shardDisconnect` | `{ code, reason }, 0` | the connection closed |
| `ShardReconnecting` | `shardReconnecting` | `0` | the gateway starts to reconnect |
| `Raw` | `raw` | `packet` | every packet, as sent |
| `Error` | `error` | `error` | an error in a listener or handler (see [Errors](#errors)) |
| `InteractionCreate` | `interactionCreate` | `interaction` | `InteractionCreate` (also over HTTP) |
| `MessageCreate` | `messageCreate` | `message` | `Message` |
| `MessageUpdate` | `messageUpdate` | `oldMessage, newMessage` | `MessageUpdate`, `MessageAppend` |
| `MessageDelete` | `messageDelete` | `message` | `MessageDelete` |
| `MessageBulkDelete` | `messageDeleteBulk` | `messages` (Collection), `channel` | `BulkMessageDelete` |
| `MessageReactionAdd` | `messageReactionAdd` | `reaction, user, { type: 0, burst: false }` | `MessageReact` |
| `MessageReactionRemove` | `messageReactionRemove` | `reaction, user, { type: 0, burst: false }` | `MessageUnreact` |
| `MessageReactionRemoveEmoji` | `messageReactionRemoveEmoji` | `reaction` | `MessageRemoveReaction` |
| `MessagePollVoteAdd` | `messagePollVoteAdd` | `answer, null` | `MessagePollVoteAdd` |
| `MessagePollVoteRemove` | `messagePollVoteRemove` | `answer, null` | `MessagePollVoteRemove` |
| `TypingStart` | `typingStart` | `typing` | `ChannelStartTyping` |
| `GuildCreate` | `guildCreate` | `guild` | `ServerCreate` |
| `GuildUpdate` | `guildUpdate` | `oldGuild, newGuild` | `ServerUpdate` |
| `GuildDelete` | `guildDelete` | `guild` | `ServerDelete` |
| `GuildMemberAdd` | `guildMemberAdd` | `member` | `ServerMemberJoin` |
| `GuildMemberUpdate` | `guildMemberUpdate` | `oldMember, newMember` | `ServerMemberUpdate` |
| `GuildMemberRemove` | `guildMemberRemove` | `member` | `ServerMemberLeave` (leave, kick or ban) |
| `GuildBanAdd` | `guildBanAdd` | `ban` | `ServerMemberLeave` with reason `Ban` |
| `GuildRoleCreate` | `roleCreate` | `role` | `ServerRoleUpdate` for a role not yet cached |
| `GuildRoleUpdate` | `roleUpdate` | `oldRole, newRole` | `ServerRoleUpdate` for a known role, `ServerRoleRanksUpdate` |
| `GuildRoleDelete` | `roleDelete` | `role` | `ServerRoleDelete` |
| `ChannelCreate` | `channelCreate` | `channel` | `ChannelCreate` |
| `ChannelUpdate` | `channelUpdate` | `oldChannel, newChannel` | `ChannelUpdate` |
| `ChannelDelete` | `channelDelete` | `channel` | `ChannelDelete` |
| `ThreadCreate` | `threadCreate` | `thread, true` | `ChannelCreate` of a thread or forum post |
| `ThreadUpdate` | `threadUpdate` | `oldThread, newThread` | `ChannelUpdate` of a thread |
| `ThreadDelete` | `threadDelete` | `thread` | `ChannelDelete` of a thread |
| `GuildEmojiCreate` | `emojiCreate` | `emoji` | `EmojiCreate` |
| `GuildEmojiUpdate` | `emojiUpdate` | `oldEmoji, newEmoji` | `EmojiUpdate` |
| `GuildEmojiDelete` | `emojiDelete` | `emoji` | `EmojiDelete` |
| `UserUpdate` | `userUpdate` | `oldUser, newUser` | `UserUpdate` that changes the name, avatar, discriminator or flags |
| `PresenceUpdate` | `presenceUpdate` | `oldPresence, newPresence` | `UserUpdate` that changes status or online, `UserPresence` |
| `VoiceStateUpdate` | `voiceStateUpdate` | `oldState, newState` | `VoiceChannelJoin`, `VoiceChannelLeave`, `VoiceChannelMove`, `UserVoiceStateUpdate` |
| `WebhooksUpdate` | `webhooksUpdate` | `channel` | `WebhookCreate`, `WebhookUpdate`, `WebhookDelete` |
| `GuildScheduledEventCreate` | `guildScheduledEventCreate` | `event` (API JSON) | `ServerEventCreate` |
| `GuildScheduledEventUpdate` | `guildScheduledEventUpdate` | `null, event` (API JSON) | `ServerEventUpdate` |
| `GuildScheduledEventDelete` | `guildScheduledEventDelete` | `{ _id, server }` | `ServerEventDelete` |
| `Start` (Zrzur only) | `start` | `interaction` | a person pressed Start in their DM with the bot |

Notes:

- `messageCreate` includes the bot's own messages, as in discord.js. Check `message.author.bot` or `message.author.id === client.user.id`.
- When an object is not cached, the "old" value of an update event is a partial (`message.partial` is `true`). Call `await old.fetch()` if you need it, or just use the new value.
- `guildMemberUpdate` passes the same member twice when the member was not cached.
- `guildMemberAdd` waits for the new member's user to be fetched, so `member.user` is complete.
- `messagePollVoteAdd` gives `{ id, poll, message, voteCount }` and `null` for the user: Zrzur's poll events are anonymous.
- `typing` is a `Typing` object with `channel`, `user`, `guild`, `member`, `startedAt` and `inGuild()`.
- Pins arrive as `messageUpdate` (`newMessage.pinned`).

`Events` also lists `Warn`, `Debug`, `ShardError`, `Invalidated`,
`GuildAvailable` and `MessageReactionRemoveAll`. You can listen to them,
but the client never emits them today.

### Zrzur only: `start`

```js
client.on("start", async (interaction) => {
  // interaction.startPayload is the ?start= of the bot link, or null
  await interaction.reply("Welcome! Type / to see my commands.");
});
```

## Events Zrzur never sends

`UNSUPPORTED_EVENTS` maps each of these names to the reason. Listening to
one does not throw. The first time, the SDK warns once with
`process.emitWarning` (code `ZRZUR_UNSUPPORTED`). The listener never runs.

| Event | Why |
|---|---|
| `inviteCreate`, `inviteDelete` | Zrzur sends no invite events. |
| `guildBanRemove` | Zrzur sends no event when a ban is lifted. |
| `channelPinsUpdate` | Pins arrive as `messageUpdate` (`message.pinned`). |
| `guildAuditLogEntryCreate` | The audit log is REST only (`guild.fetchAuditLogs()`). |
| `autoModerationRuleCreate`, `autoModerationRuleUpdate`, `autoModerationRuleDelete`, `autoModerationActionExecution` | Automod is REST only. |
| `stickerCreate`, `stickerUpdate`, `stickerDelete` | Zrzur has no stickers. |
| `stageInstanceCreate`, `stageInstanceUpdate`, `stageInstanceDelete` | Stages are voice channel settings (`channelUpdate`). |
| `threadMembersUpdate`, `threadMemberUpdate` | Threads have no member list. |
| `threadListSync` | Threads arrive as channel events. |
| `guildMembersChunk` | Use `guild.members.fetch()`. |
| `guildIntegrationsUpdate` | Zrzur has no integrations. |
| `entitlementCreate`, `entitlementUpdate`, `entitlementDelete` | Bots have no entitlements. |
| `applicationCommandPermissionsUpdate` | Zrzur sends no such event. |
| `guildUnavailable` | Zrzur servers are never unavailable. |

## The 2.1.0 packet events

The raw packets are still emitted, unchanged, after the discord.js events.
Their names are PascalCase, so they never clash:

```js
client.on("Message", (packet) => console.log(packet.content));
client.on("ServerMemberJoin", (packet) => console.log(packet.user, "joined", packet.id));
```

The client also emits two packets of its own: `DisallowedIntents` (a
privileged intent was refused) and `Disconnected`.

The 2.1.0 helpers are still there too:

| Helper | Notes |
|---|---|
| `client.onMessage(listener, { includeBots })` | New messages as API JSON. Skips the bot's own messages, and other bots' unless `includeBots`. |
| `client.onMemberJoin(listener)` | `{ serverId, userId, member }` |
| `client.onMemberLeave(listener)` | `{ serverId, userId, reason }`, reason `Leave`, `Kick` or `Ban` |
| `client.onReaction(listener, { includeSelf })` | `{ channelId, messageId, userId, emoji }` |

## Errors

A listener can throw or return a rejected promise. The bot does not crash.
The error goes to one place:

1. the `onError` option, if you passed one;
2. otherwise the `error` event, if it has a listener;
3. otherwise `console.error`.

```js
const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  onError: (error, interaction) => {
    console.error("Handler failed", error);
  },
});

// or, discord.js style (used only when there is no onError)
client.on(Events.Error, (error) => console.error(error));
```

`onError` also gets the interaction when the error came from an interaction
handler. An error thrown inside an `error` listener is logged with
`console.error`.

Collectors send errors from their `collect`, `end` and `ignore` listeners
to the same place. A collector `filter` that throws emits the collector's
`error` event; with no listener there, it also goes to the same place.

## Differences from Discord

- No invite, unban, pin, audit-log, automod, sticker, stage, thread-member or entitlement events. See the table above.
- `warn`, `debug`, `shardError`, `invalidated`, `guildAvailable` and `messageReactionRemoveAll` are never emitted.
- Poll vote events have no user.
- `shardResume` always reports `0` replayed events.
- Scheduled event events pass the API's JSON, not a structure. The update event has no old value.
- `voiceStateUpdate` is emitted only for voice channels the client has in its cache.
