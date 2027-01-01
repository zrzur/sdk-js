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
`request({ fullRoute, method, ...data })` takes the route and method in the request data.

### Request data

| Field | Notes |
|---|---|
| `body` | The JSON body. Builders inside it become JSON. |
| `files` | `[{ name, data, contentType? }]`. Uploaded to the file server first; their ids are added to the body's `attachments`. `data` is a `Blob`, `ArrayBuffer`, `Uint8Array` or string. |
| `query` | A `URLSearchParams`. |
| `reason` | Written to the audit log (`X-Audit-Log-Reason`). On a ban it is also the ban's reason. |
| `headers` | Extra headers, such as `Idempotency-Key` (the same key twice sends one message). |
| `auth` | `false` sends the request without the token. |
| `signal` | An `AbortSignal`. |

Bodies are Zrzur's JSON. Builders produce it. Plain objects built with the
SDK's enums (`ApplicationCommandOptionType.String`, …) are already in that
shape.

### The 2.1.0 form

The old form `rest.put(path, body)` still works. The SDK reads the second
argument as request data only when it is a plain object whose
keys are all request-data keys, with `body`, `files`, `reason`, `headers`,
`auth` or a `URLSearchParams` `query` among them. No Zrzur route a bot may
call takes a body of that shape.

The typed 2.1.0 helpers are also there: `rest.req(method, path, body)` and
`rest.raw(method, path, body, config)`.

## Routes

