# Messages and embeds

## Sending

`channel.send()` takes a string or an options object. It resolves with a
`Message`.

```js
const channel = client.channels.cache.get(channelId);

await channel.send("Hello!");
await channel.send({
  content: "Today's report",
  embeds: [new EmbedBuilder().setTitle("Report").setColor(Colors.Green)],
  components: [row],
});
```

| Option | Notes |
|---|---|
| `content` | Markdown text. |
| `embeds` | `EmbedBuilder`s, Zrzur's embed JSON, or `EmbedData` (`color`, `image.url`, …). |
| `components` | Rows, menus, buttons and layout blocks. See [Components](components.md). |
| `files` | Files to upload. See below. |
| `reply` | `{ messageReference: idOrMessage, failIfNotExists }`. `failIfNotExists` is `true` by default. |
| `allowedMentions` | Only `repliedUser` works: `false` sends the reply without a ping. |
| `flags` | `MessageFlags.SuppressNotifications` (no push notification) and `MessageFlags.SuppressEmbeds` (no link previews). |
| `poll` | A poll. See below. |
| `silent` | Zrzur only: the same as `MessageFlags.SuppressNotifications`. |
| `masquerade` | Zrzur only: `{ name, avatar, colour }`, post under another name and avatar. |
| `nonce` | Sent as a string. |

### Files

```js
import { AttachmentBuilder, EmbedBuilder } from "@zrzur/sdk/bot";

const chart = new AttachmentBuilder("./chart.png", { name: "chart.png" });

await channel.send({
  content: "This week:",
  files: [chart, "./notes.txt", { attachment: buffer, name: "data.csv" }],
  embeds: [new EmbedBuilder().setTitle("Chart").setImage("attachment://chart.png")],
});
```

`files` takes:

- an `AttachmentBuilder` (`setName`, `setFile`, `setSpoiler`, `setDescription`);
- a `Blob`, `ArrayBuffer` or `Uint8Array`;
- a path on disk (Node, Bun, Deno) or an `https://` address, which is downloaded first;
- `{ attachment, name }`.

Files are uploaded to Zrzur's file server first. Then the message is sent
with their ids. `attachment://name` in an embed or a layout block points at
a file of the same message. A file used only by an embed image is shown in
the embed, not also as an attachment.

`setSpoiler()` adds the `SPOILER_` prefix to the name. `setDescription()`
is kept on the builder but not sent: Zrzur stores no alt text for files.

An edit can't add files. Passing `files` to `edit()` throws.

### Replies

```js
await message.reply("Got it!"); // pings the author
await message.reply({ content: "Got it!", allowedMentions: { repliedUser: false } });
await channel.send({ content: "See this", reply: { messageReference: otherMessage } });
```

### Polls

```js
await channel.send({
  poll: {
    question: { text: "Pizza or pasta?" },
    answers: [{ text: "Pizza", emoji: "🍕" }, { text: "Pasta", emoji: "🍝" }],
    duration: 24, // hours
    allowMultiselect: false,
  },
});
```

`duration` must be 1, 4, 8, 24, 72, 168 or 336 hours. The default is 24.
Bots can create and end polls but can't vote.

### Masquerade (Zrzur only)

```js
await channel.send({ content: "Arr!", masquerade: { name: "Pirate", avatar: "https://example.com/pirate.png" } });
```

It needs the `Masquerade` permission. Zrzur's default permissions never
give it to bots, so a server admin must allow it.

### Suppressing notifications and previews

```js
await channel.send({ content: "Quiet update", flags: MessageFlags.SuppressNotifications });
await channel.send({ content: "https://example.com", flags: MessageFlags.SuppressEmbeds });
await message.suppressEmbeds(); // remove previews from a sent message
```

`SuppressEmbeds` sends the message, then removes its link previews with a
second request. Removed previews can't come back: `suppressEmbeds(false)`
throws.

## EmbedBuilder

```js
import { Colors, EmbedBuilder } from "@zrzur/sdk/bot";

const embed = new EmbedBuilder()
  .setTitle("Welcome")
  .setURL("https://zrzur.com")
  .setDescription("Read the rules first.")
  .setColor(Colors.Zrzur)
  .setAuthor({ name: "Moderators", iconURL: "https://example.com/mod.png" })
  .addFields(
    { name: "Rules", value: "Be kind", inline: true },
    { name: "Help", value: "Ask in #help", inline: true },
  )
  .setThumbnail("https://example.com/logo.png")
  .setImage("https://example.com/banner.png")
  .setFooter({ text: "Thanks for joining" })
  .setTimestamp();
```

