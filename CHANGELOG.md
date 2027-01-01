# Changelog

All notable changes to `@zrzur/sdk` are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the package follows [semantic versioning](https://semver.org/). Release notes are also on [GitHub Releases](https://github.com/zrzur/sdk-js/releases) and the package on [npm](https://www.npmjs.com/package/@zrzur/sdk).

## [Unreleased]

### Added

- A third prompt to copy into an AI: [a game and its bot in one project](docs/guide/prompt-game-and-bot.md).

## [2.6.0] - 2027-01-01

For Zrzur 27.1.0. New features and corrections: nothing is removed.

### Added

- Activities (proposals 0067, 0072): a web page that people open together in a voice room, a text channel, a private chat or a group, from a bot. New entry point `@zrzur/sdk/activities` for the page: `RoomApp` (`ready()`, `user`, `participants`, `launchToken`, `language`, `direction`, `layout`, `permissions`, events, `askPermissions()`, `signIn()`, `openLink()`, `invite()`, `newLaunchToken()`, `close()`) and `ActivityError`. One file, browser only, no dependencies.
- For the bot, in `@zrzur/sdk/bot`: `interaction.launchActivity()`, `ApplicationCommandType.EntryPoint`, the `RoomAppSessionStart`, `RoomAppSessionUpdate` and `RoomAppSessionEnd` events with `RoomAppSession`, `client.fetchRoomAppSession()`, and `Routes.applicationRoomSession()` and `Routes.botRoomApp()`.
- For the developer's own server: `verifyLaunchToken()` and `LaunchTokenError`. It checks Zrzur's signature (Ed25519) and every field, and takes a token once. `test` in its answer and in `RoomAppSession` marks a session of your test version.
- The activity routes and types (`RoomApp`, `RoomAppCard`, `RoomAppStarted`, `RoomAppSession` …) in the API types.
- A game without the plumbing: `serveActivity()` in the new entry point `@zrzur/sdk/activities/server` (Node.js, no dependencies) serves the page, checks launch tokens, keeps sessions together, brings people back after a lost connection, shares a state and applies limits. `joinRoom()`, `ActivityRoom` and `textsFor()` in `@zrzur/sdk/activities` are the page's side.
- The test room for activities: `zrzur-activity dev` shows an activity to two people side by side, without a bot or an account, and again after every save. `--place chat` and `--place private` show it as it is in a text channel and in a private chat. It has the rules of Zrzur's gateway (sandbox, closed browser features, full screen only after a press), so nothing works there that fails in Zrzur by its rules. Also as `startHost()` from `@zrzur/sdk/activities/test-room`.
- `serveActivity()` says how long each file may be kept: files with a hash in their name for good, so that a large game loads once; pages never. See [Large games: load once](docs/guide/activities.md#large-games-load-once).
- `create-zrzur-activity` (in this repository, not published yet): copies a starter, a game for two in 99 lines and seven languages.
- `@zrzur/sdk/activities/embedded`: an adapter for pages that were made for a frame in another chat app. Our own code; one import changes.
- In `RoomApp`: `place()`, `followVoice()`, `setPlaying()`, `choosePicture()`, `sharePicture()`, `share()` and `openProfile()`.
- `followFriends()`, and `RELATIONSHIP_UPDATE` comes: when a friend who plays the activity too comes or goes.
- Links to an activity with a title, a line and a picture of their own: `client.createActivityLink()`, `client.deleteActivityLink()`, `share(words, { linkId })`, and `link_id` in the adapter. `getContext().launch` says by which link somebody came.
- Bot guide: [Activities](docs/guide/activities.md).
- Prompts to copy into an AI, with our rules in them: [build a game](docs/guide/prompt-activity.md) and [build a bot](docs/guide/prompt-bot.md).
- Guides: [Moving an activity](docs/guide/moving-an-activity.md) and [A professional game](docs/guide/activities-professional.md).
- Forums, in `@zrzur/sdk/solid`: `channel.fetchPosts()` gives a page of posts with their first messages, by last activity or by date, filtered by tags and by words of the title (server 27.1). `thread.pinned`, `editThread({ pinned })` and `createThread({ attachments })`.

### Changed

- `interaction.isContextMenuCommand()` is true only for user and message commands, not for every command that is no slash command.
- The repository's front page is shorter and its README says what is where: documents are in `docs/`, how to contribute and the security policy in `.github/`. In the npm package `MODIFICATIONS.md` is now `docs/MODIFICATIONS.md`.

### Fixed

- `Client`: a deleted message, or many at once, takes its mention out of the unread state.
- A bot that leaves a server, or is kicked or banned, forgets the server with its channels and emojis and emits `guildDelete`, once (#52, by @bfrontend).

## [2.5.0] - 2026-12-19

For Zrzur 27.0.0. New features only: nothing is removed or changed in a way that breaks existing code.

### Added

- Live progress bar in embeds (proposal 0050): `EmbedProgress` and `progress` on sendable, received and webhook text embeds; `Progress` (`start`, `pause`, `resume`, `seek`, `at`, `from`), `progressAt`, `PROGRESS_MAX_DURATION_MS` and `EmbedBuilder.progress()` / `setProgress()` in `@zrzur/sdk/bot`. Apps: `TextEmbed.progress` (`TextEmbedProgress`, times in milliseconds) in `@zrzur/sdk/solid`. The bot sends the timing once and every Zrzur app moves the bar itself. A new section in the bot guide ([Messages and embeds](docs/guide/messages-and-embeds.md#live-progress-bar-zrzur-only)).
- Bots show an activity (proposal 0037): `client.user.setActivity("Quran", { type: ActivityType.Listening, details: "Surah Al-Kahf", startedAt })` and `setPresence({ activities: [...] })` now send `SetActivity` with the new source `Bot` for Playing, Listening, Watching and Competing, and the app shows "Listening to Quran" under the bot's name. Where the server does not show it (refused, rich presence off, or an older server that does not answer within 5 seconds) the name becomes the status text as before, with a `warn` event. The activity is sent again after a reconnect. New optional `details` and `startedAt` on an activity. `user.presence.activities` lists real activities first, then the status text; `presenceUpdate` also fires when activities change.
- `ActivitySource` and the `SetActivity` / `ActivityRefused` gateway messages know the `Bot` source.
- Role name styles (proposal 0052): `RoleNameStyle` (`name_font`, `name_colour`, `name_effect`, the same values as a profile's name style), `name_style` on roles and in `DataEditRole` (an empty style removes it, as does `remove: ["NameStyle"]`), `role_name_styles_disabled` on servers and in `DataEditServer`. Apps: `ServerRole.nameStyle`, `Server.roleNameStylesDisabled` and `ServerMember.nameStyleRole` (the highest of the member's roles with a style, or `null` when the server switched them off) in `@zrzur/sdk/solid`; the bot client drops a cleared `NameStyle` from `role.raw`.
- Gift links with the code in the body: `POST /billing/gifts/lookup` and `POST /billing/gifts/redeem` take `DataGiftCode` (`{ code }`), so proxy and access logs never hold a redeemable code.

### Deprecated

- `GET /billing/gifts/{code}` and `POST /billing/gifts/{code}/redeem`: the server keeps them for one release; use the body routes.

## [2.4.0] - 2026-12-12

For Zrzur 26.5.0. New features only: nothing is removed or changed in a way that breaks existing code.

### Added

- Server stickers: `@zrzur/sdk/solid/stickers` (`fetchStickers`, `createSticker`, `editSticker`, `deleteSticker`, `stickerUrl`), the `stickerEvent` client event, `Message.sticker`, the `ManageStickers` permission (bit 5) and the sticker routes and types in the API layer.
- Your own stickers: `fetchOwnStickers`, `createOwnSticker`, `saveStickerFromMessage`, `editOwnSticker` and `deleteOwnSticker` in `@zrzur/sdk/solid/stickers`, the `/users/@me/stickers` routes, and the `UserSticker` and `UserStickerList` types.
- Invites to play and Ask to Join: `Message.gameInvite` (the game, the group, whether Join puts people into the game, the expiry; never the join secret), the `gameJoinEvent` client event (`GameJoinRequest` to the person playing, `GameJoinAnswer` to the person who asked), `party` on activities and `joinable` on `DataActivity`, `join_requests` in the privacy settings, and the `/game-invites` routes and types in the API layer.
- End-to-end encryption hook (proposal 0023): the SDK holds no key and runs no crypto. An app that encrypts direct messages and groups sets `client.messageCodec` (`MessageCodec`); `Channel.sendMessage` and `Message.edit` then send its ciphertext in DMs and groups, and every encrypted message loaded or received is passed to its `decode`. `Message.e2ee`, `Message.e2eeState` (`pending`, `ok`, `failed`), `Message.setDecrypted()`, the `messageDecrypted` and `e2eeEvent` events, and the `/e2ee` routes and types.
- Safety: `Channel.requestSpam` (a message request in the Spam folder) and `RequestSpam` in channel updates, `Server.mediaFilter` (the server-wide sensitive picture filter), and `LimitContact` and the friend request captcha in the API types.
- `keep_account` on both login forms: signing in cancels the account's own scheduled deletion.
- Gift links: the three `/billing/gifts` routes, `GiftCode`, `GiftCodeState`, `GiftItem`, the `GiftCode` order product, the `Gift` Wings source and the `GiftCodeUsed` error.
- Connections and linked roles: the Bluesky connection, the Spotify, Xbox and PlayStation services, and the linked roles routes.
- Local prices: `country` and `price_percent` on billing plans.
- New error types: `TooManyUserNotes`, `GameNotFound`, `GameCatalogueUnavailable`, `ContactLimited`, `MediaBlocked`, `E2eeConflict` and `E2eeRequired`.

### Changed

- The bot guide says which game-invite and sticker routes bots can use.

## [2.3.0] - 2026-12-09

### Changed

- The bot guide is checked against the server's code: wrong limits, return values and permission rules are fixed. New pages: [Server features](docs/guide/server-features.md) (scheduled events, tournaments, teams, tickets) and the [API reference index](docs/guide/api-reference.md) (every route a bot can call, with its permission). The guide now also covers close codes, rate limit buckets, system messages, poll and component limits, and the routes that refuse bots.

### Fixed

- A server's members load once per connection instead of on every visit; two loads at the same moment share one request. ([#37](https://github.com/zrzur/sdk-js/pull/37))

### Security

- `redact()` also hides the code in account links (`/auth/account/verify/…`, `/auth/account/change-request/…`) in `ApiError`, its message and the paths given to hooks.
- `soundLibraryPreviewUrl` and `proxiedImageURL` trim trailing slashes without a slow regular expression, and the Python example refuses TLS older than 1.2. ([#38](https://github.com/zrzur/sdk-js/pull/38))

### The room's chat beside a voice room (2026-12-06)

- `channel.voice.chat`: the text channel linked as a voice room's chat (proposal 0004); none means the room's own messages. `VoiceInformation.chat` and `DataEditVoiceInformation.chat` in the API types (an empty text clears the link).

### Create polls permission, events list (2026-12-06)

- `Permission.CreatePolls` (bit 50), in `DEFAULT_PERMISSION`: starting a poll needs it on servers that run the matching backend. The bot client maps `SendPolls` and `CreatePolls` to it; `SendPolls` no longer throws as unsupported.
- `serverEvents.fetchForServer` no longer drops an event that arrived over the connection while the list was loading.

## [2.2.0] - 2026-11-30

### The bot `Client` (2026-11-30)

`@zrzur/sdk/bot` gains a full bot client: `Client` with intents, events, structures, managers and caches, plus builders, `REST` and `Routes`, permissions and collectors. It is additive: every 2.1.0 API keeps working unchanged, and nothing is deprecated. See `docs/migration-2.2.md` and the guide in `docs/guide/`.

- **Client.**
  - New options: `intents` (`GatewayIntentBits`, names or numbers), `presence`, `partials` (accepted), `messageCacheSize`, `cdnUrl`, `rest`.
  - Events with structures: `clientReady`/`ready`, `messageCreate`/`Update`/`Delete`/`DeleteBulk`, `messageReactionAdd`/`Remove`/`RemoveEmoji`, `typingStart`.
  - More events: `guildCreate`/`Update`/`Delete`, `guildMemberAdd`/`Update`/`Remove`, `guildBanAdd`, `roleCreate`/`Update`/`Delete`, `channelCreate`/`Update`/`Delete`, `threadCreate`/`Update`/`Delete`, `emojiCreate`/`Update`/`Delete`.
  - Also `userUpdate`, `presenceUpdate`, `voiceStateUpdate`, `webhooksUpdate`, `guildScheduledEvent*`, `messagePollVoteAdd`/`Remove`, `shard*`, `raw` and `error`.
  - Caches: `client.guilds`, plus `cache` on `client.channels`, `client.users` and `client.emojis`.
  - `once`, `isReady`, `readyAt`, `uptime`, `ws.ping`, `application.commands`, `fetchWebhook`, `fetchInvite`.
  - Interactions always arrive, whatever the intents.
  - Listening to an event Zrzur never sends (`inviteCreate`, …) warns once (`ZRZUR_UNSUPPORTED`).
- **Structures.**
  - `Guild`, `GuildMember`, `Role`, `User`, `ClientUser`, `Message`, `MessageReaction`, `Attachment`, `Embed`, `Invite`, `GuildEmoji`, `GuildBan`, `VoiceState`, `Webhook`, `WebhookClient`.
  - Channels: `TextChannel`, `VoiceChannel`, `ForumChannel`, `ThreadChannel`, `CategoryChannel` (Zrzur categories), `DMChannel`, `GroupDMChannel`.
  - Managers with caches: `guild.members`, `roles`, `channels`, `bans`, `emojis`, `invites`, `commands`; `channel.messages`, `threads`, `permissionOverwrites`; `member.roles`; `message.reactions`.
  - Role positions come from Zrzur's ranks; `guild.roles.everyone` is the server's default permissions.
- **Messages.**
  - `channel.send` and `message.reply`/`edit` take message options: `content`, `embeds` (builders or embed JSON), `components`, `files` (`AttachmentBuilder`, bytes, paths, URLs; `attachment://` in embeds and blocks), `reply`, `flags`, `poll`, Zrzur's `masquerade`.
  - `allowedMentions.repliedUser` decides the reply ping. The other `allowedMentions` options, `tts` and `stickers` warn once.
- **Interactions.**
  - `interaction.options`: `getString`, `getUser`, `getMember`, `getChannel`, `getRole`, `getMentionable`, `getAttachment`, `getSubcommand`, `getSubcommandGroup`, `getFocused`, and the rest.
  - `client`, `channel`, `guild`, `commandId`, `targetUser`, `targetMember`, `targetMessage`, `component`.
  - `fetchReply`, `withResponse`/`fetchReply` on `reply` and `deferReply`, and `InteractionResponse` (`awaitMessageComponent`, `createMessageComponentCollector`).
  - `interaction.user` and `interaction.member` are structures that keep their 2.1.0 fields. `member.roles` is still the id array, and also has `.cache`, `.add`, `.remove` and `.highest`.
  - `memberPermissions` and `appPermissions` are bit fields that stay numbers in arithmetic and JSON.
  - Files in an answer throw a clear error: Zrzur's answers carry none.
- **Builders.**
  - `SlashCommandBuilder` takes the setter chain (`setName`, `addStringOption(o => …)`, `addSubcommand`, `setDefaultMemberPermissions`) as well as the short form, with the same JSON.
  - New: option builder classes, `ContextMenuCommandBuilder`, `ApplicationCommandType`, `ApplicationCommandOptionType`, and `toCommandJSON`, which normalizes plain command JSON (numeric types, bigint permissions).
  - `setContexts`, `setIntegrationTypes` and `setDMPermission` warn once and send nothing.
  - `EmbedBuilder` gains the long setters (`setTitle`, `setDescription`, …), `.data`, `from` and `Colors`.
  - Layout builders: `ContainerBuilder`, `SectionBuilder`, `SeparatorBuilder`, `MediaGalleryBuilder`, `FileBuilder`, `ThumbnailBuilder`. Form fields: `CheckboxBuilder`, `CheckboxGroupBuilder`, `RadioGroupBuilder`, `FileUploadBuilder`.
  - `MessageFlags.IsComponentsV2` is accepted. `ChannelType` lists every kind.
- **REST.**
  - `new REST().setToken(token)` and `rest.get`/`post`/`put`/`patch`/`delete(route, { body, files, query, reason, headers, auth })`. `client.rest` is one, and the 2.1.0 form still works.
  - `Routes` has named helpers for Zrzur's paths.
  - `RESTEvents.RateLimited`.
  - `ApiError` from `@zrzur/sdk/bot`, `error.code`, and `RESTJSONErrorCodes` mapped to Zrzur's error types.
- **Permissions and intents.**
  - `PermissionFlagsBits` and `GatewayIntentBits`: named flags with Zrzur's bits.
  - `PermissionsBitField` and `IntentsBitField`.
  - Permission and intent names Zrzur does not have throw an error that says what to use; intent numbers with bits Zrzur does not use are refused.
- **Also new:** `Collection`, message and reaction collectors, formatters (`bold`, `userMention`, `roleMention` writing `<%id>`, `time`, …) and `ActivityType`.
- **TypeScript only.** In `@zrzur/sdk/bot` the names `Message`, `User`, `Role` and `Webhook` are now the classes. The API types are `APIMessage`, `APIUser`, `APIRole` and `APIWebhook`.
- **Docs.** The README is in English. New: a guide and a migration guide. The user-facing strings in the examples are in English, and there are `Client` examples in `examples/client/`.
- **Tests.** The new tests run against a fake Zrzur whose routes and body fields are checked against the OpenAPI document. A 2.1.0 bot is tested unchanged.

### Contract regenerated from backend 26.3.0-beta.6 (2026-11-23)

- `api/openapi.json`, `api/gateway.schema.json` and the generated `src/api/` come from the merged backend again (the gateway schema had been taken from one side of a merge). New: `RevoltFeatures.community_frames`, whether creators' profile frames are open on the server (off by default). 453 routes, 553 types; `api:check-backend` matches all 453.

### Name styles (2026-11-22)

- `UserStyle.name_effect` (`halo`, `edge`, `lifted`, `sheen`) and `name_colour` with up to five colours (three to five draw a spectrum). Additive.

### A new avatar shows for others without a reload (2026-11-22)

For the next version after 2.0.0 (2.0.0 on npm is final and does not have this).

- A user the client already knew kept the avatar, username and display name it first saw: a newer copy of the same user from the gateway (the author of a new message, a `Ready` after a reconnect, a relationship change) was dropped. It now brings the avatar, the username, the discriminator and the display name of a known user up to date. The same picture again keeps its `File` object, so nothing is loaded twice.
- A change made this way is announced as `userUpdate` with the values before it, like a `UserUpdate` event.
- A copy from a REST answer (member lists, message pages and search, mentions, the member sync) brings it up to date only when its request started after the last gateway news of that user (a `UserUpdate`, or the user in Ready or a message): an older answer would undo a newer change. So a member list fetched after a reconnect brings an avatar changed while the connection was down.
- `users.requestStamp()` (take it before such a request), `users.noteGatewayUpdate(id)`, and a new optional last argument on `users.getOrCreate(id, data, source?)` (`true` for the gateway, a stamp for REST; without it a known user is kept as is) and `users.hydrateIfNotHas(id, data, requestStamp?)`.

### Bot dashboards: check who may manage a server (security, 2026-11-22)

- New `members.permissions(serverId, userId)` (server-wide bits, as the API computes them) and `members.canManage(serverId, userId)` (owner or Manage Server) in `@zrzur/sdk/bot`, and the pure `serverPermission()`. Check one of them before a dashboard changes the bot's settings for a server.
- `members.permissions()` follows a server mute (no Speak, no Video) and deafen (no Listen), as the API does. Someone who is not a member (left, kicked or banned) holds `0n`, and `canManage` is `false`; other errors still throw.
- `bitwiseAndEq`, `hasPermission` and `havePermission` are unchanged; their docs now say that a check with no permission named answers `true`, and that `server.havePermission` is the signed-in account's (for a bot: the bot's own), not a dashboard user's.

### Profile frames

- `UserStyle.profile_frame` (a built-in frame id or `c:<id>` for a community frame) and the read-only `profile_frame_file`; `CommunityItemKind` gains `Frame` (`/community/frames`). Additive: older clients ignore both.

### Rich presence (2026-11-22)

- `User.activities` (the main one first: an app's own report, then what the desktop app saw, then Steam) and `User.activity`. Empty while the user is offline or invisible (your own stay visible to you). `UserUpdate` events replace the list; `[]` clears it.
- `client.setActivity(source, activity)` sends the new gateway message `SetActivity` (`source` is `"Rpc"` or `"Desktop"`; `null` clears). For people only: the server refuses a bot's session with `IsBot`, and nothing in `@zrzur/sdk/bot` sets a person's activity. The server takes 5 changes in 20 seconds.
- A refused `SetActivity` arrives as the event `ActivityRefused { source, error }` and the connection stays open; the client emits `activityRefused(source, error)`. Your own privacy changes (from any session) arrive as `PrivacyUpdate { privacy }`, emitted as `privacyUpdate(privacy)`.
- `UserPrivacy.share_activity` (off until chosen), `share_steam_activity`, `activity_intro_seen` (the one-time question was answered) and the server-set `activity_friends_only` (under 18 or no stated age: only friends see it), through `users.fetchPrivacy()` and `users.editPrivacy()`.
- New entry point `@zrzur/sdk/rpc` (Node.js only): `ZrzurRpc` lets a game or app on the same computer tell the Zrzur desktop app what it is doing over the local pipe `zrzur-ipc-N` (`connect()`, `setActivity()`, `close()`). Nothing goes over the network.
- Generated types: `UserActivity`, `ActivitySource`, `ActivityType`, `ActivityButton`, `DataActivity`; `RevoltFeatures.rich_presence` and `rich_presence_steam`.

### Custom invite link eligibility (2026-11-21)

- `Server.fetchVanityEligibility()` (`GET /servers/{target}/vanity/eligibility`) returns whether the server may hold a custom invite link, its members and recent activity against the rule, the way it qualifies (`via`) and `linkEndsAt` while a link counts down. New types `VanityEligibility`, `VanityPath`, `VanityMissing`.
- `ServerVanityInvite` has optional `via` and `noticeSentAt`; `ServerFlags.Partner` (4) is new. The API error `VanityNotEligible` is in the generated types.

### Bots in direct messages (2026-11-22)

- `client.on("start", (interaction) => …)` (and `off`): a person pressed Start in their direct message with the bot. `interaction.startPayload` is the `?start=` of the bot link they opened, or `null`. `interaction.isStart()`. Every start listener runs; one that fails goes to `onError`.
- Protocol: `Interaction.start` (`{ payload?: string }`), interaction type `Start`, `DataCreateInteraction.payload`, `features.bot_dms` in the root configuration (from the API snapshot).

### Resume from the app's own reconnect

- `Gateway.connect(uri, token, { resume: true })` and `Client.connect({ resume: true })` ask the gateway to resume the last session (same address and token, `resume` option on), as the built-in reconnect timer already did. The missed events come again in order, then `Resumed`; the app client marks itself ready and emits the new `resumed` event (no second `ready`). When the gateway can't resume (the window has passed, or the server restarted) it answers `InvalidSession` and the gateway authenticates on the same socket: a full `Ready` follows as before. Without the option `connect()` starts fresh, as before. No protocol change.

### Bot library: fixes from the audit of 2026-11-21

- An async event listener that fails no longer ends the bot: the error goes to `onError` (`on`, `onMessage`, `onMemberJoin`, `onMemberLeave`, `onReaction`). The same for `collect`, `end` and `ignore` handlers of collectors, sync or async.
- `login()` fails instead of waiting for ever when the gateway gives up (a token refused three times) or the client is destroyed; a `Ready` that never follows `Authenticated` drops the connection and tries again after the new `readyTimeout` (60 s by default, so a large `Ready` over a slow link is not cut off).
- **Changed:** `messages.fetchMany({ after })` sorts oldest first (it was newest first), so paging forward after a restart skips nothing; a `sort` option overrides it.
- `members.addRole` / `removeRole` (per member) and `servers.ensureCategory` (per server) run one after another, so the bot's own calls at the same moment no longer undo each other.
- `onReaction` skips the bot's own reactions, like `onMessage`; `{ includeSelf: true }` keeps them.
- `destroy()` ends every collector (reason `clientDestroy`).
- `collector.next()` no longer leaves a listener behind each call.
- **Changed:** an `error` event of a collector with no `error` listener goes to the bot's `onError` (it was thrown).
- New `client.off()`. The default error log says `[@zrzur/sdk]`.
- An interaction answer waits out a `429` only while it can still arrive before `respond_by` (new `RequestOptions.maxWait`); it threw after waiting up to 30 s before.
- **Changed:** Gateway: a Ping every 20 s, and the line is given up after 60 s without any Pong (was 30 s and 10 s), as the developer docs say. `pongTimeout` now means the time since the last Pong (it was the wait for the answer to one Ping), and is never less than twice `heartbeatInterval`.
- `channels.create({ private: true })`.
- `bots.createBot(name)` documents the bot name rule: one space between words is allowed ("Liro Bot" is shown as typed, the username is `Liro_Bot`), as the backend now takes it.
- API layer and gateway schema exported from backend 26.2.0 with the audit fixes: 22 routes added (saved messages, reminders, voice capture, server import, on-join, account join and verify), a `Bot Token` security scheme, MFA tickets listed on top of signing in. Gateway types `VoiceCaptureUpdate`, `MessageReminderDue` and `StageChange` (gateway only, now in `protocol.ts`; still exported from the API types as before).
- `scripts/check-backend-routes.mjs` reads the backend's mount table and compares full paths; it compared route tails and passed 22 missing routes.

- Events (26.1.0-beta.5): `serverEvents.setMuted`, `setLink`, `removeLink`, `fetchByLink`, `createInvitation`, `fetchInvitations`, `deleteInvitation`, `acceptInvitation`; `ServerEvent.reminders`, `.link`, `.link_public`; `ServerEventRsvp.muted`. Fixed: reloading a list kept your old place on the waiting list.
- Events (Beta 5): answers, seats, visibility, drafts and organisers. `client.serverEvents` gains `setAnswer(server, event, "Going" | "Maybe" | "NotGoing")` and `withdraw` (`PUT`/`DELETE …/rsvp`), `answerOf(event)` (your answer, with `waiting` and `position` on a waiting list), `isOrganiser(event)`, `fetchAttendees` (`answer`: `Going`, `Waiting`, `Maybe`, `NotGoing`), `removeAttendee`, `seatAttendee`, `publish`, `copy`, `fetchClashes`, `fetchStats`, `fetchRange` (a time range, past events too), `draftsForServer` (after `fetchForServer(server, { drafts: true })`) and `fetchMine` (`GET /users/@me/events`, your events across servers). `ServerEvent` carries `counts`, `capacity`, `waitlist`, `visibility`, `visible_roles`, `attendee_list`, `co_organisers`, `invited` (organisers only), `started_at`, `ended_at`; status `Draft`, repeat `Daily`. `setInterested` still works and means "maybe"; `isInterested` is true for going or maybe; `interested_count` is going plus maybe. Gateway: `ServerEventCounts` (counts, no names) and `ServerEventRsvpUpdate` (your own answer, sent only to you); `ServerEventInterest` no longer names who answered. A new event shows its attendee list to organisers only (`attendee_list: "Organisers"`) until an organiser chooses otherwise; `ServerEventAttendee.since` is sent to organisers only. Permission `ManageEvents` (bit 49; Manage Server implies it). Error codes `ServerEventInvalid` (`field`, `reason`), `ServerEventFull`, `ServerEventOverCapacity` (`capacity`), `TooManyServerEventDrafts`. `seatAttendee(server, event, user, { overCapacity: true })` seats someone beyond the seat limit; without it a full event refuses with `ServerEventOverCapacity`. `ServerEvent.over_capacity` says more people are seated than there are seats. `ServerEvent.people_removed_at`: set once the event's retention time ran out (12 months after it ended) and who answered is no longer kept. In an event limited to roles or invited people, `fetchAttendees(server, event, { reason })` is how someone who manages events but is not named on the event reads who takes part: without a reason the server answers `ServerEventReasonRequired`, with one the access is noted in the audit log; `invited` is likewise only sent to the people named on the event. Audit actions `ServerEventRetention` and `ServerEventPeopleAccess`; in `ServerEventAttendeeRemove` and `ServerEventAttendeeSeat` the `user` is empty for readers who may not see the event's people. Audit actions `ServerEventPublish`, `ServerEventStart`, `ServerEventEnd`, `ServerEventAttendeeRemove`, `ServerEventAttendeeSeat`.
- Temporary voice rooms: `Channel.isRoomMaker`, `Channel.makeRoom()` (`POST /channels/{target}/rooms`, returns your room) and `Channel.temporaryForId`; `Channel.voice` carries `maker` and `temporaryFor`. Tickets: `Server.tickets` (`ServerTickets`), `Server.openTicket(subject?)`, `Channel.ticket` (`TicketInformation`: `openerId`, `number`, `closed`), `Channel.closeTicket()` and `Channel.reopenTicket()`; `Server.edit({ tickets })` sets the settings. Room controls: `Channel.editRoom({ locked, hidden, owner })`, `addRoomGuest()`, `removeRoomGuest()`; `Channel.voice` carries `locked`, `hidden` and `roomName`. Ticket types (`ServerTickets.types`, `Server.openTicket(subject, kind)`), `Channel.claimTicket()` / `unclaimTicket()`, `Channel.closeTicket(rating)`; `TicketInformation` carries `kind`, `claimedById` and `rating`.
- Category settings: `Server.editCategory(categoryId, { title, description })` and `servers.editCategory` of `@zrzur/sdk/bot` change a category's title and note (`PATCH /servers/{target}/categories/{category_id}`, Manage Channels; an empty note removes it). `Server.categories` is typed `ServerCategory[]` (`Category` plus `description`). A category with permissions of its own is sent only to people who can see it, who can see a channel inside it, or who manage channels or permissions: `Server.categories` then leaves it out, and a `ServerUpdate` with the new list follows when that changes. Moving a channel between categories or deleting a category no longer changes who can see the channel. The route is not in the API snapshot yet (the coordinator re-exports it).
- Calls: `VoiceCallUpdate` and the new `VoiceRingEnd` (`RingEndReason`: `Declined`, `Answered`, `Missed`, `Stopped`, `Ended`) reach apps as `voiceEvent`. `CallStartedSystemMessage.missed` (nobody but the caller joined) and `.byMe`.
- `Player` link previews: the own player of more sites (Vimeo, TikTok, Instagram, Deezer, Dailymotion, Apple Podcasts, Kick, Mixcloud, Tidal). `MessageEmbed.embedURL` returns its address only when it is https on `PLAYER_HOSTS`; `playerAddress()` does that check.
- Fixed: `ApiError.path` held the raw request path, so logging the error (the bot client's default `onError` does) printed interaction and webhook tokens although the message hid them. The path is stored with the token replaced by `***`. `Gateway` debug output hides the token of `Authenticate` and `Resume` too.
- Fixed: a bot's process ended (exit code 0) when its gateway connection dropped. The wait before a reconnect now keeps a Node.js process alive; `gateway.close()` and `client.destroy()` end it.
- Fixed: `messages.fetchMany` and `members.fetchAll` of `@zrzur/sdk/bot` had the response type `never`. `fetchMany` returns `Message[]`; `fetchAll` returns `{ members, users }` and takes `{ excludeOffline, limit, after }`.
- Rate limits are remembered per resource (the first id of the path), as the server counts them: a channel that used up its bucket no longer delays requests to other channels. At most 1024 routes are remembered (was 256, one per route shape).
- A request path with a `.` or `..` segment throws `TypeError` before anything is sent, so an id taken from user input can not reach another route.
- Gateway types match the server's schema, and a test keeps them so: `ServerMemberJoin.member`, `ServerMemberLeave.reason` (`Leave`, `Kick`, `Ban`), `MessageUpdate.clear`, `ServerRoleUpdate.clear`, `ServerCreate.emojis` and `voice_states`, `UserUpdate.event_id`, `UserRelationship.id`, the full `ReportCreate`, the events `WebhookCreate`, `WebhookUpdate`, `WebhookDelete` and the client packet `Subscribe`. `UserRelationship.status` is optional and deprecated: the server never sent it (read `user.relationship`). `onMemberJoin` also gives `member`, `onMemberLeave` gives `reason`. `api/gateway.schema.json` re-read from a running server (it lacked `Resume`).
- `DEFAULT_PERMISSION_DIRECT_MESSAGE` includes `Masquerade`, as on the server.
- `ERROR_CODES` and `ErrorCode` are exported from `@zrzur/sdk` too (they were only in `@zrzur/sdk/bot`).
- Package: `require("@zrzur/sdk")` works on Node.js 22.12+ (the exports use the `default` condition), `sideEffects: false`, no source maps without their sources in the tarball, `MODIFICATIONS.md` ships, `engines` says Node.js 22.3 (the HTTP interactions server uses `process.getBuiltinModule`). The examples import `@zrzur/sdk/bot` and read the token from `ZRZUR_BOT_TOKEN` everywhere (two read `ZRZUR_TOKEN`).
- `serverEvents.delete(server, event, series?)`: `series=true` deletes this occurrence of a repeating event and schedules nothing next, so the series ends (`DELETE /servers/{target}/events/{event}?series=true`; snapshot edited by hand).
- Events per server: `Server.eventsEnabled` (false when the server object has no `events_enabled`; every server starts with events off) and `Server.setEventsEnabled(on)` (Manage Server); `DataEditServer.events_enabled`, `Server.events_enabled`, `PartialServer.events_enabled`. Snapshot and gateway schema edited by hand, to be re-exported from delta.
- Sound library: ready-made soundboard sounds (Kenney, CC0). In `@zrzur/sdk/solid/voiceExtras`: `fetchSoundLibrary` (`GET /soundboard/library`, fetched once per client), `soundLibraryPreviewUrl` (the file, `GET /soundboard/library/{id}/audio?v=<version>`, cached for good), `addLibrarySound` (`PUT /servers/{target}/soundboard/library/{library_id}`, Manage Soundboard; name defaults to the library name in your language), `soundLibraryName` and `searchSoundLibrary` (page language and English). Types `SoundLibrary`, `SoundLibrarySound`, `SoundLibraryCategory`, `DataAddLibrarySound`; `SoundboardSound.library_id`; error codes `SoundAlreadyAdded` and `SoundLibraryUnavailable` (503: the server has not stored the library yet; try again). Routes in the hand-edited snapshot until the coordinator re-exports it.
- Server insights: `Server.fetchInsights({ days, timeZone, utcOffset })` reads `GET /servers/{target}/insights` (Manage Server): daily joins, leaves, members, messages, active members and voice minutes for 7, 30 or 90 days in the viewer's time zone, range `totals`, join sources, the busiest channels and `counted_since`. Messages count only in channels the viewer can see; every count but the member total is `null` for 1 to 4 ("fewer than 5": joins, leaves, messages, active members, voice minutes, join sources, per-channel messages). Types `ServerInsights`, `ServerInsightsDay`, `ServerInsightsTotals`, `ServerInsightsJoinSources`, `ServerInsightsChannel`. Route added to the snapshot by hand until the coordinator re-exports it from delta.
- Bots' public pages are kept: `bots.fetchPublic` and the new `bots.fetchPublicCommands` keep answers for five minutes (at most 256 bots), share one request between callers asking at the same time and never keep a failure; `bots.getPublic` reads a kept answer without a request, `bots.forgetPublic` drops it, and `Bot.edit` drops it for its bot, as does `User.edit` on a bot user (its profile is part of the page). `User.bot.owner` is optional: the server sends a bot's owner id only to the owner, the bot itself and platform staff; a `UserUpdate` without it keeps the owner id the client already had.
- Polls (events carry `version` and `total`; older events are dropped): `Message.poll` (counts and your choice), `isPollClosed`, `votePoll`, `unvotePoll`, `endPoll`, `fetchPollVoters` (pages, oldest vote first); `pollClosed`; `DataMessageSend.poll` (`DataPoll`); gateway events `MessagePollVoteAdd`, `MessagePollVoteRemove`, `MessagePollChoice`, `MessagePollEnd` update the stored poll and emit `messagePollUpdate`; `PollEndedSystemMessage` for the `poll_ended` reply; `features.polls`; error code `PollEnded`. Routes in the hand-edited snapshot until the coordinator re-exports it.
- Scheduled server events: `client.serverEvents` (`ServerEventCollection`) loads a server's events, creates, edits, starts, ends, cancels and deletes them, marks "Interested" and pages the interested members; it follows the gateway events `ServerEventCreate`, `ServerEventUpdate`, `ServerEventDelete` and `ServerEventInterest`, and the client emits `serverEventStarted` when an event you marked starts. Helpers `compareEvents`, `isUpcoming`, `serverEventChannel`, `serverEventLink` (http and https only). API snapshot by hand: the `/servers/{target}/events` routes, `RevoltFeatures.server_events`, system message `event_started`, audit actions `ServerEvent*`, error `TooManyServerEvents` (the coordinator re-exports it from delta).
- Custom status emoji and expiry: `UserStatus.emoji` (unicode or a custom emoji id) and `UserStatus.expires_at`; `User.statusEmoji`, `User.statusExpiresAt`; `User.status` hides a status past its expiry (read on access, no timer; the server clears it within a minute and sends `UserUpdate` with `clear: ["StatusText"]`), and clearing `StatusText` clears the emoji and expiry too. Snapshot edited by hand, to be re-exported from delta.
- Voice extras: stage channels (`Channel.isStage`), the soundboard (permissions `UseSoundboard`, bit 47, in the server defaults, and `ManageSoundboard`, bit 48) and stream previews. The solid client keeps no stage or soundboard state: it hands the gateway events `StageUpdate` (now only what changed, `StageChange`), `SoundboardPlay`, `SoundboardSoundCreate`/`Update`/`Delete` on as `voiceEvent`. Requests and helpers are plain functions in the entry `@zrzur/sdk/solid/voiceExtras` (`fetchStage`, `editStage`, `endStage`, `raiseHand`, `lowerHand`, `inviteToSpeak`, `moveToAudience`, `applyStageChange`, `toStageState`, `playSound`, `sendStreamPreview`, `fetchStreamPreview`, `fetchSoundboard`, `createSound`, `editSound`, `deleteSound`), so apps that load voice screens lazily keep them out of their first download. `DataEditChannel.voice` is `DataEditVoiceInformation` (fields left out keep their value); `Metadata` Audio has `duration_ms`; audit actions `SoundboardSoundCreate`, `SoundboardSoundDelete`, `StageEnd`. Error codes `TooManySounds`, `TooManySpeakers`. Routes in the hand-edited snapshot until the coordinator re-exports it.
- Voice: a Ready after a reconnect empties rooms that emptied while the gateway was down (they kept their old participants).

## [2.1.0] - 2026-11-24

- New entry point `@zrzur/sdk/rpc` (Node.js only): `ZrzurRpc` lets a game or app on the same computer tell the Zrzur desktop app what the person is doing, over the local pipe `zrzur-ipc-0` to `zrzur-ipc-9` (`connect()`, `setActivity()`, `close()`), plus `pipePath()` and `encodeFrame()`. The desktop app shows it only while the person shares their activity. Guide: https://developers.zrzur.com/rich-presence
- Nothing else changes: this version is 2.0.0 plus the new entry point.

## [2.0.0] - 2026-11-14

`@zrzur/sdk` is now the one official Zrzur library for apps and bots; `@zrzur/bot` (zrzur/bot-js) is part of it.

Added:
- Message search filters: `DataMessageSearch` takes `authors`, `mentions`, `has` (`MessageHas`: link, file, image, video, embed, sound), `before_date`, `after_date` and `channels`; `POST /servers/{target}/messages/search` and `Server.searchMessagesWithUsers` search every channel of a server the user may read.
- Message forwarding: `Message.forward(target, note?)` (`POST /channels/{target}/messages/forward`), `Message.forwarded` (type `MessageForward`: message, `sent_at`, note; channel and server only for server channels whose message was not masqueraded), `features.forwarding` in the root config, error code `ForwardMatureContent`.
- Gateway resume: `new Gateway({ resume: true })` asks for a resumable session, tracks `seq` (`gateway.seq`) and the `session_id` of `Ready` (`gateway.sessionId`), and after a drop sends `Resume` first: the missed events come again, then `Resumed`. When the server answers `InvalidSession` it authenticates anew on the same socket (the event is passed on, so the caller knows to catch up). Bots (`@zrzur/sdk/bot`) resume by default; the app's client does not ask for it. Protocol types `Resume`, `Resumed`, `InvalidSession`, `Authenticate.resumable`, `Ready.session_id`.
- Rate limits: a route whose bucket the server reported empty (`X-RateLimit-Remaining: 0`) waits for its reset before the next request instead of drawing a 429 (one entry per route shape, at most 256), and a 429 without readable headers takes `retry_after` and `global` from the body.
- Message flags are bit positions, as the server stores them: bots send silent messages as `flags: 2` (`1 << 1`; was `1`, which the server ignored), and `Message.mentioned` in the app's client tests `1 << MessageFlags.MentionsEveryone` / `MentionsOnline` (it read a silent message as a mention). Webhook `send` keeps the 4096 flag, which the webhook route maps.
- Gateway: an `Error` `MissingIntent` stops reconnecting and waits for the server's 4014 close, so bots get `DisallowedIntents` (before, the error closed the socket first and the bot retried for ever). A passing error such as `InternalError` keeps the session to resume. The bot client passes gateway errors to `onError` instead of throwing.
- `PublicBot.defaultPermissions`, `privacyPolicyUrl`, `termsOfServiceUrl`, `verified`, `creator`, `serverCount` (`creator` only when the owner turned on `Bot.show_creator`, never with an id; `DataEditBot.show_creator`); `User.verifiedBot`. Routes and types for command permissions (`CommandPermission`, `CommandPermissions`, `DataEditCommandPermissions`, audit action `CommandPermissionsUpdate` with `before`/`after`), `GET /servers/{server_id}/applications/{application_id}/commands`, `GET /bots/{target}/commands` and `?channel=` on `GET /servers/{server_id}/commands` (snapshot edited by hand, to be re-exported).
- `Permission.Administrator` (bit 46): every right in every channel of the server, whatever the channels' overrides say. `serverChannelPermission()` and the Solid calculator give an administrator `GrantAllSafe` (also in a timeout); only the server default and roles can give it, never a channel override.
- `serverChannelPermission()` works out a member's permissions in a server channel in the API's order (server default, the channel's @everyone override, server roles, the channel's role overrides, the member's own override). The Solid client uses it: it applied the @everyone override after the roles, so a role allowed to view channels server-wide was told it could not see a private channel the API opened for it.
- `Server.defaultNotifications` (`All` or `Mentions`, undefined when the server never set one) and `Server.setDefaultNotifications` (needs Manage Server); type `ServerNotificationLevel`.
- `Message.mentionsEveryone` and `Message.mentionsOnline`.
- Plugins can be switched off on a server: `features.plugins` in the root config; error code `PluginsDisabled` (403) from every `/plugins` route while it is off.
- `FailedValidation` answers carry `fields` (`{ field, rule, min, max }`) and `TooManyBotCreations` carries `resets_at`; on `ApiError` both are read from `body`.
- `POST /servers/create` takes an optional `blueprint`: `client.servers.createServer({ name, blueprint })` builds the categories, channels, roles, read-only channels, rules channel, member invites and icon in one request (types `DataServerBlueprint`, `BlueprintCategory`, `BlueprintChannel`, `BlueprintRole`).
- Official accounts: `User.official`, `User.officialBot` (a bot Zrzur runs itself), `User.officialNames` (in hydration), `Client.language` and `setLanguage` (`User.displayName` and the name of a conversation follow it for official accounts), `User.defaultAvatarURL` of an official account has a new address so browsers fetch the current logo; error code `OfficialAccount`.
- Profile fields on `UserProfile`: `links`, `interests`, `sections`, `hiddenSections`.
- Thread and forum permissions: `Permission.CreateThreads`, `SendMessageInThreads`, `CreateForumPosts`, in the default for new servers and webhooks as the API has them; `Server.threadsDisabled`, `Server.forumsDisabled`; error codes `ThreadsDisabled`, `ForumsDisabled`.
- `client.typing` never rejects; a failure goes to `onError`. Replay protection works on the signed `_id`: the `X-Zrzur-Delivery` header is not signed.
- Bots: `client.threads`, `client.forums`, `client.invites`, `client.messages.pins`, `client.channels.typing`; `client.typing` uses HTTP when there is no gateway connection and now returns a promise.
- Bots: interactions over HTTP: `client.loginHttp`, `client.listen`, `client.httpHandler` (standard `Request` and `Response`), `verifySignature` (constant time, 300-second window), `DeliveryLog` against replays.
- `api/gateway.schema.json` is the gateway's published schema and `api/error-codes.txt` the stable error list; `ERROR_CODES` and `ErrorCode` are generated from it. Tests fail when a gateway event has no SDK type.
- Webhooks: `channelWebhooks.fetchForServer`, `ChannelWebhook.regenerateToken`, `sendTest`, `creatorId`, `createdAt`, `lastUsed`; `bot.webhooks.listForServer`, `fetchWithToken`, `regenerateToken`, `fetchMessage`, `sendSlack` and `send` options (`username`, `avatarUrl`, `threadId`, `threadName`, `appliedTags`, `allowedMentions`). `TextEmbed.proxiedImageURL` and `proxiedThumbnailURL` for embed images by address.
- App sessions fetch a media proxy ticket (`POST /auth/session/proxy_ticket`), keep it fresh, and `proxyFile` adds it as `t`. Without one, addresses stay as they were.

Breaking:
- Webhooks: tokens are shown once and stored hashed, so `ChannelWebhook.token` and `.url` are known only right after `createWebhook` or `regenerateToken()`. `ChannelWebhook.edit` and `delete` use the Manage Webhooks routes. `bot.webhooks.send` asks for the message with `?wait=true`, since the route now answers 204 by default. `GET /webhooks/{id}/{token}` leaves out `creator_id`.
- Three entry points. `@zrzur/sdk` is the core (HTTP API, gateway, types, events) and no longer holds the reactive `Client`: import it from `@zrzur/sdk/solid`. Bots import from `@zrzur/sdk/bot` instead of `@zrzur/bot`.
- SolidJS is an optional peer dependency (needed for `@zrzur/sdk/solid` only).
- `stoat-api` is gone: the API layer (`src/api/`) is generated from the server's OpenAPI document. `API.API` (also exported as `Api`) takes `authentication: { session } | { bot } | { headers }`, fails without a `baseURL` and throws `ApiError` (with the server's error fields) instead of the raw body.
- `EventClient` is replaced by `Gateway`: the token goes in the `Authenticate` message instead of the URL; `state` and `ping` are plain getters (the reactive `Client` keeps its signals); `lastError.type` is `"server"` instead of `"revolt"`.
- Bots: `client.rest` is the shared `Api`; `rest.request("GET", path)` becomes `rest.get(path)` (typed) or `rest.req("get", path)`. The wire types are the server's (`null` where the server sends it).
- `serverRoleUpdate` / `serverRoleDelete` pass `undefined` instead of `{}` when the role was not known.

Changed:
- Message flags are read and sent as the server's bit positions: `Message.mentioned` now sees @everyone (4) and @here (8) and no longer takes a silent message (2) for a mention; `Message.isSuppressed` reads bit 1; `@silent` sends flag 2 (it sent 1, which the server ignores).
- Unread state and the account's own messages: a `Message` event from this account (any session) moves the channel's read point to it and never adds a mention; a `ChannelAck` for this account (another session read the channel) moves it here too, keeping mentions newer than the ack. `Channel.unread` is false when the newest message is the account's own and no mention waits. New `channelUnreads.advance(id, messageId)`: forward only, no request.
- `Gateway` gives up after 3 `InvalidSession` answers in a row (`INVALID_SESSION_LIMIT`), retrying with backoff in between: one answer can come from a server that is restarting. A `Ready` resets the count.
- The unread sync keeps this device's ack mark until the ack request settles (it was dropped when the next sync started), and tracks acks and new mentions apart: a mention after an ack is no longer lost, and mentions before it are not brought back. `markLocal(id, kind?)` takes `"ack"` or `"mention"`; `holdAck(id)` is new; `Server.ack()` holds its channels the same way; a sync that was asked before the ack settled is dropped for that channel.
- `PublicBot.addToServer()` / `addToGroup()` return their promise (a failed request was an unhandled rejection).

Added:
- `Permission.Administrator` (bit 46): every right in every channel of the server, whatever the channels' overrides say. `serverChannelPermission()` and the Solid calculator give an administrator `GrantAllSafe` (also in a timeout); only the server default and roles can give it, never a channel override.
- Every route of the server (328), typed: parameters, bodies and responses; `pnpm api:check` fails in CI when the layer is stale or a route is missing.
- `Api` waits out short rate limits and pauses every request after a global 429 (for apps too).
- `Gateway` reconnects with backoff when asked (`reconnect`), stops on close code 4014, and types the interaction events.
- Bot tests, live tests and examples (JavaScript and Python) moved in.


## 1.0.0 - not published

Never published to npm: these changes first reached npm in 2.0.0.

First release as `@zrzur/sdk`, the client library for the Zrzur API. It continues the Stoat (Revolt) JavaScript SDK 7.3; the version starts again at 1.0.0 under the new name.

- Zrzur hosts by default (`api.zrzur.com`).
- Gateway intents and the global per-bot rate limit pause.
- Per-member channel permission overrides (`Channel.memberPermissions`, `setMemberPermissions`).
- Invites with an expiry and a maximum number of uses (`createInvite({ maxUses, expiresIn })`).
- Paged member lists (`fetchMembersPage`).
- Server safety: verification level, paused invites and DMs, raid alerts, AutoMod rules, rules screening.
- Kick and ban reasons reach the audit log.
- Threads and forums: `Channel.createThread()`, `fetchThreads()`, `editThread()`, `threadOf()`, `parent`, `thread`, `forum`, `isThread`, `isForum`; a thread uses its parent's permissions in the calculator.
- Ownership transfer with an MFA ticket: `Server.transferOwnership(userId, ticket)`.
- Category permissions: `Server.setCategoryPermissions()`, `Channel.permissionsSynced`, `Channel.syncedCategory`, `Channel.syncPermissions()`; the permission calculator uses the category's overrides for synced channels.

[2.6.0]: https://www.npmjs.com/package/@zrzur/sdk/v/2.6.0
[2.5.0]: https://www.npmjs.com/package/@zrzur/sdk/v/2.5.0
[2.4.0]: https://www.npmjs.com/package/@zrzur/sdk/v/2.4.0
[2.3.0]: https://www.npmjs.com/package/@zrzur/sdk/v/2.3.0
[2.2.0]: https://www.npmjs.com/package/@zrzur/sdk/v/2.2.0
[2.1.0]: https://github.com/zrzur/sdk-js/releases/tag/v2.1.0
[2.0.0]: https://github.com/zrzur/sdk-js/releases/tag/v2.0.0