Each helper returns a Zrzur path. A "guild" in a helper's name is a Zrzur server.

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
| `applicationRoomSession(applicationId, sessionId)` | `/applications/{applicationId}/room_sessions/{sessionId}` (Zrzur only: a session of the bot's [activity](activities.md)) |
| `botRoomApp(botId)` | `/bots/{botId}/room_app` (Zrzur only: the owner's sign-in, not the bot token) |
| `botRoomAppLinks(botId)`, `botRoomAppLink(botId, linkId)` | `/bots/{botId}/room_app_links`, `…/{linkId}` (Zrzur only: [links with a picture of their own](activities.md#links-with-a-picture-of-their-own)) |
| `user(userId = "@me")` | `/users/{userId}` |
| `userDM(userId)` | `/users/{userId}/dm` (Zrzur only: GET opens the DM) |
| `userChannels()` | `/users/dms` |
| `invite(code)` | `/invites/{code}` |
| `webhook(id, token?)` | `/webhooks/{id}` or `/webhooks/{id}/{token}` |
| `root()` | `/` (the API's own description: file server, gateway, limits) |

Emojis in reaction paths are URL-encoded for you. There are helpers only
for routes Zrzur has, so a typo or a missing route fails to compile
in TypeScript instead of failing at run time.

## Errors

Every failed request throws an `ApiError`.

```js
import { ApiError, RESTJSONErrorCodes } from "@zrzur/sdk/bot";

try {
  await channel.messages.fetch(messageId);
} catch (error) {
  if (error instanceof ApiError && error.code === RESTJSONErrorCodes.UnknownMessage) {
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

An error body is JSON: `{ "type": "MissingPermission", "permission": "ManageMessages", "location": "…" }`.
`type` names the error. Some types carry fields: `permission`,
`max`, `retry_after`, `error` (for `FailedValidation`).

Common types and their HTTP status:

| Status | Types |
|---|---|
| 400 | `FailedValidation`, `InvalidOperation`, `InvalidProperty`, `IsBot`, `TooManyAttachments`, `TooManyEmbeds`, `MasqueradeNameTaken`, `FeatureDisabled` |
| 401 | `InvalidSession` (the token is wrong) |
| 403 | `MissingPermission`, `DirectMessagesRestricted`, `Banned`, `AutoModBlocked` |
| 404 | `NotFound`, `UnknownChannel`, `UnknownMessage`, `UnknownUser` |
| 409 | `PollEnded` |
| 422 | `EmptyMessage`, `PayloadTooLarge` (text too long), `FileTooLarge` |
| 429 | a rate limit (no `type`), `InSlowmode`, `RateLimited` (webhook limits) |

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
including the ones with no `RESTJSONErrorCodes` name (`InteractionExpired`,
`ApplicationNotInstalled`, `TooManyFollowups`, …).

Other errors the SDK throws:

| Error | When |
|---|---|
| `InteractionAlreadyRepliedError` | An interaction was answered twice. |
| `InteractionNotRepliedError` | `editReply`, `followUp` or `deleteReply` before the first answer. |
| `InteractionCollectorError` | An `await…` collector ended without collecting anything. Has `reason`. |
| `RangeError` | A permission or intent name Zrzur does not have, an intent number with bits Zrzur does not use, a builder limit. |
| `TypeError` | A builder is missing a required part; a wrong option type. |

## Rate limits

You don't handle most rate limits yourself.

### How Zrzur counts

- A bot is counted by its id, from any address.
- Each route belongs to a bucket. A bucket allows a number of requests in a 10-second window.
- Many buckets count per resource: each channel and each server has its own. A busy channel does not slow down the others.
- On top of that, a bot may make 50 requests a second across all routes (the global limit).

Buckets a bot meets most (requests per 10 seconds):

| Bucket | Routes | Limit | Counted per |
|---|---|---|---|
| `messaging` | `POST /channels/{id}/messages…` | 10 | channel |
| `typing` | `POST /channels/{id}/typing` | 5 | channel |
| `channels` | other `/channels/{id}/…` routes (edits, reactions, pins, deletes, permissions, threads) | 15 | channel |
| `servers` | `/servers/{id}/…` (members, roles, bans, channels, settings) | 5 | server |
| `member_list` | `GET /servers/{id}/members…` | 15 | server |
| `server_events_read`, `server_events` | `GET`, other `/servers/{id}/events…` | 20, 10 | bot; server |
| `tournaments_read`, `tournaments` | `GET`, other `/servers/{id}/tournaments…` | 30, 15 | bot; server |
| `users` | `/users/…` | 20 | bot |
| `bots` | `/bots/…` | 10 | bot |
| `interaction_callbacks` | `/interactions/{id}/…` | 10 | interaction |
| `interactions_autocomplete` | `/interactions/autocomplete…` | 30 | bot |
| `webhook_send` | `POST /webhooks/{id}/{token}…` | 100 | caller |
| `teams` | `/teams/…`, `/team-requests/…` | 30 | bot |
| any other route | | 20 | bot |

Every answer has these headers:

| Header | Value |
|---|---|
| `X-RateLimit-Limit` | The bucket's limit. |
| `X-RateLimit-Bucket` | An id for the bucket. |
| `X-RateLimit-Remaining` | Requests left in this window. |
| `X-RateLimit-Reset-After` | Milliseconds until the window resets. |
| `X-RateLimit-Global` | `true` when the global limit was the one hit. |
| `Retry-After` | On a 429: seconds to wait, rounded up. |

A refused request gets 429 with the body `{ "retry_after": 1234, "global": false }`
(milliseconds). This body has no `type`. A 429 with a `type`, such as
`InSlowmode` or `RateLimited`, is a different refusal.

Webhooks have limits of their own (see
[Webhooks](reactions-emojis-webhooks.md#webhook-rate-limits)).

Many 401 answers from one address block that address for ten minutes. A
bot with a working token is never blocked this way, and its 403 answers do
not count.

### What the SDK does

- The SDK reads `X-RateLimit-Remaining` and `X-RateLimit-Reset-After` on every answer. It waits before a request that would be refused.
- A 429 is waited out and sent again, up to `retries` times (default 2), for waits up to 30 seconds.
- After a global 429 every request pauses until the limit resets.
- A longer limit throws an `ApiError` with `status` 429 and `retryAfter` in milliseconds.
- A 429 with a type, such as `InSlowmode` or a webhook's `RateLimited`, is a refusal. It throws at once. For `RateLimited`, `error.retryAfter` is the wait in milliseconds. For `InSlowmode`, read `error.body.retry_after`: it is in seconds.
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

`rateLimited` gets a `RateLimitData`: `method`, `url`, `route`,
`hash` (the bucket), `global`, `timeToReset`, `retryAfter`, `limit`,
`majorParameter`, `sublimitTimeout` (always 0) and `scope`. It fires for
each 429 the server sends.

`RESTEvents.Debug` (`restDebug`) is listed but never emitted.

## Zrzur specifics

- Paths are Zrzur's. Use `Routes` rather than writing paths by hand.
- Error codes are strings (Zrzur types), not numbers. Several `RESTJSONErrorCodes` names map to `NotFound`.
- There is no API version in paths.
- `rateLimited` fires only on a real 429, not when the SDK waits ahead of time.
- Many routes under `/servers/{id}` share one bucket of 5 requests per 10 seconds per server. Spread out bulk member or role changes.
- `Routes` has helpers only for routes Zrzur has.