| Setter | Short form (2.1.0) | Notes |
|---|---|---|
| `setTitle(text)` | `title(text)` | `null` removes. |
| `setDescription(text)` | `description(text)` | |
| `setURL(url)` | `url(url)` | Link of the title. |
| `setColor(color)` | `colour("#RRGGBB")` | A number, `"#RRGGBB"`, `[r, g, b]` or a `Colors` value. |
| `setAuthor({ name, iconURL, url })` | `author(name, { iconUrl, url })` | |
| `setFooter({ text, iconURL })` | `footer(text, iconUrl)` | |
| `setTimestamp(time = now)` | `timestamp(time)` | |
| `setImage(url)` | `media(attachmentId)` | A web address, or `attachment://name`. |
| `setThumbnail(url)` | `thumbnail(attachmentId)` | A web address, or `attachment://name`. |
| `addFields(...fields)`, `setFields(...)`, `spliceFields(i, n, ...)` | `field(name, value, inline)`, `fields(...)` | |
| | `icon(url)` | Zrzur only: a small icon next to the title. |

Also: `EmbedBuilder.from(embed)` (from a builder, Zrzur JSON or
`EmbedData`), `.data` (the JSON so far) and `toJSON()`.

Web images are shown through Zrzur's media proxy. Every link must be
`http` or `https`.

`Colors` has named colors (`Colors.Blue`, `Colors.Gold`, …) and `Colors.Zrzur` (`0xE0195F`).

### Embed limits

Each part is checked when you set it, so a mistake throws where it was
made.

| Part | Limit (characters) |
|---|---|
| Title | 256 |
| Description | 4096 |
| Author name | 256 |
| Fields | 25 per embed |
| Field name | 256 |
| Field value | 1024 |
| Footer | 2048 |
| All embeds of a message together | 6000 |

The 6000 total is not checked by the builder. `embedTextLength(...embeds)`
counts it for you. `EMBED_LIMITS` holds these numbers.

## The Message structure

| Property | Notes |
|---|---|
| `id`, `channelId`, `channel`, `guildId`, `guild`, `inGuild()` | |
| `author` | A `User`. For a webhook message, a user with the webhook's name. |
| `member` | The author's `GuildMember`, or `null`. |
| `content`, `cleanContent` | `cleanContent` writes mentions as names. |
| `createdAt`, `createdTimestamp`, `editedAt`, `editedTimestamp` | |
| `embeds` | `Embed[]`: `title`, `description`, `url`, `color`, `hexColor`, `fields`, `author`, `footer`, `image`, `thumbnail`, `video`, `provider`, `timestamp`, `type`. |
| `attachments` | `Collection` of `Attachment`: `url`, `name`, `size`, `contentType`, `width`, `height`, `duration`, `spoiler`. |
| `components` | The rows and blocks as the API sent them. |
| `mentions` | `users`, `members`, `roles`, `channels`, `everyone`, `repliedUser`, `has(thing)`. |
| `reactions` | See [Reactions](reactions-emojis-webhooks.md). |
| `pinned`, `system`, `type`, `flags` | `type` is a `MessageType` value: `Default`, `System`, `Reply` or `ChatInputCommand`. |
| `reference` | `{ messageId, channelId, guildId }` of the replied message, or `null`. |
| `webhookId`, `interactionMetadata`, `poll`, `thread`, `url` | |
| `masquerade` | Zrzur only: the name and avatar it was posted under. |
| `partial` | `true` when only the id is known. |
| `editable`, `deletable`, `pinnable` | |

