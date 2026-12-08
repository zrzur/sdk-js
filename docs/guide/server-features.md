# Server features: events, tournaments, teams and tickets

Zrzur servers have scheduled events, tournaments, teams and tickets. The
2.2.0 SDK has no structures or managers for most of them. A bot uses them
through `client.rest` with the path as a string, and through gateway
packets.

```js
// any route: the path as a string, the body under `body`, a query as URLSearchParams
const list = await client.rest.get(`/servers/${serverId}/events`, {
  query: new URLSearchParams({ drafts: "true" }),
});
```

The full body and answer of every route is in the API's OpenAPI document
(`/openapi.json` on the API address). Every route below that changes
something accepts an `X-Audit-Log-Reason` header (see
[REST and rate limits](rest-and-rate-limits.md)). For a list of every route,
see the [API reference index](api-reference.md).

Each feature can be switched off. A route of a switched-off feature answers
an error, not an empty list:

| Feature | Switched off for the whole instance | Switched off for one server |
|---|---|---|
| Scheduled events | `FeatureDisabled` (`server_events`) | `FeatureDisabled` (`server_events_server`). Each server starts with events off until a manager turns them on. |
| Tournaments | `TournamentsDisabled` | `TournamentsDisabled` for members, `NotFound` for others |
| Teams | `TeamsDisabled` | (teams do not belong to a server) |
| Tickets | (no switch) | `FailedValidation` with the text "tickets are off in this server" |

## Scheduled server events

An event happens at a set time in a voice channel, a text channel or a
place outside Zrzur. The SDK maps the `ServerEventCreate`,
`ServerEventUpdate` and `ServerEventDelete` packets to
`guildScheduledEventCreate`, `guildScheduledEventUpdate` and
`guildScheduledEventDelete` (see [Events](events.md)). The answer counts
come in the `ServerEventCounts` packet. Everything else is REST.

### Who may do what

- **Organisers** are members with Manage Events (bit 49, `PermissionFlagsBits.ManageEvents`) or Manage Server, plus the event's named helpers (`co_organisers`).
- Creating, copying and deleting events, and naming helpers, need Manage Events. Editing, publishing, starting, ending, cancelling and managing the people of one event are also open to its helpers.
- A member who is timed out can't do any organiser action.
- Every organiser action leaves an entry in the server's audit log.
- Members only see events they may see: the place must be visible to them (View Channel for a channel place), and an event for some roles or for invited people is only for those people and the organisers. Anything else answers `NotFound`.

Bots are refused by one route only: accepting an event invitation link
(`POST /invites/event/{code}`, `IsBot`). A bot can answer an event like a
member (`PUT …/rsvp`).

### Fields and limits

| Field | Rule |
|---|---|
| `title` | 1 to 100 characters |
| `description` | Markdown, up to 1000 characters |
| `starts_at`, `ends_at` | ISO 8601. The start may not be in the past (5 minutes of grace) and at most 366 days ahead. An event lasts at most 31 days. Without `ends_at` it counts as 12 hours long. |
| `place` | `{ "type": "Voice", "channel" }`, `{ "type": "Text", "channel" }` or `{ "type": "External", "location" }` (1 to 100 characters) |
| `cover` | Id of an uploaded image (tag `banners`) |
| `repeat` | `Daily`, `Weekly`, `EveryTwoWeeks` or `Monthly`. The next occurrence is made when one completes. |
| `time_zone` | IANA name, such as `Europe/Vienna`. Repeats keep the same local time. |
| `draft` | `true` saves a draft: only organisers see it and nothing starts it. |
| `visibility` | `Place` (default), `Roles` (with 1 to 20 `visible_roles`) or `Invited` (up to 200 `invited` members) |
| `attendee_list` | Who may read the people taking part: `Organisers` (default), `Participants` or `Everyone` |
| `capacity` | Seats, 1 to 10000. Absent means no limit. |
| `waitlist` | People wait for a seat when all are taken. Default `true`. |
| `co_organisers` | Up to 10 helpers |
| `reminders` | Up to 3, in minutes before the start, each from 5 minutes to a week |

A server has at most 100 upcoming events and 25 drafts
(`TooManyServerEvents`, `TooManyServerEventDrafts`). A bad field answers
`ServerEventInvalid` or `FailedValidation`.

The status of an event is `Draft`, `Scheduled`, `Active`, `Completed` or
`Cancelled`. Answers are `Going`, `Maybe` and `NotGoing`.

