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
const category = channel.parent; // CategoryChannel or null
category.children.cache; // its channels
await category.children.create({ name: "announcements" });
await category.setName("Info");
await category.delete(); // its channels stay, outside any category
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
voice.members; // members in the channel now
voice.userLimit; // 0 means no limit
await voice.setUserLimit(10);
voice.joinable; voice.speakable; // can the bot connect and speak
await voice.send("Voice chat message"); // voice channels have a chat
```

`bitrate` is always `0` and `rtcRegion` is always `null`. Zrzur voice uses
LiveKit. See [Gateway and production](gateway-and-production.md#voice).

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

## Threads

```js
// from a message
const thread = await message.startThread({ name: "Discussion" });

// in a text channel, from a message or with a first message
const t1 = await channel.threads.create({ name: "Plans", startMessage: messageId });
const t2 = await channel.threads.create({ name: "Ideas", message: { content: "Post ideas here" } });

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

- Threads use their parent channel's permissions.
- Renaming, archiving and locking someone else's thread needs Manage Messages.
- `thread.join()` and `thread.leave()` do nothing: everyone who can see the parent is in the thread.
- `thread.edit()` changes `name`, `archived`, `locked` and `appliedTags` only. On a thread, `setTopic`, `setNSFW` and `setRateLimitPerUser` change nothing today.

## Direct messages

```js
await user.send("Hello!");
await member.send({ embeds: [embed] });
await client.users.send(userId, "Hello!");

const dm = await user.createDM(); // DMChannel
dm.recipient; // the user
user.dmChannel; // the cached DM channel, or null
```

A bot can message a user only when it shares a server with them and their
privacy settings allow it. Otherwise the send fails with an `ApiError`
whose code is `RESTJSONErrorCodes.CannotSendMessagesToThisUser`
(`DirectMessagesRestricted`).

2.1.0 short forms: `client.users.openDM(userId)` and
`client.users.sendDM(userId, message)`.

## Differences from Discord

- Categories are part of the server, not channels. They have no member overrides. Deleting one keeps its channels.
- Only text, voice and forum channels and categories. No announcement-following, stage or media channels.
- Channel positions are read only.
- No private threads: `threads.create({ type: 12 })` (discord.js's `PrivateThread`) throws.
- Threads don't archive on their own. `autoArchiveDuration` is accepted, warns once and does nothing.
- Threads have no member list.
- Voice has no bitrate or region.
- DMs need a shared server and the user's permission.
