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

Reacting needs the React permission. A custom emoji of another server also
needs Use External Emojis.

A message can have 20 different emojis. A 21st emoji fails with
`InvalidOperation`. So does an emoji that is not in the message's fixed
list when the message restricts reactions (see below).

### Fixed reactions

A message can name emojis that always show, and allow only those. The
SDK's send options have no field for this. Send it with `REST`:

```js
import { Routes } from "@zrzur/sdk/bot";

await client.rest.post(Routes.channelMessages(channelId), {
  body: {
    content: "Pick a team",
    interactions: { reactions: ["🔴", "🔵"], restrict_reactions: true },
  },
});
```

`reactions` holds up to 20 Unicode emojis or custom emoji ids, and needs
React. `restrict_reactions: true` needs at least one emoji in the list.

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
| `remove()` | Removes every reaction with this emoji. Needs Manage Messages. |
| `fetch()` | Reloads the message. |

`message.reactions.removeAll()` removes every reaction from the message.
It needs Manage Messages.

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
- A name is 1 to 32 characters: lowercase letters, digits and `_`.
- The image is at most 500 KB. Zrzur shows it at 128 by 128 pixels.
- Adding, renaming and removing emojis needs `ManageGuildExpressions` (Zrzur's Manage Customisation).
- How many custom emojis a server can have depends on its supercharge level. At the limit, `create` fails with `TooManyEmoji`; the error's `max` says the limit.
- `formatEmoji(id)` writes `:id:` too.

The SDK has no rename method. The API has one:

```js
await client.rest.patch(`/custom/emoji/${emojiId}`, { body: { name: "party_time" } });
```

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
const one = await client.fetchWebhook(webhookId); // needs Manage Webhooks
```

| `Webhook` | Notes |
|---|---|
| `id`, `name`, `channelId`, `channel`, `owner`, `avatar`, `avatarURL()` | |
| `token` | Only on the webhook that `createWebhook()` returned. Zrzur shows a token once, when it is made. Fetched webhooks have `null`. |
| `url` | `…/webhooks/ID/TOKEN`. Only useful while `token` is known. |
| `send(options)` | Needs the token. Resolves with a `Message`. |
| `edit({ name, avatar, channel })` | `avatar` is the id of an uploaded file. |
| `delete()` | |
| `fetchMessage(id)`, `editMessage(id, options)`, `deleteMessage(id)` | Messages this webhook sent. Need the token. They resolve with the API's JSON. |

- Creating, listing, editing and deleting webhooks needs Manage Webhooks.
- A name is 1 to 80 characters.
- A channel has at most 15 webhooks (`TooManyChannelWebhooks`), a server 1000.
- A new webhook may send messages, embeds and files, masquerade, react, post in threads and start forum posts. It can't ping `@everyone`, `@online` or roles until a manager allows it.
- Keep the token from `createWebhook()`. To get a new one, `client.webhooks.regenerateToken(id)` (Manage Webhooks) makes a new token; the old one stops working.
- To send with a token you stored, use `WebhookClient` (below). `client.fetchWebhook(id, token)` reads the webhook with its token, but the result has no `token`, so its `send()` throws.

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
| `allowedMentions` | Webhooks take `parse` (`"everyone"`, `"roles"`, `"users"`), `users` and `roles`. Left out, every mention counts. |

`WebhookClient`'s `send`, `fetchMessage` and `editMessage` resolve with the
message as the API returns it (plain JSON), not a `Message` structure.

- The text is up to 2000 characters, with up to 10 embeds and 5 files.
- A webhook may send buttons and menus only if a bot created it. Clicks then go to that bot. Other webhooks may send only links, text and media blocks.
- Editing a webhook message can change its text, embeds and components. An edit notifies nobody.
- `username` and `avatarURL` need the webhook's Masquerade permission. The name can't be a member's name or pass for Zrzur's own accounts.

A webhook token is a password. Keep the URL secret.

### The webhook API

The SDK covers the main route. These are the routes that take a token
(no bot token needed):

| Method and path | What it does |
|---|---|
| `POST /webhooks/{id}/{token}` | Sends a message. JSON, or `multipart/form-data` with `payload_json` and `files[0]`, `files[1]`, … Query: `wait=true` returns the message (otherwise 204), `thread_id` posts into a thread of the webhook's channel. |
| `POST /webhooks/{id}/{token}/slack` | Takes a Slack-style body. Slack's markdown becomes Zrzur's. Slack mass mentions ping nobody. |
| `POST /webhooks/{id}/{token}/github` | Takes a GitHub delivery (the `X-GitHub-Event` header) and posts a summary. Events it does not show answer 204. |
| `GET /webhooks/{id}/{token}` | The webhook, without its creator. |
| `PATCH /webhooks/{id}/{token}` | Changes the name and avatar. Permissions and channel need a manager. |
| `DELETE /webhooks/{id}/{token}` | Deletes the webhook. |
| `GET`, `PATCH`, `DELETE /webhooks/{id}/{token}/messages/{messageId}` | Reads, edits or deletes a message the webhook sent. |

The JSON body takes `content`, `username`, `avatar_url`, `embeds` (with
`color` as a number, `image.url` and `thumbnail.url` too), `allowed_mentions`,
`components`, `attachments`, `flags` (`4` hides previews, `4096` sends
silently), `thread_name` and `applied_tags` (forums), and Zrzur's own
`masquerade`, `replies` and `interactions`. The SDK does not send
`replies`.

With a bot token and Manage Webhooks: `GET /webhooks/{id}`, `PATCH` and
`DELETE /webhooks/{id}`, `POST /webhooks/{id}/token` (new token) and
`POST /webhooks/{id}/test` (a test message).

### Webhook rate limits

| Limit | Scope |
|---|---|
| 5 messages in 2 seconds | one webhook |
| 30 messages a minute | all webhooks of one channel together |
| 20 wrong tokens a minute | one address |

Above these the API answers 429 with the error type `RateLimited` and
`retry_after` in milliseconds. The SDK does not wait these out: they throw an
`ApiError` with `code` `RateLimited` and `retryAfter`. Wait that long and send
again.

## Zrzur specifics

- `messageReactionRemoveAll` is never emitted.
- Reaction events have no burst (super) reactions: `details` is always `{ type: 0, burst: false }`.
- Custom emojis are written `:id:` and have no separate animated form. The SDK can't rename them; the API can (`PATCH /custom/emoji/{id}`).
- Emoji `delete` takes no audit-log reason.
- The SDK sends no replies through webhooks. The API takes `replies`.
- `webhook.send()` returns a `Message`. `WebhookClient.send()` returns the API's JSON.
- A webhook token is shown only once, when the webhook is made.
- Fixed reactions (`interactions`) need `REST`.
