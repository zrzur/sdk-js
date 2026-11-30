# Gateway and production

## The gateway connection

`client.login()` opens one WebSocket to Zrzur's gateway. The client handles
the connection for you:

- **Heartbeats.** The client pings every 20 seconds. If no answer comes for 60 seconds, the connection counts as dead and is reopened. `client.ws.ping` is the last round trip in milliseconds.
- **Reconnect.** After a drop, the client reconnects with a growing wait: 1 s, 2 s, 4 s … up to 30 s, with some randomness so many bots don't reconnect at once.
- **Resume.** The client asks for a resumable session. After a drop it first tries to resume: the server sends the missed events again, in order, then `Resumed`. The server keeps a session for about 120 seconds and up to 1000 events.
- **New session.** If the server can't resume (the window passed, too much was missed, or the server restarted), it says so and the client signs in again on the same socket. A full `Ready` follows and the caches are filled again. Events from the gap are lost; fetch what you need over REST.

### Events about the connection

| Event | When |
|---|---|
| `shardDisconnect` (`{ code, reason }, 0`) | The connection closed. |
| `shardReconnecting` (`0`) | The client starts to reconnect. |
| `shardResume` (`0, 0`) | A resume worked. No `clientReady` follows. |
| `shardReady` (`0`) | Every `Ready`, including a new session after a reconnect. |
| `clientReady` | The first `Ready` only. |

```js
client.on(Events.ShardDisconnect, (event) => console.warn("Gateway closed", event.code, event.reason));
client.on(Events.ShardResume, () => console.log("Resumed"));
```

### When the client stops trying

- A privileged intent is not enabled for the bot (close code 4014). `login()` rejects with an error that says which. The client does not retry.
- The token is refused three times in a row. `login()` rejects with "The gateway refused the bot".
- You call `client.destroy()`.

## Shards

Zrzur has no sharding. One connection carries every server.

- `client.ws.shards` holds one shard, id `0`.
- Shard events always name shard `0`.
- There is no `ShardingManager`.

If you outgrow one process, split the work (for example, a separate HTTP
interactions service), not the gateway.

## Voice

Zrzur's voice runs on [LiveKit](https://livekit.io), not on Discord's
voice protocol. `@discordjs/voice` does not work.

The SDK gives you a ticket for a voice channel. Connect with any LiveKit
client, for example `@livekit/rtc-node`:

```js
const ticket = await client.voice.join(voiceChannelId);
// ticket.url: the LiveKit server, ticket.token: the access token, ticket.node: the voice node

const nodes = await client.voice.nodes(); // [] when voice is off on this server
```

Moving, muting and deafening members is done with the SDK, not LiveKit:
see [Roles and members](roles-and-members.md#voice-state).

## Running in production

### Keep the token safe

- Read the token from the environment (`ZRZUR_BOT_TOKEN`) or a secret store. Never put it in code, config files in git, logs or error reports.
- If it leaks, make a new one in the Developer Portal at once.
- Keep webhook URLs and the HTTP signing secret just as safe.
- The SDK replaces interaction and webhook tokens with `***` in error messages and `error.path`. Don't log interaction tokens or form contents yourself.

### Handle errors

- Pass `onError`, or listen to `error`, and send errors to your logs. See [Events](events.md#errors).
- Catch errors around actions that can fail for normal reasons (missing permissions, a deleted message, closed DMs) and answer the user.
- Treat every user input (options, form fields, message text) as untrusted.

### Answer interactions in time

- Answer within 3 seconds. If the work takes longer, `deferReply()` first.
- Edits and follow-ups work for 15 minutes.

### Ask for what you need

- Only ask for the intents you use. Privileged intents send more data.
- Without `MessageContent` you get commands and mentions, not message text.

### Shut down cleanly

```js
process.on("SIGTERM", () => {
  client.destroy();
  process.exit(0);
});
```

`destroy()` closes the gateway and ends every collector.

### Restarts

- Caches and collectors live in memory. After a restart they start empty.
- Buttons on old messages still send interactions. Use custom ids that carry what you need (`ticket:close:42`) rather than state in memory.
- `interaction.message.components` is empty for messages sent before the restart until you fetch them.

## Differences from Discord

- No sharding and no `ShardingManager`.
- Voice is LiveKit. `@discordjs/voice` and voice receive do not work; use a LiveKit client with a ticket from `client.voice.join()`.
- Bots can't disconnect members from voice.
- `shardResume` always reports 0 replayed events.
- The `invalidated`, `shardError`, `warn` and `debug` events are never emitted.
