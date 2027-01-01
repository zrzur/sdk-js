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
the event with structures (`Message`, `GuildMember`, …).

## Events the client emits

| `Events` name | Event string | Listener arguments | From the Zrzur packet |
|---|---|---|---|
| `ClientReady` | `clientReady` | `client` | `Ready` (first time only) |
| `Ready` | `ready` | `client` | `Ready` (first time only; older name of `clientReady`) |
| `ShardReady` | `shardReady` | `0, undefined` | every `Ready`, including after a reconnect without resume |
| `ShardResume` | `shardResume` | `0, 0` | `Resumed` |
| `ShardDisconnect` | `shardDisconnect` | `{ code, reason }, 0` | the connection closed |
| `ShardReconnecting` | `shardReconnecting` | `0` | the gateway starts to reconnect |
| `ShardError` | `shardError` | `error, 0` | the gateway reported an error (not a refused intent) |
| `Invalidated` | `invalidated` | (none) | the gateway gave up for good after the bot was ready |
| `GuildAvailable` | `guildAvailable` | `guild` | every cached server, after a new `Ready` that was not a resume |
| `Raw` | `raw` | `packet` | every packet, as sent |
| `Error` | `error` | `error` | an error in a listener or handler (see [Errors](#errors)) |
| `Warn` | `warn` | `message` | the SDK met an option Zrzur does not have (see [unsupported options](#events-zrzur-never-sends)) |
| `Debug` | `debug` | `message` | the gateway's state changed (`[gateway] Connected`, …) |
| `InteractionCreate` | `interactionCreate` | `interaction` | `InteractionCreate` (also over HTTP) |
| `MessageCreate` | `messageCreate` | `message` | `Message` |
| `MessageUpdate` | `messageUpdate` | `oldMessage, newMessage` | `MessageUpdate`, `MessageAppend`, `MessagePollEnd` |
| `MessageDelete` | `messageDelete` | `message` | `MessageDelete` |
| `MessageBulkDelete` | `messageDeleteBulk` | `messages` (Collection), `channel` | `BulkMessageDelete` |
| `MessageReactionAdd` | `messageReactionAdd` | `reaction, user, { type: 0, burst: false }` | `MessageReact` |
| `MessageReactionRemove` | `messageReactionRemove` | `reaction, user, { type: 0, burst: false }` | `MessageUnreact` |
| `MessageReactionRemoveAll` | `messageReactionRemoveAll` | `message, reactions` | `MessageUpdate` that empties the reactions |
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
| `PresenceUpdate` | `presenceUpdate` | `oldPresence, newPresence` | `UserUpdate` that changes status or online |
| `VoiceStateUpdate` | `voiceStateUpdate` | `oldState, newState` | `VoiceChannelJoin`, `VoiceChannelLeave`, `VoiceChannelMove`, `UserVoiceStateUpdate` |
| `WebhooksUpdate` | `webhooksUpdate` | `channel` | `WebhookCreate`, `WebhookUpdate`, `WebhookDelete` |
| `GuildScheduledEventCreate` | `guildScheduledEventCreate` | `event` (API JSON) | `ServerEventCreate` |
| `GuildScheduledEventUpdate` | `guildScheduledEventUpdate` | `null, event` (API JSON) | `ServerEventUpdate` |
| `GuildScheduledEventDelete` | `guildScheduledEventDelete` | `{ _id, server }` | `ServerEventDelete` |
| `RoomAppSessionStart` (Zrzur only) | `roomAppSessionStart` | `session` | somebody opened the bot's [activity](activities.md#sessions-in-the-bot) |
| `RoomAppSessionUpdate` (Zrzur only) | `roomAppSessionUpdate` | `oldSession, newSession` (old is `null` when not known) | somebody came into it, or left |
| `RoomAppSessionEnd` (Zrzur only) | `roomAppSessionEnd` | `session`, without people | it is over |
| `Start` (Zrzur only) | `start` | `interaction` | a person pressed Start in their DM with the bot |

Notes:

- `messageCreate` includes the bot's own messages. Check `message.author.bot` or `message.author.id === client.user.id`.
- When an object is not cached, the "old" value of an update event is a partial (`message.partial` is `true`). Call `await old.fetch()` if you need it, or just use the new value.
- `guildMemberUpdate` passes the same member twice when the member was not cached.
- `guildMemberAdd` waits for the new member's user to be fetched, so `member.user` is complete.
- `messagePollVoteAdd` gives `{ id, poll, message, voteCount }` and `null` for the user: Zrzur's poll events are anonymous.
- `typing` is a `Typing` object with `channel`, `user`, `guild`, `member`, `startedAt` and `inGuild()`.
- Pins arrive as `messageUpdate` (`newMessage.pinned`).
- When a poll closes (early or at its end time), `messageUpdate` carries the final counts and `poll.ended`.
- `messageReactionRemoveAll` fires when a `MessageUpdate` clears every reaction of a cached message.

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
| `stickerCreate`, `stickerUpdate`, `stickerDelete` | Not passed to this client. Zrzur's own client has `stickerEvent`. |
| `stageInstanceCreate`, `stageInstanceUpdate`, `stageInstanceDelete` | Stages are voice channel settings (`channelUpdate`). |
| `threadMembersUpdate`, `threadMemberUpdate` | Threads have no member list. |
| `threadListSync` | Threads arrive as channel events. |
| `guildMembersChunk` | Use `guild.members.fetch()`. |
| `guildIntegrationsUpdate` | Zrzur has no integrations. |
| `entitlementCreate`, `entitlementUpdate`, `entitlementDelete` | Bots have no entitlements. |
| `applicationCommandPermissionsUpdate` | Zrzur sends no such event. |
| `guildUnavailable` | Zrzur servers are never unavailable. |

## The 2.1.0 packet events

The raw packets are still emitted, unchanged, after the events above.
Their names are PascalCase, so they never clash:

```js
client.on("Message", (packet) => console.log(packet.content));
client.on("ServerMemberJoin", (packet) => console.log(packet.user, "joined", packet.id));
```

The client also emits two packets of its own: `DisallowedIntents` (a
privileged intent was refused) and `Disconnected`. These two never reach
`raw`.

### Packets without a client event

Some packets have no event with structures. Listen to them by their packet
name, or read them in `raw`. The packet is the gateway's JSON.

| Packet | What it says | Intent needed |
|---|---|---|
| `TournamentUpdate` | A tournament of a server the bot is in is new or changed (drafts are not sent). The packet is the tournament. | none |
| `TournamentDelete` | `{ id, server }`: a tournament is gone. | none |
| `TournamentParticipantUpdate` | `{ server, participant }`: an entry is new or changed. Registration answers and invitations are left out. | none |
| `TournamentMatchUpdate` | `{ server, match }`: a match is new or changed. The sides' reports are left out. | none |
| `TournamentCommentaryClosing` | `{ id, server, closes_at }`: the commentary room closes soon (sent ten minutes before). | none |
| `ServerEventCounts` | `{ id, server, channel?, counts }`: the answer counts of a scheduled event changed. It does not say who answered. | none |
| `ServerEventInterest` | `{ id, server, channel?, user, interested, count }`: the older form of `ServerEventCounts`. `user` is empty. | none |
| `SoundboardSoundCreate`, `SoundboardSoundUpdate`, `SoundboardSoundDelete` | A server's soundboard changed. | none |
| `ApplicationCommandsUpdate` | `{ application_id, server_id }`: an app changed its commands for a server. | none |
| `ChannelStopTyping` | `{ id, user }`: someone stopped typing. | `GuildMessages` or `DirectMessages` |
| `ChannelGroupJoin`, `ChannelGroupLeave` | Someone joined or left a group DM the bot is in. | none |
| `StageUpdate` | `{ id, data }`: a stage's topic, speakers or raised hands changed. | `GuildVoiceStates` |
| `VoiceCaptureUpdate` | `{ id, data }`: clips or a recording in a voice room changed. | `GuildVoiceStates` |
| `SoundboardPlay` | `{ channel_id, sound_id, user }`: someone played a sound in voice. | `GuildVoiceStates` |
| `VoiceCallUpdate`, `VoiceRingEnd` | A DM or group call started, ended or stopped ringing someone. | `GuildVoiceStates` |
| `Error` | `{ data }`: the gateway refused something. See [Gateway and production](gateway-and-production.md#close-codes-and-errors). | none |

```js
client.on(Events.Raw, (/** @type {any} */ packet) => {
  if (packet.type === "TournamentMatchUpdate") {
    console.log(`Match ${packet.match._id} in server ${packet.server} changed`);
  }
});
```

The SDK's packet types (version 2.2.0) do not list the `Tournament*`
packets yet. In JavaScript, `client.on("TournamentMatchUpdate", …)` also
works. In TypeScript, read them in `raw` as above.

Teams are for people only. A bot can't be in a team, so it never gets the
`Team*` packets. Tournament and scheduled event announcements in channels
arrive as normal `messageCreate` messages with a `system` field (see
[Messages and embeds](messages-and-embeds.md)).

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

// or the error event (used only when there is no onError)
client.on(Events.Error, (error) => console.error(error));
```

`onError` also gets the interaction when the error came from an interaction
handler. An error thrown inside an `error` listener is logged with
`console.error`.

Collectors send errors from their `collect`, `end` and `ignore` listeners
to the same place. A collector `filter` that throws emits the collector's
`error` event; with no listener there, it also goes to the same place.

## Zrzur specifics

- No invite, unban, pin, audit-log, automod, sticker, stage, thread-member or entitlement events. See the table above.
- Tournament, soundboard, stage and some voice packets have no client event. Listen to their packet names (see [Packets without a client event](#packets-without-a-client-event)).
- Poll vote events have no user.
- `shardResume` always reports `0` replayed events.
- Scheduled event events pass the API's JSON, not a structure. The update event has no old value.
- `voiceStateUpdate` is emitted only for voice channels the client has in its cache.
