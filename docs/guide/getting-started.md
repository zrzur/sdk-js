# Getting started

This page takes you from nothing to a running bot with one slash command. With an AI: copy
[this prompt](prompt-bot.md), add what your bot should do, and it builds the bot by our rules.

## 1. Create the bot

1. Open the Developer Portal at [developers.zrzur.com](https://developers.zrzur.com) and create a bot.
2. Copy its token. The token is a password for your bot. Never put it in code or in git.
3. If the bot needs a privileged intent (`MessageContent`, `GuildMembers` or `GuildPresences`), switch it on for the bot there. See [Client and intents](client-and-intents.md).
4. Add the bot to a test server with the invite link from the bot's settings. After login, `client.generateInvite()` gives the same kind of link (`https://zrzur.com/bot/<bot id>`).

Who can add the bot:

- The person who adds it needs Manage Server in that server.
- A private bot can only be added by its owner.
- The bot gets the default permissions its owner set, through a role of its own. The person adding it can only give permissions they hold themselves, and only if they have Manage Roles. Permissions they can't give are left out.
- A bot that is not verified can be in at most 100 servers. To grow past that, apply for verification in the Developer Portal.

Put the token in an environment variable:

```sh
export ZRZUR_BOT_TOKEN=your-token-here
```

## 2. Install

The SDK needs Node.js 22.3 or newer. It is an ES module.

```sh
npm install @zrzur/sdk
```

Everything for bots comes from `@zrzur/sdk/bot`.

## 3. Register a command

Commands are registered once, not on every start. This script does it with
`REST` and `Routes`.

On Zrzur the application id is the bot's user id. The script reads it from
`/users/@me`, so you do not need to copy it.

```js
// deploy-commands.mjs
import { REST, Routes, SlashCommandBuilder } from "@zrzur/sdk/bot";

const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Replies with Pong!"),
];

const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);

const me = await rest.get(Routes.user()); // the bot's own user
const data = await rest.put(Routes.applicationCommands(me._id), {
  body: commands.map((command) => command.toJSON()),
});
console.log(`Registered ${data.length} commands.`);
```

Run it:

```sh
node deploy-commands.mjs
```

`Routes.applicationCommands(id)` registers global commands.
`Routes.applicationGuildCommands(id, serverId)` registers them for one
server. A `PUT` replaces the whole list. Commands that did not change keep
their ids.

## 4. The first bot

```js
// bot.mjs
import { Client, Events, GatewayIntentBits, MessageFlags } from "@zrzur/sdk/bot";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Ready! Logged in as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "ping") {
    await interaction.reply({ content: "Pong!", flags: MessageFlags.Ephemeral });
  }
});

await client.login(process.env.ZRZUR_BOT_TOKEN);
```

Run it, then type `/ping` in your test server:

```sh
node bot.mjs
```

`client.login()` resolves with the client once the bot is ready.
`clientReady` fires before that.

### The 2.1.0 short form

The 2.1.0 router still works. It needs no `if` chain:

```js
import { Client } from "@zrzur/sdk/bot";

const client = new Client();
client.command("ping", (i) => i.reply("Pong!"));
await client.login(process.env.ZRZUR_BOT_TOKEN);
await client.syncCommands([{ name: "ping", description: "Replies with Pong!" }]);
```

`syncCommands` does the same as the `PUT` above, after login.

## 5. A self-hosted or local server

Zrzur's own servers are the default:

| Option | Default |
|---|---|
| `apiUrl` | `https://api.zrzur.com` |
| `wsUrl` | `wss://events.zrzur.com` |
| `cdnUrl` | `https://cdn.zrzur.com` |

A self-hosted or local server passes its own addresses:

```js
// a local development server
const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  apiUrl: "http://127.0.0.1:14702",
  wsUrl: "ws://127.0.0.1:14703",
});

// a self-hosted server
const selfHosted = new Client({
  intents: [GatewayIntentBits.Guilds],
  apiUrl: "https://api.example.com",
  wsUrl: "wss://events.example.com",
  cdnUrl: "https://files.example.com",
});

const rest = new REST({ api: "http://127.0.0.1:14702" }).setToken(process.env.ZRZUR_BOT_TOKEN);
```

`cdnUrl` is only used to build links to avatars, icons and files. Uploads
find the file server by themselves: the API names it.

## Next steps

- [Slash commands](slash-commands.md) shows options, sub-commands and context menus.
- [Interactions](interactions.md) shows every way to answer.
- [Build a complete bot](complete-bot.md) puts it all together.

## Zrzur specifics

- The application id is the bot's user id (`client.user.id`, or `_id` of `GET /users/@me`).
- Ids are ULIDs (26 characters), not numbers. Do not parse them as numbers.
- There is no OAuth2 URL generator with scopes. `client.generateInvite()` ignores `scopes` and `permissions` and returns the bot's invite link.
