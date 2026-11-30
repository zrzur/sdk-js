# REST and rate limits

## REST

`REST` calls Zrzur's HTTP API. Use it in scripts (to register commands) or
for routes the structures do not cover. A bot's `client.rest` is a `REST`
too.

```js
import { REST, Routes } from "@zrzur/sdk/bot";

const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);

const me = await rest.get(Routes.user());
await rest.put(Routes.applicationCommands(me._id), { body: commands });
await rest.post(Routes.channelMessages(channelId), { body: { content: "Hello" } });
await rest.delete(Routes.guildMember(serverId, userId), { reason: "Spam" });
```

### Options

`new REST(options)`:

| Option | Notes |
|---|---|
| `api` | The API address. Default `https://api.zrzur.com`. |
| `retries` | Retries after a short 429. Default 2. |
| `timeout` | Milliseconds before a request is given up. Default: none. |
| `fetch` | A custom `fetch`. |
| `version`, `authPrefix` | Accepted and ignored. Zrzur's paths have no version, and bots send the `x-bot-token` header. |

`setToken(token)` returns the `REST`, so it can be chained.

### Methods

`get`, `post`, `put`, `patch` and `delete` take a route and request data.
`request({ fullRoute, method, ...data })` is the discord.js form.

### Request data

| Field | Notes |
|---|---|
| `body` | The JSON body. Builders inside it become JSON. |
| `files` | `[{ name, data, contentType? }]`. Uploaded to the file server first; their ids are added to the body's `attachments`. `data` is a `Blob`, `ArrayBuffer`, `Uint8Array` or string. |
| `query` | A `URLSearchParams`. |
| `reason` | Written to the audit log (`X-Audit-Log-Reason`). On a ban it is also the ban's reason. |
| `headers` | Extra headers. |
| `auth` | `false` sends the request without the token. |
| `signal` | An `AbortSignal`. |

Bodies are Zrzur's JSON. Builders produce it. Plain objects built with the
SDK's enums (`ApplicationCommandOptionType.String`, …) are already in that
shape.

### The 2.1.0 form

The old form `rest.put(path, body)` still works. The SDK reads the second
argument as discord.js request data only when it is a plain object whose
keys are all request-data keys, with `body`, `files`, `reason`, `headers`,
`auth` or a `URLSearchParams` `query` among them. No Zrzur route a bot may
call takes a body of that shape.

The typed 2.1.0 helpers are also there: `rest.req(method, path, body)` and
`rest.raw(method, path, body, config)`.

## Routes

Each helper returns a Zrzur path. Discord's "guild" is a Zrzur server.

