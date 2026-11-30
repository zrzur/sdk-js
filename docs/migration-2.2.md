# Moving from 2.1 to 2.2

2.2.0 adds the `Client` API to `@zrzur/sdk/bot`: events with structures, managers and caches, builders with setters, `REST` and `Routes`. Nothing is removed or renamed, and nothing is deprecated: a bot built on 2.1.0 runs on 2.2.0 unchanged. You can move to the new style one piece at a time, or not at all.

## What stays exactly the same

- The router: `client.command`, `client.component`, `client.modal`, `client.autocomplete` and `client.on("start")`.
- The listeners `client.onMessage`, `onMemberJoin`, `onMemberLeave` and `onReaction`, and `client.on("Message")` with the other packet names. They still receive the plain API objects.
- The managers: `client.messages`, `members`, `roles`, `servers`, `voice`, `webhooks`, `threads`, `forums`, `invites`. Same arguments, same results.
- `client.send`, `client.editMessage`, `syncCommands`, `fetchCommands`, `createCommand`, `editCommand`, `deleteCommand`, `setStatus`, `typing`, `login`, `loginHttp`, `listen`, `httpHandler` and `destroy`.
- The short builders, `new SlashCommandBuilder("name", "description").string(...)` and `new EmbedBuilder().title(...)`, give the same JSON.
- `Intents`, `Permissions` and `Permission`, the core `Api` and `Gateway`, `ApiError`, and the `@zrzur/sdk/solid` client.

## What gained something

These 2.1.0 objects are now structures as well. Every field they had keeps its value, and `JSON.stringify` writes the same JSON:

| 2.1.0 | Now also |
|---|---|
| `client.user` | a `ClientUser`: `tag`, `setPresence()`, `setActivity()`, `displayAvatarURL()` |
| `client.channels.fetch(id)` | a `TextChannel`, `DMChannel`, …: `send()`, `messages`, `permissionsFor()` |
| `client.users.fetch(id)` | a `User`: `send()`, `tag`, `createDM()` |
| `interaction.user` | a `User` |
| `interaction.member` | a `GuildMember`. `member.roles` is still the array of role ids, and also has `.cache`, `.add()`, `.remove()` and `.highest` |
| `interaction.message` | a `Message`: `edit()`, `delete()`, `react()` |
| `interaction.users`, `.members`, `.roles`, `.channels` | `Collection`s (still `Map`s) of structures |
| `interaction.memberPermissions`, `.appPermissions` | `PermissionsBitField`s: `.has(PermissionFlagsBits.BanMembers)`. In arithmetic and JSON they are still the number (`i.memberPermissions & Permissions.X` works) |
| `client.rest` | a `REST`: `client.rest.put(Routes.applicationCommands(id), { body })` works as well as `client.rest.put(path, body)` |
| `Events` | the full list of event names (it was `{ InteractionCreate }`) |
| `ChannelType` | every kind (`DM`, `GroupDM`, `GuildCategory`, `PublicThread`, `GuildForum`); the old values are unchanged |
| `MessageFlags` | `IsComponentsV2` (accepted; layout blocks need no flag) |
| `ApiError` | `code` (the same as `type`) and `rawError` (the same as `body`) |

`client.channels.fetch` and `client.users.fetch` now also put the result in their caches.

## Small differences you might notice

- **Prototypes.** The objects in the table above are class instances now, not plain objects. `assert.deepStrictEqual(member.roles, ["…"])` compares prototypes and fails; compare `[...member.roles]` or the JSON instead. Values, `Array.isArray` and `JSON.stringify` are unchanged.
- **Permissions.** `typeof interaction.memberPermissions` is `"object"`, not `"number"`. Comparing with `===` to a number needs `Number(...)` first.
- **Intents.** Interactions always arrive now. If your bot passed `intents` without `Intents.Interactions`, interaction events now reach it; with no handlers, nothing changes.
- **Ready.** `login()` now fills the caches (`client.guilds.cache`, …) from `Ready` before it resolves.
- **TypeScript only.** In `@zrzur/sdk/bot`, the type names `Message`, `User`, `Role` and `Webhook` now name the structure classes. The API types are `APIMessage`, `APIUser`, `APIRole` and `APIWebhook`. If you annotated 2.1.0 objects with the old names, rename the annotations. JavaScript is not affected, and `Member`, `Presence` and the other type names are unchanged.
- **Build.** The TypeScript target module is `es2022`; the output is still plain ESM.

## Mixing the two styles

```js
import { Client, Events, GatewayIntentBits, Intents } from "@zrzur/sdk/bot";

const client = new Client({ intents: [GatewayIntentBits.Guilds, Intents.ServerMessages] });

client.command("hello", (i) => i.reply("Hello!")); // 2.1.0
client.on(Events.MessageCreate, async (message) => {
  // 2.2.0 events
  if (message.content === "!ping") await message.reply("pong");
});

await client.login(process.env.ZRZUR_BOT_TOKEN);
```
