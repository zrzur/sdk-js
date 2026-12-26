# A professional game

Zrzur runs your game; you make it, with your tools, your look and your server. This page is
for games that are larger than one file: engines, files, input, network, saving, and the way
to the shelf. If you are new, start with [the first game](activities.md).

**Marks**: *tried* means it ran in the test room or the app. *By the rules* means that what
it needs is allowed, and nobody ran it yet. Tell us when you did.

## What the page can use

| | |
|---|---|
| WebGL 1 and 2, WebGPU where the computer has it, WebAssembly, workers, Web Audio, video | Allowed |
| Full screen, mouse lock, keyboard, controllers | Allowed, [with a press](#full-screen-mouse-keyboard-controller) |
| `fetch` and WebSocket to your own address | Allowed |
| `eval`, `new Function` | **Closed**: the content rules allow WebAssembly, not text as code |
| `SharedArrayBuffer`, so threads in WebAssembly | **Closed**: export without threads |
| WebRTC, camera, microphone, clipboard, service workers | **Closed** |
| `<input type="file">` | Opens nothing. Use `app.choosePicture()` for a picture |
| `localStorage`, IndexedDB | Work, and are **empty at the next start**. [Save on your server](#saving) |
| Memory | 600 MB for everything, 400 MB on a computer with 8 GB or less. More closes the game |

## Engines

You export for the web, put the folder on your server, and add our library to its page. No
engine needs a plug-in from us.

| Engine | Export | Watch out for | |
|---|---|---|---|
| three.js | Your bundler's output | Decoders (Draco, KTX2) come from your own address, not from a CDN | By the rules |
| Babylon.js | Your bundler's output | The same for Draco, Havok and the glTF validator: set their addresses | By the rules |
| Phaser | Your bundler's output | Nothing special. Phaser 3 and later | By the rules |
| PlayCanvas | "Download .zip" or the engine from npm | Download it: the hosted build is another host. Decoders as above | By the rules |
| Unity | Web, compression *Brotli* or *Gzip*, *Decompression Fallback* off, threads off | No `Application.ExternalEval`. Set a maximum memory below 400 MB | By the rules |
| Godot 4.3 and later | Web, *Thread Support* off | No `JavaScriptBridge.eval`; use `create_callback` and `get_interface` | By the rules |

### three.js, Babylon.js, Phaser, PlayCanvas

They are JavaScript, so Zrzur is one import away:

```js
import * as THREE from "three";
import { RoomApp } from "@zrzur/sdk/activities";

const app = new RoomApp("01J…"); // your bot's id, before anything heavy
const renderer = new THREE.WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);
const fit = () => renderer.setSize(innerWidth, innerHeight);
addEventListener("resize", fit); // the room gives the page more or less place
fit();

await app.ready();
connect(app.launchToken); // to your server
```

Pause what nobody sees: `app.on("layout", (layout) => (quality = layout === "focused" ? 1 : 0.5))`.

### Unity

In the exported `index.html` (or your template), before Unity's loader:

```html
<script type="module">
  import { RoomApp } from "./activities.js"; // lib/activities/index.js of @zrzur/sdk
  const app = new RoomApp("01J…");
  await app.ready();
  const unity = await createUnityInstance(document.querySelector("#unity-canvas"), config);
  unity.SendMessage("Zrzur", "Hello", JSON.stringify({ token: app.launchToken, people: app.participants }));
  app.on("participants", (people) => unity.SendMessage("Zrzur", "People", JSON.stringify(people)));
  window.zrzur = app; // for your .jslib
</script>
```

`Zrzur` is a GameObject with a script that has `Hello(string json)` and `People(string json)`.
From C# to the page, use a `.jslib`, never `ExternalEval`:

```js
// Assets/Plugins/zrzur.jslib
mergeInto(LibraryManager.library, {
  ZrzurInvite: () => window.zrzur.invite().catch(() => {}),
});
```

For the network take a WebSocket transport. UDP and WebRTC transports do not work.

### Godot

Put the lines above into a custom HTML shell (*Export → Web → Custom HTML Shell*), keep the
app in `window.zrzur`, and read it from GDScript:

```gdscript
var zrzur = JavaScriptBridge.get_interface("zrzur")

func _ready():
    if zrzur:
        connect_to_server(zrzur.launchToken) # WebSocketPeer
```

## Files

Everything the page loads comes from its own address, `https://<your bot>.…`. Zrzur fetches
it from your server, so people's addresses stay hidden from you and strangers stay out.

- **Paths without a host**: `./assets/ship.glb`. What a library loads from another host needs
  a [mapping](activities.md#2-the-developer-portal), or a copy on your server.
- **One file: up to 200 MB. One person: up to 1 GB in an hour**, files and messages together.
  Opening the game again does not start the count anew. After that every request gets a `429`
  until the hour is over: [what to do about it](activities.md#large-games-load-once).
- **The whole activity: up to 20 GB in an hour**, everybody together. A game that loads 20 MB
  can be opened about 1000 times in an hour, one of 200 MB about 100 times: size counts.
- **Load a little first.** Assume that everybody loads everything at each start. Show something within three seconds and the rest while they play. 20 MB before the first
  picture is much.
- Give large files a name with a hash: Zrzur's desktop app keeps those between starts.
  `serveActivity` does the rest, and
  [Large games: load once](activities.md#large-games-load-once) says how it works.
- Send `Content-Encoding: br` or `gzip` and the right type (`application/wasm`); both go through.
- At most 64 requests run at once for one person, 1500 in a burst: put hundreds of small files
  into a few.

The numbers for files, people and the whole activity are the defaults; who hosts Zrzur can set others.

## The place on the screen

The page gets the whole stage of the room, and all of it is yours. It can be any size, from a
large screen to a small picture in the corner:

- draw to `innerWidth` × `innerHeight` and listen to `resize`,
- `app.layout` is `small` in the corner: show the score, not the menu; nobody can press there,
- write from the right in Arabic: `document.documentElement.dir = app.direction`
  (`joinRoom` does it by itself).

## Full screen, mouse, keyboard, controller

[The usual words of the web](activities.md#full-screen-mouse-and-controller), soon after a press:

```js
play.onclick = async () => {
  await document.documentElement.requestFullscreen().catch(() => {});
  await canvas.requestPointerLock().catch(() => {});
  loadLevel(); // after it, not before: the press gets old
};
```

Play on without: a no is a normal answer. When the mouse is free again (`pointerlockchange`),
show your menu.

## Network

```js
const socket = new WebSocket(`wss://${location.host}/play`);
socket.onopen = () => socket.send(JSON.stringify({ token: app.launchToken }));
```

- WebSocket is the way for fast games. Up to 256 KB in one message, 4 sockets for one person.
- **Your server decides.** Pages send what the player pressed, not where the player is.
- Send positions 20 to 30 times a second in a small binary form, and draw between them. A shooter
  also needs prediction and rewinding on the server. The way through Zrzur is one more stop:
  measure with real people, not on your computer.
- **Everything can break.** Bring people back into their place: ask for `newLaunchToken()`, connect
  again, wait longer after each try.

[`serveActivity`](activities.md#how-it-works) does all of this for turn-based and party games (state
at most 20 times a second). A fast game brings [its own server](activities.md#everything-by-hand),
and checks people with `verifyLaunchToken`.

## Who it is

| You need | You use |
|---|---|
| To tell players apart, keep a high score | The launch token. No question for the person |
| Their name and picture | `app.participants`, without a question |
| Their Zrzur account, or the same person in two of your games | `app.signIn()`, from a button |

Never ask for a password, an e-mail address or another service's sign-in: reviewers send that back.

## Saving

Save on **your server**, by the `id` from the launch token: it is the same person every time. What
the browser keeps (`localStorage`, IndexedDB, Unity's `PlayerPrefs`, Godot's `user://`) is gone when
the activity ends. Save when something happens, not at the end: a lost connection says no goodbye.
When a person asks you to delete their data, do it.

## What makes it feel at home

- the seven languages, or as many as you can: `app.language`,
- a quiet start: sound in the room is people talking. Begin low, with a switch,
- `app.setPlaying({ details: "Round 3", party: [2, 4] })`, so that friends see it is open,
- `app.on("speaking", …)` for a light on whoever talks,
- somebody can join in the middle, or watch,
- one person alone sees what to do: wait, invite (`app.invite()`), or play against the computer.

## To the shelf

1. Works in the [test room](activities.md#the-test-room), with two and with as many people as you allow.
2. [Your server and the Developer Portal](activities.md#from-your-computer-into-zrzur), then with friends in your own room.
3. Before you send it for [review](activities.md#4-review-and-shelf), check:

- [ ] first picture within three seconds, on a normal line
- [ ] under 400 MB of memory after half an hour
- [ ] nothing in the console about blocked addresses
- [ ] a reload, a lost connection and a person who leaves don't stop the others
- [ ] small, large, full screen, and Arabic from the right
- [ ] a no to every question leaves the game playable
- [ ] the server checks tokens and messages, and has [limits](activities.md#safety)
- [ ] privacy policy and an address for help

**New versions.** Your files are yours: what you put on your server is played at the next start.
Changes of name, pictures, mappings or permissions are looked at again. Put a version in the names
of your files, and let your server send old pages to reload.

## Open today

- Desktop app for Windows only. Phones and the web come later: keep touch in mind.
- No shop. Nothing can be sold inside an activity.
- No engine above was run by us from start to end; the table says "by the rules" until it was.
