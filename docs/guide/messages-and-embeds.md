# Messages and embeds

## Sending

`channel.send()` takes a string or an options object. It resolves with a
`Message`.

```js
const channel = client.channels.cache.get(channelId);
if (!channel?.isSendable()) throw new Error("Not a channel the bot can write in");

await channel.send("Hello!");
await channel.send({
  content: "Today's report",
  embeds: [new EmbedBuilder().setTitle("Report").setColor(Colors.Green)],
  components: [row],
});
```

| Option | Notes |
|---|---|
| `content` | Markdown text, up to 2000 characters. Characters are counted, not bytes: an Arabic letter or an emoji counts once. |
| `embeds` | `EmbedBuilder`s, Zrzur's embed JSON, or `EmbedData` (`color`, `image.url`, …). Up to 10. Needs Send Embeds. |
| `components` | Rows, menus, buttons and layout blocks. Only bots may send them. See [Components](components.md). |
| `files` | Files to upload, up to 5. Needs Upload Files. See below. |
| `reply` | `{ messageReference: idOrMessage, failIfNotExists }`. `failIfNotExists` is `true` by default. |
| `allowedMentions` | Only `repliedUser` works: `false` sends the reply without a ping. |
| `flags` | `MessageFlags.SuppressNotifications` (no push notification) and `MessageFlags.SuppressEmbeds` (no link previews). See [Flags](#flags). |
| `poll` | A poll. See below. |
| `silent` | Zrzur only: the same as `MessageFlags.SuppressNotifications`. |
| `masquerade` | Zrzur only: `{ name, avatar, colour }`, post under another name and avatar. |
| `nonce` | Sent as a string (1 to 64 characters). The API marks it as old; the `Idempotency-Key` header does the same job. |

A message must have text, an embed, a file, a component or a poll. An empty
message fails with `EmptyMessage`.

### Limits

| What | Limit | Error |
|---|---|---|
| Text | 2000 characters | `PayloadTooLarge` |
| Text of all embeds together | 6000 characters (separate from the text) | `PayloadTooLarge` |
| Embeds | 10 | `TooManyEmbeds` |
| Files | 5 | `TooManyAttachments` |
| File size | 20 MB. A server's supercharge level can allow bigger files. | `FileTooLarge` |
| Replies (API) | 5 messages | `TooManyReplies` |
| Reactions on one message | 20 different emojis | `InvalidOperation` |

A reply must point at a message of the same channel, or at the message a
thread was started from. Any other message counts as not found.

In a channel with slowmode, a bot without Bypass Slowmode waits like
everyone else. A message sent too early fails with `InSlowmode` (HTTP 429,
with `retry_after` in seconds). The SDK does not retry it.

Text with a link to a known scam or phishing site is refused. A server's
AutoMod rules also check the text and a poll's question and answers
(`AutoModBlocked`).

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

An edit can't add files. Passing `files` to `edit()` throws. An interaction
answer can't carry files either: answer first, then send the files to the
channel.

### Replies

```js
await message.reply("Got it!"); // pings the author
await message.reply({ content: "Got it!", allowedMentions: { repliedUser: false } });
await channel.send({ content: "See this", reply: { messageReference: otherMessage } });
```

The SDK sends one reply. The API takes up to 5 (see
[Fields the SDK does not send](#fields-the-sdk-does-not-send)).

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

| Part | Rule |
|---|---|
| `question.text` | 1 to 300 characters. Only spaces counts as empty. |
| `answers` | 2 to 10. Each text is 1 to 55 characters. |
| `answers[].emoji` | A Unicode emoji or the id of a custom emoji the bot can use. A custom emoji of another server needs Use External Emojis. |
| `duration` | 1, 4, 8, 24, 72, 168 or 336 hours. The default is 24. Other values throw a `RangeError`. |

- Sending a poll needs Send Messages, Send Embeds and Create Polls. Create Polls is in the default permissions of every server.
- Answers get the ids 1 to 10, in the order given.
- Bots can't vote. A vote from a bot fails with `IsBot`.
- The poll's author can end it early. Anyone else needs Manage Messages.
- When a poll ends, Zrzur posts a `poll_ended` system message as a reply to it. See [System messages](#system-messages).
- Webhooks and forwarded copies can't carry polls.
- A server or instance can switch polls off. Then sending one fails with `FeatureDisabled`.

`message.poll` is the poll as the API sends it: `question`, `answers`
(`id`, `text`, `emoji`, `count`), `allow_multiselect`, `expires_at`,
`ended` and `version`. A poll past `expires_at` is over even before `ended`
is set.

There are no SDK methods to end a poll or list voters. Use `REST`:

```js
// end a poll now (the bot's own poll, or with Manage Messages)
await client.rest.post(`/channels/${channelId}/messages/${messageId}/polls/end`);

// who chose answer 1: { ids, users, members?, count }, oldest vote first
const voters = await client.rest.get(
  `/channels/${channelId}/messages/${messageId}/polls/answers/1/voters`,
  { query: new URLSearchParams({ limit: "100" }) },
);
```

The voters list takes `limit` (1 to 100, default 50) and `after` (the last
user id of the page before). Anyone who can read the message can read it.

Votes arrive as `messagePollVoteAdd` and `messagePollVoteRemove` events.
Zrzur's poll events name no voter: the user is always `null`. See
[Events](events.md).

### Masquerade (Zrzur only)

```js
await channel.send({ content: "Arr!", masquerade: { name: "Pirate", avatar: "https://example.com/pirate.png" } });
```

| Field | Rule |
|---|---|
| `name` | 1 to 32 characters. It can't be the name of another member of the server (`MasqueradeNameTaken`) or pass for Zrzur's own accounts (`InvalidUsername`). |
| `avatar` | A web address of an image, up to 256 characters. |
| `colour` | A CSS colour, up to 128 characters. Needs Manage Roles too. |

Masquerade needs the `Masquerade` permission. Bots only get it from an
explicit grant: a role, or a channel override. The server's default
permissions never give it to a bot.

### Suppressing notifications and previews

```js
await channel.send({ content: "Quiet update", flags: MessageFlags.SuppressNotifications });
await channel.send({ content: "https://example.com", flags: MessageFlags.SuppressEmbeds });
await message.suppressEmbeds(); // remove previews from a sent message
```

`SuppressEmbeds` sends the message, then removes its link previews with a
second request. Removed previews can't come back: `suppressEmbeds(false)`
throws. Removing previews keeps the embeds a bot sent on purpose. The
author can remove previews; anyone else needs Manage Messages.

### Flags

`MessageFlags` in the SDK uses the common numbers. The API's `flags` field
uses bit positions. The SDK translates.

| `MessageFlags` | SDK value | API `flags` value | What it does |
|---|---|---|---|
| `SuppressNotifications` | 4096 | 2 (`1 << 1`) | No push or desktop notification. |
| `SuppressEmbeds` | 4 | 16 (`1 << 4`), set by the server | No link previews. The SDK removes them with a second request; the API refuses `flags` above 15 on send. |
| `Ephemeral` | 64 | none | Interaction answers only: seen only by the user. See [Interactions](interactions.md). |
| `IsComponentsV2` | 32768 | none | Accepted; layout blocks need no flag on Zrzur. |
| none | | 4 (`1 << 2`) | Mentions everyone. Bots only, with Mention Everyone. |
| none | | 8 (`1 << 3`) | Mentions everyone online. Bots only, with Mention Everyone. Not together with 4 (`InvalidFlagValue`). |

`message.flags` holds the API's value.

### Fields the SDK does not send

The API's message body has more than the SDK's options. Send these with
`REST`:

```js
import { Routes } from "@zrzur/sdk/bot";

await client.rest.post(Routes.channelMessages(channelId), {
  body: {
    content: "Vote with a reaction",
    // these emojis always show, and no others may be added
    interactions: { reactions: ["👍", "👎"], restrict_reactions: true },
    // reply to several messages; mention: true pings their authors
    replies: [
      { id: firstId, mention: false },
      { id: secondId, mention: false, fail_if_not_exists: false },
    ],
  },
  headers: { "Idempotency-Key": "daily-report-2026-12-08" },
});
```

- `interactions.reactions`: up to 20 emojis the bot may use. Needs React. `restrict_reactions: true` needs at least one emoji.
- `replies`: up to 5. `fail_if_not_exists: false` sends the message without a reply that is gone.
- `flags`: the API values above, for example `4` with `@everyone` in the text.
- `Idempotency-Key` header: the same key sent twice sends one message.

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
made. The server checks the same limits.

| Part | Limit (characters) |
|---|---|
| Title | 256 |
| Description | 4096 |
| Author name | 256 |
| Fields | 25 per embed |
| Field name | 256 |
| Field value | 1024 |
| Footer | 2048 |
| Title link, icon, author and footer links | 256 |
| Image and thumbnail web addresses | 2048 |
| Embeds per message | 10 |
| All embeds of a message together | 6000 |

The 6000 total counts titles, descriptions, author names, fields and
footers. It is not checked by the builder. `embedTextLength(...embeds)`
counts it for you. `EMBED_LIMITS` holds these numbers.

### Live progress bar (Zrzur only)

A music bot (or anything with a length: a podcast, a stream, a timer)
sends the timing once, and every Zrzur app draws a real bar and moves it
by itself, once a second. There is no need to edit the message every few
seconds: that costs your rate limit, sends an update to everyone in the
channel and shows "(edited)".

```js
import { EmbedBuilder, Progress } from "@zrzur/sdk/bot";

let bar = Progress.start(219_000);          // a 3:39 song, playing from 0:00
const embed = new EmbedBuilder().title("Now playing").description("Song name");
const message = await channel.send({ embeds: [embed.progress(bar)] });

// one edit per action, never on a timer
bar = bar.pause();                          // paused
bar = bar.resume();                         // playing again from where it was
bar = bar.seek(60_000);                     // jumped to 1:00
await message.edit({ embeds: [embed.progress(bar)] });

// stopped: send the embed without a bar
await message.edit({ embeds: [embed.setProgress(null)] });
```

`bar.at()` (or `progressAt(message.embeds[0].progress)`) says where a bar
stands now: `elapsedMs`, `durationMs`, `ratio`, `paused` and `ended`.

The JSON, for bots that call the API directly (`POST` or `PATCH` a
message, or a webhook):

```jsonc
"embeds": [{
  "title": "Now playing",
  "progress": {
    "started_at": "2026-12-18T20:00:00Z", // ISO 8601, or Unix milliseconds
    "duration_ms": 219000,                 // the whole length
    "paused_at": null                      // set: paused at that moment
  }
}]
```

- Position = `(paused_at or now) − started_at`, from 0 to `duration_ms`.
- Seek: a new `started_at` (now − position). Pause: set `paused_at`.
  Resume: `paused_at` back to `null` and `started_at` moved on by the
  length of the pause. Stop: the embed without `progress`.
- Limits: `duration_ms` from 1 to 86 400 000 (one day); `started_at` and
  `paused_at` within a year of the server's time; `paused_at` not before
  `started_at`; one embed with a bar per message. The bar is not counted in
  the 6000 characters.
- Apps that do not know the field yet ignore it. If you want them to show
  something, keep your text bar (`▬▬▬🔘▬▬▬▬ 0:44 / 3:39`) in the
  description: apps that draw the live bar hide that text bar.

### Embeds a bot sends and embeds Zrzur makes

- An embed a bot sends has the type `Text`.
- Zrzur makes link previews (types `Website`, `Image`, `Video`) for links in the text, when the author has Send Embeds. They arrive later, as a message update.
- `message.suppressEmbeds()` removes previews only. `Text` embeds stay.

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
| `pinned`, `system`, `type`, `flags` | `system` is `true` for a system message. `type` is a `MessageType` value: `System` for every system message, `ChatInputCommand` for an answer to any command, `Reply`, or `Default`. |
| `reference` | `{ messageId, channelId, guildId }` of the replied message, or `null`. |
| `webhookId`, `interactionMetadata`, `poll`, `thread`, `url` | `interactionMetadata` is `{ id, type, user, commandName }` for an answer to an interaction. |
| `masquerade` | Zrzur only: the name and avatar it was posted under. |
| `raw` | The message as the API sent it, for example `raw.system` or `raw.forwarded`. |
| `partial` | `true` when only the id is known. |
| `editable`, `deletable`, `pinnable` | |

`MessageType.ContextMenuCommand` exists but is never returned: the API does
not say which kind of command a message answers.

| Method | Notes |
|---|---|
| `reply(options)` | |
| `edit(options)` | The bot's own messages only (`CannotEditMessage` otherwise). New text, embeds and components. No new files. A message with a poll can't be edited. |
| `delete()` | Others' messages need Manage Messages. |
| `react(emoji)` | `"👍"`, a custom emoji id, `":id:"`, `"<:name:id>"` or `{ id }`. |
| `pin()`, `unpin()` | Need Manage Messages in a server. In a DM, either person may pin. |
| `suppressEmbeds()` | Removes link previews. |
| `startThread({ name })` | In a server text channel. |
| `fetch()`, `fetchReference()` | |
| `createMessageComponentCollector()`, `awaitMessageComponent()` | See [Components](components.md#component-collectors). |
| `createReactionCollector()`, `awaitReactions()` | See [Reactions](reactions-emojis-webhooks.md). |

`forward()` and `crosspost()` throw. Zrzur refuses forwards from bots
(`IsBot`); people forward. There is no crossposting. A message that a
person forwarded has `raw.forwarded`: `{ message, sent_at, channel?,
server?, note? }`.

### Without the MessageContent intent

A bot without the `MessageContent` intent gets messages without their
text, embeds, files, components and polls. This also empties the text of a
`text` and an `automod_alert` system message, and the question and winners
of a `poll_ended` one. The bot's own messages, its DMs and messages that
mention it still arrive whole. See [Client and intents](client-and-intents.md).

## System messages

Zrzur posts system messages for things that happen: someone joined, a
poll ended, a tournament started. `message.system` is `true` and
`message.type` is `MessageType.System`. `message.raw.system` holds the
details. Its `type` field says which one it is.

```js
client.on(Events.MessageCreate, (message) => {
  const system = message.raw.system;
  if (!system) return;
  if (system.type === "user_joined") console.log(`${system.id} joined`);
});
```

Ids are user ids unless the table says otherwise. Times are ISO 8601
strings.

| `type` | Fields | When |
|---|---|---|
| `text` | `content` | A plain notice. |
| `user_added` | `id`, `by` | Someone added `id` to a group. |
| `user_remove` | `id`, `by` | Someone removed `id` from a group. |
| `user_joined` | `id` | Someone joined the server. |
| `user_left` | `id` | Someone left the server. |
| `user_kicked` | `id` | Someone was kicked. |
| `user_banned` | `id` | Someone was banned. |
| `channel_renamed` | `name`, `by` | A group was renamed. |
| `channel_description_changed` | `by` | A group's description changed. |
| `channel_icon_changed` | `by` | A group's icon changed. |
| `channel_ownership_changed` | `from`, `to` | A group has a new owner. |
| `message_pinned` | `id` (message), `by` | A message was pinned. |
| `message_unpinned` | `id` (message), `by` | A message was unpinned. |
| `call_started` | `by`, `finished_at`, `missed` | A call started in a DM or group. `missed` is `true` when nobody but the caller joined. |
| `raid_alert` | `joins`, `minutes` | Many people joined in a short time. Posted in the join message channel. |
| `automod_alert` | `user`, `rule`, `channel`, `content` | AutoMod matched a message. Posted in the rule's alert channel. |
| `poll_ended` | `id` (message), `question`, `winners`, `votes`, `total` | A poll closed. It replies to the poll. `winners` holds the texts of the answers with the most votes: more than one is a tie, none means nobody voted. |
| `event_started` | `id` (event), `title` | A server event started. Posted in the join message channel. |
| `tournament_registration_open` | `id` (tournament), `name` | Registration opened. Posted in the tournament's announcement channel. |
| `tournament_started` | `id`, `name` | The tournament started. |
| `tournament_checkin_open` | `id`, `name`, `closes_at` | Check-in opened. Mentions the entries that still have to check in. |
| `tournament_checkin_reminder` | `id`, `name`, `closes_at` | Check-in closes soon. Mentions who has not checked in. |
| `tournament_checkin_missed` | `id`, `name` | Entries that did not check in lost their place. Mentions them. |
| `tournament_promoted` | `id`, `name` | Entries moved up from the waitlist. Mentions them. |
| `tournament_waitlisted` | `id`, `name` | Entries went back to the waitlist. Mentions them. |
| `tournament_rescheduled` | `id`, `name`, `starts_at`, `checkin_minutes` | The start or the check-in moved. `checkin_minutes` is 0 without a check-in. |
| `tournament_cancelled` | `id`, `name`, `reason?` | The tournament was called off. `reason` is `not_enough_participants` or `tournaments_turned_off` when Zrzur called it off. |
| `tournament_match_ready` | `id`, `name`, `match_id` | A match can be played. Posted in the match room, again as a reminder before a no-show. |
| `tournament_result_reported` | `id`, `name`, `match_id`, `score_a`, `score_b` | One side reported a result. The other side confirms it with the same report. |
| `tournament_match_disputed` | `id`, `name`, `match_id`, `reason` | A match needs a referee. `reason` is `reports_differ`, `no_result` or `both_absent`. |
| `tournament_match_result` | `id`, `name`, `match_id`, `winner_name`, `loser_name`, `score_winner`, `score_loser` | A match was decided. |
| `tournament_champion` | `id`, `name`, `champion`, `champion_name` | The tournament has its champion. |

The author of a system message is the id `00000000000000000000000000`.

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

- `fetch()` takes `limit` (default 50, up to 100), `before`, `after` and `around`. It returns a `Collection`, newest first. It needs Read Message History.
- `channel.messages` also has `delete`, `edit`, `react`, `pin` and `unpin` by id.
- `channel.messages.cache` keeps the last `messageCacheSize` (200) messages.

`bulkDelete` sends one request for up to 100 messages. It needs Manage
Messages, even for the bot's own messages. Every message must be under a
week old: one older id fails the whole request with `InvalidOperation`, so
pass `true` as the second argument to leave old ones out. With a single
message the SDK deletes it with a normal delete.

The query route behind `fetch()`, `GET /channels/{id}/messages`, takes:

| Parameter | Notes |
|---|---|
| `limit` | 1 to 100. |
| `before`, `after` | A message id. |
| `sort` | `Latest`, `Oldest` or `Relevance`. |
| `nearby` | A message id. Fetches around it and ignores `before`, `after` and `sort`. |
| `include_users` | `true` adds `users` and `members` to the answer. |

Bots can't search message text. `POST /channels/{id}/search` works for bots
only with `pinned: true`; that is how `fetchPins()` reads pins.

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

Role mentions ping only with Mention Roles, and `@everyone` and `@online`
only with Mention Everyone. Without the permission the message fails with
`MissingPermission`. In a public (Discover) server, an account younger
than 12 hours pings nobody.

## Zrzur specifics

- `allowedMentions.parse`, `users` and `roles` do not exist for normal messages. They warn once. Only write mentions that should ping.
- `tts` and `stickers` do not exist. They warn once. A server sticker is sent with the API's `sticker` field (one id of that server's stickers).
- An edit can't add files, and `attachments: []` can't remove them (it warns).
- `SuppressEmbeds` takes a second request after sending.
- The API's message flags are bit positions; the SDK translates `MessageFlags`.
- Role mentions are `<%id>`, custom emojis are `:id:`.
- Bots can't forward messages, vote in polls or search message text. There is no crossposting.
- `interactions` (fixed reactions) and several replies need `REST`.
- Masquerade is Zrzur only. Bots need an explicit grant.
- `AttachmentBuilder.setDescription()` is not sent.
- Every system message is `MessageType.System`; read `message.raw.system.type`.