| Method | Notes |
|---|---|
| `reply(options)` | |
| `edit(options)` | The bot's own messages only. No new files. |
| `delete()` | Others' messages need Manage Messages. |
| `react(emoji)` | `"👍"`, a custom emoji id, `":id:"`, `"<:name:id>"` or `{ id }`. |
| `pin()`, `unpin()` | Need Manage Messages. |
| `suppressEmbeds()` | Removes link previews. |
| `startThread({ name })` | In a server text channel. |
| `fetch()`, `fetchReference()` | |
| `createMessageComponentCollector()`, `awaitMessageComponent()` | See [Components](components.md#component-collectors). |
| `createReactionCollector()`, `awaitReactions()` | See [Reactions](reactions-emojis-webhooks.md). |

`forward()` and `crosspost()` throw: Zrzur bots can't forward, and there is
no crossposting.

## Fetching and deleting messages

```js
const one = await channel.messages.fetch(messageId);
const last50 = await channel.messages.fetch(); // newest first
const page = await channel.messages.fetch({ limit: 100, before: messageId });
const pins = await channel.messages.fetchPins();

await channel.bulkDelete(20); // the 20 newest
await channel.bulkDelete([idA, idB, idC]);
await channel.bulkDelete(collection, true); // true: skip messages older than a week
```

- `fetch()` takes `limit` (default 50, up to 100), `before`, `after` and `around`. It returns a `Collection`, newest first.
- `channel.messages` also has `delete`, `edit`, `react`, `pin` and `unpin` by id.
- `bulkDelete` deletes up to 100 messages under a week old. It needs Manage Messages.
- `channel.messages.cache` keeps the last `messageCacheSize` (200) messages.

## Message collectors

```js
const collector = channel.createMessageCollector({
  filter: (m) => m.author.id === interaction.user.id,
  time: 30_000,
  max: 3,
});
collector.on("collect", (m) => console.log(`Got ${m.content}`));
collector.on("end", (collected, reason) => console.log(`${collected.size} messages (${reason})`));

// or wait
const answers = await channel.awaitMessages({
  filter: (m) => m.author.id === interaction.user.id,
  max: 1,
  time: 30_000,
  errors: ["time"],
});
```

Options: `filter`, `time`, `idle`, `max`, `maxProcessed` and `dispose`
(emit `dispose` when a collected message is deleted). End reasons: `time`,
`idle`, `limit`, `processedLimit`, `user`. `awaitMessages` rejects with the
collected messages when the end reason is in `errors`.

The bot must receive the channel's messages (`GuildMessages`, and
`MessageContent` to read their text).

## Formatters

The formatters write Zrzur's markdown.

```js
import { bold, roleMention, time, TimestampStyles, userMention } from "@zrzur/sdk/bot";

await channel.send(`${bold("Welcome")} ${userMention(user.id)}! Ask ${roleMention(helperRoleId)}.`);
await channel.send(`The event starts ${time(startDate, TimestampStyles.RelativeTime)}.`);
```

| Formatter | Writes |
|---|---|
| `bold`, `italic`, `underline`, `strikethrough`, `spoiler`, `inlineCode`, `quote`, `blockQuote` | the usual markdown |
| `codeBlock(content)`, `codeBlock(language, content)` | |
| `heading(text, level)`, `subtext(text)` | `# text`, `-# text` |
| `orderedList(items)`, `unorderedList(items)` | |
| `hyperlink(text, url, title?)`, `hideLinkEmbed(url)` | |
| `userMention(id)` | `<@id>` |
| `channelMention(id)` | `<#id>` |
| `roleMention(id)` | `<%id>` (Zrzur's role mention) |
| `formatEmoji(id)` | `:id:` (Zrzur's custom emoji) |
| `chatInputApplicationCommandMention(name, [group, sub,] id)` | `</name sub:id>` |
| `time(date?, style?)` | `<t:seconds:style>` |
| `escapeMarkdown(text)` | puts a backslash before markdown characters |

`TimestampStyles` has `ShortTime` (`t`), `LongTime` (`T`), `ShortDate`
(`d`), `LongDate` (`D`), `ShortDateTime` (`f`), `LongDateTime` (`F`),
`RelativeTime` (`R`), and two more: `ShortDateShortTime` (`s`) and
`ShortDateMediumTime` (`S`).

## Zrzur specifics

- `allowedMentions.parse`, `users` and `roles` do not exist for normal messages. They warn once. Only write mentions that should ping.
- `tts` and `stickers` do not exist. They warn once.
- An edit can't add files, and `attachments: []` can't remove them (it warns).
- `SuppressEmbeds` takes a second request after sending.
- Role mentions are `<%id>`, custom emojis are `:id:`.
- Bots can't forward messages or vote in polls. There is no crossposting.
- Masquerade is Zrzur only.
- `AttachmentBuilder.setDescription()` is not sent.
