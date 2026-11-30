# Interactions

An interaction is a slash command, a context menu command, a button click,
a menu choice, a submitted form or an autocomplete request. They arrive as
`interactionCreate`.

```js
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "hello") {
    await interaction.reply(`Hello, ${interaction.user.displayName}!`);
  }
});
```

## Type guards

| Guard | True for |
|---|---|
| `isCommand()` | any command |
| `isChatInputCommand()` | a slash command |
| `isContextMenuCommand()` | a user or message command |
| `isUserContextMenuCommand()`, `isMessageContextMenuCommand()` | one kind of context menu |
| `isAutocomplete()` | an autocomplete request |
| `isMessageComponent()` | a button or a menu |
| `isButton()` | a button |
| `isStringSelectMenu()`, `isUserSelectMenu()`, `isRoleSelectMenu()`, `isMentionableSelectMenu()`, `isChannelSelectMenu()` | one kind of menu |
| `isSelectMenu()`, `isAnySelectMenu()` | any menu |
| `isModalSubmit()` | a submitted form |
| `isRepliable()` | everything but autocomplete |
| `isStart()` (Zrzur only) | Start pressed in a DM with the bot |
| `inGuild()`, `inCachedGuild()`, `inRawGuild()` | it came from a server (and whether the server is cached) |

## What an interaction holds