| Helper | Zrzur path |
|---|---|
| `applicationCommands(appId)` | `/applications/{appId}/commands` |
| `applicationCommand(appId, cmdId)` | `/applications/{appId}/commands/{cmdId}` |
| `applicationGuildCommands(appId, guildId)` | `/applications/{appId}/servers/{guildId}/commands` |
| `applicationGuildCommand(appId, guildId, cmdId)` | `/applications/{appId}/servers/{guildId}/commands/{cmdId}` |
| `guildApplicationCommandsPermissions(appId, guildId)` | `/servers/{guildId}/applications/{appId}/permissions` |
| `applicationCommandPermissions(appId, guildId, cmdId)` | `/servers/{guildId}/applications/{appId}/commands/{cmdId}/permissions` |
| `interactionCallback(id, token)` | `/interactions/{id}/{token}/callback` |
| `webhookMessage(id, token, messageId = "@original")` | `/interactions/{id}/{token}/original`, or `/interactions/{id}/{token}/messages/{messageId}` |
| `interactionFollowups(id, token)` | `/interactions/{id}/{token}/followups` |
| `channel(channelId)` | `/channels/{channelId}` |
| `channelMessages(channelId)` | `/channels/{channelId}/messages` |
| `channelMessage(channelId, messageId)` | `/channels/{channelId}/messages/{messageId}` |
| `channelBulkDelete(channelId)` | `/channels/{channelId}/messages/bulk` |
| `channelPin(channelId, messageId)` | `/channels/{channelId}/messages/{messageId}/pin` (POST pins, DELETE unpins) |
| `channelTyping(channelId)` | `/channels/{channelId}/typing` |
| `channelInvites(channelId)` | `/channels/{channelId}/invites` |
| `channelWebhooks(channelId)` | `/channels/{channelId}/webhooks` |
| `channelPermission(channelId, roleId)` | `/channels/{channelId}/permissions/{roleId}`; `"default"` for `@everyone` |
| `channelMemberPermission(channelId, userId)` | `/channels/{channelId}/permissions/members/{userId}` |
| `channelMessageReaction(channelId, messageId, emoji)` | `/channels/{channelId}/messages/{messageId}/reactions/{emoji}` |
| `channelMessageOwnReaction(channelId, messageId, emoji)` | the same path (PUT adds, DELETE removes the bot's reaction) |
| `channelMessageUserReaction(channelId, messageId, emoji, userId)` | the same path with `?user_id={userId}` (DELETE) |
| `channelMessageAllReactions(channelId, messageId)` | `/channels/{channelId}/messages/{messageId}/reactions` |
| `threads(channelId)` | `/channels/{channelId}/threads` (GET lists, POST starts) |
| `thread(threadId)` | `/channels/{threadId}/thread` (PATCH renames, archives, locks) |
| `guild(guildId)` | `/servers/{guildId}` |
| `guildChannels(guildId)` | `/servers/{guildId}/channels` |
| `guildMembers(guildId)` | `/servers/{guildId}/members` |
| `guildMember(guildId, userId)` | `/servers/{guildId}/members/{userId}` |
| `guildBans(guildId)` | `/servers/{guildId}/bans` |
| `guildBan(guildId, userId)` | `/servers/{guildId}/bans/{userId}` |
| `guildRoles(guildId)` | `/servers/{guildId}/roles` |
| `guildRole(guildId, roleId)` | `/servers/{guildId}/roles/{roleId}` |
| `guildRolePermissions(guildId, roleId)` | `/servers/{guildId}/permissions/{roleId}` (Zrzur only) |
| `guildEmojis(guildId)` | `/servers/{guildId}/emojis` |
| `guildEmoji(guildId, emojiId)` | `/custom/emoji/{emojiId}` (Zrzur emojis are addressed by id alone) |
| `guildInvites(guildId)` | `/servers/{guildId}/invites` |
| `guildWebhooks(guildId)` | `/servers/{guildId}/webhooks` |
| `guildAuditLog(guildId)` | `/servers/{guildId}/audit_logs` |
| `guildScheduledEvents(guildId)` | `/servers/{guildId}/events` |
| `guildScheduledEvent(guildId, eventId)` | `/servers/{guildId}/events/{eventId}` |
| `user(userId = "@me")` | `/users/{userId}` |
| `userDM(userId)` | `/users/{userId}/dm` (Zrzur only: GET opens the DM) |
| `userChannels()` | `/users/dms` |
| `invite(code)` | `/invites/{code}` |
| `webhook(id, token?)` | `/webhooks/{id}` or `/webhooks/{id}/{token}` |
| `root()` | `/` (the API's own description: file server, gateway, limits) |

Emojis in reaction paths are URL-encoded for you. discord.js helpers with
no Zrzur route are not there, so a typo or a missing route fails to compile
in TypeScript instead of failing at run time.

## Errors

Every failed request throws an `ApiError`. `DiscordAPIError` is the same
class under discord.js's name.

```js
import { DiscordAPIError, RESTJSONErrorCodes } from "@zrzur/sdk/bot";

try {
  await channel.messages.fetch(messageId);
} catch (error) {
  if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMessage) {
    console.log("That message is gone");
  } else throw error;
}
```

| Field | Notes |
|---|---|
| `status` | The HTTP status. |
| `code`, `type` | Zrzur's error type, a string such as `UnknownMessage`. `Unknown` when the body had none. |
| `method`, `path` | The request. Interaction and webhook tokens are replaced by `***`. |
| `detail` | Extra detail: which field failed, which permission is missing, the maximum. |
| `retryAfter` | Milliseconds to wait, for a 429. |
| `body`, `rawError` | The error body as the server sent it. Its fields are also on the error itself. |

Zrzur's errors have names, not numbers. So each value of
`RESTJSONErrorCodes` is a Zrzur type:

| `RESTJSONErrorCodes` name | Zrzur type |
|---|---|
| `UnknownApplication` | `UnknownApplication` |
| `UnknownChannel` | `UnknownChannel` |
| `UnknownGuild` | `UnknownServer` |
| `UnknownMember`, `UnknownEmoji`, `UnknownWebhook`, `UnknownBan` | `NotFound` |
| `UnknownMessage` | `UnknownMessage` |
| `UnknownRole` | `InvalidRole` |
| `UnknownUser` | `UnknownUser` |
| `UnknownInvite` | `InvalidInvite` |
| `UnknownInteraction` | `UnknownInteraction` |
| `UnknownApplicationCommand` | `UnknownCommand` |
| `MissingAccess`, `MissingPermissions` | `MissingPermission` |
| `InvalidFormBodyOrContentType` | `FailedValidation` |
| `CannotSendMessagesToThisUser` | `DirectMessagesRestricted` |
| `CannotSendAnEmptyMessage` | `EmptyMessage` |
| `CannotEditAMessageAuthoredByAnotherUser` | `CannotEditMessage` |
| `InteractionHasAlreadyBeenAcknowledged` | `InteractionAlreadyAcknowledged` |
| `MaximumNumberOfGuildsReached` | `TooManyServers` |
| `MaximumNumberOfServerRolesReached` | `TooManyRoles` |
| `MaximumNumberOfEmojisReached` | `TooManyEmoji` |
| `MaximumNumberOfWebhooksReached` | `TooManyChannelWebhooks` |
| `MaximumNumberOfGuildChannelsReached` | `TooManyChannels` |
| `MaximumNumberOfAttachmentsInAMessageReached` | `TooManyAttachments` |
| `RequestEntityTooLarge` | `FileTooLarge` |
| `ThisMessageWasAlreadyPinned` | `AlreadyPinned` |
| `InvalidToken` | `InvalidSession` |
| `BotsCannotUseThisEndpoint` | `IsBot` |
| `OnlyBotsCanUseThisEndpoint` | `IsNotBot` |
| `SlowmodeRateLimit` | `InSlowmode` |
| `ApplicationCommandWithThatNameAlreadyExists` | `CommandAlreadyExists` |
| `DisallowedIntents` | `MissingIntent` |
| `MessageBlockedByAutomaticModeration` | `AutoModBlocked` |
| `PollExpired` | `PollEnded` |
| `UserBannedFromThisGuild` | `Banned` |

Several names share `NotFound`, so `code` alone can't tell an unknown
member from an unknown emoji. `ERROR_CODES` lists every Zrzur type,
including the ones Discord has no name for (`InteractionExpired`,
`ApplicationNotInstalled`, `TooManyFollowups`, …).

Other errors the SDK throws:

| Error | When |
|---|---|
| `InteractionAlreadyRepliedError` | An interaction was answered twice. |
| `InteractionNotRepliedError` | `editReply`, `followUp` or `deleteReply` before the first answer. |
| `InteractionCollectorError` | An `await…` collector ended without collecting anything. Has `reason`. |
| `RangeError` | A Discord-only permission or intent name, a Discord intent number, a builder limit. |
| `TypeError` | A builder is missing a required part; a wrong option type. |

## Rate limits

You don't handle rate limits yourself.

- Zrzur counts requests in 10-second buckets per resource, with a global limit of 50 requests per second for bots. A busy channel does not slow down the others.
- The SDK reads `X-RateLimit-Remaining` and `X-RateLimit-Reset-After` on every answer. It waits before a request that would be refused.
- A 429 is waited out and sent again, up to `retries` times (default 2), for waits up to 30 seconds.
- After a global 429 every request pauses until the limit resets.
- A longer limit throws an `ApiError` with `status` 429 and `retryAfter` in milliseconds.
- A 429 with a type, such as `InSlowmode`, is a refusal. It throws at once.
- An interaction answer waits out a 429 only when it still lands in time.

Listen to rate limits:

```js
import { RESTEvents } from "@zrzur/sdk/bot";

client.rest.on(RESTEvents.RateLimited, (info) => {
  console.warn(`Rate limited on ${info.route} for ${info.retryAfter} ms (global: ${info.global})`);
});

client.rest.on(RESTEvents.Response, (request, response) => {
  console.log(request.method, request.path, response.status);
});
```

`rateLimited` gets discord.js's `RateLimitData`: `method`, `url`, `route`,
`hash` (the bucket), `global`, `timeToReset`, `retryAfter`, `limit`,
`majorParameter`, `sublimitTimeout` (always 0) and `scope`. It fires for
each 429 the server sends.

`RESTEvents.Debug` (`restDebug`) is listed but never emitted.

## Differences from Discord

- Paths are Zrzur's. Use `Routes`; don't copy Discord paths.
- Error codes are strings (Zrzur types), not numbers. Several discord.js names map to `NotFound`.
- There is no API version in paths.
- `rateLimited` fires only on a real 429, not when the SDK waits ahead of time.
- Some discord.js `Routes` helpers do not exist because Zrzur has no such route.
