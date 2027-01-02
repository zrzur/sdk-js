<!-- zrzur-publication -->
<p align="center">
  <a href="https://developers.zrzur.com"><img src="https://zrzur.com/brand/favicon.svg" alt="Zrzur" width="96"></a>
</p>

<h1 align="center">@zrzur/sdk</h1>

<p align="center">The official Zrzur library for bots and apps in JavaScript and TypeScript.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@zrzur/sdk"><img src="https://img.shields.io/npm/v/@zrzur/sdk" alt="npm version"></a>
  <a href="https://github.com/zrzur/sdk-js/releases/latest"><img src="https://img.shields.io/github/v/release/zrzur/sdk-js?label=release" alt="Latest release"></a>
  <a href="https://github.com/zrzur/sdk-js/blob/main/LICENSE"><img src="https://img.shields.io/github/license/zrzur/sdk-js" alt="License: MIT"></a>
  <a href="https://github.com/zrzur/sdk-js/actions/workflows/ci.yml"><img src="https://github.com/zrzur/sdk-js/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
</p>

<p align="center">
  <a href="https://zrzur.com">Website</a> ·
  <a href="https://app.zrzur.com">Open the app</a> ·
  <a href="https://developers.zrzur.com">Developers</a> ·
  <a href="https://github.com/zrzur/sdk-js/releases">Every release</a> ·
  <a href="https://zrzur.cc/zrzur">Official server</a> ·
  <a href="https://github.com/zrzur/zrzur">Zrzur on GitHub</a>
</p>

## What is this

`@zrzur/sdk` is the official library for building [Zrzur](https://zrzur.com) bots and apps in JavaScript and TypeScript. It talks to the [Zrzur backend](https://github.com/zrzur/backend) over HTTP and WebSocket. The [web app](https://github.com/zrzur/web) is built on its reactive client, and games on the same computer tell the [desktop app](https://github.com/zrzur/native) what the person is doing through its `rpc` entry point. It works with zrzur.com and with any instance run from [self-hosted](https://github.com/zrzur/self-hosted).

## Features

- **A complete bot client.** The bot entry point, `@zrzur/sdk/bot`, gives you `Client`, `GatewayIntentBits`, `Events`, `REST` and `Routes`, `SlashCommandBuilder`, `EmbedBuilder`, buttons, menus and modals, collectors, `PermissionFlagsBits`, caches and managers. Options Zrzur does not have warn once or throw, and say what to use instead; the [guide](docs/guide/README.md) lists them on each page.
- **The whole platform.** It covers messages, embeds, buttons and menus, layout blocks, modals, slash and context menu commands, and autocomplete. It also covers roles and permissions, moderation, channels, threads and forums, reactions, emojis, DMs, webhooks, presence, polls and interactions over HTTP.
- **Typed and reliable.** Every API route is typed from Zrzur's OpenAPI document. Rate limits are respected and the gateway resumes after a drop, so missed events arrive.
- **Also for apps.** The reactive client the Zrzur app is built on is `@zrzur/sdk/solid`.

## Getting started

### Installation

Node.js 22.3 or newer is required (Deno 2.2+ works too).

```sh
npm install @zrzur/sdk
yarn add @zrzur/sdk
pnpm add @zrzur/sdk
bun add @zrzur/sdk
```

The package is ESM, ships TypeScript types, and has no native dependencies.

### Example usage

Create an application in the Zrzur Developer Portal ([how](https://developers.zrzur.com/applications)), copy its token and add the bot to a server. Keep the token in an environment variable, never in code.

Register a slash command against the Zrzur API:

```js
import { REST, Routes } from "@zrzur/sdk/bot";

const commands = [
  {
    name: "ping",
    description: "Replies with Pong!",
  },
];

const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);

try {
  console.log("Started refreshing application (/) commands.");

  await rest.put(Routes.applicationCommands(process.env.ZRZUR_BOT_ID), { body: commands });

  console.log("Successfully reloaded application (/) commands.");
} catch (error) {
  console.error(error);
}
```

Afterwards we can create a quite simple example bot:

```js
import { Client, Events, GatewayIntentBits } from "@zrzur/sdk/bot";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on(Events.ClientReady, (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}!`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === "ping") {
    await interaction.reply("Pong!");
  }
});

