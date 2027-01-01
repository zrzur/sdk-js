# API reference index

Every route a bot can call, grouped by area. The list comes from the
server's route code. Paths are relative to the API address
(`https://api.zrzur.com` by default). Ids in `{braces}` are ULIDs.

- **Permission** is what the server checks for the caller. Names are
  Zrzur's permission names; [Permissions](permissions.md) maps them to
  `PermissionFlagsBits`. "none" means any bot that can see the target.
- The SDK has helpers for most of these routes; see
  [REST and rate limits](rest-and-rate-limits.md) for `Routes`. Any route
  also works as a plain path: `client.rest.get("/servers/" + id + "/perks")`.
- Query options are left out of the paths. The API's own description is at
  `GET /openapi.json`.
- Routes for people only (accounts, billing, friends, settings, Discover,
  staff tools) are not listed. Routes in these areas that refuse bots are
  listed at the end.
- A few checks happen deeper than the route (for example a server's
  feature switches). The error type then says why.
- Rate limits: see [REST and rate limits](rest-and-rate-limits.md#rate-limits).

## The bot itself and users

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/users/@me` | Fetch Self | none |
| `GET` | `/users/{target}` | Fetch User | none (a user the bot can see) |
| `GET` | `/users/{target}/flags` | Fetch User Flags | none |
| `GET` | `/users/{target}/profile` | Fetch User Profile | none (the user's privacy decides) |
| `GET` | `/users/{target}/tournaments` | Fetch User Tournaments | none (the user's privacy decides) |
| `GET` | `/users/@me/events` | Fetch My Server Events | none (the bot's own servers) |
| `GET` | `/users/{target}/teams` | Fetch User's Teams | none (the user's privacy decides) |
| `GET` | `/users/dms` | Fetch Direct Message Channels | none |
| `GET` | `/users/{target}/dm` | Open Direct Message | Send Messages in the DM (shared server, user's privacy) |
| `GET` | `/users/{target}/mutual` | Fetch Mutual Friends, Servers, Groups and DMs | none |
| `GET` | `/bots/{target}/invite` | Fetch Public Bot | none |
| `GET` | `/bots/{target}/commands` | Fetch Public Bot Commands | none |

## Commands

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/applications/{application_id}/commands` | List Global Commands | the bot itself (or its owner); a server's commands need the bot in that server |
| `POST` | `/applications/{application_id}/commands` | Create Global Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `PUT` | `/applications/{application_id}/commands` | Sync Global Commands | the bot itself (or its owner); a server's commands need the bot in that server |
| `GET` | `/applications/{application_id}/commands/{command_id}` | Fetch Global Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `PATCH` | `/applications/{application_id}/commands/{command_id}` | Edit Global Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `DELETE` | `/applications/{application_id}/commands/{command_id}` | Delete Global Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `GET` | `/applications/{application_id}/servers/{server_id}/commands` | List Server Commands | the bot itself (or its owner); a server's commands need the bot in that server |
| `POST` | `/applications/{application_id}/servers/{server_id}/commands` | Create Server Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `PUT` | `/applications/{application_id}/servers/{server_id}/commands` | Sync Server Commands | the bot itself (or its owner); a server's commands need the bot in that server |
| `GET` | `/applications/{application_id}/servers/{server_id}/commands/{command_id}` | Fetch Server Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `PATCH` | `/applications/{application_id}/servers/{server_id}/commands/{command_id}` | Edit Server Command | the bot itself (or its owner); a server's commands need the bot in that server |
| `DELETE` | `/applications/{application_id}/servers/{server_id}/commands/{command_id}` | Delete Server Command | the bot itself (or its owner); a server's commands need the bot in that server |

## Activities

| Method | Path | What | Permission |
|---|---|---|---|
| `GET` | `/applications/{application_id}/room_sessions/{session_id}` | Fetch Activity Session | the bot itself |

## Command permissions in a server

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/servers/{server_id}/applications` | List Server Apps | Manage Server |
| `DELETE` | `/servers/{server_id}/applications/{application_id}` | Uninstall App | Manage Server |
| `GET` | `/servers/{server_id}/applications/{application_id}/permissions` | Fetch Command Permissions | Manage Server |
| `GET` | `/servers/{server_id}/applications/{application_id}/commands` | Fetch App Commands In Server | Manage Server |
| `PUT` | `/servers/{server_id}/applications/{application_id}/permissions` | Edit App Permissions | Manage Server and Manage Roles |
| `PUT` | `/servers/{server_id}/applications/{application_id}/commands/{command_id}/permissions` | Edit Command Permissions | Manage Server and Manage Roles |

## Interactions

| Method | Path | What it does | Permission |
|---|---|---|---|
| `POST` | `/interactions/{interaction_id}/{token}/callback` | Respond to Interaction | the interaction token (15 minutes) |
| `PATCH` | `/interactions/{interaction_id}/{token}/original` | Edit Original Response | the interaction token (15 minutes) |
| `POST` | `/interactions/{interaction_id}/{token}/followups` | Send Follow-up | the interaction token (15 minutes) |
| `PATCH` | `/interactions/{interaction_id}/{token}/messages/{message_id}` | Edit Interaction Message | the interaction token (15 minutes) |
| `DELETE` | `/interactions/{interaction_id}/{token}/messages/{message_id}` | Delete Interaction Message | the interaction token (15 minutes) |
| `DELETE` | `/interactions/{interaction_id}/{token}/original` | Delete Original Response | the interaction token (15 minutes) |

## Messages

| Method | Path | What it does | Permission |
|---|---|---|---|
| `POST` | `/channels/{target}/messages` | Send Message | Send Messages; Send Embeds for embeds, Upload Files for files, Masquerade for masquerade |
| `POST` | `/channels/{target}/accept_request` | Accept Message Request | none (DM message requests) |
| `GET` | `/channels/{target}/messages` | Fetch Messages | View Channel, Read Message History |
| `POST` | `/channels/{target}/search` | Search for Messages | Read Message History; bots may search pinned messages only |
| `POST` | `/channels/{target}/typing` | Start Typing | may send messages there |
| `DELETE` | `/channels/{target}/messages/{msg}/embeds` | Remove link previews | the author, or Manage Messages |
| `POST` | `/channels/{target}/messages/{msg}/pin` | Pins a message | Manage Messages |
| `GET` | `/channels/{target}/messages/{msg}` | Fetch Message | View Channel, Read Message History |
| `PATCH` | `/channels/{target}/messages/{msg}` | Edit Message | Send Messages; only the bot's own message, not a forward or a poll; Send Embeds for embeds |
| `DELETE` | `/channels/{target}/messages/bulk` | Bulk Delete Messages | Manage Messages |
| `DELETE` | `/channels/{target}/messages/{msg}` | Delete Message | own message, or Manage Messages |
| `DELETE` | `/channels/{target}/messages/{msg}/pin` | Unpins a message | Manage Messages |

## Reactions

| Method | Path | What it does | Permission |
|---|---|---|---|
| `PUT` | `/channels/{target}/messages/{msg}/reactions/{emoji}` | Add Reaction to Message | React (Use External Emojis for another server's emoji) |
| `DELETE` | `/channels/{target}/messages/{msg}/reactions/{emoji}` | Remove Reaction(s) to Message | React for the bot's own reaction; Manage Messages for others' |
| `DELETE` | `/channels/{target}/messages/{msg}/reactions` | Remove All Reactions from Message | Manage Messages |

## Polls

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/channels/{target}/messages/{msg}/polls/answers/{answer}/voters` | Fetch Poll Voters | View Channel, Read Message History |
| `POST` | `/channels/{target}/messages/{msg}/polls/end` | End a Poll | author, or Manage Messages |

## Channels and threads

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/channels/{target}` | Fetch Channel | View Channel |
| `GET` | `/channels/{target}/members` | Fetch Group Members | View Channel (groups) |
| `DELETE` | `/channels/{target}` | Close Channel | Manage Channel (leaving a group needs none) |
| `PATCH` | `/channels/{target}` | Edit Channel | Manage Channel |
| `POST` | `/channels/{target}/invites` | Create Invite | Invite Others |
| `PUT` | `/channels/{target}/permissions/{role_id}` | Set Role Permission | Manage Permissions |
| `PUT` | `/channels/{target}/permissions/members/{user_id}` | Set Member Permission | Manage Permissions |
| `PUT` | `/channels/{target}/permissions/default` | Set Default Permission | Manage Permissions |
| `POST` | `/channels/{target}/permissions/sync` | Sync Permissions With Category | Manage Permissions |
| `POST` | `/channels/{target}/threads` | Start Thread | Send Messages and Create Threads (Create Forum Posts in a forum); Read Message History from a message |
| `GET` | `/channels/{target}/threads` | Threads Of A Channel | View Channel |
| `PATCH` | `/channels/{target}/thread` | Edit Thread | thread owner, or Manage Messages (locking always needs it) |
| `POST` | `/servers/{server}/channels` | Create Channel | Manage Channel |
| `PATCH` | `/servers/{target}/categories/{category_id}` | Edit Category | Manage Channel |
| `PUT` | `/servers/{target}/categories/{category_id}/permissions/{role_id}` | Set Category Role Permission | Manage Permissions |
| `PUT` | `/servers/{target}/categories/{category_id}/permissions/default` | Set Category Default Permission | Manage Permissions |

## Voice

| Method | Path | What it does | Permission |
|---|---|---|---|
| `POST` | `/channels/{target}/join_call` | Join Call | Connect (a bot can't use `force_disconnect`) |
| `PATCH` | `/channels/{target}/room` | Change a Room | Manage Permissions (a bot can't own a room) |
| `PUT` | `/channels/{target}/room/guests/{member}` | Let Someone into a Room | the room's owner, or Manage Permissions |
| `DELETE` | `/channels/{target}/room/guests/{member}` | Take Someone off a Room's Guests | the room's owner, or Manage Permissions |
| `PUT` | `/channels/{target}/room/removed/{member}` | Remove Someone from a Room | the room's owner, or Manage Permissions / Move Members |
| `PUT` | `/channels/{target}/room/muted/{member}` | Mute Someone in a Room | the room's owner, or Manage Permissions / Mute Members |
| `DELETE` | `/channels/{target}/room/muted/{member}` | Unmute Someone in a Room | the room's owner, or Manage Permissions / Mute Members |
| `PUT` | `/channels/{target}/end_ring/{target_user}` | Stop Ring | none |
| `PATCH` | `/channels/{target}/voice_state` | Update Own Voice State | none (the bot's own voice state) |
| `POST` | `/channels/{target}/soundboard/{sound_id}` | Play Sound | Speak and Use Soundboard |
| `PUT` | `/channels/{target}/stream_preview` | Send Stream Preview | none (the bot's own stream) |
| `GET` | `/channels/{target}/stream_preview/{member}` | Fetch Stream Preview | Connect, Listen |
| `GET` | `/channels/{target}/capture` | Fetch Capture State | View Channel |
| `PUT` | `/channels/{target}/capture/clips` | Switch Clips | Manage Channel |
| `PUT` | `/channels/{target}/capture/consent` | Set Capture Consent | View Channel |
| `POST` | `/channels/{target}/capture/clips` | Share Clip | View Channel |
| `POST` | `/channels/{target}/capture/recording` | Start Recording | Manage Channel |
| `DELETE` | `/channels/{target}/capture/recording` | Stop Recording | Manage Channel |
| `POST` | `/channels/{target}/capture/recording/finish` | Finish Recording | View Channel |
| `GET` | `/channels/{target}/capture/items` | List Clips and Episodes | View Channel |
| `DELETE` | `/channels/{target}/capture/items/{id}` | Delete Clip or Episode | Manage Messages |
| `GET` | `/channels/{target}/stage` | Fetch Stage | View Channel |
| `PATCH` | `/channels/{target}/stage` | Edit Stage | Mute Members |
| `DELETE` | `/channels/{target}/stage` | End Stage | Mute Members and Move Members |
| `PUT` | `/channels/{target}/stage/hand` | Raise Hand | Connect |
| `DELETE` | `/channels/{target}/stage/hands/{member}` | Lower Hand | Mute Members |
| `PUT` | `/channels/{target}/stage/speakers/{member}` | Invite To Speak | Mute Members |
| `DELETE` | `/channels/{target}/stage/speakers/{member}` | Move To Audience | Mute Members |

## Servers

| Method | Path | What it does | Permission |
|---|---|---|---|
| `DELETE` | `/servers/{target}` | Delete / Leave Server | none (a bot leaves the server) |
| `GET` | `/servers/{target}` | Fetch Server | member of the server |
| `PATCH` | `/servers/{target}` | Edit Server | Manage Server (Manage Channel for categories) |
| `PUT` | `/servers/{target}/safety/pause` | Pause invites or DMs | Manage Server |
| `GET` | `/servers/{target}/automod` | Fetch AutoMod rules | Manage Server |
| `PUT` | `/servers/{target}/automod` | Set AutoMod rules | Manage Server |
| `GET` | `/servers/{target}/on_join` | Fetch On-Join Settings | Manage Server |
| `PUT` | `/servers/{target}/on_join` | Set On-Join Settings | Manage Server (and Manage Roles / Assign Roles for roles) |
| `GET` | `/servers/{target}/perks` | Fetch Server Perks | member of the server |
| `GET` | `/servers/{target}/insights` | Fetch Server Insights | Manage Server |
| `GET` | `/servers/{target}/join_requests` | Fetch Join Requests | Manage Join Requests |
| `POST` | `/servers/{target}/join_requests/{applicant}/approve` | Approve Join Request | Manage Join Requests |
| `POST` | `/servers/{target}/join_requests/{applicant}/reject` | Reject Join Request | Manage Join Requests |
| `GET` | `/servers/{target}/audit_logs` | Audit Log Query | View Audit Logs |
| `POST` | `/servers/{target}/messages/search` | Search for Messages in a Server | Read Message History in each channel; bots may search pinned messages only |

## Members and bans

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/servers/{target}/members` | Fetch Members | member; needs the ServerMembers intent |
| `DELETE` | `/servers/{server_id}/members/{member_id}` | Kick Member | Kick Members |
| `GET` | `/servers/{server_id}/members/{member_id}` | Fetch Member | member of the server |
| `PATCH` | `/servers/{server_id}/members/{member_id}` | Edit Member | per field: Manage Nicknames, Assign Roles, Remove Avatars, Timeout Members, Mute Members, Deafen Members, Move Members |
| `GET` | `/servers/{target}/members_experimental_query` | Query members by name | member; needs the ServerMembers intent |
| `PUT` | `/servers/{server}/bans/{target}` | Ban User | Ban Members |
| `DELETE` | `/servers/{server}/bans/{target}` | Unban user | Ban Members |
| `GET` | `/servers/{target}/bans` | Fetch Bans | Ban Members |

## Roles and server permissions

| Method | Path | What it does | Permission |
|---|---|---|---|
| `POST` | `/servers/{target}/roles` | Create Role | Manage Role |
| `PATCH` | `/servers/{target}/roles/{role_id}` | Edit Role | Manage Role |
| `GET` | `/servers/{target}/roles/{role_id}` | Fetch Role | member of the server |
| `DELETE` | `/servers/{target}/roles/{role_id}` | Delete Role | Manage Role |
| `PUT` | `/servers/{target}/permissions/{role_id}` | Set Role Permission | Manage Permissions |
| `PUT` | `/servers/{target}/permissions/default` | Set Default Permission | Manage Permissions (Administrator can't be a default) |
| `PATCH` | `/servers/{target}/roles/ranks` | Edits server roles ranks | Manage Role |

## Invites

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/servers/{target}/invites` | Fetch Invites | Manage Server |
| `GET` | `/invites/{target}` | Fetch Invite | none |
| `DELETE` | `/invites/{target}` | Delete Invite | invite creator, or Manage Server |

## Emojis and soundboard

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/servers/{target}/emojis` | Fetch Server Emoji | member of the server |
| `GET` | `/servers/{target}/soundboard` | Fetch Soundboard | member of the server |
| `PUT` | `/servers/{target}/soundboard/{sound_id}` | Add Sound | Manage Soundboard |
| `PUT` | `/servers/{target}/soundboard/library/{library_id}` | Add Sound from the Library | Manage Soundboard |
| `PATCH` | `/servers/{target}/soundboard/{sound_id}` | Edit Sound | Manage Soundboard |
| `DELETE` | `/servers/{target}/soundboard/{sound_id}` | Remove Sound | Manage Soundboard |
| `GET` | `/soundboard/library` | Fetch Sound Library | none |
| `GET` | `/soundboard/library/{id}/audio` | Preview Library Sound | none |
| `PUT` | `/custom/emoji/{emoji_id}` | Create New Emoji | Manage Customisation |
| `DELETE` | `/custom/emoji/{emoji_id}` | Delete Emoji | Manage Customisation (or the emoji's creator) |
| `PATCH` | `/custom/emoji/{emoji_id}` | Edit Emoji | Manage Customisation |
| `GET` | `/custom/emoji/{emoji_id}` | Fetch Emoji | none |

## Webhooks

| Method | Path | What it does | Permission |
|---|---|---|---|
| `POST` | `/channels/{channel_id}/webhooks` | Creates a webhook | Manage Webhooks |
| `GET` | `/channels/{channel_id}/webhooks` | Gets all webhooks | Manage Webhooks |
| `GET` | `/servers/{target}/webhooks` | Gets a server's webhooks | Manage Webhooks |
| `DELETE` | `/webhooks/{webhook_id}/{token}` | Deletes a webhook | the webhook token |
| `DELETE` | `/webhooks/{webhook_id}` | Deletes a webhook | Manage Webhooks |
| `PATCH` | `/webhooks/{webhook_id}/{token}` | Edits a webhook | the webhook token |
| `PATCH` | `/webhooks/{webhook_id}` | Edits a webhook | Manage Webhooks |
| `POST` | `/webhooks/{webhook_id}/{token}/github` | Executes a webhook specific to github | the webhook token |
| `POST` | `/webhooks/{webhook_id}/{token}/slack` | Executes a webhook in Slack's format | the webhook token |
| `POST` | `/webhooks/{webhook_id}/{token}` | Executes a webhook | the webhook token |
| `GET` | `/webhooks/{webhook_id}/{token}` | Gets a webhook | the webhook token |
| `GET` | `/webhooks/{webhook_id}` | Gets a webhook | Manage Webhooks |
| `DELETE` | `/webhooks/{webhook_id}/{token}/{message_id}` | Deletes a webhook message (short path) | the webhook token |
| `DELETE` | `/webhooks/{webhook_id}/{token}/messages/{message_id}` | Deletes a webhook message | the webhook token |
| `PATCH` | `/webhooks/{webhook_id}/{token}/{message_id}` | Edits a webhook message (short path) | the webhook token |
| `PATCH` | `/webhooks/{webhook_id}/{token}/messages/{message_id}` | Edits a webhook message | the webhook token |
| `GET` | `/webhooks/{webhook_id}/{token}/messages/{message_id}` | Fetches a webhook message | the webhook token |
| `POST` | `/webhooks/{webhook_id}/token` | Regenerates a webhook's token | Manage Webhooks |
| `POST` | `/webhooks/{webhook_id}/test` | Sends a test message | Manage Webhooks |

## Scheduled events

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/servers/{target}/events` | Fetch Server Events | member (drafts: Manage Events) |
| `POST` | `/servers/{target}/events` | Create Server Event | Manage Events or Manage Server |
| `GET` | `/servers/{target}/events/{event}` | Fetch Server Event | member who can see the event |
| `PATCH` | `/servers/{target}/events/{event}` | Edit Server Event | Manage Events, or a helper of the event |
| `POST` | `/servers/{target}/events/{event}/start` | Start Server Event | Manage Events, or a helper of the event |
| `POST` | `/servers/{target}/events/{event}/end` | End Server Event | Manage Events, or a helper of the event |
| `POST` | `/servers/{target}/events/{event}/cancel` | Cancel Server Event | Manage Events, or a helper of the event |
| `DELETE` | `/servers/{target}/events/{event}` | Delete Server Event | Manage Events |
| `PUT` | `/servers/{target}/events/{event}/interested` | Mark Server Event Interested | member who can see the event |
| `DELETE` | `/servers/{target}/events/{event}/interested` | Unmark Server Event Interested | member who can see the event |
| `GET` | `/servers/{target}/events/{event}/interested` | Fetch Interested Members | depends on the event's attendee list setting |
| `POST` | `/servers/{target}/events/{event}/publish` | Publish Server Event | Manage Events, or a helper of the event |
| `POST` | `/servers/{target}/events/{event}/copy` | Copy Server Event | Manage Events |
| `PUT` | `/servers/{target}/events/{event}/rsvp` | Answer Server Event | member who can see the event |
| `DELETE` | `/servers/{target}/events/{event}/rsvp` | Withdraw Server Event Answer | member who can see the event |
| `GET` | `/servers/{target}/events/{event}/attendees` | Fetch Server Event Attendees | depends on the event's attendee list setting; organisers always |
| `DELETE` | `/servers/{target}/events/{event}/attendees/{attendee}` | Remove Server Event Attendee | Manage Events, or a helper of the event |
| `POST` | `/servers/{target}/events/{event}/attendees/{attendee}/seat` | Seat Server Event Attendee | Manage Events, or a helper of the event |
| `GET` | `/servers/{target}/events/clashes` | Find Clashing Server Events | member of the server |
| `GET` | `/servers/{target}/events/{event}/stats` | Fetch Server Event Statistics | Manage Events, or a helper of the event |
| `PUT` | `/servers/{target}/events/{event}/notices` | Set Server Event Notices | a member who answered the event |
| `PUT` | `/servers/{target}/events/{event}/link` | Set Server Event Link | Manage Events, or a helper of the event |
| `DELETE` | `/servers/{target}/events/{event}/link` | Remove Server Event Link | Manage Events, or a helper of the event |
| `POST` | `/servers/{target}/events/{event}/invitations` | Create Server Event Invitation | Manage Events, or a helper of the event |
| `GET` | `/servers/{target}/events/{event}/invitations` | Fetch Server Event Invitations | Manage Events, or a helper of the event |
| `DELETE` | `/servers/{target}/events/{event}/invitations/{code}` | Delete Server Event Invitation | Manage Events, or a helper of the event |
| `GET` | `/invites/event/{path}` | Fetch Server Event By Link | none |

## Tournaments

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/servers/{target}/tournaments` | List Tournaments | member (drafts: Manage Tournaments) |
| `POST` | `/servers/{target}/tournaments` | Create Tournament | Manage Tournaments or Manage Server |
| `GET` | `/servers/{target}/tournaments/{id}` | Fetch Tournament | member, or anyone if public |
| `PATCH` | `/servers/{target}/tournaments/{id}` | Edit Tournament | Manage Tournaments |
| `POST` | `/servers/{target}/tournaments/{id}/state` | Change Tournament State | Manage Tournaments |
| `PUT` | `/servers/{target}/tournaments/{id}/referees` | Set Tournament Referees | Manage Tournaments |
| `GET` | `/servers/{target}/tournaments/{id}/participants` | List Tournament Participants | member (pending entries: organisers) |
| `POST` | `/servers/{target}/tournaments/{id}/participants/{participant}/approve` | Approve Participant | Manage Tournaments |
| `POST` | `/servers/{target}/tournaments/{id}/participants/{participant}/reject` | Reject Participant | Manage Tournaments |
| `POST` | `/servers/{target}/tournaments/{id}/participants/{participant}/disqualify` | Disqualify Participant | referee or organiser |
| `PUT` | `/servers/{target}/tournaments/{id}/seeds` | Set Tournament Seeds | Manage Tournaments |
| `GET` | `/servers/{target}/tournaments/{id}/matches` | List Tournament Matches | member of the server |
| `POST` | `/servers/{target}/tournaments/{id}/matches/{m}/schedule` | Schedule Match | referee or organiser (captains propose) |
| `POST` | `/servers/{target}/tournaments/{id}/clone` | Run Tournament Again | Manage Tournaments |
| `GET` | `/servers/{target}/tournaments/{id}/calendar.ics` | Tournament Calendar | member of the server |
| `GET` | `/servers/{target}/tournaments/{id}/mvp` | MVP Vote | member of the server |
| `POST` | `/servers/{target}/tournaments/{id}/matches/{m}/resolve` | Resolve Match | referee or organiser |
| `POST` | `/servers/{target}/tournaments/{id}/matches/{m}/stream` | Set Match Stream | a side, referee or organiser |
| `POST` | `/servers/{target}/tournaments/{id}/commentary/match` | Point Commentary at Match | organiser or commentator |
| `POST` | `/servers/{target}/tournaments/{id}/commentary/open` | Open Commentary | organiser, referee or commentator |
| `GET` | `/servers/{target}/tournaments/{id}/log` | Fetch Tournament Log | referee or organiser |

## Tickets

| Method | Path | What it does | Permission |
|---|---|---|---|
| `POST` | `/servers/{target}/tickets` | Open a Ticket | the server's ticket bot, or Manage Server; a bot must name `user` |
| `POST` | `/servers/{target}/tickets/{channel}/close` | Close a Ticket | opener or ticket staff |
| `POST` | `/servers/{target}/tickets/{channel}/reopen` | Reopen a Ticket | ticket staff |
| `PUT` | `/servers/{target}/tickets/{channel}/claim` | Take a Ticket | ticket staff |
| `DELETE` | `/servers/{target}/tickets/{channel}/claim` | Give a Ticket Back | ticket staff |
| `POST` | `/servers/{target}/tickets/{channel}/remind` | Remind the Opener | ticket staff |
| `DELETE` | `/servers/{target}/tickets/{channel}` | Delete a Ticket | ticket staff |
| `POST` | `/servers/{target}/tickets/panels` | Post a Ticket Panel | Manage Server |
| `PATCH` | `/servers/{target}/tickets/panels/{panel}` | Edit a Ticket Panel | Manage Server |
| `DELETE` | `/servers/{target}/tickets/panels/{panel}` | Delete a Ticket Panel | Manage Server |
| `POST` | `/servers/{target}/tickets/rooms` | Make a Ticket Room | Manage Server and Manage Channel |

## Teams (read only for bots)

| Method | Path | What it does | Permission |
|---|---|---|---|
| `GET` | `/teams/{target}` | Fetch Team | none |
| `GET` | `/teams/{target}/perks` | Fetch Team Perks | none |
| `GET` | `/teams/{target}/members` | Fetch Team Members | none |

## Routes that refuse bots

These routes refuse a bot. Most answer `IsBot`. The tournament routes are
for players and captains, and a bot can never be one.

- The bot itself and users: `GET /users/@me/mentions`, `GET /users/@me/saved`, `PUT /users/@me/saved/{message_id}`, `DELETE /users/@me/saved/{message_id}`, `GET /users/@me/reminders`, `POST /users/@me/reminders`, `PATCH /users/@me/reminders/{reminder_id}`, `DELETE /users/@me/reminders/{reminder_id}`, `GET /users/@me/team-requests`, `GET /users/@me/privacy`, `PATCH /users/@me/privacy`, `GET /users/@me/connections`, `POST /users/@me/connections/steam/start`, `POST /users/@me/connections/steam/finish`, `PATCH /users/@me/connections/steam`, `POST /users/@me/connections/steam/refresh`, `DELETE /users/@me/connections/steam`, `POST /users/@me/connections/{service}/start`, `POST /users/@me/connections/{service}/finish`, `PATCH /users/@me/connections/{service}`, `POST /users/@me/connections/{service}/refresh`, `DELETE /users/@me/connections/{service}`, `PUT /users/{target}/friend`, `DELETE /users/{target}/friend`, `PUT /users/{target}/block`, `DELETE /users/{target}/block`, `GET /users/@me/ignored`, `PUT /users/{target}/ignore`, `DELETE /users/{target}/ignore`, `POST /users/friend`
- Interactions: `POST /interactions`, `POST /interactions/autocomplete`
- Messages: `POST /channels/{target}/messages/forward`
- Polls: `PUT /channels/{target}/messages/{msg}/polls/answers/{answer}/votes/@me`, `DELETE /channels/{target}/messages/{msg}/polls/answers/{answer}/votes/@me`
- Channels and threads: `PUT /channels/{target}/ack/{message}`, `POST /channels/create`, `PUT /channels/{group_id}/recipients/{member_id}`, `DELETE /channels/{group_id}/recipients/{member_id}`
- Voice: `POST /channels/{target}/rooms`
- Servers: `GET /servers/{server_id}/commands`, `PUT /servers/{target}/ack`
- Invites: `POST /invites/{target}`
- Invites to play (people's games): `POST /game-invites/{target}/join`, `POST /game-invites/requests/{target}`. A bot can't send an invite to play either (`game_invite` in a message answers `InvalidOperation`), and it is never asked to answer a request, so `POST /game-invites/requests/{target}/accept` and `/decline` find nothing.
- Scheduled events: `POST /invites/event/{code}`
- Tournaments: `POST /servers/{target}/tournaments/{id}/register`, `DELETE /servers/{target}/tournaments/{id}/register`, `POST /servers/{target}/tournaments/{id}/teams/{participant}/invite`, `POST /servers/{target}/tournaments/{id}/teams/{participant}/accept`, `POST /servers/{target}/tournaments/{id}/teams/{participant}/leave`, `POST /servers/{target}/tournaments/{id}/checkin`, `POST /servers/{target}/tournaments/{id}/matches/{m}/ready`, `POST /servers/{target}/tournaments/{id}/matches/{m}/veto`, `POST /servers/{target}/tournaments/{id}/mvp`, `POST /servers/{target}/tournaments/{id}/teams/{participant}/substitutes`, `DELETE /servers/{target}/tournaments/{id}/teams/{participant}/substitutes/{sub}`, `DELETE /servers/{target}/tournaments/{id}/teams/{participant}/invites/{invited}`, `POST /servers/{target}/tournaments/{id}/teams/{participant}/swap`, `POST /servers/{target}/tournaments/{id}/matches/{m}/report`
- Teams (read only for bots): `POST /teams`, `PATCH /teams/{target}`, `DELETE /teams/{target}`, `PATCH /teams/{target}/members/{member}`, `DELETE /teams/{target}/members/{member}`, `POST /teams/{target}/captain`, `POST /teams/{target}/invites`, `POST /teams/{target}/apply`, `GET /teams/{target}/requests`, `POST /teams/{target}/requests/{request}/accept`, `POST /teams/{target}/requests/{request}/refuse`, `POST /team-requests/{request}/accept`, `POST /team-requests/{request}/decline`, `DELETE /team-requests/{request}`
