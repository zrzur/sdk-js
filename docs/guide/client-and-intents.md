# Client and intents

`Client` is the bot. It holds the REST client, the gateway connection, the
caches and the event listeners.

```js
import { ActivityType, Client, GatewayIntentBits } from "@zrzur/sdk/bot";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  presence: { status: "online", activities: [{ name: "/help", type: ActivityType.Custom }] },
});

await client.login(process.env.ZRZUR_BOT_TOKEN);
```

## Options

| Option | What it does |
|---|---|
| `intents` | What the gateway sends you. A list of `GatewayIntentBits`, an `IntentsBitField`, or a number. Left out, the bot gets every free intent. See below. |
| `presence` | The presence set once the bot is ready (`{ status, activities }`). See [Presence](presence.md). |
| `partials` | Accepted so discord.js code runs. It changes nothing: objects that are not cached always arrive as partials. |
| `messageCacheSize` | Messages kept per channel. Default 200. |
| `apiUrl` | Address of the API. Default `https://api.zrzur.com`. |
| `wsUrl` | Address of the gateway. Default `wss://events.zrzur.com`. |
| `cdnUrl` | Address of the file server, for avatar, icon and file links. Default `https://cdn.zrzur.com`. |
| `rest` | discord.js's REST options: `{ api, retries, timeout }`. `api` is the same as `apiUrl`. `retries` is how often a short 429 is retried (default 2). `timeout` is in milliseconds (default: none). |
| `onError` | `(error, interaction?) => void`. Called when a listener or handler throws. Default: `console.error`. See [Events](events.md#errors). |
| `token` | The token, if you do not pass it to `login()`. Read it from the environment. |
| `fetch`, `WebSocket` | Custom implementations, for other runtimes and tests. |

## Gateway intents

Intents say which events the gateway sends. Use the discord.js names. Their
values are Zrzur's bits. Zrzur has fewer intents than Discord, so several
names share one bit.

| `GatewayIntentBits` name | Zrzur intent | Bit value | Privileged |
|---|---|---|---|
| `Guilds` | Servers | 1 | no |
| `GuildModeration` (old name `GuildBans`) | Servers | 1 | no |
| `GuildExpressions` (old name `GuildEmojisAndStickers`) | Servers | 1 | no |
| `GuildIntegrations` | Servers | 1 | no |
| `GuildWebhooks` | Servers | 1 | no |
| `GuildInvites` | Servers | 1 | no |
| `GuildScheduledEvents` | Servers | 1 | no |
| `GuildMessages` | ServerMessages | 2 | no |
| `GuildMessageTyping` | ServerMessages | 2 | no |
| `GuildMessagePolls` | ServerMessages | 2 | no |
| `DirectMessages` | DirectMessages | 4 | no |
| `DirectMessageTyping` | DirectMessages | 4 | no |
| `DirectMessagePolls` | DirectMessages | 4 | no |
| `GuildMessageReactions` | Reactions | 8 | no |
| `DirectMessageReactions` | Reactions | 8 | no |
| `GuildVoiceStates` | VoiceStates | 16 | no |
| `Interactions` (Zrzur only) | Interactions | 32 | no |
| `MessageContent` | MessageContent | 1024 | yes |
| `GuildMembers` | ServerMembers | 2048 | yes |
| `GuildPresences` | Presence | 4096 | yes |

Rules:

- `Interactions` is always added when you pass `intents`. Commands, buttons and forms always arrive.
- If you leave `intents` out, the server uses every free intent (Servers, ServerMessages, DirectMessages, Reactions, VoiceStates and Interactions).
- A privileged intent must be switched on for the bot in the Developer Portal. If it is not, `login()` rejects with an error that says so. The gateway does not retry.
- Without `MessageContent`, messages arrive without text, embeds, files or components. The bot's own messages, its DMs and messages that mention it still arrive whole.
- `AutoModerationConfiguration` and `AutoModerationExecution` do not exist on Zrzur. Naming them throws a `RangeError`.
- A number copied from Discord (such as `33281`) has bits Zrzur does not use. It throws a `RangeError`. Use the names.

`IntentsBitField` works like discord.js's:

```js
import { IntentsBitField } from "@zrzur/sdk/bot";

const intents = new IntentsBitField(["Guilds", "GuildMessages"]);
intents.add("MessageContent");
intents.has("GuildMessages"); // true
intents.toArray(); // names that share a bit are listed once, under the first name
```

The 2.1.0 form still works: `intents: [Intents.Default, Intents.MessageContent]`
with `Intents` from `@zrzur/sdk/bot`.

## Logging in and out

| Member | What it does |
|---|---|
| `await client.login(token?)` | Checks the token, connects to the gateway and resolves with the client once `Ready` arrives. `clientReady` (and `ready`) fire first. Rejects if a privileged intent is not allowed, if the token is refused, or if `destroy()` is called first. |
| `client.destroy()` | Closes the gateway for good and stops every collector (reason `clientDestroy`). |
| `client.isReady()` | Whether the bot became ready. |
| `client.readyAt`, `client.readyTimestamp` | When it became ready (`Date`, milliseconds), or `null`. |
| `client.uptime` | Milliseconds since it became ready, or `null`. |
| `client.ws.ping` | Round trip of the last heartbeat in milliseconds; `-1` before the first answer. |
| `client.ws.status` | The gateway's `ConnectionState`. |
| `client.ws.shards` | A `Collection` with one shard, id `0`. |
| `client.user` | The bot's `ClientUser` after login: `id`, `username`, `tag`, `setPresence()`, and the API's fields (`_id`, `display_name`, …). |
| `client.application` | `null` before login. After login: `{ id, commands, fetch() }`. `id` is the bot's id. `commands` has `fetch()`, `set(list)`, `create(cmd)`, `edit(id, cmd)` and `delete(id)` for global commands. |
| `client.token` | The token in use, or `null`. |
| `client.generateInvite()` | The link that adds the bot to a server. |
| `client.loginHttp(token?)` | Signs in without a gateway, for a bot that gets interactions over HTTP. See [Interactions](interactions.md#interactions-over-http). |

## Caches

The client fills its caches from the `Ready` packet. Gateway events keep
them up to date.

| Cache | What it holds |
|---|---|
| `client.guilds.cache` | Every server the bot is in (`Guild`). |
| `client.channels.cache` | Every channel the bot can see, including DMs (`TextChannel`, `VoiceChannel`, …). |
| `client.users.cache` | Users seen in `Ready`, messages, members and interactions. |
| `client.emojis.cache` | Custom emojis of the bot's servers (`GuildEmoji`). |
| `guild.members.cache` | Members the bot has seen. |
| `guild.roles.cache` | The server's roles, plus `@everyone`. |
| `guild.channels.cache` | The server's channels and its categories. |
| `channel.messages.cache` | The last `messageCacheSize` messages of the channel. |

Each manager also has `fetch()`, which asks the API:

```js
const guild = await client.guilds.fetch(serverId);
const channel = await client.channels.fetch(channelId);
const user = await client.users.fetch(userId);
const member = await guild.members.fetch(userId);
```

`resolve(idOrObject)` reads the cache only.

### Objects from 2.1.0 methods

`client.channels.fetch()` and `client.users.fetch()` return the discord.js
structure with the API's fields still on it. Code written for 2.1.0 reads
the same values as before. Where a name is both an API field and a
discord.js property, the API field wins. Two names are affected:

- `channel.parent` on a fetched channel is the API's id string. Use `channel.parentId`, or read the channel from `guild.channels.cache`.
- `user.avatar` on a fetched user is the API's file object. Use `user.displayAvatarURL()`.

## The 2.1.0 managers

These managers take ids and return the API's JSON. They are unchanged:

| Manager | Examples |
|---|---|
| `client.messages` | `send(channelId, msg)`, `edit`, `delete`, `bulkDelete`, `react`, `unreact`, `pin`, `pins` |
| `client.members` | `fetch(serverId, userId)`, `fetchAll`, `edit`, `addRole`, `removeRole`, `timeout(serverId, userId, seconds)`, `kick`, `ban`, `unban`, `permissions`, `canManage` |
| `client.roles` | `create`, `edit`, `setPermissions`, `delete` |
| `client.channels` | `fetch`, `create`, `edit`, `delete`, `setPermissions`, `setMemberPermissions`, `createInvite`, `typing` |
| `client.users` | `fetch`, `openDM`, `sendDM` |
| `client.servers` | `fetch`, `ensureCategory`, `editCategory` |
| `client.emojis` | `list`, `fetch`, `find`, `create`, `delete` |
| `client.threads`, `client.forums`, `client.invites`, `client.webhooks`, `client.voice` | threads, forum posts, invites, webhooks, voice tickets |

`client.send(channelId, msg)`, `client.editMessage(...)`, `client.setStatus(text, presence)`
and `client.typing(channelId)` are also still there.

## Differences from Discord

- Zrzur has 9 intents, not 20. Several discord.js names share one bit, so asking for `GuildInvites` also gives every other Servers event.
- There is no AutoModeration intent.
- Numeric Discord intent values are refused.
- `partials` changes nothing.
- There is no sharding: `client.ws.shards` always holds shard `0`.
- `client.application.commands.set(list)` sets global commands only. For one server use `guild.commands.set(list)`.
