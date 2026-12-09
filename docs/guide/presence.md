# Presence

## The bot's presence

A Zrzur presence is a status (online, idle, …) plus a status text. There
are no activity types: the bot shows the text only.

```js
import { ActivityType } from "@zrzur/sdk/bot";

await client.user.setPresence({
  status: "online",
  activities: [{ name: "Type /help", type: ActivityType.Custom }],
});

await client.user.setActivity("chess", { type: ActivityType.Playing }); // shows "chess"
await client.user.setStatus("dnd");
await client.user.setAFK(true); // idle
await client.user.setActivity(); // removes the status text
```

Set it at start with the `presence` client option. It is applied once the
bot is ready:

```js
const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  presence: { status: "idle", activities: [{ name: "Starting up…", type: ActivityType.Custom }] },
});
```

### How statuses map to Zrzur

| `status` | Zrzur presence |
|---|---|
| `online` | Online |
| `idle` | Idle |
| `dnd` | Busy |
| `invisible` | Invisible |
| `offline` | Invisible |

### How activities map

- The text is the activity's `state` if it has one, else its `name`.
- The activity `type` is not shown. Any type but `ActivityType.Custom` warns once.
- Only the first activity is used.
- `url` (streaming) is ignored.
- `activities: []` removes the status text.
- The status text is at most 128 characters.

`setPresence` resolves with the bot's new `Presence`. It sends
`PATCH /users/@me` with `status: { text, presence }`.

Bots can't set a rich activity (a game with details and pictures). The
gateway refuses `SetActivity` from a bot with `IsBot`.

### The 2.1.0 short form

```js
await client.setStatus("Type / to see my commands"); // Online
await client.setStatus("Busy right now", "Busy");
await client.setStatus(null); // removes the text
```

The second argument is Zrzur's presence: `"Online"`, `"Idle"`, `"Focus"`,
`"Busy"` or `"Invisible"`.

### The bot's name and avatar

```js
await client.user.setUsername("Helper"); // the display name
await client.user.setAvatar("./avatar.png"); // bytes, a path or an https address; null removes it
await client.user.edit({ username: "Helper", avatar: null });
```

`setUsername` changes the bot's display name, not its username.

## Presence of users

```js
const presence = member.presence; // or user.presence
presence.status; // "online", "idle", "dnd" or "offline"
presence.activities; // [{ name: "Custom Status", type: ActivityType.Custom, state, emoji }] or []
presence.zrzurPresence; // Zrzur only: "Online", "Idle", "Focus", "Busy", "Invisible" or null
```

| Zrzur presence | `presence.status` |
|---|---|
| offline | `offline` |
| Online | `online` |
| Idle | `idle` |
| Focus, Busy | `dnd` |
| Invisible | `offline` |

The status text appears as one activity of type `Custom`, with the text in
`state` and the status emoji in `emoji`.

People can also share what they play or do (rich activities). The SDK does
not turn these into `presence.activities`. Read them from the API's user
object: `user.raw.activities` is a list of `{ source, type, name, details,
state, started_at, ends_at, … }`. It is empty when the person is offline,
hides their activity, or the bot lacks `GuildPresences`.

### Presence updates

```js
import { Client, Events, GatewayIntentBits } from "@zrzur/sdk/bot";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildPresences],
});

client.on(Events.PresenceUpdate, (oldPresence, newPresence) => {
  console.log(`${newPresence.user.tag} is now ${newPresence.status}`);
});
```

`GuildPresences` is privileged. Switch it on in the Developer Portal.
Without it, users look offline, with no status text and no activities. This
holds for gateway events and for users read over REST.

## Zrzur specifics

- No activity types, URLs, timestamps, assets or buttons for bots. The status text is all others see. Rich activities are for people only.
- `offline` and `invisible` are both Zrzur's Invisible.
- Zrzur has Focus and Busy; both read as `dnd`.
- Presence is per user, not per server or per device (`clientStatus` does not exist).
- `afk` in `setPresence` is ignored; `setAFK(true)` sets idle.
- `setUsername` changes the display name.
