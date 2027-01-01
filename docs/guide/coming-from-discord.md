# Coming from Discord

You have an activity that runs on Discord, or you know its Embedded App SDK. This page
says what you change, and what each command, event, scope and parameter does on Zrzur.

- [Three ways](#three-ways)
- [Try it](#try-it), [what you change](#what-you-change)
- [Commands](#commands), [events](#events), [scopes](#scopes-and-permissions), [parameters](#parameters-of-the-page), [error codes](#error-codes)
- [What is different on purpose](#what-is-different-on-purpose)
- [What is proven, and what is not](#what-is-proven-and-what-is-not)

The words: a *guild* is a **server** here, a *channel* a **room**, *rich presence* what
the profile shows. Zrzur has nothing to do with Discord Inc.; the names are theirs.

## Three ways

**1. Change nothing in the page.** Zrzur speaks the same messages, so a page that
bundles `@discord/embedded-app-sdk` runs as it is. Put your Zrzur bot's id where
the client id was. Check yourself whether the terms of that library allow your use.

**2. Change one import.** Our adapter has the same names and none of Discord's code:

```js
// import { DiscordSDK, Events } from "@discord/embedded-app-sdk";
import { DiscordSDK, Events } from "@zrzur/sdk/activities/embedded";
```

A build tool can do it without a changed line, for one source that is built for both:

```js
// vite.config.js
export default {
  resolve: { alias: { "@discord/embedded-app-sdk": "@zrzur/sdk/activities/embedded" } },
};
```

It has everything the package exports, apart from `Responses` (its zod checkers). Three
things are better: `ready()` fails with a reason instead of waiting for ever, a refused
`subscribe` asks again the next time, and your console stays in your page.

**3. Use our library.** For a new game, or once you move for good:
[`joinRoom`](activities.md#first-game-in-five-minutes) brings the connection, the shared
state and the rejoining with it, and `RoomApp` has shorter calls:

| Discord's library | `@zrzur/sdk/activities` |
|---|---|
| `new DiscordSDK(id)`, `await sdk.ready()` | `const app = await new RoomApp(id).ready()` |
| `authorize`, your server, `authenticate` | `app.launchToken`: who it is, without a question. `app.signIn()` only for the account |
| `getActivityInstanceConnectedParticipants`, its event | `app.participants`, `app.on("participants", …)` |
| `subscribe("SPEAKING_START", …)` and `STOP` | `app.on("speaking", ({ id, speaking }) => …)` |
| `subscribe("VOICE_STATE_UPDATE", …)` | `app.followVoice(({ id, muted, deafened }) => …)` |
| `getChannel`, `getGuild`, the member | `await app.place()` |
| `setActivity` | `app.setPlaying({ details, state, party: [2, 4] })` |
| `openExternalLink` | `app.openLink(url)` |
| `openInviteDialog`, `shareLink` | `app.invite()`, `app.share("Come and play")` |
| `initiateImageUpload`, `openShareMomentDialog` | `app.choosePicture()`, `app.sharePicture("/shots/7.png")` |
| `openUserProfile` | `app.openProfile(id)` |
| anything else | `app.command("GET_CONTEXT")` |

## Try it

```sh
npm install --save-dev @zrzur/sdk
npx zrzur-activity dev server.mjs
```

in the folder of your game: `server.mjs` is what starts its server, and it has to listen on
`PORT`. Two people see the page side by side, without a bot or an account. For a server that is
not Node.js, see [the test room for a server of your own](activities.md#the-test-room-for-a-server-of-your-own);
for the real app, [your own computer in it](activities.md#in-the-real-app-from-your-own-computer).

## What you change

| Part | What to change |
|---|---|
| App id | Your Zrzur bot's id. It is text with letters |
| Ids | They are text. `BigInt(id)` fails, and a number column is too small |
| Token exchange on your server | The address: `https://api.zrzur.com/oauth2/token`. The fields stay |
| Calls to Discord's API | Zrzur's API; the answers look different |
| Pictures from Discord's CDN | Use `avatar_url`: `` `<img src="${user.avatar_url}">` `` |
| URL mappings | Enter the same ones for your activity. `/.proxy/` in addresses works and is not needed |
| Permissions | Register `voice.read`, `place.read` and `presence.write` for what you use, each with its reason |
| Shop | Hide it when `getSkus()` is empty |

## Commands

**Yes**: as you know it. **Partly**: it answers, with the difference named. **No**: refused
with the code named; the game goes on.

| Command | Zrzur | |
|---|---|---|
| `authorize` | Yes | Zrzur's own box, by a press in the page or right at the start. Other scopes than those below: 4002 |
| `authenticate` | Yes | With the token from `api.zrzur.com` |
| `getActivityInstanceConnectedParticipants` (before: `getInstanceConnectedParticipants`) | Yes | People have a number made for your activity, not their account's id |
| `getChannel` | Partly | Only the activity's own room (else 4005), with `place.read`. `voice_states` only with `voice.read`; `messages` is always empty |
| `getChannels` | Partly | Only the activity's own room |
| `getChannelPermissions` | Yes | In the same bits. With `place.read` |
| `getGuild` | Partly | Only this server (else 4003), with `place.read`; no icon. In a private chat there is none: 4003 |
| `getCurrentUserGuildMember`, `getGuildMember` | Partly | Name in this server; no roles. Others only while they are in the activity |
| `getCurrentUser`, `getUser` | Partly | The number and name; after `authenticate` with `identify`, `getCurrentUser` gives the account. Others only while they are in the activity, else `null` |
| `getContext` | Partly | The room, and in `launch` the `custom_id` and `referrer_id` of the link they came by, if there was one |
| `getRelationships` | Partly | With `friends.read`. Only friends who allowed `friends.read` themselves, in the activity (`here: true`) or not; by their number, at most 100. An empty list is a normal answer |
| `getRoles` | No | 4002. A server's roles are not told |
| `setActivity` | Partly | With `presence.write`. `details`, `state`, times and the size of the party. Pictures, buttons, addresses and secrets are left out |
| `openExternalLink` | Yes | Zrzur always asks the person first |
| `openInviteDialog` | Yes | |
| `inviteUserEmbedded` | Partly | Opens the same box: the person chooses whom |
| `shareLink` | Partly | The person sees and may change the words. `custom_id` is 1 to 64 of `A-Z a-z 0-9 . _ ~ -`. Without `link_id` the link joins what runs in the room and never starts it; in a private chat, and with the `link_id` of [a link your server made](activities.md#links-with-a-picture-of-their-own), it opens the activity where the person is |
| `shareInteraction` | No | 4002. Share a link with `shareLink` or a picture with `openShareMomentDialog` instead |
| `initiateImageUpload` | Yes | `image_url` is a `data:` address with the picture itself: nothing is put on a server. PNG or JPEG, up to 1920 pixels and 2 MB |
| `openShareMomentDialog` | Partly | Only pictures at your own address. The person sees it and chooses the chat |
| `openUserProfile` | Yes | For people in the activity |
| `getSkus`, `getEntitlements` | Partly | Always empty: nothing is for sale on Zrzur |
| `startPurchase` | No | 4000, at once |
| `getQuestEnrollmentStatus`, `questStartTimer` | Partly | Never enrolled, `success: false` |
| `getQuest` | No | 4002 |
| `userSettingsGetLocale` | Yes | `ar`, `de`, `zh-Hans` … |
| `getPlatformBehaviors`, `encourageHardwareAcceleration`, `captureLog` | Yes | The log goes nowhere |
| `setConfig` | Partly | A small picture never takes clicks: `use_interactive_pip` stays `false` |
| `setOrientationLockState` | Partly | Answered; means nothing on a desktop |
| `requestProxyTicketRefresh` | Partly | A ticket is not needed: the address stays open as long as the activity |
| `close` | Yes | |

## Events

| Event | Zrzur | |
|---|---|---|
| `READY` | Yes | |
| `ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE` | Yes | |
| `ACTIVITY_LAYOUT_MODE_UPDATE` | Yes | The whole place, or a small picture |
| `SPEAKING_START`, `SPEAKING_STOP` | Yes | With `voice.read`, about people who allowed it themselves |
| `VOICE_STATE_UPDATE` | Yes | The same. Comes within a second, and once for everybody when you subscribe |
| `CURRENT_USER_UPDATE` | Yes | After signing in with `identify` |
| `CURRENT_GUILD_MEMBER_UPDATE` | Yes | With `place.read`: name and colour |
| `RELATIONSHIP_UPDATE` | Partly | With `friends.read`: when a friend who plays it comes or goes (`here`), or allowed it since (within a minute). `type` 0: not told any more |
| `ORIENTATION_UPDATE`, `THERMAL_STATE_UPDATE` | Partly | Once: landscape, and cool. A desktop has no more to say |
| `ENTITLEMENT_CREATE`, `ACTIVITY_JOIN`, `QUEST_ENROLLMENT_STATUS_UPDATE` | Partly | You can subscribe; they never come |

Discord's library asks for each event only once, even when the first try was refused.
With it, sign in and ask for permissions first, and subscribe after that.

## Scopes and permissions

On Discord a scope opens both the sign-in and the commands. On Zrzur the sign-in is about
the **account**, and what the page may see or do is a **permission** the start card asks
for (or `ZRZUR_ASK_PERMISSIONS`, `app.askPermissions()`).

| Scope | On Zrzur |
|---|---|
| `identify` | The same |
| `guilds` | Our `servers.read` |
| `rpc.voice.read` | Taken. What counts is the permission `voice.read` |
| `rpc.activities.write`, `activities.write` | Taken. What counts is `presence.write` |
| `guilds.members.read` | Taken. What counts is `place.read` |
| `relationships.read` | Taken. Register `friends.read` and ask for it |
| `applications.commands`, `applications.entitlements` | Taken, without meaning |
| `email`, `connections`, `messages.read`, `guilds.join`, `dm_channels.read`, any other | Refused with 4002. An activity never gets these |

## Parameters of the page

| Parameter | Zrzur |
|---|---|
| `frame_id`, `instance_id`, `platform`, `channel_id`, `guild_id` | Yes. `platform` is `desktop`. In a private chat `guild_id` is missing, and `channel_id` is a number made for your activity |
| `lang` | Zrzur's own: the person's language |
| `custom_id`, `referrer_id` | For somebody who comes by a shared link, at that start only. Anybody can make up a `custom_id`: check it. `referrer_id` is the number of who shared it, and missing when the link is older than 7 days or was changed: never count on it |
| `location_id`, `mobile_app_version` | `null` |

## Error codes

The numbers are the same: 4000 payload, 4002 command, 4003 server, 4004 event, 4005 room,
4006 not allowed, 4009 token, 4010 user. When the hello is refused, the page is closed with
4000 (id), 4004 (version) or 4005 (encoding). The message says what to do.

4000 also means "not now": another box is open, the last question was less than three
seconds ago, the person said no twice, or your page is not in front. Boxes come only
from a page the person is using. So open them from a press, and take a no as an answer.

## What is different on purpose

- **An id says who it is in your game, not on Zrzur.** The same person has another number in
  every activity. After `authenticate` with `identify`, `user.id` is the account's, and it is
  **not** the one in the list of participants. That one is `user.activity_user_id` beside it.
  (Discord's own library leaves out fields it doesn't know: with it, keep the id from
  `getCurrentUser()` before the sign-in.)
- **No password of anybody, ever.** Sign-in is Zrzur's box.
- **Nothing comes from other hosts**, not even with a mapping you forgot. See
  [a professional game](activities-professional.md#files).
- **The page is yours.** Zrzur draws nothing into it, prescribes no look and no framework.
  Its own boxes lie above it, and in full screen a line says how to leave.

**Versions.** The messages are version 1 (`v: 1` in the hello). Fields and commands may be
added to it; none is taken away or changes its meaning while an activity uses it. Something
that would break a page becomes version 2, beside version 1. So don't fail on a field you
don't know.

## What is proven, and what is not

| | |
|---|---|
| Every answer and event above, read by Discord's library 2.5.0 and its own checks | Proven by a test with the words the desktop app really says |
| A page with that library, unchanged, in the test room: hello, people, place, voices, profile, picture, sharing, sign-in, links | Proven in a browser, and the same with the adapter |
| A finished game made for Discord, by somebody else, in the desktop app | **Not yet proven** |
| Picture, sharing and profile boxes with a real page | **Not yet proven**: tested without a window |
| The web app, in Chrome and Edge | Proven on our own test stack, where the host set up a domain for activities. **Not yet proven** behind a public one |
| Firefox and Safari | **Not proven.** They can't hold a page to its own address as strictly as Chrome and Edge, so don't count on them: a later version of the web app won't open activities there |
| The desktop app on macOS and Linux, and phones | **Not yet there** |

Something that worked there does not work here? Open an issue with the command and the code.
