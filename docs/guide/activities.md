# Activities

An activity is a web page that people open together in a voice room or a chat: a game,
a drawing board, a quiz. You write the page and its rules, your own server runs
them, and Zrzur brings the people: their names, their language, and who is
together.

**With an AI:** copy [this prompt](prompt-activity.md), add your idea, and it builds the game by our rules.

## First game in five minutes

You need [Node.js](https://nodejs.org) 22.13 or newer and Chrome or Edge. No bot,
no account, no server.

```sh
npm create zrzur-activity my-game
cd my-game
npm install
npm run dev
```

While `create-zrzur-activity` is not on npm, the first line is, in a clone of this
repository, `node create-zrzur-activity/index.mjs ../my-game`. To use the SDK of the
clone too, build it (`pnpm install`, `pnpm build`) and add `--sdk .`.

Your browser opens the **test room**: Lina and Omar beside each other, each with your
page. Play a round of four in a row: click in the left box, then in the right one.

The game is two files, 99 lines:

| File | What is in it |
|---|---|
| `server.mjs` | The rules. They run on your server |
| `page/index.html` | What people see: words in seven languages, look, clicks |

**Change something.** In `page/index.html`, look for `#ff7a59`, write `#ffd23f`, and
save. Both boxes show it at once, and the game goes on. After a change in
`server.mjs`, the server starts again and the game from the beginning. A mistake is
shown above the boxes, and the terminal says in which line.

### How it works

The server keeps a **state**, and every page draws it:

```js
// server.mjs
import { serveActivity } from "@zrzur/sdk/activities/server";

serveActivity({
  page: new URL("page/", import.meta.url),
  state: () => ({ count: 0 }),
  message(room, person, { add }) {
    if (add === true) room.state.count += 1; // every page gets it
  },
});
```

```html
<!-- page/index.html -->
<!doctype html>
<meta charset="utf-8" />
<button id="add"></button>
<script type="module">
  import { APP_ID, joinRoom } from "./zrzur.js";

  const room = await joinRoom(APP_ID);
  const button = document.getElementById("add");
  button.onclick = () => room.send({ add: true });
  const draw = () => (button.textContent = room.state.count);
  room.on("change", draw);
  draw();
</script>
```

`zrzur.js` is not in your folder: `serveActivity` adds it, with your bot's id.

What you don't have to write: the connection, checking who somebody is, bringing them
back after a lost connection, giving latecomers the state, limits for messages, and
keeping strangers on the internet out. **What stays yours: check what is in a message.**
A page can send anything, so the rules of the game belong in `server.mjs`.

### In `server.mjs`

| You give | When it is called |
|---|---|
| `state()` | A new room. What it returns, everybody can see |
| `joined(room, person)` | Somebody opened the activity |
| `message(room, person, message)` | A page sent an object with `room.send()` |
| `left(room, person)` | Somebody is gone for 10 seconds (`graceSeconds`). A reload or a short loss is not leaving |
| `closed(room)` | The session is over, or the room was empty for 5 minutes (`keepSeconds`). Stop your timers |

| You have | What it is |
|---|---|
| `room.state` | Change it, and every page gets it, at most 20 times a second. Up to 250 KB |
| `room.secret` | An object that is never sent: hidden cards, the right answer, timers |
| `room.people` | Who is here: `{ id, name, connected }`, in the order they came |
| `room.send(message, except)` | To everybody, or everybody but one |
| `person.send(message)` | To one person, such as their cards |
| `room.share()` | Sends the state after a change in a timer. Not needed in the functions above |
| `room.end()` | Ends it for everybody |

`serveActivity` reads `ZRZUR_BOT_ID`, `PORT` (4180), `HOST` (127.0.0.1) and
`ZRZUR_API_URL` from the environment, or takes `appId`, `port`, `hostname` and
`apiUrl`. It resolves with `{ address, rooms, end(sessionId), stop() }`. Rooms live in
memory: after a restart the pages come back by themselves, and the state is new.

Everybody can read everything in the folder of the page. Files that start with a dot
are left out, except `.well-known`.

### In the page

| You have | What it is |
|---|---|
| `room.state`, `room.people`, `room.me` | As on the server. People have an `avatar` too |
| `room.on("change", draw)` | Anything to draw changed: state, people, connection, language |
| `room.on("message", listener)` | What the server sent with `send()` |
| `room.send(object)` | To `message()` on your server, up to 16 KB. `false` when the connection is lost |
| `room.connection` | `open`, `lost` (it comes back by itself) or `over` |
| `room.texts({ en: …, ar: … })` | The words in the person's language, or `en` |
| `room.app` | Zrzur's side: [invite, sign in, permissions, who speaks](#the-pages-library) |

`joinRoom` also sets `lang` and `dir` of the page, so Arabic is written from the right.
About 125 messages a second go out; for a pen or a mouse, collect a few points in one.

### Large games: load once

Give files that are large and rarely change a name with a hash, as build tools do:
`game.3f9a1c7b.wasm`, `level-0b5de4710c22.glb`. The Zrzur app for the desktop then keeps
them on the person's computer, and the next start takes them from there instead of your
server. It is quicker for them and less traffic for you. A new version gets a new name,
and that is how everybody gets it at once.

`serveActivity` says for each file how long it may be kept:

| File | Kept |
|---|---|
| With a hash in its name | For good (`public, max-age=31536000, immutable`); the desktop app keeps it for up to 30 days |
| Pictures, sounds, videos, fonts and `.glb` without one | Five minutes, then asked for again |
| Pages, and programs, WebAssembly and data without a hash | Asked for at every start, sent only when changed |

A hash is at least eight of `0-9a-f`, digits and letters mixed, right before the ending
and after a `.`, `-` or `_`. Vite writes other letters by itself; set
`build.rollupOptions.output.hashCharacters` to `"hex"`. In webpack, `[contenthash]` is right
already. Pages (`.html`) are never kept, whatever they are called, because they name the
other files.

With a server of your own, send the same `Cache-Control`, without a `Set-Cookie`. The
desktop app keeps files of up to 75 MB, and 1 GB of one activity. Files sent with gzip or
Brotli are kept too, if they are no larger than that when unpacked. Of files that load at the
same time, up to 90 MB together are kept, and a compressed one only if no other is on its
way: of several compressed files side by side, each start keeps one more. So split large files
into parts of about 10 MB, and send them uncompressed if compression saves little.

Never mark something as `public` that is meant for one person. Files that a worker loads by
itself, and parts of a file (`Range`), come from your server every time: load large files in
the page and hand them to the worker. Everything is deleted when a new version of the activity
is approved, or its address changes.

**How much one person may load.** Unless the host sets another number, one person may load
1 GB of one activity in an hour, and one file may have 200 MB. What the desktop app takes
from its own disk does not count; opening the game again does not start the count anew.
When the limit is reached, a file that is on its way breaks off, and every request after it
gets the status `429` until the hour is over. `fetch` does not throw for a `429`: look at
`response.ok`, and tell the player instead of asking again and again. So:

- Keep the first start well below the limit. People on a phone, or with an app that
  keeps nothing, load everything at every start.
- Load a level when it is needed, not all of them at the beginning.
- Give large files a name with a hash, so that they are loaded once.
- Work in the test room while you change large files. It has no such limit; in Zrzur, loading
  a game of 200 MB five times in an hour reaches it.

The other limits are in [A professional game](activities-professional.md#files).

### The test room

The controls above a box play the app: another language, a small picture, somebody who
speaks, a reload, leaving. "Another person" brings up to four.
`npm run dev -- --people de,ar,zh-Hans` starts with others.

It closes to a page what Zrzur closes, and answers as Zrzur does, down to the three
seconds between two questions. Still, it is not Zrzur: it has no limits for the amount of
data, and Chrome lets a page use WebRTC, which the app does not.

### Full screen, mouse and controller

The usual words of the web work: `element.requestFullscreen()`,
`element.requestPointerLock()`, `navigator.getGamepads()`. Ask for full screen in the
press of a button: Zrzur grants it only within 1.5 seconds after a press, and shows the
person how to leave. A no is a normal error of the promise.

## From your computer into Zrzur

### 1. A server with `https`

Your game runs at your place, on any computer that is always on and can be reached
from the internet. Zrzur stands between: it forwards people to you, and you never see
their IP addresses.

1. Copy your folder there, without `node_modules`, and run `npm install`.
2. Copy `.env.example` to `.env` and put in your bot's id (step 2 says where it is).
3. `npm start`, and keep it running, with systemd or pm2 for example.
4. Put a web server with a certificate in front of it. With [Caddy](https://caddyserver.com)
   that is the whole file:

```
game.example.com {
	reverse_proxy 127.0.0.1:4180
}
```

Open `https://game.example.com` in a browser. "Open this in a voice room on Zrzur",
in your language, means that it works.

### 2. The Developer Portal

In the Zrzur **desktop app** (27.1 or newer), open the Developer Portal: the **Activity** tab is not in
the browser yet. Make a bot if you have none
([Getting started](getting-started.md)). It gives your game its name, its picture and
its id. It needs no code and does not have to run.

On the bot's **Activity** tab, press **Set up an activity**. It asks for:

| Step | What to enter |
|---|---|
| What is your activity? | Who makes it, one line about it, and your pages with terms, privacy and support |
| Where is your page? | `https://game.example.com` |
| Where does it run? | On the computer, people at most |
| What does it ask for? | Nothing, for the starter |
| What kind is it? | Such as board or drawing, so that people find it |
| What does it look like? | A cover of at least 1280 × 720, and short videos if you like: they play without sound |
| Who tries it first? | Testers. They have to be your friends on Zrzur |

**Prove** that the address is yours: Zrzur shows a line. Put it into the file
`page/.well-known/zrzur-verification.txt` and start your server again, or into a DNS
record. Then press **Check now**. Leave it there: Zrzur looks every day. When it is gone you
get a message, and after 7 days without it the activity pauses until the address is proved again.

#### The id of your game

Zrzur makes it when you create the bot: 26 letters and digits, such as
`01J8ZK3V7Q9M2X4C6B8N0P1R5T`. It stands under the bot's name as **Application ID**,
with a button to copy it. It never changes, also when the name, the picture or your
domain does. Your domain is only where the page lives; the id is what the game is.

| Id | What it names | Secret? |
|---|---|---|
| Application ID | The game, everywhere: `/activities/<id>`, `/applications/<id>/…`, `ZRZUR_BOT_ID` for `serveActivity` | No |
| Session (`sessionId`) | One round of people in one room. New each time | No, but prove it with the launch token |
| A person's `id` | One player in your game only, another one in every other game | No |
| Bot token | Proves to Zrzur that your server is yours | **Yes** |

People never load your page from your own address. Zrzur gives every game an address
of its own, made from its id, and passes the requests on. So one game cannot read what
another one stored, and your server never sees a player's internet address.

### 3. Try it with friends

Press **Let testers in**. Now you and up to 10 testers can open it, nobody else.

Activities are off on a server until somebody with Manage Server allows them. Then join
a voice room and press **the button beside the emoji button**, or the activity button
in the voice panel. The **shelf** opens, with your game among those for developers.
People start every activity from this shelf; they type no command.

**Address while testing** is used instead of your page, for you and your testers only.
So a new version can be tried while everybody still has the old one. On zrzur.com it
has to be an `https` address too, such as a second name on your server.

#### In the real app, from your own computer

`localhost` alone works **only in the test room**. The real Zrzur fetches your page from
its servers, and `localhost` there is not your computer. To see your code in the app
without uploading it each time, use a **tunnel**: a program on your computer that gives a
local port an `https` address on the internet. There are several, some free, or an SSH
server of your own does it (`ssh -R`).

1. Put your bot's id into `.env`, and start your game without the test room: `npm start`.
2. Start the tunnel to port 4180. It shows an address, such as `https://name.tunnel.example`.
3. Open that address in a browser. It must show your page at once: a page of the tunnel in
   between ("you are about to visit …") would come to Zrzur instead of your game.
4. Enter it as **Address while testing** and prove it as in step 2: the file in `page/.well-known/`
   goes through the tunnel too. Then open the game from the shelf.

Take a tunnel whose address stays the same, or you enter a new one each time. WebSockets have
to go through it. **While it runs, everybody on the internet can reach that port**: open only
the game's, keep checking launch tokens, and close it afterwards. Never send a tunnel's address
to review.

### 4. Review and shelf

Press **Send to review**. A person of the Zrzur team opens your game and looks at the
[rules](#safety). You get a message when it is published, or a note about what is
missing. After that it is in the shelf for everybody, on servers that allow it.

You can change your game on your server at any time. A change of the address, the
permissions, the age, the name, the description or the cover needs a new review.

## Everything by hand

You can write each part yourself, for example in another language or in a server you
already have. `serveActivity` and `joinRoom` do nothing that you can't do with these:

| Part | Where it runs | From the SDK |
|---|---|---|
| Your page | in Zrzur, in a frame of its own | `RoomApp` from `@zrzur/sdk/activities` |
| Your server | at your place | `verifyLaunchToken` from `@zrzur/sdk/bot` |
| Your bot, if you want one | at your place | `interaction.launchActivity()` and three events |

Everything your page loads goes through Zrzur's gateway to your server. The page
has an address of its own there, and can reach nothing else.

### The page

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

### The server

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

### A test version beside the published one

You can try a new version while the published one goes on. Set `test_target` to its
address, prove the host, and start the test in the app. Only you and your testers see it.

`test` is then `true` in what `verifyLaunchToken` returns and in the bot's
`RoomAppSession`, else `false`.

**Keep the state of a game by `sessionId`, never by `roomId` alone.** A test and a public
session in the same place have the same `roomId`, and always another `sessionId`. By the room
alone your testers would land in the game of everybody.

In the browser both versions have the same origin, so they share `localStorage` and
IndexedDB. Put a version into your keys when their format changes, or a test breaks what
the published version kept.

### What the check does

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

### A bot that opens it too (optional)

People start activities from the shelf. If your bot already talks to them, it can bring
the start card as well, from a button under its message or from a command:

```js
client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isButton() && interaction.customId === "play") await interaction.launchActivity();
});
```

`launchActivity()` is a first answer like `reply` or `showModal`: within three
seconds, once. It works for commands, buttons, menus and forms, not for
autocomplete. It opens the activity only for the person who pressed, and only
after Zrzur's own card. They have to be in a voice room.

### Register it without the Developer Portal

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

### The test room for a server of your own

The [test room](#the-test-room) comes with the SDK and works with any server:

```sh
node node_modules/@zrzur/sdk/test-room/index.mjs <your bot's id> http://127.0.0.1:<port of your server>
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
| `channelId`, `serverId`, `platform` | Where it runs. In a private chat or group `serverId` is `null` ([below](#voice-rooms-and-chats)) |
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
| `share("Come and play", { customId: "level-3" })` | The same, with your words, which the person can change. `false` when they didn't send it. Whoever comes by it has `app.customId` and `app.referrerId`. Anybody can make up a `customId`, so check it; `referrerId` is missing when the link is older than 7 days, so go on without. With `linkId`: [a picture of its own](#links-with-a-picture-of-their-own) |
| `choosePicture()` | The person chooses a picture from their computer. A `data:` address with it, or `null` |
| `sharePicture("/shots/7.png")` | Offers to send a picture of the game to a chat. `false` when they didn't |
| `openProfile(id)` | Shows the Zrzur profile of somebody in the activity |
| `place()` | Names of the server and the room, the person's nickname. Needs `place.read`. `server` is `null` in a private chat or group |
| `friends()` | Friends who play it too, `here` or not, and only those who allowed `friends.read` as well. An empty list is a normal answer. Ask once at the start. Needs `friends.read` |
| `followFriends(listener)` | The same list, now and after every change |
| `followVoice(listener)` | Who is muted or deafened, now and later. Needs `voice.read` |
| `setPlaying({ details, state, party })` | What the person's profile shows; `null` ends it. Needs `presence.write` |
| `newLaunchToken()` | A new token for your server |
| `close()` | Leaves the activity, for this person |
| `command(cmd, args, evt)` | Any command by name |

One question at a time: while a box is open, for three seconds after it, and while your page is
not in use, another one is refused with 4000. So ask from a press.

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
| `friends.read` | Which friends play it too, and only those who allowed this themselves |

You can ask only for what you registered, with your reason. Ask when it is
needed, on a button. Your page has to work without: people say no, and they can
take it back while your page is open.

### Voice rooms and chats

`places` in the registration says where people may start it:

| `places` | Where | What is different |
|---|---|---|
| `voice` | A voice room, during the call | |
| `chat` | A text channel | Nobody is heard: `followVoice()` tells nothing |
| `private` | A private chat or a group | The same, and there is no server |

In a private chat your activity does not learn which chat it is in. `serverId` is `null`,
the room has no name, and `channelId`, `roomId` in the launch token and `channelId` of the
bot's session are a number made for your activity and this chat: the same every time, and no
use anywhere else. Your bot cannot open an activity there; people do it from the shelf.

Nobody gets a message because somebody plays. The chat shows who is in it, with "Join".
Try it with `npx zrzur-activity dev --place private`, or `--place chat`.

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
`startedAt`, `test`, `people` (a `Collection` of `{ id, name }`) and `fetch()`. `guildId` is
`null` in a private chat or group.
`client.fetchRoomAppSession(id)` asks for one by its id and throws `NotFound` once
it is over.

With `serveActivity`, a running bot can end a room at once instead of after five empty
minutes: `client.on(Events.RoomAppSessionEnd, ({ id }) => activity.end(id))`.

Events can be missed while the bot is not connected. After a restart, ask for the
sessions you still keep.

### Links with a picture of their own

A shared link usually shows the activity's own name and cover. Your server can make one
that says more, such as "Your turn, Lina" with a picture of the board:

```js
const link = await client.createActivityLink({
  title: "Your turn, Lina",
  description: "Round 7, two points behind.",
  picture: { name: "board.png", data: await drawBoard(game) }, // at least 640 × 360
  customId: `game-${game.id}`,
});
socket.send(JSON.stringify({ linkId: link.id }));
```

In the page, `app.share("Your turn!", { linkId })` offers to send it; whoever opens it has
the `customId` in `app.customId`. A bot can also send it itself: put
`https://app.zrzur.com` before `link.path`, alone in its message. The card stands in the
chat with title, line and picture, and with the activity's name under a title of your own.

A link made with the bot's token is good for 30 days; afterwards the card is the usual
one and the link still opens the activity. A bot has at most 5000 at a time and makes at
most 20 in ten seconds. For promotions, the owner makes up to 50 that stay,
in the Developer Portal under **Activity**, **Links with a picture of their own**. The app leaves addresses
in the words out, and what [Rules and limits](#rules-and-limits) says holds for pictures too.

## Moving an activity from another platform

A page that was made for a frame in another chat app needs one changed import, our adapter
`@zrzur/sdk/activities/embedded`. The test room (`zrzur-activity dev`) shows what works. What
you change, and every command, event and scope: [Moving an activity](moving-an-activity.md).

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
not a name or an id. Until then it is a stranger. `serveActivity` does all of this for
you. In a server of your own:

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

The starter above is a whole game. **Sketch Table** is a drawing board with every part
written by hand: a bot, its own WebSocket server, signing in, seven languages.

## Zrzur specifics

- The launch token is Zrzur's own. An activity needs OAuth2 only if you want to know the account.
- `launchActivity()` always shows Zrzur's card first. A bot can't put somebody into a page.
- `voice.read` shows only people who allowed it themselves.
- A bot does not get `RoomActivityUpdate` about its own activity: that packet has user ids, and activities don't get those.
- Activities run in voice rooms, text channels, private chats and groups, where the host has switched them on. In a private chat the page learns no server and no id of the chat.