### Routes

| Method and path | What it does | Who |
|---|---|---|
| `GET /servers/{server}/events` | Scheduled and active events you may see, with your answers. `drafts=true` adds drafts. `from` and `to` list every event that starts in that time (at most 500). | members |
| `POST /servers/{server}/events` | Create an event, or a draft | Manage Events |
| `GET /servers/{server}/events/{event}` | One event and your answer | members who see it |
| `PATCH /servers/{server}/events/{event}` | Change a draft, scheduled or active event. The start only changes before it starts. | organisers |
| `DELETE /servers/{server}/events/{event}` | Delete it with every answer. `series=true` also ends a repeating series. | Manage Events |
| `POST /servers/{server}/events/{event}/publish` | Schedule a draft | organisers |
| `POST /servers/{server}/events/{event}/copy` | Make a draft copy (answers are not copied) | Manage Events |
| `POST /servers/{server}/events/{event}/start` | Start it now | organisers |
| `POST /servers/{server}/events/{event}/end` | End an active event | organisers |
| `POST /servers/{server}/events/{event}/cancel` | Call it off. `series=true` stops the whole series. | organisers |
| `PUT /servers/{server}/events/{event}/rsvp` | Answer: `{ "answer": "Going" }`. "Going" takes a seat or a waiting place; `ServerEventFull` when there is neither. | members who see it |
| `DELETE /servers/{server}/events/{event}/rsvp` | Take your answer back | members who see it |
| `PUT`, `DELETE /servers/{server}/events/{event}/interested` | The older form of answering "maybe" and withdrawing | members who see it |
| `GET /servers/{server}/events/{event}/interested` | The older attendee list, 50 per page | as `attendee_list` allows |
| `GET /servers/{server}/events/{event}/attendees` | The people taking part, 50 per page (`limit` up to 100). `answer` narrows it. | as `attendee_list` allows; organisers always |
| `DELETE /servers/{server}/events/{event}/attendees/{user}` | Take a person's answer away | organisers |
| `POST /servers/{server}/events/{event}/attendees/{user}/seat` | Seat someone from the waiting list. `over_capacity=true` passes the seat limit. | organisers |
| `GET /servers/{server}/events/clashes` | Events that overlap a time (and a place) | members |
| `GET /servers/{server}/events/{event}/stats` | Counts, the waiting list, answers by day | organisers |
| `PUT /servers/{server}/events/{event}/notices` | Switch your own reminders for this event off or on: `{ "muted": true }` | people who answered |
| `PUT /servers/{server}/events/{event}/link` | Give the event a share link (`/e/<name>-<code>`) | organisers |
| `DELETE /servers/{server}/events/{event}/link` | Remove the share link | organisers |
| `POST /servers/{server}/events/{event}/invitations` | An invitation link for an `Invited` event (at most 10; `max_uses` 1 to 200, `expires_in` 300 to 2592000 seconds) | organisers |
| `GET /servers/{server}/events/{event}/invitations` | The invitation links and their uses | organisers |
| `DELETE /servers/{server}/events/{event}/invitations/{code}` | Remove an invitation link | organisers |
| `GET /users/@me/events` | Events across all your servers in a time range (default: a day ago to 90 days ahead) | anyone |
| `GET /invites/event/{path}` | What a share link leads to | anyone |
| `POST /invites/event/{code}` | Use an invitation link | people only (`IsBot`) |

In an event for roles or invited people, an organiser who is not named on
the event (not its creator or a helper) reads the attendee list only with a
reason in `X-Audit-Log-Reason`. Without one the answer is
`ServerEventReasonRequired`.

