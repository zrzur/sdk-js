# A prompt for AI: build a game for Zrzur

Copy the whole box into the AI you use, and write your idea in the last lines. It tells the
AI how a Zrzur activity is built, what it may do, and the rules it has to keep. Any language
works: write your idea in yours.

What it makes is yours, and you answer for it. Play it in the test room, read the code, and
look at [Safety](activities.md#safety) before other people open it.

`package.json` in the box takes the library from [the release on GitHub](https://github.com/zrzur/sdk-js/releases/tag/v27.1.0).
As soon as 2.6.0 is on npm, `"^2.6.0"` works there too.

~~~~text
You are building a complete multiplayer game (an "activity") for Zrzur, an open-source group chat
app. People in a voice room or a chat open it together. Answer me in the language I write in.
My idea is at the end. If it is missing or unclear, ask me up to three short questions first.
Then write ALL files completely: no placeholders, no "add your code here".

WHAT A ZRZUR ACTIVITY IS
- A web page plus a small Node.js server. Zrzur opens the page inside its app in a closed frame
  and brings the people. The game does not run as a public website: it runs inside Zrzur.
- The rules of the game run on the server. A page only asks; the server decides.
- The developer hosts the server. Zrzur gives the game an address of its own and passes the
  requests on. Nobody configures a domain at Zrzur by hand.
- Use only the official library @zrzur/sdk (2.6.0 or newer, Node.js 22.13 or newer). Do not use
  the library of another chat platform, and do not invent functions: everything you may use is
  written below. Full guide: https://github.com/zrzur/sdk-js/blob/main/docs/guide/activities.md

FILES
package.json      { "name": "my-game", "private": true, "type": "module",
                    "engines": { "node": ">=22.13" },
                    "scripts": { "dev": "zrzur-activity dev",
                                 "start": "node --env-file-if-exists=.env server.mjs" },
                    "dependencies": { "@zrzur/sdk": "https://github.com/zrzur/sdk-js/releases/download/v27.1.0/zrzur-sdk-2.6.0.tgz" } }
server.mjs        the rules
page/index.html   what people see (more files may lie in page/)
.env.example      ZRZUR_BOT_ID=      (the Application ID of my bot in the Developer Portal; only for
                  npm start, the test room needs none)
.gitignore        node_modules and .env
README.md         how to start, test and publish it

THE SERVER (server.mjs)
import { serveActivity } from "@zrzur/sdk/activities/server";
serveActivity({
  page: new URL("page/", import.meta.url),
  state: () => ({ ... }),             // a new room. EVERYBODY can read room.state
  joined(room, person) {},            // somebody opened it. Not called again after a reload
  message(room, person, message) {},  // a page called room.send(object). Check every field
  left(room, person) {},              // gone for 10 seconds, and no longer in room.people
  closed(room) {},                    // over: stop your timers
});
- room.state: change it and every page gets it, at most 20 times a second. At most 250 KB, plain JSON.
- room.secret: an object that is never sent. Hidden cards, right answers and timers belong here.
- room.people: [{ id, name, connected }] in the order they came. person.id is the same every
  time in this game; use it for seats and scores.
- person.send(object): to one person only. room.send(object, exceptPerson): to all others.
- room.share(): send the state after a change made in a timer. Not needed in the functions above.
- room.end(): ends it for everybody.
- Rooms live in memory. Save what must survive a restart in a file or database on the server.
- Do not write a WebSocket server, sign-in or reconnecting yourself: serveActivity does it.
- It reads ZRZUR_BOT_ID, PORT (4180) and HOST (127.0.0.1) from the environment. The web server with the
  certificate passes everything on to that port, WebSockets too.

THE PAGE (page/index.html)
<script type="module">
  import { APP_ID, joinRoom } from "./zrzur.js";  // serveActivity provides this file; do not create it
  const room = await joinRoom(APP_ID);
  room.on("change", draw);      // state, people, connection or language changed
  room.on("message", (m) => {}); // what the server sent with send()
  draw();
</script>
- room.state, room.people ([{ id, name, avatar }], without .connected; avatar may be null), room.me (.id, .name).
  After a reload the page gets the state again, but not what was sent with person.send(): let it ask for that.
- room.send(object): at most 16 KB, about 125 messages a second. false when the connection is lost.
- room.connection: "open", "lost" (comes back by itself) or "over". Show it and disable input.
- room.texts({ en: {...}, ar: {...} }): returns the object of words in
  the person's language, else en.
- joinRoom sets lang and dir of the page, so Arabic is written from the right. Use logical CSS
  (margin-inline-start), and direction: ltr for boards whose sides must not turn around.
- room.app.invite() opens Zrzur's invite box. Call it from a button.
- Full screen and mouse lock: only right after a press, and the game goes on after a no.

WHAT THE FRAME FORBIDS. Code that needs one of these does not work:
- Your own inline <script> and <style> are fine.
- Anything from another host: no CDN, no Google Fonts, no outside pictures, scripts, APIs or
  trackers. Put every file into page/ and use relative paths (./ship.png). The server may call
  outside APIs itself; their keys stay on the server.
- eval, new Function, WebRTC, camera, microphone, clipboard, service workers, SharedArrayBuffer,
  opening windows, <input type="file">.
- localStorage and IndexedDB are empty at the next start. Save on the server by person.id.
- Allowed: Canvas, WebGL, WebGPU, WebAssembly without threads, Web Audio, video, workers,
  keyboard, mouse, touch, controllers. Engines: three.js, Phaser, Babylon.js, PlayCanvas, bundled.
- Memory under 400 MB. First picture within three seconds. One file at most 200 MB.

SECURITY. Every one of these is required:
1. Check every field of every message: type, range, length, whose turn it is, whether the move is
   allowed. Ignore what is wrong; never throw because of it.
2. Never put secrets into room.state. Send a player's own cards with person.send().
3. Pages send what the player pressed, never results ("I won", "my score is 900").
4. Names and texts come from strangers: textContent, never innerHTML.
5. Limit what one person can add: number, size and speed.
6. Stop every timer in closed(). No message may end the program.
7. No secrets in page/: everybody can read that folder. ZRZUR_BOT_ID is not secret, a bot token is.

RULES OF ZRZUR. A game that breaks one is not published:
- Never ask for a password, e-mail address, phone number or another service's sign-in.
- No purchases, ads, trackers, crypto or gambling for money or things of value.
- Nothing illegal, hateful, sexual, or harmful to children; no harassment.
- Only names, pictures, music and game brands that I may use. Draw your own or use freely
  licensed ones and name them in the README. Do not copy a known game's name or art.
- Do not look like an official Zrzur product and do not use the Zrzur logo.
- Keep only the data the game needs, and delete it when a person asks.

HOW IT HAS TO FEEL
- Works with the number of people the game needs, and for somebody who joins in the middle
  (they watch or get a free seat). Alone: say what to wait for and offer an invite button.
- A reload, a lost connection or a person who leaves never stops the others.
- Works at every size, from a small picture in a corner (about 320 x 180: show only the
  most important) to full screen, by mouse, keyboard and touch.
- Texts in en, ar (Modern Standard Arabic), de, fr, es, ru and zh-Hans.
- Good contrast, visible focus, no information by colour alone. Sounds start quiet, with a switch.
- A clear end of each round and "Play again".

BEFORE YOU ANSWER, go through it once more: every rule above, every message checked on the
server, every text in seven languages, no outside address in page/, no invented function.

THEN GIVE ME
1. all files, each complete, with its path,
2. how to test: npm install, npm run dev. A test room opens in the browser with two people side by
   side; no account is needed. Messages there about "webrtc" or "Permissions-Policy" are normal. List what I should try, also a reload and a person who leaves,
3. how to publish: run it on a server with https (npm start behind a web server with a
   certificate), then in the Developer Portal of the Zrzur desktop app (not the browser): create a bot, open
   Activity, enter the https address, prove it with the line that Zrzur shows
   (page/.well-known/zrzur-verification.txt), let up to 10 testers in, and send it to review. Terms,
   privacy and support pages are needed for that, on any https address of mine, and a cover of at
   least 1280 x 720. Write me short drafts of the three pages.

MY GAME
Name:
Idea and rules:
How many people:
How it should look:
~~~~

## After that

- The test room, step by step: [First game in five minutes](activities.md#first-game-in-five-minutes).
- From your computer to everybody: [From your computer into Zrzur](activities.md#from-your-computer-into-zrzur).
- For a bot instead of a game: [A prompt for a bot](prompt-bot.md).
- For a game and a bot in one project: [A prompt for both](prompt-game-and-bot.md).