client.login(process.env.ZRZUR_BOT_TOKEN);
```

```sh
ZRZUR_BOT_TOKEN=YOUR_BOT_TOKEN ZRZUR_BOT_ID=YOUR_BOT_ID node bot.mjs
```

A self-hosted Zrzur takes its addresses as options: `new REST({ api })` for the REST client, and `new Client({ apiUrl, wsUrl, cdnUrl })` for the bot.

The 2.1.0 style, with `client.command("ping", (i) => i.reply("Pong!"))`, `client.onMessage`, `client.messages.send(channelId, …)` and `syncCommands`, keeps working unchanged. The two styles mix freely. See [the migration notes](docs/migration-2.2.md).

## Documentation

- [Guide](docs/guide/README.md): every feature, and how to build a complete bot.
- [API reference index](docs/guide/api-reference.md): every route a bot can call, with the permission it needs.
- [Examples](examples/):
  - The `Client` API: [`examples/client/`](examples/client/).
  - 2.1.0 style: moderation, tickets, polls, roles, welcome messages, interactions over HTTP.
  - Without this library, in JavaScript and Python.
- [Zrzur developer documentation](https://developers.zrzur.com): the Bot API, gateway, rate limits and errors.

## Entry points

| Import | What | SolidJS |
|---|---|---|
| `@zrzur/sdk/bot` | Bots: the `Client`, builders, structures, REST, plus the 2.1.0 router and managers | no |
| `@zrzur/sdk/activities` | Web pages in a voice room or a chat: `joinRoom`, `RoomApp`. One file, browser only ([guide](docs/guide/activities.md)) | no |
| `@zrzur/sdk/activities/server` | The server of such a page, ready made: `serveActivity`. Node.js only | no |
| `@zrzur/sdk/activities/test-room` | Tries an activity on your computer, for tests of your own. On the command line: `zrzur-activity dev` | no |
| `@zrzur/sdk` | Core: `Api` (typed HTTP client), `Gateway` (WebSocket), `ApiError`, the `API` types, protocol events, permissions, `Intents` | no |
| `@zrzur/sdk/solid` | The reactive `Client` the Zrzur app uses (users, servers, channels, messages…); re-exports the core | yes |
| `@zrzur/sdk/solid/voiceExtras` | Voice helpers for apps | yes |
| `@zrzur/sdk/rpc` | Rich presence for games and apps on the same computer (Node.js) | no |

SolidJS (`solid-js`, `@solid-primitives/map`, `@solid-primitives/set`) is an optional peer dependency. It is needed only for `@zrzur/sdk/solid`; bots never download it.

### Core

```js
import { Api, ApiError, Gateway, Intents } from "@zrzur/sdk";

const api = new Api({
  baseURL: "https://api.zrzur.com",
  authentication: { bot: process.env.ZRZUR_BOT_TOKEN },
});

const me = await api.get("/users/@me"); // typed
await api.post(`/channels/${channelId}/messages`, { content: "Hi" });

try {
  await api.delete(`/servers/${serverId}/bans/${userId}`);
} catch (error) {
  if (error instanceof ApiError) console.log(error.status, error.type, error.detail);
}

