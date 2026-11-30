# Reactions, emojis and webhooks

## Reactions

### Reacting

```js
await message.react("👍");
await message.react(":01J9ZX3K4M5N6P7Q8R9S0T1V2W:"); // a custom emoji
await message.react(guild.emojis.cache.first()); // a GuildEmoji
await message.react({ id: emojiId });
```

`react` takes a Unicode emoji, a custom emoji id, `:id:`, `<:name:id>` or an
object with `id` or `name`. It resolves with a `MessageReaction`.

A message can have 20 different emojis.

### Reading reactions

```js
for (const reaction of message.reactions.cache.values()) {
  console.log(reaction.emoji.toString(), reaction.count, reaction.me);
}

const thumbs = message.reactions.resolve("👍");
const users = await thumbs.users.fetch(); // Collection of User
```

| `MessageReaction` | Notes |
|---|---|
| `message`, `client` | |
| `emoji` | `{ id, name, identifier, toString() }`. A custom emoji has an `id`; a Unicode emoji only a `name`. |
| `emojiId` | Zrzur only: the Unicode emoji or the custom emoji id. |
| `count`, `me` | |
| `users.cache`, `users.fetch()` | Who reacted. Zrzur sends this with the message, so `fetch()` needs no request. |
| `users.remove(user?)` | Removes one person's reaction. Without a user, the bot's own. Others' need Manage Messages. |
| `remove()` | Removes every reaction with this emoji. |
| `fetch()` | Reloads the message. |

`message.reactions.removeAll()` removes every reaction from the message.

### Reaction events

```js
import { Events } from "@zrzur/sdk/bot";

client.on(Events.MessageReactionAdd, async (reaction, user) => {
  if (user.bot) return;
  const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
  console.log(`${user.tag} reacted ${reaction.emoji} to ${message.id}`);
});

client.on(Events.MessageReactionRemove, (reaction, user) => {});
client.on(Events.MessageReactionRemoveEmoji, (reaction) => {});
```

The events need `GatewayIntentBits.GuildMessageReactions` (or
`DirectMessageReactions`; on Zrzur both are the same bit).

`reaction.message` is the cached message, or a partial with only its id.
The bot's own reactions arrive too.

### Reaction collectors

```js
const collector = message.createReactionCollector({
  filter: (reaction, user) => reaction.emoji.name === "👍" && !user.bot,
  time: 60_000,
});
collector.on("collect", (reaction, user) => console.log(`${user.tag} voted`));
collector.on("end", (collected) => console.log(`${collected.size} emojis`));

const collected = await message.awaitReactions({
  filter: (reaction, user) => user.id === interaction.user.id,
  max: 1,
  time: 30_000,
  errors: ["time"],
});
```

Options: `filter(reaction, user)`, `time`, `idle`, `max`, `maxProcessed`,
`maxEmojis`, `maxUsers` and `dispose` (emit `dispose` when a reaction is
removed). `collected` is keyed by emoji. `collector.users` holds who
reacted. End reasons: `time`, `idle`, `limit`, `processedLimit`,
`emojiLimit`, `userLimit`, `user`.

## Custom emojis

```js
guild.emojis.cache; // the server's emojis (GuildEmoji)
client.emojis.cache; // every emoji of the bot's servers

const emoji = await guild.emojis.create({ attachment: "./party.png", name: "party" });
await channel.send(`Let's go ${emoji}`); // toString() is ":id:"

await guild.emojis.delete(emoji);
await emoji.delete();
await guild.emojis.fetch(); // reload
```

| `GuildEmoji` | Notes |
|---|---|
| `id`, `name`, `animated`, `createdAt` | |
| `guild`, `guildId`, `author` | |
| `url`, `imageURL()` | |
| `delete()` | |
| `toString()` | `:id:`, how Zrzur writes a custom emoji. |

- `create` takes `attachment` as bytes, a path on disk or an `https://` address, and a `name`.
- Adding and removing emojis needs `ManageGuildExpressions` (Zrzur's Manage Customisation).
- A server can have 100 custom emojis.
- `formatEmoji(id)` writes `:id:` too.

2.1.0 short forms: `client.emojis.list(serverId)`, `find(serverId, name)`,
`create(serverId, name, bytes)`, `delete(emojiId)`, and `emoji(idOrEmoji)`
for the text form.

## Webhooks

### With the bot

```js
const webhook = await channel.createWebhook({ name: "Announcements" });
await webhook.send({ content: "Hello from a webhook", username: "News", avatarURL: "https://example.com/news.png" });

const hooks = await channel.fetchWebhooks(); // Collection of Webhook
const serverHooks = await guild.fetchWebhooks();
const one = await client.fetchWebhook(webhookId, token);
```

| `Webhook` | Notes |
|---|---|
| `id`, `name`, `channelId`, `channel`, `owner`, `avatar`, `avatarURL()` | |
| `token` | Only the webhook's creator sees it. Other webhooks have `null`. |
| `url` | `…/webhooks/ID/TOKEN`. |
| `send(options)` | Needs the token. |
| `edit({ name, avatar, channel })` | |
| `delete()` | |
| `fetchMessage(id)`, `editMessage(id, options)`, `deleteMessage(id)` | Messages this webhook sent. |

Managing webhooks needs `ManageWebhooks`.

### Without the bot: WebhookClient

`WebhookClient` posts through a webhook with only its address. It needs no
bot token.

```js
import { EmbedBuilder, WebhookClient } from "@zrzur/sdk/bot";

const hook = new WebhookClient({ url: process.env.ZRZUR_WEBHOOK_URL });
// or new WebhookClient({ id, token })

await hook.send({
  content: "Build passed",
  username: "CI",
  embeds: [new EmbedBuilder().setTitle("main").setColor(0x57f287)],
});
```

Options of `new WebhookClient(data, options)`: `options.api` (a
self-hosted API address) and `options.fetch`. `destroy()` does nothing; it
exists so that code which calls it keeps working.

Webhook send options are the message options, plus:

| Option | Notes |
|---|---|
| `username`, `avatarURL` | Name and avatar shown on this message. |
| `threadId` | Post into this thread of the webhook's channel. |
| `threadName`, `appliedTags` | In a forum: start a post with this name and these tags. |
| `files` | Uploaded with the webhook's own token. |
| `flags` | `SuppressEmbeds` and `SuppressNotifications`. |
| `allowedMentions` | Webhooks take `parse`, `users` and `roles`. |

`send`, `fetchMessage` and `editMessage` resolve with the message as the
API returns it (plain JSON), not a `Message` structure.

A webhook token is a password. Keep the URL secret.

## Zrzur specifics

- `messageReactionRemoveAll` is never emitted.
- Reaction events have no burst (super) reactions: `details` is always `{ type: 0, burst: false }`.
- Custom emojis are written `:id:`, have no separate animated form, and can't be renamed: delete and add again.
- Emoji `delete` takes no audit-log reason.
- Webhook messages can't reply to other messages.
- `webhook.send()` returns the API's JSON, not a `Message`.
