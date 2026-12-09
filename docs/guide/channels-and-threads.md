# Channels and threads

## Channel types

| Class | `ChannelType` | Value | What it is on Zrzur |
|---|---|---|---|
| `TextChannel` | `GuildText` | 0 | A server text channel. |
| `DMChannel` | `DM` | 1 | A direct message with one user. |
| `VoiceChannel` | `GuildVoice` | 2 | A server voice channel. It has a chat too. |
| `GroupDMChannel` | `GroupDM` | 3 | A group conversation. |
| `CategoryChannel` | `GuildCategory` | 4 | A server category (see below). |
| `ThreadChannel` | `PublicThread` | 11 | A thread or a forum post. |
| `ForumChannel` | `GuildForum` | 15 | A forum. Its posts are threads. |

Type guards: `isTextBased()`, `isSendable()`, `isVoiceBased()`,
`isThread()`, `isThreadOnly()` (a forum), `isDMBased()` and `inGuild()`.

```js
const channel = client.channels.cache.get(channelId);
if (channel?.isTextBased()) await channel.send("Hello");
```

Every channel has `id`, `type`, `createdAt`, `fetch()`, `delete(reason?)`
and `toString()` (`<#id>`). Server channels also have `guild`, `guildId`,
`name`, `parent`, `parentId`, `position`, `permissionOverwrites`,
`permissionsFor()`, `viewable`, `manageable`, `deletable`,
`createInvite()` and `fetchInvites()`.

Text, voice and thread channels and DMs have `send`, `messages`,
`bulkDelete`, `sendTyping`, `lastMessage`, `lastMessageId` and the
collectors. See [Messages](messages-and-embeds.md).

## Categories

On Zrzur, a category is part of the server, not a channel. The SDK shows
each one as a `CategoryChannel` so `channel.parent` works.

```js
import { CategoryChannel } from "@zrzur/sdk/bot";

const category = channel.parent; // CategoryChannel, or the parent of a thread, or null
if (category instanceof CategoryChannel) {
  category.children.cache; // its channels
  await category.children.create({ name: "announcements" });
  await category.setName("Info");
  await category.delete(); // its channels stay, outside any category
}
```

- `guild.channels.cache` holds the categories next to the channels.
- `category.edit({ name, topic })` changes the title and the note.
- Category permissions have role and `@everyone` overrides only.

## Creating channels

```js
import { ChannelType } from "@zrzur/sdk/bot";

const text = await guild.channels.create({
  name: "general",
  type: ChannelType.GuildText,
  topic: "Talk about anything",
  parent: category,
  rateLimitPerUser: 5,
  permissionOverwrites: [{ id: guild.id, deny: ["SendMessages"] }],
  reason: "New channel",
});

const voice = await guild.channels.create({ name: "Lounge", type: ChannelType.GuildVoice });
const forum = await guild.channels.create({ name: "help", type: ChannelType.GuildForum });
const info = await guild.channels.create({ name: "Info", type: ChannelType.GuildCategory });
```

`type` is `GuildText` (the default), `GuildVoice`, `GuildForum` or
`GuildCategory`. Other types throw. A category whose title already exists
(in any case) is reused, not created twice.

- Creating a channel needs Manage Channel (`ManageChannels`).
- A name is 1 to 32 characters. A topic is up to 1024 characters.
- A server can have 200 channels.
- Slowmode (`rateLimitPerUser`) is 0 to 21600 seconds (6 hours).

`rateLimitPerUser` and `permissionOverwrites` are set with more requests
right after the channel is created.

## Editing channels

```js
await channel.setName("rules");
await channel.setTopic("Read before posting"); // null removes it
await channel.setNSFW(true);
await channel.setRateLimitPerUser(10); // slowmode in seconds; 0 turns it off
await channel.setParent(category); // null takes it out of its category
await channel.edit({ name: "rules", topic: "…", nsfw: false, rateLimitPerUser: 0, reason: "Cleanup" });
await channel.lockPermissions(); // copy the category's permissions
```

`channel.topic` is Zrzur's channel description. `channel.announcement` is
Zrzur only: in an announcement channel only people who can manage messages
post.

`position` is read only. There is no `setPosition`.

## Voice channels

```js
const voice = guild.channels.cache.get(voiceId);
if (voice?.isVoiceBased()) {
  voice.members; // members in the channel now
  voice.userLimit; // 0 means no limit
  await voice.setUserLimit(10);
  voice.joinable; voice.speakable; // can the bot connect and speak
  await voice.send("Voice chat message"); // voice channels have a chat
}
```

