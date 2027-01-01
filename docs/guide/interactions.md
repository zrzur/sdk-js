# Interactions

An interaction is a slash command, a context menu command, a button click,
a menu choice, a submitted form, an autocomplete request, or Start in a DM
with the bot. They arrive as `interactionCreate`, only at the bot they are
for. They need the `Interactions` intent, which the SDK always adds.

The wire `type` is one of `Command`, `Component`, `ModalSubmit`,
`Autocomplete` and `Start`.

Interactions happen in server channels and in a person's DM with the bot.
Before it reaches your bot, the server checks that the person can see the
channel (and, for commands, send messages there), that your bot is in the
server and can see the channel, the command's rules, and every option and
value. If your bot uses the gateway and is not connected, the person gets
an "app offline" error at once.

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
| `isStart()` (Zrzur only) | Start pressed in a DM with the bot. See [Start](#start-in-a-dm). |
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
| `locale` | The user's language, if their app sent it (up to 16 characters). |
| `commandName`, `commandId`, `commandType`, `command` | Commands and autocomplete. |
| `customId`, `values`, `componentType`, `message`, `messageId` | Components. |
| `memberPermissions`, `appPermissions` | What the user and the bot may do here. See [Permissions on interactions](#permissions-on-interactions). |
| `deferred`, `replied`, `ephemeral`, `acknowledged` | State of the answer. |
| `expiresAt` | When the token expires. `raw.respond_by` is the deadline for the first answer. |
| `raw` | The interaction as the API sent it. |

A bot without the `GuildPresences` intent sees no online state, status or
activities of the people in an interaction.

## Options

`interaction.options` reads the options the user filled in:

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

Every interaction must get one first answer within **3 seconds**. After
that the person sees that the bot did not answer. The token stays valid for
**15 minutes** from the interaction's creation, for edits, follow-ups and
for the person to send a form you opened.

The first answer is one callback (`POST /interactions/{id}/{token}/callback`).
Its `type` is one of:

| Callback type | SDK method | Allowed for |
|---|---|---|
| `Message` | `reply` | everything but autocomplete |
| `DeferredMessage` | `deferReply` | everything but autocomplete |
| `UpdateMessage` | `update` | components, and forms opened from a component |
| `DeferredUpdate` | `deferUpdate` | components, and forms opened from a component |
| `Modal` | `showModal` | commands and components (not forms, not autocomplete) |
| `AutocompleteResult` | `respond` | autocomplete only |
| `LaunchActivity` | `launchActivity` | everything but autocomplete |

The callback routes need no bot token: the interaction's token is the key.

| Method | What it does |
|---|---|
| `reply(contentOrOptions)` | A new message as the answer. |
| `deferReply({ flags? })` | Shows "thinking…" now. Finish with `editReply`. Short form: `defer()`. |
| `editReply(contentOrOptions)` | Edits the answer (or finishes a deferred one). After `update` or `deferUpdate` it edits the component's message. |
| `followUp(contentOrOptions)` | Another message after the first answer (or while it is deferred). Up to 5 per interaction. |
| `deleteReply(messageId?)` | Deletes the answer, or a follow-up by id. |
| `fetchReply(messageId?)` | The channel message the answer became. |
| `editFollowUp(id, …)`, `deleteFollowUp(id)` | Change one follow-up. |
| `update(options)` | Components only: changes the message the component is on. |
| `deferUpdate()` | Components only: acknowledge now, change the message later with `editReply`. |
| `showModal(modal)` | Opens a form. See [Modals](modals.md). |
| `respond(choices)` | Autocomplete only. |
| `launchActivity()` | Opens the bot's activity for the person who pressed. See [Activities](activities.md). |

The options of `reply`, `editReply`, `followUp` and `update` are `content`,
`embeds`, `components`, `flags` (or `ephemeral: true`), `allowedMentions`
and `tts`. On the wire an answer has only `content`, `embeds`, `components`
and `ephemeral`. A new answer must not be empty. An edit may change only
some parts; `components: []` removes the components.

Answers follow the rules of normal messages: the same length limits, link
checks and component rules. A public answer is a normal channel message from
the bot, sent with the bot's own permissions: it needs Send Messages, and
Send Embeds for embeds. If the server refuses a public answer (for example,
the bot may not write there), the interaction is not used up, and a private
answer still works.

```js
await interaction.deferReply();
const result = await doSlowWork();
await interaction.editReply({ content: "Done!", embeds: [resultEmbed(result)] });
await interaction.followUp({ content: "Only you see this.", flags: MessageFlags.Ephemeral });
```

Answering twice throws `InteractionAlreadyRepliedError`. `editReply`,
`followUp` or `deleteReply` before the first answer throws
`InteractionNotRepliedError`. A late answer fails with an `ApiError` whose
code is `InteractionExpired`. If another process already answered, the API
answers `InteractionAlreadyAcknowledged`. A sixth follow-up fails with
`TooManyFollowups`. An interaction answered with a form takes no
follow-ups.

If the first answer gets a 429, the SDK waits only when the answer would
still arrive before the deadline.

### Ephemeral answers

`flags: MessageFlags.Ephemeral` (the value `64`), or `ephemeral: true`,
makes the answer visible to the user only. The SDK sends it as
`ephemeral: true`. It works on `reply`, `deferReply` and `followUp`.

- A private answer is never a channel message. Only that person's apps get
  it, as an `EphemeralMessageCreate` event. Your bot does not.
- After `deferReply`, the final answer keeps the choice made when
  deferring. `ephemeral` on `editReply` changes nothing.
- A private answer can have content, embeds and components. Embeds with
  uploaded media are refused.
- Buttons and menus on a private answer work. Their interactions have
  `message.ephemeral` (raw: `message_ephemeral`) set.
- `editReply`, `editFollowUp`, `deleteReply` and `deleteFollowUp` work on
  private messages too. A deleted private message reaches the person as
  `EphemeralMessageDelete`.
- A private answer is kept only with the interaction. Edit it while the
  token is valid.

### The sent message

`reply` resolves with an `InteractionResponse` (`edit()`, `delete()`,
`fetch()`, `createMessageComponentCollector()`, `awaitMessageComponent()`).

To get the message itself:

```js
await interaction.reply("Pong!");
const message = await interaction.fetchReply(); // a Message
```

`reply({ …, withResponse: true })` resolves with
`{ interaction, resource: { message } }` instead. In TypeScript, narrow its
result before reading `resource`: the declared return type is a union.

Zrzur's answer to the callback does not include the message. The SDK waits
(up to 5 seconds) for the message to arrive over the gateway. So:

- the bot needs to receive the channel's messages (`GatewayIntentBits.GuildMessages`);
- for a private answer the message is `null`, and `fetchReply()` throws;
- after `deferReply`, `resource.message` is always `null`.

`fetchReply: true` (the older option) resolves with the message
directly.

`followUp` resolves with the API's answer `{ _id, ephemeral }`: the new
message's id and whether it is private. Keep `_id` to edit or delete that
follow-up later.

`editReply` gets no message from the API. It resolves with the answer's
`Message` when the gateway already brought it, else with `undefined`.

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
`members`, `roles` and `channels` hold what was picked. `values` holds the
picked ids (or, for string menus, the option values).

Before a click reaches your bot, the server checks that the component
still exists on the message, is not disabled, is not a link button, and
that the person passes its `restrict` list. It checks the number of
values, that they are unique, and that each is one of the options (or an
id the person can see). On an answer to a command, the command's
permission rules also decide who may click.

Clicks on a message sent by a webhook go to the bot that made the
webhook. Clicks on a server's own ticket messages go to the server's
ticket bot.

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

`respond` sends up to 25 suggestions. It must be the only answer, within
3 seconds. Each suggestion's `name` is 1 to 100 characters. Its `value`
must fit the option: a string of 1 to 100 characters for string options, a
whole number for integer options, any finite number for number options.
The partly typed text is at most 100 characters. Other options the person
already filled in are in `interaction.options` too.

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

`interaction.targetId` is the id in both cases. A message command only
works on a message of the same channel.

## Start in a DM

When a person presses Start in their DM with your bot, an interaction of
type `Start` arrives. If they came through a bot link with `?start=…`,
`interaction.startPayload` holds that text (1 to 64 characters of `A-Z`,
`a-z`, `0-9`, `_` and `-`), else `null`.

```js
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isStart()) return;
  const ref = interaction.startPayload ?? "none";
  await interaction.reply(`Welcome! You came from: ${ref}`);
});
```

From then on the bot may write to the person in that DM. Before Start (or
a message from them), a bot can only answer interactions there. A blocked
bot gets nothing. This needs the instance's bot DMs feature.

## Permissions on interactions

`interaction.memberPermissions` is a frozen `PermissionsBitField` with what
the user may do in this channel. `interaction.appPermissions` is the same
for the bot. Server-wide permissions (Manage Server, Ban Members,
Administrator, …) come from the server and roles only; a channel override
never grants them. The SDK reads the exact decimal strings
(`user_permissions_string`, `app_permissions_string`) the API also sends.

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

### Setting it up

The bot's owner does this in the Developer Portal. Both steps need a
second-factor check (an MFA ticket):

1. Make a signing secret (`POST /bots/{bot}/interactions/secret`). It is
   shown once. A new secret replaces the old one at once.
2. Set the endpoint (`PUT /bots/{bot}/interactions/endpoint`). It must be
   a public `https` address. Before it is saved, Zrzur sends it two
   requests in random order: one with a wrong signature, which must be
   refused (any status but 2xx), and a signed `Ping`, which must get status
   200 and `{"type":"Pong"}`. The SDK's handler does both.

`DELETE /bots/{bot}/interactions/endpoint` goes back to the gateway.

### The request

Each interaction is a `POST` with the interaction as JSON and these
headers:

| Header | Value |
|---|---|
| `X-Zrzur-Timestamp` | Seconds since 1970. |
| `X-Zrzur-Signature` | `v1=` and the hex HMAC-SHA256 of `v1:{timestamp}:{body}`, keyed with the signing secret. |
| `X-Zrzur-Delivery` | The interaction id. Not signed: use the `_id` in the body. |

Zrzur waits at most 3 seconds (2 to connect). Your answer:

- `202` or `204`: you answer through the callback route. The SDK does this.
- `200` with a callback body (`{ "type": "Message", "data": { … } }`): that
  is the first answer.
- anything else, or no answer in time: the person sees that the
  interaction failed.

With an endpoint set, interactions no longer come over the gateway.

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

## Zrzur specifics

- Interaction answers and follow-ups carry no files. Passing `files` throws. Answer first, then `interaction.channel.send({ files })`.
- `allowedMentions` other than `repliedUser` is not supported. It warns once.
- `tts` is not supported. It warns once.
- Zrzur does not return the answer's message. `withResponse` and `fetchReply` wait for it on the gateway, and give `null` for private answers.
- `followUp` resolves with `{ _id, ephemeral }`; `editReply` with the cached `Message` or `undefined`.
- Interaction answers have no replies, polls, masquerade or message flags. Send a normal message for those.
- `interaction.guildLocale` is always `null`: Zrzur servers have no language.
- `interaction.entitlements` is always empty. `commandGuildId` is always `null`.