const gateway = new Gateway({ intents: Intents.Default, resume: true });
gateway.on("event", (packet) => console.log(packet.type));
gateway.connect("wss://events.zrzur.com", process.env.ZRZUR_BOT_TOKEN);
```

`src/api/` is generated from `api/openapi.json`, the server's OpenAPI document:

- `pnpm api:generate` regenerates it.
- `pnpm api:check` fails when it is stale.

The protocol is plain HTTP and WebSocket. [`examples/hello-raw.mjs`](examples/hello-raw.mjs) and [`examples/python/hello.py`](examples/python/hello.py) use it without this library.

## What is where

| Folder or file | What it is |
| --- | --- |
| [`src/`](https://github.com/zrzur/sdk-js/blob/main/src) | The library |
| [`api/`](https://github.com/zrzur/sdk-js/blob/main/api) | The server's API description, which part of the library is generated from |
| [`examples/`](https://github.com/zrzur/sdk-js/blob/main/examples) | Small bots to start from, in JavaScript and Python |
| [`docs/`](https://github.com/zrzur/sdk-js/blob/main/docs) | The guide, how to move to version 2.2, licences and changes |
| [`test/`](https://github.com/zrzur/sdk-js/blob/main/test) | Tests |
| [`scripts/`](https://github.com/zrzur/sdk-js/blob/main/scripts) | Generates the API part, and checks published files |
| [`.github/`](https://github.com/zrzur/sdk-js/blob/main/.github) | Checks that run on GitHub, how to contribute, and how to report a security problem |
| [`package.json`](https://github.com/zrzur/sdk-js/blob/main/package.json), [`pnpm-lock.yaml`](https://github.com/zrzur/sdk-js/blob/main/pnpm-lock.yaml), [`tsconfig.json`](https://github.com/zrzur/sdk-js/blob/main/tsconfig.json), [`eslint.config.js`](https://github.com/zrzur/sdk-js/blob/main/eslint.config.js), [`.prettierrc`](https://github.com/zrzur/sdk-js/blob/main/.prettierrc) | The packages and the settings of the tools |
| [`PUBLIC_SOURCE_MANIFEST.json`](https://github.com/zrzur/sdk-js/blob/main/PUBLIC_SOURCE_MANIFEST.json) | The list of reviewed files; `scripts/publication_guard.py` checks it |
| [`CHANGELOG.md`](https://github.com/zrzur/sdk-js/blob/main/CHANGELOG.md) | What changed in every version |
| [`LICENSE`](https://github.com/zrzur/sdk-js/blob/main/LICENSE), [`NOTICE`](https://github.com/zrzur/sdk-js/blob/main/NOTICE) | The licence, and where the code comes from |

## Development

```sh
git clone https://github.com/zrzur/sdk-js.git
cd sdk-js
corepack enable
pnpm install --frozen-lockfile
pnpm typecheck
pnpm lint
pnpm test        # builds, then runs the unit tests
```

The tests run against a fake Zrzur whose routes and fields are checked against the OpenAPI document.

## Releases and changelog

- What changed: [CHANGELOG.md](https://github.com/zrzur/sdk-js/blob/main/CHANGELOG.md). Release notes: [GitHub Releases](https://github.com/zrzur/sdk-js/releases). Package: [npm](https://www.npmjs.com/package/@zrzur/sdk).
- The npm package follows [semantic versioning](https://semver.org/), for example `2.2.0`: a new major version only for breaking changes.
- The repository also carries the Zrzur product tags, in the form **YY.M.N** (the year, the release line within that year, and the release in that line, for example `v26.3.0`). They mark the SDK source that ships with each Zrzur release.
- `main` is the released version; `beta` is what comes next.

## Contributing

Read [CONTRIBUTING.md](https://github.com/zrzur/sdk-js/blob/main/.github/CONTRIBUTING.md) first. Open pull requests into `beta`, keep changes focused and keep the attribution. This project follows the [Code of Conduct](https://github.com/zrzur/.github/blob/main/CODE_OF_CONDUCT.md).

## Security

Do not open a public issue for a security problem. Follow [SECURITY.md](https://github.com/zrzur/sdk-js/blob/main/.github/SECURITY.md).

## License

MIT, see [LICENSE](LICENSE). The app client is based on stoat.js © Pawel Makles and contributors.

Zrzur is an independent chat platform based on the open-source Stoat software (formerly Revolt). The Stoat server is licensed under AGPL-3.0 or later and its apps under AGPL-3.0 only; this library is MIT-licensed.

Zrzur is not affiliated with Stoat, stoat.chat or Revolt Platforms Ltd, so please don't report Zrzur issues to the Stoat team.

See [NOTICE](NOTICE) and [MODIFICATIONS.md](docs/MODIFICATIONS.md).

## Links

- Website: https://zrzur.com
- Web app: https://app.zrzur.com
- Developers: https://developers.zrzur.com
- Official server: https://zrzur.cc/zrzur
- Issues: https://github.com/zrzur/sdk-js/issues
- Other repositories: [backend](https://github.com/zrzur/backend) · [web](https://github.com/zrzur/web) · [native](https://github.com/zrzur/native) · [mobile](https://github.com/zrzur/mobile) · [self-hosted](https://github.com/zrzur/self-hosted) · [website](https://github.com/zrzur/website)