`bitrate` is always `0` and `rtcRegion` is always `null`. Zrzur voice uses
LiveKit. See [Gateway and production](gateway-and-production.md#voice).

### Stages, room makers and rooms

A voice channel can be more than a call. The API shows this in the
channel's `voice` object (`channel.raw.voice`). SDK 2.2.0 has no
properties for it.

| `voice` field | What it means |
|---|---|
| `max_users` | Most people in the call at once. |
| `stage` | A stage: speakers talk, everyone else listens and can raise a hand. |
| `maker` | A room maker: a member who asks gets a voice room of their own next to it. |
| `room_name` | A room maker's name for its rooms. `{name}` stands for the member. Up to 32 characters. |
| `temporary` | A temporary room: the id of the member it was made for. It is removed when the last person leaves. |
| `locked`, `hidden` | A temporary room that only the people let in can join, or see. |
| `chat` | The id of a text channel whose messages show beside the call. None: the room's own messages. |

Change them with `PATCH /channels/{id}` and a `voice` object. This needs
Manage Channel. A channel becomes a stage (or a plain voice channel again)
only while nobody is in the call.

```js
await rest.patch(Routes.channel(voiceId), { body: { voice: { stage: true } } });
```

Bots can't make a room (`POST /channels/{id}/rooms`), and a room can't be
handed to a bot. A bot can read the stage (`GET /channels/{id}/stage`).
See [Gateway and production](gateway-and-production.md#voice) for joining a
call.

## Forums

```js
forum.availableTags; // [{ id, name, emoji, moderated }]
forum.requireTag; // every post needs a tag
await forum.setAvailableTags([{ name: "Bug" }, { name: "Question", emoji: "❓" }]);

const post = await forum.threads.create({
  name: "The app crashes on start",
  message: { content: "Steps to reproduce: …" },
  appliedTags: [bugTagId],
});
```

A forum post needs text. A forum has no `send`: post with
`threads.create`.

- A forum has up to 20 tags. A tag name is 1 to 20 characters.
- A post carries up to 5 tags, all from the forum. If the forum requires a tag, a post needs at least one.
- Starting a post needs Send Messages and Create Forum Posts.

## Threads

```js
// from a message
await message.startThread({ name: "Discussion" });

// in a text channel, from a message or with a first message
const t1 = await channel.threads.create({ name: "Plans", startMessage: messageId });
const thread = await channel.threads.create({ name: "Ideas", message: { content: "Post ideas here" } });

await thread.send("Hello thread");
await thread.setName("Renamed");
await thread.setArchived(true);
await thread.setLocked(true);
await post.setAppliedTags([questionTagId]);

const active = await channel.threads.fetchActive(); // { threads, hasMore }
const archived = await channel.threads.fetchArchived({ limit: 50 });
const all = await guild.channels.fetchActiveThreads();
```

| Property | Notes |
|---|---|
| `parent`, `parentId` | The text channel or forum. |
| `owner`, `ownerId` | Who started it. |
| `starterMessageId`, `fetchStarterMessage()` | |
| `archived`, `locked`, `appliedTags`, `messageCount` | |
| `autoArchiveDuration` | Always `null`. |

- Threads live in text channels and forums. Not in voice channels, and not in other threads.
- A thread name is 1 to 100 characters. A first message is 1 to 2000 characters.
- Starting a thread needs Send Messages and Create Threads (`CreatePublicThreads`). From a message it also needs Read Message History. A message can start one thread only.
- Writing in a thread needs Send Message in Threads (`SendMessagesInThreads`).
- A server can switch threads or forums off. Then starting one fails with `ThreadsDisabled` or `ForumsDisabled`.
- Threads use their parent channel's permissions.
- The thread's owner may rename, archive, reopen and tag it. For someone else's thread this needs Manage Messages. Locking (only moderators write) and reopening a locked thread always need Manage Messages.
- The API lists 50 threads per page (`limit` up to 100). `fetchActive()` returns the first page only.
- `thread.join()` and `thread.leave()` do nothing: everyone who can see the parent is in the thread.
- `thread.edit()` changes `name`, `archived`, `locked` and `appliedTags` only. On a thread, `setTopic`, `setNSFW` and `setRateLimitPerUser` change nothing today.

## Invites

```js
const invite = await channel.createInvite({ maxAge: 86400, maxUses: 10 });
console.log(invite.url); // https://zrzur.com/invite/<code>
const all = await guild.invites.fetch(); // every invite of the server
await guild.invites.delete(invite.code);
```

- Creating an invite needs Invite Others (`CreateInstantInvite`). Bots may create invites.
- `maxAge` is in seconds. Left out, the invite lasts 7 days. `0` keeps it until it is deleted. At most 30 days.
- `maxUses` is 1 to 100.
- Listing the server's invites needs Manage Server.
- A bot can't join a server through an invite. A person adds the bot.

## Direct messages

```js
await user.send("Hello!");
await member.send({ embeds: [embed] });
await client.users.send(userId, "Hello!");

const dm = await user.createDM(); // DMChannel
dm.recipient; // the user
user.dmChannel; // the cached DM channel, or null
```

A bot can start a conversation only when it shares a server or group with
the user and their privacy settings allow direct messages (from everyone,
or from people they share a server with). A bot can always answer someone
who wrote to it first, unless one of them blocked the other. Otherwise the
send fails with an `ApiError` whose code is
`RESTJSONErrorCodes.CannotSendMessagesToThisUser`
(`DirectMessagesRestricted`).

2.1.0 short forms: `client.users.openDM(userId)` and
`client.users.sendDM(userId, message)`.

## Zrzur specifics

- Categories are part of the server, not channels. They have no member overrides. Deleting one keeps its channels.
- Only text, voice and forum channels and categories. A stage, a room maker and a temporary room are voice channels with settings in `voice`. No announcement-following or media channels.
- Channel positions are read only.
- No private threads: `threads.create({ type: 12 })` (the private thread type) throws.
- Threads don't archive on their own. `autoArchiveDuration` is accepted, warns once and does nothing.
- Threads have no member list.
- Voice has no bitrate or region.
- A bot starts a DM only with a shared server or group and the user's permission. It can always answer someone who wrote first.
- Bots can't create groups, add or remove group members, make voice rooms, forward messages or mark channels as read. Search works for pinned messages only.
