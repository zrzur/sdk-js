# @zrzur/sdk bot guide

This guide covers `@zrzur/sdk/bot`, version 2.2.0. Version 2.2.0 adds an API
that works like discord.js v14. Every 2.1.0 API still works. Most discord.js
bots run after you change one line:

```js
// before
import { Client, GatewayIntentBits } from "discord.js";
// after
import { Client, GatewayIntentBits } from "@zrzur/sdk/bot";
```

Zrzur is not Discord. Each page ends with a "Differences from Discord"
section. It lists what Zrzur lacks or does another way.

## Pages

1. [Getting started](getting-started.md): create a bot, install the SDK, register commands and run a first bot.
2. [Client and intents](client-and-intents.md): `Client` options, `GatewayIntentBits`, login, caches.
3. [Events](events.md): every event the client emits, where it comes from, and the events Zrzur never sends.
4. [Slash commands](slash-commands.md): `SlashCommandBuilder`, options, sub-commands, context menus, registering.
5. [Interactions](interactions.md): replying, deferring, ephemeral answers, options, autocomplete, HTTP interactions.
6. [Components](components.md): buttons, select menus, layout blocks and component collectors.
7. [Modals](modals.md): forms with text inputs, menus, check boxes, radio groups and file uploads.
8. [Messages and embeds](messages-and-embeds.md): sending, files, replies, polls, `EmbedBuilder`, the `Message` structure, formatters.
9. [Permissions](permissions.md): `PermissionFlagsBits`, `PermissionsBitField`, how Zrzur computes permissions, overwrites.
10. [Roles and members](roles-and-members.md): `Guild`, `GuildMember`, `Role`, bans and moderation.
11. [Channels and threads](channels-and-threads.md): channel types, categories, voice, forums, threads, DMs.
12. [Reactions, emojis and webhooks](reactions-emojis-webhooks.md): reactions and their collectors, custom emojis, webhooks.
13. [Presence](presence.md): the bot's status and the presence of users.
14. [REST and rate limits](rest-and-rate-limits.md): `REST`, every `Routes` helper, errors, rate limits.
15. [Gateway and production](gateway-and-production.md): resume, reconnect, shards, voice, running a bot safely.
16. [Build a complete bot](complete-bot.md): a moderation and utility bot, step by step.

## Words used in this guide

| discord.js word | Zrzur word |
|---|---|
| guild | server |
| snowflake | ULID (a 26-character id, such as `01J9ZX3K4M5N6P7Q8R9S0T1V2W`) |
| role position | role rank (a lower rank number is a higher role) |
| category channel | server category (not a channel on Zrzur) |
