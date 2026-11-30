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

### How discord.js statuses map to Zrzur

| discord.js `status` | Zrzur presence |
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

`setPresence` resolves with the bot's new `Presence`.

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
`state`.

### Presence updates

```js
import { Events, GatewayIntentBits } from "@zrzur/sdk/bot";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildPresences],
});

client.on(Events.PresenceUpdate, (oldPresence, newPresence) => {
  console.log(`${newPresence.user.tag} is now ${newPresence.status}`);
});
```

`GuildPresences` is privileged. Switch it on in the Developer Portal.
Without it, users look offline.

## Differences from Discord

- No activity types, URLs, timestamps, assets or buttons for bots. The status text is all others see.
- `offline` and `invisible` are both Zrzur's Invisible.
- Zrzur has Focus and Busy; both read as `dnd`.
- Presence is per user, not per server or per device (`clientStatus` does not exist).
- `afk` in `setPresence` is ignored; `setAFK(true)` sets idle.
- `setUsername` changes the display name.