| Property | Notes |
|---|---|
| `id`, `type`, `token`, `applicationId`, `version`, `createdAt`, `createdTimestamp` | |
| `user` | A `User` structure that also has the API's fields (`_id`, `username`, …). |
| `member` | In a server: a `GuildMember` structure with the API's fields. `member.roles` is still the array of role ids, and also has `.cache`, `.add()`, `.remove()` and `.highest`. |
| `guild`, `guildId` | `null` in DMs. |
| `channel`, `channelId` | |
| `client` | The client that got it. |
| `locale` | The user's language. |
| `commandName`, `commandId`, `commandType`, `command` | Commands and autocomplete. |
| `customId`, `values`, `componentType`, `message`, `messageId` | Components. |
| `memberPermissions`, `appPermissions` | What the user and the bot may do here. See [Permissions on interactions](#permissions-on-interactions). |
| `deferred`, `replied`, `ephemeral`, `acknowledged` | State of the answer. |
| `expiresAt` | When the token expires. |

## Options

`interaction.options` is discord.js's option resolver:

```js
const member = interaction.options.getMember("member"); // GuildMember or null
const user = interaction.options.getUser("member", true); // required: throws if missing
const reason = interaction.options.getString("reason") ?? "No reason";
const days = interaction.options.getInteger("days");
```

| Method | Returns |
|---|---|
| `getString(name, required?)` | `string` or `null` |
| `getInteger(name, required?)`, `getNumber(…)` | `number` or `null` |
| `getBoolean(name, required?)` | `boolean` or `null` |
| `getUser(name, required?)` | `User` or `null` |
| `getMember(name)` | `GuildMember` or `null` (outside servers: `null`) |
| `getRole(name, required?)` | `Role` or `null` |
| `getChannel(name, required?, channelTypes?)` | a channel structure or `null` |
| `getMentionable(name, required?)` | a member, user or role |
| `getAttachment(name, required?)` | `Attachment` (`url`, `name`, `size`, `contentType`) or `null` |
| `getSubcommand(required = true)` | the chosen sub-command's name |
| `getSubcommandGroup(required = false)` | the chosen group's name |
| `getFocused(full?)` | autocomplete: the typed text, or `{ name, type, value, focused }` |
| `get(name, required?)` | the raw option `{ name, type, value }` |
| `data` | the options as the API sent them |

Asking for the wrong type (a string option with `getInteger`) throws a
`TypeError`.

2.1.0 short forms: `interaction.option(name)` (the raw value, found inside
sub-commands too), `interaction.subcommand`, `interaction.attachment(name)`,
`interaction.attachmentUrl(name)` and `interaction.downloadAttachment(name)`.

## Answering

Every interaction must get one first answer within **3 seconds**. After it,
the token stays valid for **15 minutes** for edits and follow-ups.

| Method | What it does |
|---|---|
| `reply(contentOrOptions)` | A new message as the answer. |
| `deferReply({ flags? })` | Shows "thinking…" now. Finish with `editReply`. Short form: `defer()`. |
| `editReply(contentOrOptions)` | Edits the answer (or finishes a deferred one). |
| `followUp(contentOrOptions)` | Another message after the first answer. Up to 5. |
| `deleteReply(messageId?)` | Deletes the answer, or a follow-up by id. |
| `fetchReply(messageId?)` | The channel message the answer became. |
| `editFollowUp(id, …)`, `deleteFollowUp(id)` | Change one follow-up. |
| `update(options)` | Components only: changes the message the component is on. |
| `deferUpdate()` | Components only: acknowledge now, change the message later with `editReply`. |
| `showModal(modal)` | Opens a form. See [Modals](modals.md). |
| `respond(choices)` | Autocomplete only. |

The options of `reply`, `editReply`, `followUp` and `update` are `content`,
`embeds`, `components`, `flags` (or `ephemeral: true`), `allowedMentions`
and `tts`.

```js
await interaction.deferReply();
const result = await doSlowWork();
await interaction.editReply({ content: "Done!", embeds: [resultEmbed(result)] });
await interaction.followUp({ content: "Only you see this.", flags: MessageFlags.Ephemeral });
```

Answering twice throws `InteractionAlreadyRepliedError`. `editReply`,
`followUp` or `deleteReply` before the first answer throws
`InteractionNotRepliedError`. A late answer fails with an `ApiError` whose
code is `InteractionExpired`.

### Ephemeral answers

`flags: MessageFlags.Ephemeral` (or `ephemeral: true`) makes the answer
visible to the user only. It works on `reply`, `deferReply` and `followUp`.
A private answer is never a channel message.

### The sent message

`reply` resolves with an `InteractionResponse` (`edit()`, `delete()`,
`fetch()`, `createMessageComponentCollector()`, `awaitMessageComponent()`).

To get the message itself:

```js
const response = await interaction.reply({ content: "Pong!", withResponse: true });
const message = response.resource.message; // a Message, or null

const message2 = await interaction.fetchReply();
```

Zrzur's answer to the callback does not include the message. The SDK waits
(up to 5 seconds) for the message to arrive over the gateway. So:

- the bot needs to receive the channel's messages (`GatewayIntentBits.GuildMessages`);
- for a private answer the message is `null`, and `fetchReply()` throws;
- after `deferReply`, `resource.message` is always `null`.

`fetchReply: true` (the older discord.js option) resolves with the message
directly.

`followUp` and `editReply` resolve with the message as the API returns it
(plain JSON with `_id`), not a `Message` structure.

## Buttons and menus

```js
if (interaction.isButton() && interaction.customId === "count") {
  await interaction.update({ content: "Clicked!", components: [] });
}

if (interaction.isStringSelectMenu()) {
  await interaction.reply(`You picked ${interaction.values.join(", ")}`);
}

if (interaction.isUserSelectMenu()) {
  const users = interaction.users; // Collection of User
}
```

For user, role, channel and mentionable menus, `interaction.users`,
`members`, `roles` and `channels` hold what was picked.

`interaction.message` is the message the component is on. Its
`components` are the ones the bot last gave it in this process. After a
restart that list is empty; call `await interaction.message.fetch()`.

## Autocomplete

```js
const CITIES = ["Amman", "Beirut", "Berlin", "Cairo", "Vienna"];

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isAutocomplete()) return;
  const focused = interaction.options.getFocused().toLowerCase();
  await interaction.respond(
    CITIES.filter((c) => c.toLowerCase().startsWith(focused)).map((c) => ({ name: c, value: c })),
  );
});
```

`respond` sends up to 25 suggestions. It must be the only answer.

## Context menu commands

```js
if (interaction.isUserContextMenuCommand()) {
  const user = interaction.targetUser; // User
  const member = interaction.targetMember; // GuildMember or null
}

if (interaction.isMessageContextMenuCommand()) {
  let message = interaction.targetMessage; // the cached Message, or a partial one
  if (message.partial) message = await message.fetch();
}
```

`interaction.targetId` is the id in both cases.

## Permissions on interactions

`interaction.memberPermissions` is a frozen `PermissionsBitField` with what
the user may do in this channel. `interaction.appPermissions` is the same
for the bot.

```js
import { PermissionFlagsBits } from "@zrzur/sdk/bot";

if (!interaction.memberPermissions.has(PermissionFlagsBits.BanMembers)) {
  return interaction.reply({ content: "You can't ban members.", flags: MessageFlags.Ephemeral });
}
```

For 2.1.0 code, the field still acts as a number in arithmetic and in JSON:
`interaction.memberPermissions & Permissions.BanMembers` works. The 2.1.0
helper `interaction.has(bits, "member" | "app")` is also there.

## Interactions over HTTP

A bot can get its interactions over HTTP instead of the gateway. Zrzur signs
each request. The SDK checks the signature, answers Zrzur's `Ping`, refuses
replays, and passes each interaction to your listeners and router.

```js
import { Client, Events } from "@zrzur/sdk/bot";

const client = new Client();
client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand()) await interaction.reply("Hello over HTTP!");
});

await client.loginHttp(process.env.ZRZUR_BOT_TOKEN);
await client.listen({
  secret: process.env.ZRZUR_SIGNING_SECRET,
  port: 8787,
  path: "/interactions", // the default
});
```

- `client.loginHttp(token)` signs in without a gateway. Other events do not arrive.
- `client.listen({ secret, port, hostname?, path? })` starts a small Node HTTP server and resolves with it.
- `client.httpHandler({ secret })` returns a `(request: Request) => Promise<Response>` function for your own server or framework (any runtime with `Request` and `Response`).
- Answers still go through the normal callback route, so `reply`, `deferReply` and the rest work the same.
- The signing secret proves that requests come from Zrzur. Keep it in the environment, like the token.

Lower-level helpers are exported too: `verifySignature`, `DeliveryLog`,
`createInteractionHandler`, `serveInteractions` and
`SIGNATURE_TOLERANCE_SECONDS` (300). A request older or newer than that is
refused.

## The 2.1.0 router

The router still works next to `interactionCreate`. Listeners and
collectors see each interaction first; then the router runs the matching
handler.

```js
client.command("ping", (i) => i.reply("Pong!"), { cooldown: 5 }); // seconds, per user
client.component("ticket:", (i) => i.reply(`Ticket ${i.customId.split(":")[1]}`));
client.component(/^vote-/, (i) => i.deferUpdate());
client.modal("feedback", (i) => i.reply(`Thanks: ${i.field("text")}`));
client.autocomplete("city", "name", (i) => [{ name: "Cairo", value: "cairo" }]);
```

- `command(name, handler, { cooldown })` handles slash and context menu commands. A second use inside the cooldown gets a private "please wait" answer.
- `component(matcher, handler)` and `modal(matcher, handler)` take a string, a `RegExp` or a function. A string that ends in `:` matches every custom id that starts with it.
- `autocomplete(command, option, handler)` returns the choices; the router calls `respond` for you.

## Differences from Discord

- Interaction answers and follow-ups carry no files. Passing `files` throws. Answer first, then `interaction.channel.send({ files })`.
- `allowedMentions` other than `repliedUser` is not supported. It warns once.
- `tts` is not supported. It warns once.
- Zrzur does not return the answer's message. `withResponse` and `fetchReply` wait for it on the gateway, and give `null` for private answers.
- `followUp` and `editReply` resolve with the API's JSON, not a `Message`.
- `interaction.guildLocale` is always `null`: Zrzur servers have no language.
- `interaction.entitlements` is always empty. `commandGuildId` is always `null`.
