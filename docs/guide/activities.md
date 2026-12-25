# Activities

An activity is a web page that people open together in a voice room: a game, a
drawing board, a quiz. Your bot brings it. Somebody uses your command, Zrzur
shows them a card with your name and what the page may know, and your page opens
in the room.

You need:

- a bot on Zrzur (see [Getting started](getting-started.md)),
- a web page and a server for it, on `https`,
- `@zrzur/sdk` 2.6 or newer.

A host can switch activities off, and every server decides for itself: they are
off until somebody with Manage Server allows them.

## The parts

| Part | Where it runs | From the SDK |
|---|---|---|
| Your page | in Zrzur, in a frame of its own | `@zrzur/sdk/activities` |
| Your server | at your place | `verifyLaunchToken` from `@zrzur/sdk/bot` |
| Your bot | at your place, often in the same program | `interaction.launchActivity()` and three events |

Everything your page loads goes through Zrzur's gateway to your server. The page
has an address of its own there, and can reach nothing else. You don't see
people's IP addresses.

## From a bot to a running activity

### 1. The page

`@zrzur/sdk/activities` is one file for the browser. It needs nothing else, not
even a build step. Copy `node_modules/@zrzur/sdk/lib/activities/index.js` next to
your page as `zrzur-activities.js`, or let your bundler find it.

```html
<!doctype html>
<meta charset="utf-8" />
<ul id="people"></ul>
<script type="module">
  import { RoomApp } from "./zrzur-activities.js";

  const app = new RoomApp("01J9ZX3K4M5N6P7Q8R9S0T1V2W"); // your bot's id
  await app.ready();

  document.documentElement.lang = app.language;
  document.documentElement.dir = app.direction;

  const show = (people) =>
    document.getElementById("people").replaceChildren(
      ...people.map((person) => {
        const item = document.createElement("li");
        item.textContent = person.name; // as text, never as HTML
        return item;
      }),
    );
  show(app.participants);
  app.on("participants", show);
</script>
```

Make the `RoomApp` as early as you can: Zrzur waits for its first message.

### 2. The server

The page tells your server who is there. Anybody can write such a message, so it
sends the launch token: a short statement signed by Zrzur.

```js
// in the page, first message of your own connection
const live = new WebSocket(`wss://${location.host}/live`);
live.onopen = () => live.send(JSON.stringify({ token: app.launchToken }));
```

```js
// on your server
import { LaunchTokenError, verifyLaunchToken } from "@zrzur/sdk/bot";

try {
  const { userId, name, sessionId } = await verifyLaunchToken(token, { appId: BOT_ID });
  // people with the same sessionId are together
} catch (error) {
  if (error instanceof LaunchTokenError) refuse(error.reason);
}
```

**Trust nothing before the token is checked.** Your server is on the internet:
anybody can reach it, without Zrzur and without your page. See [Safety](#safety).

A token is valid for two minutes and works once. For a new connection, the page
asks for a new one with `await app.newLaunchToken()`, at most one every five
seconds.

`verifyLaunchToken` checks the signature with Zrzur's public key, the host, the
bot, the times, every field, and that nobody used the token before. It remembers
used tokens in the process. If you run several processes, share that:

```js
await verifyLaunchToken(token, {
  appId: BOT_ID,
  // true only the first time
  claim: async (id, until) => (await redis.set(`launch:${id}`, 1, { NX: true, PXAT: until.getTime() })) !== null,
});
```

| `error.reason` | What happened |
|---|---|
| `malformed` | It is no launch token, or a field is missing |
| `signature` | Not signed by this Zrzur, or changed |
| `issuer` | From another host. Set `apiUrl` when you don't use zrzur.com |
| `app` | For another bot |
| `expired`, `used` | Ask the page for a new one |
| `clock` | Your computer's clock is wrong |
| `keys` | Zrzur's public keys could not be read. Try again |

### 3. The bot

```js
client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === "draw") {
    await interaction.launchActivity();
  }
});
```

`launchActivity()` is a first answer like `reply` or `showModal`: within three
seconds, once. It works for commands, buttons, menus and forms, not for
autocomplete. It opens the activity only for the person who pressed, and only
after Zrzur's own card. They have to be in a voice room.

Zrzur also makes an **entry command** with your activity. It opens the card
directly, without asking your bot. Its type is
`ApplicationCommandType.EntryPoint`, and there is one for each bot.

### 4. Register it

The owner does this, signed in as a person, not with the bot token:
`PUT /bots/{bot}/room_app`. Send the whole activity every time.

```json
{
  "state": "testing",
  "developer": "Example Studio",
  "description": "Draw together",
  "max_people": 10,
  "mappings": [{ "prefix": "/", "target": "https://draw.example.com" }],
  "platforms": ["desktop"],
  "places": ["voice"],
  "permissions": [{ "id": "voice.read", "reason": "Shows who is speaking next to their name" }]
}
```

The answer has `unproved_hosts` and `proof`. Prove that each host is yours, then
ask Zrzur to look with `POST /bots/{bot}/room_app/verify_host` and
`{ "host": "draw.example.com", "method": "dns" }`:

| `method` | Where the line from `proof` goes |
|---|---|
| `dns` | a TXT record at `_zrzur-verification.draw.example.com` |
| `website` | `https://draw.example.com/.well-known/zrzur-verification.txt` |

