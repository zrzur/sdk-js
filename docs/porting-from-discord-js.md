# Porting a bot from discord.js

`@zrzur/sdk/bot` follows discord.js v14, so most bots run on Zrzur after a single change:

```diff
- import { Client, Events, GatewayIntentBits } from "discord.js";
+ import { Client, Events, GatewayIntentBits } from "@zrzur/sdk/bot";
```

This page lists everything else you might need to change.

The names are discord.js's, but the values behind them are Zrzur's. Permissions and intents have different bits on Zrzur, and ids are ULIDs, not snowflakes. Code that uses the names (`PermissionFlagsBits.BanMembers`, `GatewayIntentBits.Guilds`) works as it is. Code that hard-codes Discord's numbers doesn't. The library refuses those numbers where it can tell (intents).

## Checklist

1. Change the imports from `discord.js` (and `@discordjs/builders`, `@discordjs/rest`, `@discordjs/formatters`) to `@zrzur/sdk/bot`.
2. Use a Zrzur bot token (`ZRZUR_BOT_TOKEN`). Its application id is the bot's user id.
3. In `REST`, drop `{ version: "10" }`. It is accepted and ignored.
4. Replace any Discord number with its name: permissions, intents, channel types, component types, error codes.
5. Look for the features in [What Zrzur doesn't have](#what-zrzur-doesnt-have).
6. Switch on the privileged intents in the developer portal: Message Content, Server Members and Presence.
7. Run the bot. A Discord feature that Zrzur lacks shows up as a `ZrzurUnsupportedWarning` (once per feature) or as an error that says what to do.

## Same names, same behaviour

| discord.js | On Zrzur |
|---|---|
| `new Client({ intents, partials, presence, allowedMentions })` | Same. `partials` is accepted; uncached objects come as partials anyway. The default `allowedMentions` is ignored (see below). |
| `client.login(token)`, `client.destroy()`, `client.isReady()`, `readyAt`, `uptime`, `ws.ping`, `client.user`, `client.application` | Same. `login` resolves once the bot is ready, with the client (discord.js resolves with the token). |
| `Events.*` | Same names and arguments. Some events never come; see [events](guide/events.md). |
| `REST`, `Routes`, `rest.put(route, { body, files, query, reason })` | Same, with Zrzur's paths. |
| `SlashCommandBuilder`, option builders, `ContextMenuCommandBuilder`, `ApplicationCommandType`, `ApplicationCommandOptionType` | Same. The enums' values are Zrzur's names (`"String"`, not `3`). Numbers copied from Discord JSON are converted for you. |
| `EmbedBuilder`, `Colors`, `ButtonBuilder`, `ButtonStyle`, every select menu builder, `ActionRowBuilder`, `ModalBuilder`, `LabelBuilder`, `TextInputBuilder`, `TextInputStyle`, `ContainerBuilder`, `SectionBuilder`, `TextDisplayBuilder`, `SeparatorBuilder`, `MediaGalleryBuilder`, `FileBuilder`, `ThumbnailBuilder`, `AttachmentBuilder` | Same. Layout blocks need no `MessageFlags.IsComponentsV2`; the flag is accepted. |
| `interaction.isChatInputCommand()` and every other type guard | Same. |
| `interaction.options.getString/getInteger/getNumber/getBoolean/getUser/getMember/getChannel/getRole/getMentionable/getAttachment/getSubcommand/getSubcommandGroup/getFocused` | Same. |
| `reply`, `deferReply`, `editReply`, `followUp`, `deleteReply`, `fetchReply`, `update`, `deferUpdate`, `showModal`, `respond`, `withResponse`, `MessageFlags.Ephemeral` | Same, with a 3-second first answer and a 15-minute token. |
| `createMessageComponentCollector`, `awaitMessageComponent`, `awaitModalSubmit`, `createMessageCollector`, `awaitMessages`, `createReactionCollector`, `awaitReactions` | Same. |
| `PermissionsBitField`, `PermissionFlagsBits`, `member.permissions`, `permissionsIn`, `channel.permissionsFor`, `permissionOverwrites.edit/create/delete/set` | Same names, Zrzur's bits (table below). |
| `Collection` | The `@discordjs/collection` 1.x API. |
| `Guild`, `GuildMember`, `User`, `ClientUser`, `Role`, `Message`, `TextChannel`, `VoiceChannel`, `ForumChannel`, `ThreadChannel`, `CategoryChannel`, `DMChannel`, `Webhook`, `WebhookClient`, `Invite`, `GuildEmoji`, `MessageReaction`, `Attachment`, `Embed` | Same classes and the members Zrzur has data for. |
| `bold`, `italic`, `underline`, `strikethrough`, `spoiler`, `inlineCode`, `codeBlock`, `quote`, `blockQuote`, `hyperlink`, `userMention`, `channelMention`, `roleMention`, `time`, `TimestampStyles`, `heading`, `subtext` | Same, writing Zrzur's markdown (see below). |
| `DiscordAPIError`, `error.code`, `RESTJSONErrorCodes` | `error.code` is Zrzur's error name (`"UnknownMessage"`), and `RESTJSONErrorCodes.UnknownMessage` is that same name. |

## Things that look the same but differ

### Ids

Zrzur ids are 26-character ULIDs (`01HV…`), not number strings.

- `createdTimestamp` and `createdAt` still work: the library reads the time from the ULID.
- Don't parse ids as numbers, and don't use `SnowflakeUtil`.

### Servers ("guilds")

The library calls them guilds, as discord.js does. The Zrzur app calls them servers.

- `guild.memberCount` is the server's approximate count.
- There is no `@everyone` role. `guild.roles.everyone` stands for the server's default permissions. Its id is the server id, and `setPermissions()` changes the defaults.

### Roles are ranked

In Zrzur a **smaller rank is a higher role**. The library turns that around for you:

- `role.position` is larger for higher roles, as in discord.js. `role.rawPosition` is Zrzur's rank.
- `comparePositionTo`, `member.roles.highest`, `manageable`, `kickable`, `bannable` and `moderatable` follow Zrzur's rule: you act only on members whose highest role is strictly lower than yours.

`ManageRoles` maps to Zrzur's Manage Role (create, edit and delete roles). Giving roles to members is a permission of its own on Zrzur: `PermissionFlagsBits.AssignRoles`.

### Categories are not channels

Zrzur keeps categories in the server, not as channels. They are still shown as `CategoryChannel` (`ChannelType.GuildCategory`), with `children`, `permissionOverwrites` and `setName`.

- `channel.parent` and `parentId` work.
- `guild.channels.create({ type: ChannelType.GuildCategory, name })` creates one.
- `channel.setParent(category)` moves a channel into it.

Category permission overrides are for roles and everyone only.

### Channels

| Discord | Zrzur |
|---|---|
| Text channel | `TextChannel` (`GuildText`, 0) |
| Voice channel | `VoiceChannel` (`GuildVoice`, 2). Zrzur voice channels have a chat too. |
| Forum | `ForumChannel` (`GuildForum`, 15) |
| Public thread, forum post | `ThreadChannel` (`PublicThread`, 11) |
| DM, group DM | `DMChannel` (1), `GroupDMChannel` (3) |

- Command options and channel menus can only be limited to `GuildText` and `GuildVoice`.
- Threads:
  - There is no `autoArchiveDuration`: the setting warns once and does nothing. Threads stay open until archived, and a new message reopens them.
  - Private threads and thread members don't exist on Zrzur.
  - `join()` and `leave()` do nothing.

### Permissions

The names are discord.js's and the bits are Zrzur's:

| discord.js | Zrzur permission |
|---|---|
| `CreateInstantInvite` | Invite Others |
| `KickMembers`, `BanMembers`, `Administrator` | same |
| `ManageChannels` | Manage Channel |
| `ManageGuild` | Manage Server |
| `AddReactions` | React |
| `ViewAuditLog` | View Audit Logs |
| `Stream` | Video |
| `ViewChannel`, `ReadMessageHistory`, `ManageMessages`, `MentionEveryone`, `UseExternalEmojis`, `ManageWebhooks` | same |
| `SendMessages` | Send Message |
| `EmbedLinks` | Send Embeds |
| `AttachFiles` | Upload Files |
| `Connect`, `Speak`, `MuteMembers`, `DeafenMembers`, `MoveMembers`, `ChangeNickname`, `ManageNicknames` | same |
| `ManageRoles` | Manage Role (giving roles is `AssignRoles`) |
| `ManageGuildExpressions` | Manage Customisation (emojis) |
| `ModerateMembers` | Timeout Members |
| `ManageEvents`, `CreateEvents` | Manage Events |
| `ManageThreads`, `PinMessages` | Manage Messages (what Zrzur checks for those actions) |
| `CreatePublicThreads` | Create Threads |
| `SendMessagesInThreads` | Send Message In Threads |
| `UseSoundboard`, `BypassSlowmode` | same |

Names only Zrzur has: `ManagePermissions`, `AssignRoles`, `Masquerade`, `Video`, `Listen`, `MentionRoles`, `ManageJoinRequests`, `CreateForumPosts`, `ManageSoundboard`, `ChangeAvatar`, `RemoveAvatars`.

Discord-only flags are left out of `PermissionFlagsBits`, so TypeScript flags them; by name they throw an error saying what to use: `SendTTSMessages`, `PrioritySpeaker`, `UseVAD`, `RequestToSpeak`, `ViewGuildInsights`, `UseApplicationCommands`, `CreatePrivateThreads`, `UseExternalStickers`, `CreateGuildExpressions`, `UseEmbeddedActivities`, `SendVoiceMessages`, `SendPolls`, `UseExternalApps`, `UseExternalSounds`, `ViewCreatorMonetizationAnalytics`.

Zrzur roles can also deny permissions server-wide: `role.deniedPermissions`, and `role.setPermissions(allow, deny)`.

### Intents

| discord.js | Zrzur intent |
|---|---|
| `Guilds`, `GuildModeration`, `GuildExpressions`, `GuildWebhooks`, `GuildInvites`, `GuildIntegrations`, `GuildScheduledEvents` | Servers (1) |
| `GuildMessages`, `GuildMessageTyping`, `GuildMessagePolls` | Server Messages (2) |
| `DirectMessages`, `DirectMessageTyping`, `DirectMessagePolls` | Direct Messages (4) |
| `GuildMessageReactions`, `DirectMessageReactions` | Reactions (8) |
| `GuildVoiceStates` | Voice States (16) |
| `MessageContent` | Message Content (1024), privileged |
| `GuildMembers` | Server Members (2048), privileged |
| `GuildPresences` | Presence (4096), privileged |

- Interactions always arrive.
- `AutoModerationConfiguration` and `AutoModerationExecution` don't exist and throw.
- A number copied from Discord is refused.

### Messages

- **Mentions.** Zrzur has no `allowedMentions` filter on bot messages.
  - `allowedMentions.repliedUser` works: it decides whether a reply pings.
  - The other options warn once. Write a mention only where it should ping.
  - `WebhookClient` supports the full `allowedMentions`.
- **Markdown.**
  - Mostly Discord's.
  - Role mentions are `<%id>`; `roleMention()` writes them.
  - Custom emojis are `:id:` (`formatEmoji(id)`, `message.react(":id:")`).
  - Timestamps `<t:…>` work, with two extra styles, `s` and `S`.
- **Flags.**
  - `SuppressNotifications` works.
  - `SuppressEmbeds` removes link previews right after sending.
  - `Ephemeral` applies to interaction answers.
- **Embeds.**
  - Same limits as Discord: 256 / 4096 / 25 fields / 1024 / 2048 / 6000.
  - `setImage("https://…")` and `setThumbnail` load through Zrzur's media proxy.
  - `attachment://name.png` uses a file of the same message.
  - Embed colours are hex strings on the wire; `setColor(0xE0195F)` takes care of that.
- **Edits** can't add or remove files.
- **Polls.** `poll: { question: { text }, answers, duration, allowMultiselect }`.
  - `duration` is in hours: 1, 4, 8, 24, 72, 168 or 336.
  - Bots can't vote.
  - `messagePollVoteAdd` has no user id, because Zrzur polls are anonymous on the gateway.
- **Forwarding and crossposting.** Zrzur bots can't forward messages (`message.forward()` throws) and there is no crossposting.

### Interactions

- **Files.** Answers carry no files. `reply({ files })` throws, so send files with `interaction.channel.send({ files })`.
- **`fetchReply()` and `withResponse`.** These resolve with the message the gateway brings for the interaction. The bot needs to see the channel, so keep `GatewayIntentBits.GuildMessages`. A private (ephemeral) answer is not a channel message, so it gives `null`.
- **`interaction.targetMessage`.** Message context menus carry only the message id. You get the cached message or an empty one; call `await interaction.targetMessage.fetch()` for its content.
- **Command settings.** Commands have no contexts, DM setting or integration types. `setContexts`, `setDMPermission` and `setIntegrationTypes` warn once and send nothing.
- **Command limits.** 100 slash commands, 5 user commands and 5 message commands per scope; 25 options, 25 choices.

### Presence

Zrzur bots show a status (`online`, `idle`, `dnd`, `invisible`) and a status text.

- `setPresence({ activities: [{ name: "chess", type: ActivityType.Playing }] })` shows "chess". The activity type is not shown, and you get a warning once.
- A `Custom` activity's `state` is used as is.
- Zrzur's Focus and Busy are both `dnd` in `presence.status`.

### Errors

`error.code` is a string such as `"MissingPermission"` or `"UnknownMessage"`.

- Compare it with `RESTJSONErrorCodes` or the `ERROR_CODES` list, not with Discord's numbers.
- `error.status` and `error.method` are the same as in discord.js.

### Rate limits

- Requests per route are counted in 10-second windows, and every bot has a global limit of 50 requests a second.
- The library waits short limits out.
- `rest.on(RESTEvents.RateLimited, …)` reports each one.

## What Zrzur doesn't have

| discord.js feature | What happens |
|---|---|
| Sharding, `ShardingManager` | One connection serves every server. Shard events come for shard 0. |
| `@discordjs/voice` | Zrzur voice is LiveKit: get a ticket with `client.voice` (see the [voice docs](https://developers.zrzur.com/voice)). |
| Stickers | Not sent (warning). |
| Text-to-speech | Not sent (warning). |
| Private threads, thread members, auto-archive | See above. |
| Stage instances | Stages are settings of a voice channel. |
| AutoMod events, audit log events | AutoMod rules and the audit log are REST only (`guild.fetchAuditLogs()`). |
| `inviteCreate`, `inviteDelete`, `guildBanRemove`, `channelPinsUpdate`, `guildMembersChunk` events | Zrzur never sends them. Listening warns once. |
| Entitlements, SKUs, premium buttons | None for bots. |
| User-installed apps, command contexts | Bots are installed on servers. |
| Files in interaction answers | Send them to the channel. |
| `allowedMentions` on bot messages | Only `repliedUser` applies. |
| Bots voting in polls, forwarding messages | Refused by the server. |

## Zrzur features discord.js doesn't have

- `setRestrict({ users, roles })` on buttons and menus: only those people may use them.
- Masquerade: `channel.send({ masquerade: { name, avatar } })` (needs the Masquerade permission).
- `client.on("start", …)`: someone pressed Start in their DM with the bot.
- The 2.1.0 router (`client.command`, `client.component`, `client.modal`, `client.autocomplete`) and managers (`client.messages`, `client.members`, …), which you can mix with the discord.js style.
- Interactions over HTTP with `client.listen({ port, ... })`.