When an event starts, the server posts an `event_started` system message
(see [System messages](messages-and-embeds.md#system-messages)).

```js
// answer "going" to every upcoming event of a server
const { events } = await client.rest.get(`/servers/${serverId}/events`);
for (const event of events) {
  await client.rest.put(`/servers/${serverId}/events/${event._id}/rsvp`, {
    body: { answer: "Going" },
  });
}
```

## Tournaments

A server can run tournaments: registration, check-in, a bracket, match
reports and referees.

### Who may do what

- **Organisers** hold Manage Tournaments (bit 51) or Manage Server and are not timed out. The 2.2.0 SDK has no name for bit 51; see [Permissions](permissions.md#bits-the-220-sdk-has-no-name-for).
- **Referees** are members named on the tournament. Organisers referee too.
- A **captain** acts for their team. In a solo tournament each player is their own captain.
- Drafts are seen by organisers only.
- What a server may do also depends on its level. Over a limit the answer is `LevelRequired`.

**Bots can organise and referee, but they can't play.** Registering answers
an `ineligible` error with the reason `bot`. A bot can't be invited to a
team or be a substitute either. The routes for players (register, check in,
ready, veto, report, MVP vote, team invitations) are for people.

### Routes a bot can use

| Method and path | What it does | Who |
|---|---|---|
| `GET /servers/{server}/tournaments` | The server's tournaments, newest first | members (drafts: organisers) |
| `POST /servers/{server}/tournaments` | Create a tournament, as a draft | organisers |
| `GET /servers/{server}/tournaments/{id}` | One tournament, its entry count and your entry | members, or anyone when it is public |
| `PATCH /servers/{server}/tournaments/{id}` | Change a tournament that is not over. Times, format and sizes only change before it runs. | organisers |
| `POST /servers/{server}/tournaments/{id}/state` | Take a step by hand: `{ "to": "open" }`. Steps are `open`, `checkin`, `start`, `finish` and `cancel`. | organisers |
| `PUT /servers/{server}/tournaments/{id}/referees` | Replace the referees (members of the server; the server's level sets how many) | organisers |
| `GET /servers/{server}/tournaments/{id}/participants` | The entries. `status` narrows them. | members |
| `POST /servers/{server}/tournaments/{id}/participants/{entry}/approve` | Approve an entry | organisers |
| `POST /servers/{server}/tournaments/{id}/participants/{entry}/reject` | Remove an entry before the start | organisers |
| `POST /servers/{server}/tournaments/{id}/participants/{entry}/disqualify` | Disqualify an entry, with a reason | referees |
| `PUT /servers/{server}/tournaments/{id}/seeds` | Set the seeding order. An empty list goes back to a random draw. | organisers |
| `GET /servers/{server}/tournaments/{id}/matches` | Every match, with the standings | members |
| `POST /servers/{server}/tournaments/{id}/matches/{match}/schedule` | Set a match time at once | referees (captains propose) |
| `POST /servers/{server}/tournaments/{id}/matches/{match}/resolve` | Set or change a result, with a reason. Never for a match of your own. | referees |
| `POST /servers/{server}/tournaments/{id}/matches/{match}/stream` | Set the https stream link of a match | a side, referees |
| `POST /servers/{server}/tournaments/{id}/commentary/match` | Name the match being commented on | organisers, commentators |
| `POST /servers/{server}/tournaments/{id}/commentary/open` | Put the commentary room on air | organisers, referees, commentators |
| `POST /servers/{server}/tournaments/{id}/clone` | Copy the settings as a new draft | organisers |
| `GET /servers/{server}/tournaments/{id}/log` | Every organiser and referee decision | organisers, referees |
| `GET /servers/{server}/tournaments/{id}/calendar.ics` | An iCalendar file of the tournament | members |
| `GET /servers/{server}/tournaments/{id}/mvp` | Where the MVP vote stands | members |
| `GET /users/{user}/tournaments` | A person's tournaments, as their profile allows | anyone |

Some limits on `POST /servers/{server}/tournaments`: `name` 1 to 64
characters, `game_name` 1 to 48, `team_size` 1 to 10, `max_participants`
2 to 1024, `checkin_minutes` 0 to 180, `no_show_minutes` 5 to 60, `rules`
up to 4000 characters, up to 5 registration questions, and a start at most
365 days ahead. `format` is `SingleElimination`, `DoubleElimination`,
`RoundRobin` or `GroupsKnockout`.

The status of a tournament is `Draft`, `Registration`, `CheckIn`,
`Running`, `Finished` or `Cancelled`.

### Packets and messages

The gateway sends `TournamentUpdate`, `TournamentDelete`,
`TournamentParticipantUpdate`, `TournamentMatchUpdate` and
`TournamentCommentaryClosing` to every member of the server. They need no
intent. The SDK has no client event for them: read them in `Events.Raw`
(see [Events](events.md#packets-without-a-client-event)).

The server also posts `tournament_*` system messages, for example when
registration opens, a match is ready or a champion is decided. See
[System messages](messages-and-embeds.md#system-messages).

```js
import { Client, Events } from "@zrzur/sdk/bot";

const client = new Client();

// log every match change
client.on(Events.Raw, async (/** @type {any} */ packet) => {
  if (packet.type !== "TournamentMatchUpdate") return;
  console.log(`Match ${packet.match._id} in server ${packet.server} changed`);
});

// open registration of a draft tournament
await client.login(process.env.ZRZUR_BOT_TOKEN);
await client.rest.post(`/servers/${serverId}/tournaments/${tournamentId}/state`, {
  body: { to: "open" },
});
```

## Teams

Teams are for people. Every route that changes a team answers `IsBot` for a
bot. A bot can read:

| Method and path | What it does |
|---|---|
| `GET /teams/{team}` | A team's page: name, tag, logo, member count, record and trophies. `chat` is only for members. |
| `GET /teams/{team}/perks` | The team's level and its limits |
| `GET /teams/{team}/members` | Everyone in the team, with their role |
| `GET /users/{user}/teams` | The teams a person is in. Empty when their profile is not open to you. |

A bot never gets the `Team*` gateway packets.

## Tickets

A server can let members open private ticket channels with its staff. The
server's managers can connect one **ticket bot** in the server's ticket
settings (`tickets.bot` on the server). It must be a bot that is a member of
the server.

The ticket bot:

- sees and writes in every ticket;
- counts as ticket staff: it may close, reopen, take, give back, remind and delete tickets;
- gets the clicks on its own buttons and menus on the server's ticket messages as component interactions. Ids that start with `zt:` are the server's own actions (`zt:open`, `zt:close`, `zt:claim`, `zt:transcript`, `zt:remind`) and never reach the bot.

A bot can't open a ticket for itself. It opens one for a member with
`user`. Any other bot needs Manage Server for that.

| Method and path | What it does | Who |
|---|---|---|
| `POST /servers/{server}/tickets` | Open a ticket. A bot must send `user` (the member). Other fields: `subject` (1 to 100 characters), `kind`, `fields` (up to 5). Answers the ticket channel. | the ticket bot, or Manage Server |
| `POST /servers/{server}/tickets/{channel}/close` | Close a ticket: its opener no longer sees it | the opener, ticket staff |
| `POST /servers/{server}/tickets/{channel}/reopen` | Open a closed ticket again | ticket staff |
| `PUT /servers/{server}/tickets/{channel}/claim` | Mark an open ticket as yours | ticket staff |
| `DELETE /servers/{server}/tickets/{channel}/claim` | Give a ticket back | ticket staff |
| `POST /servers/{server}/tickets/{channel}/remind` | Post a reminder and notify the opener | ticket staff |
| `DELETE /servers/{server}/tickets/{channel}` | Delete a closed ticket and everything in it | ticket staff |
| `POST /servers/{server}/tickets/panels` | Post a panel members open tickets from (at most 10) | Manage Server |
| `PATCH /servers/{server}/tickets/panels/{panel}` | Change a panel | Manage Server |
| `DELETE /servers/{server}/tickets/panels/{panel}` | Remove a panel | Manage Server |
| `POST /servers/{server}/tickets/rooms` | Make a channel for opening tickets (at most 10) | Manage Server and Manage Channels |

Ticket staff are the ticket bot, the server's owner, members with the staff
roles of the ticket's kind (or the server's staff roles), and members with
Manage Server or Manage Channels.

## Polls

Polls are part of messages. See [Messages and embeds](messages-and-embeds.md#polls).

## Other server routes

| Method and path | What it does | Permission |
|---|---|---|
| `GET /servers/{server}/insights` | The server's activity numbers | Manage Server |
| `GET /servers/{server}/join_requests` | People who asked to join | Manage Join Requests |
| `POST /servers/{server}/join_requests/{user}/approve` | Let them in | Manage Join Requests |
| `POST /servers/{server}/join_requests/{user}/reject` | Turn them down | Manage Join Requests |
| `GET /servers/{server}/soundboard` | The server's sounds | members |
| `PATCH`, `DELETE /servers/{server}/soundboard/{sound}` | Change or remove a sound | Manage Soundboard |
| `POST /channels/{channel}/soundboard/{sound}` | Play a sound in a voice channel | Speak and Use Soundboard |

## Zrzur specifics

- The SDK 2.2.0 has no helpers for these features. Use `client.rest` with string paths.
- Scheduled events are the only one of them with typed client events (`guildScheduledEvent*`).
- Bots organise and referee tournaments but can't play in them.
- Bots can't create, join or manage teams.
- A ticket bot is chosen per server by its managers.