| State | Who can open it |
|---|---|
| `draft` | nobody |
| `testing` | you and up to 10 testers, who have to be your friends |
| `review` | the same; a person at Zrzur looks at it |
| `published` | everybody, where a server allows it |
| `paused` | nobody |

Changing the addresses, the permissions, the age or the developer's name takes a
published activity back to `testing`.

### 5. Try it on your computer

The example [Sketch Table](#example) has a test room: a page that plays Zrzur
with up to four people side by side, without a bot or an account.

```sh
node host/index.mjs <your bot's id> http://127.0.0.1:<port of your server>
```

Give `verifyLaunchToken` the `apiUrl` that it prints.

## The page's library

### What is there after `ready()`

| Property | What it is |
|---|---|
| `user` | You: `{ id, name, avatar }` |
| `participants` | Everybody who has it open, you too |
| `launchToken` | For your server (above) |
| `language`, `direction` | `ar` and `rtl`, `de` and `ltr` … Follow Zrzur, not the browser |
| `layout` | `focused` (all the room), `small` (a small picture), `grid` (one tile of several) |
| `permissions`, `has(name)` | What the person allows |
| `instanceId` | The session. The same as `sessionId` in the token |
| `channelId`, `serverId`, `platform` | Where it runs |
| `inside` | `false` when the page is open in a normal browser tab. There before `ready()` |

`avatar` is `null` when there is none, or an address that works inside the
activity.

### Events

`app.on(event, listener)` returns a function that stops it.

| Event | You get |
|---|---|
| `participants` | the new list |
| `layout` | the new layout. In `small`, hide your buttons |
| `language` | the new language; `direction` has changed too |
| `permissions` | what the person allows now |
| `speaking` | `{ id, speaking }`, with `voice.read` only |
| `close` | `{ code, message }`. Zrzur ends the page: save now |
| `event` | `{ evt, data }`, every event as it came |

### Asking Zrzur

| Method | What it does |
|---|---|
| `askPermissions("voice.read")` | Zrzur asks the person. Resolves with what they allow now; a no is no error |
| `signIn("identify")` | Zrzur's own sign-in box. Resolves with a code for your server; 4000 when they said no ([below](#signing-in)) |
| `openLink(url)` | Opens a page outside, after a question. `false` when they said no |
| `invite()` | Zrzur's own box to invite others. You don't hear who was invited |
| `newLaunchToken()` | A new token for your server |
| `close()` | Leaves the activity, for this person |
| `command(cmd, args, evt)` | Any command by name |

One question at a time: while a box is open, another one is refused with 4000.

### Signing in

Most activities need no sign-in: the launch token already says who somebody is,
the same person every time. Ask for their account only if you need the real one,
for example to join it with your website, and only when somebody presses a button.

```js
// in the page
button.onclick = async () => {
  try {
    const { code, codeVerifier } = await app.signIn("identify");
    live.send(JSON.stringify({ signIn: { code, codeVerifier } }));
  } catch (error) {
    if (error.code !== 4000) throw error; // 4000: they said no, the game goes on
  }
};
```

```js
// on your server: a connection whose launch token was checked
const answer = await fetch("https://api.zrzur.com/oauth2/token", {
  method: "POST",
  body: new URLSearchParams({ client_id: BOT_ID, grant_type: "authorization_code", code, code_verifier: codeVerifier }),
});
const { access_token } = await answer.json();
const me = await fetch("https://api.zrzur.com/oauth2/@me", { headers: { authorization: `Bearer ${access_token}` } });
```

| Scope | What it gives | What the person reads |
|---|---|---|
| `identify` | Account number, username, name, picture | "Your name, username and picture, and the number of your account" |
| `servers.read` | Their servers (`/oauth2/@me/servers`) | "The list of your servers, and which of them you own or manage" |

- Zrzur asks once. Whoever said yes before gets a code at once, without a box.
- A code is good for a minute and works once. If your application has a client
  secret, send `client_secret` too. There is **no refresh token**.
- The access token lasts at most 12 hours, and ends when the person leaves the
  session or takes your activity's rights back (Settings, Connected apps). After
  that `/oauth2/@me` answers 401: ask for a new code.
- Pictures from Zrzur's file server are blocked in the page. Let your server
  fetch them.

### Permissions

Without any, you know a name, a picture, a number and the language.

| Permission | What it gives |
|---|---|
| `voice.read` | Who is speaking, and only of people who allowed it themselves |
| `place.read` | The names of the room and the server |
| `presence.write` | What the person plays, on their profile |

You can ask only for what you registered, with your reason. Ask when it is
needed, on a button. Your page has to work without: people say no, and they can
take it back while your page is open.

### Errors

`ready()` and all methods throw an `ActivityError` with a `code`.

| `code` | Meaning |
|---|---|
| `"NotInside"` | The page is not open in Zrzur. Show a line that says so |
| `"Timeout"` | Zrzur did not answer |
| `"Closed"` | The activity is over, or the bot's id is wrong |
| `"TooLarge"` | The command is over 64 KB |
| `4000` | Something in the command is wrong, another box is open, or too soon |
| `4002` | Zrzur doesn't have this command |
| `4004` | Zrzur doesn't have this event |
| `4006` | The person has not allowed it |

## Sessions in the bot

Zrzur tells your bot, and only yours, where its activity runs. No intent is
needed.

```js
client.on(Events.RoomAppSessionStart, (session) => tables.set(session.id, new Table()));
client.on(Events.RoomAppSessionUpdate, (before, now) => console.log(now.people.size));
client.on(Events.RoomAppSessionEnd, (session) => tables.delete(session.id));
```

A `RoomAppSession` has `id`, `channelId`, `channel`, `guildId`, `guild`,
`startedAt`, `people` (a `Collection` of `{ id, name }`) and `fetch()`.
`client.fetchRoomAppSession(id)` asks for one by its id and throws `NotFound` once
it is over.

Events can be missed while the bot is not connected. After a restart, ask for the
sessions you still keep.

## Bringing a Discord activity

Zrzur speaks the same messages as Discord's Embedded App SDK, so a page that uses
that library can run with it unchanged. Its handshake, participants, layout,
sign-in, speaking events and links were tried in the test room with version
2.5.0. Check yourself whether the terms of that library allow your use. With
`@zrzur/sdk/activities` you don't need it, nor the sign-in.

`authorize` and `authenticate` of that library work: they bring up Zrzur's box.
`guilds` is our `servers.read`. `rpc.voice.read` and `rpc.activities.write` are no
part of the sign-in: register them as permissions, and the start card asks for them.
Any other scope is refused with 4002.

| Part | What to change |
|---|---|
| App id | Your Zrzur bot's id |
| Token exchange on your server | The address: `https://api.zrzur.com/oauth2/token`. The fields stay |
| Calls to Discord's API | Zrzur's API; the answers look different |
| Pictures from Discord's CDN | They are blocked. Use `avatar` from our library |
| Ids | They are text. `BigInt(id)` fails, and a number column is too small |
| `/.proxy/` in addresses | Works, and is not needed |
| Addresses of other hosts | Enter each as a mapping, such as `/api` |

What does not work, and answers with error 4002:

- purchases, subscriptions and rewarded ads,
- friends and relationships,
- quests, and sharing pictures or moments.

Hide those parts. A game that lives from Discord's shop does not fit yet. Names of
the server and the room, and setting the profile's activity, need a permission
(4006 without).

Discord's library asks for each event only once, even when the first try was
refused. Sign in first, and subscribe to speaking after that.

## Rules and limits

| What | Limit |
|---|---|
| People in one session | what you registered, at most 99 |
| Mappings | 10, one of them `/` |
| Targets | `https`, port 443, a host name. No IP address |
| Messages from the page to Zrzur | 64 KB each, about 50 a second. The library waits by itself |
| Launch token | 2 minutes, once |

What the page can't do, by design:

- load or send anything outside its own address: no other scripts, fonts, pictures
  or trackers. Put them on your server or behind a mapping,
- follow a redirect of your server to another place,
- use the camera, the microphone, the clipboard, the location or WebRTC,
- use a service worker,
- open a window. Use `openLink`.

## Safety

**Before the launch token is checked, your server must not trust anything**: not
the address that was asked for, not a header, not the size or number of messages,
not a name or an id. Until then it is a stranger. So:

- Let no request end the program. In Node.js, `new URL("//", base)` throws, and an
  error on a socket without a listener stops the process.
- Give a new connection a few seconds to send its token, then close it.
- Keep nothing for it, do no work for it, and tell it nothing about others.
- Limit size, number and speed of messages from the first byte. A message in many
  small or empty pieces counts too, and so do pings. A well-known WebSocket library
  does much of this; set its limits.
- Put a limit on open connections, also at your proxy.

**An activity signs people in only with Zrzur**: by the launch token, or by
`signIn()` and Zrzur's box. No password or e-mail form of your own, no sign-in page
of another service, not in the page and not behind a link. Nobody inside Zrzur
should ever have to ask themselves whether a password field is real. Reviewers send
such activities back, and a published one is stopped.

And after it:

- Who somebody is comes from `verifyLaunchToken`, not from an id in a message. The
  rules of the game belong on your server.
- A signed-in player can still cheat. Check the values of everything a page sends.
- Names are typed by strangers. Write them as text, not as HTML.
- A person's `id` is made for your activity: the same every time, another one in
  every other activity. It is not their Zrzur id. Keep it, and delete it with
  the person's data when they ask.
- Don't write launch tokens, codes or access tokens to a log.
- The bot token stays on your server. The page never needs it.
- The library listens only to the window around the page, at the page's own
  address. If you write your own, check `event.source` and `event.origin`.

## Example

**Sketch Table** is a whole activity without a framework: a bot, a drawing board
for everybody in the room, its server, seven languages, and the test room. Two
commands start it on your computer.

## Zrzur specifics

- The launch token is Zrzur's own. An activity needs OAuth2 only if you want to know the account.
- `launchActivity()` always shows Zrzur's card first. A bot can't put somebody into a page.
- `voice.read` shows only people who allowed it themselves.
- A bot does not get `RoomActivityUpdate` about its own activity: that packet has user ids, and activities don't get those.
- Activities run in voice rooms of servers. Text channels and direct messages are planned.
