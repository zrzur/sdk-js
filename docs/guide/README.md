# @zrzur/sdk bot guide

This guide covers `@zrzur/sdk/bot`, version 2.2.0. Version 2.2.0 adds the
bot `Client` with its events, structures, builders and managers. Every 2.1.0
API still works.

```js
import { Client, GatewayIntentBits } from "@zrzur/sdk/bot";
```

Each page ends with a "Zrzur specifics" section. It lists the options Zrzur
does not have and the places where Zrzur works in its own way.

Limits, permissions and errors in this guide come from the Zrzur server's
code. Where the 2.2.0 SDK has no helper for something the server can do,
the page shows the REST call or the raw gateway packet instead.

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
15. [Gateway and production](gateway-and-production.md): resume, reconnect, close codes, shards, voice, running a bot safely.
16. [Server features](server-features.md): scheduled events, tournaments, teams and tickets through REST and raw packets.
17. [Build a complete bot](complete-bot.md): a moderation and utility bot, step by step.
18. [API reference index](api-reference.md): every route a bot can call, with the permission it needs, and the routes that refuse bots.
19. [Activities](activities.md): a web page that people open together in a voice room. First game in five minutes.
    [Moving an activity](moving-an-activity.md): what you change, and every command and event.
    [A professional game](activities-professional.md): engines, files, input, network, saving, review.
20. Prompts for AI, to copy: [build a game](prompt-activity.md), [build a bot](prompt-bot.md) and [both in one project](prompt-game-and-bot.md), with our rules in them.

## Words used in this guide

| Word in the API | What it is on Zrzur |
|---|---|
| guild | server |
| id | ULID (a 26-character id, such as `01J9ZX3K4M5N6P7Q8R9S0T1V2W`) |
| role position | role rank (a lower rank number is a higher role) |
| category channel | server category (not a channel on Zrzur) |
