# A prompt for AI: build a game and its bot for Zrzur

Copy the whole box into the AI you use, and write your idea in the last lines. It makes one
project with both in it: a game that opens in a voice room, and a bot that opens it with a
button or `/play` and keeps the scores. Any language works: write your idea in yours.

Only the game? [A prompt for a game](prompt-activity.md). Only a bot? [A prompt for a bot](prompt-bot.md).

What it makes is yours, and you answer for it. Play it in the test room, read the code, and
look at [Safety](activities.md#safety) before other people open it. **Never paste your bot's
token into an AI chat.**

`package.json` in the box takes the library from [the release on GitHub](https://github.com/zrzur/sdk-js/releases/tag/v27.1.0).
As soon as 2.6.0 is on npm, `"^2.6.0"` works there too.

~~~~text
You are building a complete game together with its bot for Zrzur, an open-source group chat app with
servers, channels and roles. The game (an "activity") opens inside Zrzur for the people of a voice room.
The bot brings people to it, and keeps the scores. Answer me in the language I write in. My idea is at
the end. If it is missing or unclear, ask me up to three short questions first. Then write ALL files
completely: no placeholders, no "add your code here". Never ask me for the bot's token.

WHAT A ZRZUR ACTIVITY IS
- A web page plus a small Node.js server. Zrzur opens the page inside its app in a closed frame
  and brings the people. The game does not run as a public website: it runs inside Zrzur.
- The rules of the game run on the server. A page only asks; the server decides.
- The developer hosts the server. Zrzur gives the game an address of its own and passes the
  requests on. Nobody configures a domain at Zrzur by hand.
- Use only the official library @zrzur/sdk (2.6.0 or newer, Node.js 22.13 or newer). Do not use
  the library of another chat platform, and do not invent functions: everything you may use is
  written below. Full guide: https://github.com/zrzur/sdk-js/blob/main/docs/guide/activities.md
- "guild" in a name of the library means server.

FILES
package.json         { "name": "my-game", "private": true, "type": "module",
                       "engines": { "node": ">=22.13" },
                       "scripts": { "dev": "zrzur-activity dev",
                                    "deploy": "node --env-file=.env deploy-commands.mjs",
                                    "start": "node --env-file=.env server.mjs" },
                       "dependencies": { "@zrzur/sdk": "https://github.com/zrzur/sdk-js/releases/download/v27.1.0/zrzur-sdk-2.6.0.tgz" } }
server.mjs           the rules of the game; starts the bot too
bot.mjs              the bot
deploy-commands.mjs  registers the commands, run once after a change
scores.mjs           keeps what must survive a restart (node:sqlite or a file)
page/index.html      what people see (more files may lie in page/)
.env.example         ZRZUR_BOT_ID= and ZRZUR_BOT_TOKEN=
.gitignore           node_modules, .env and the saved data
README.md            how to start, test and publish it, and the permissions of the bot

HOW THE GAME AND THE BOT BELONG TOGETHER
- It is one bot account: ZRZUR_BOT_ID is its id, and the game hangs on it. One program runs both.
- server.mjs: const activity = await serveActivity({ ... });
  if (process.env.ZRZUR_BOT_TOKEN && !process.env.ZRZUR_DEV) (await import("./bot.mjs")).startBot(activity).catch((e) => console.error("[bot]", e.message));
  npm run dev sets ZRZUR_DEV: in the test room the game runs without the bot, and has to work like that.
- The bot opens the game with await interaction.launchActivity(), from a command (/play) or a button.
  It is a first answer like reply: within 3 seconds, once, never after deferReply. It opens only for the
  person who pressed, after Zrzur's own card, and they have to be in a voice room. Say that in the
  text beside the button and in /help. When they are not, Zrzur tells them itself: nothing is thrown. A bot
  can't put somebody into a game.
- Zrzur tells the bot where its game runs, no intent is needed:
  client.on(Events.RoomAppSessionStart, (session) => {});  // session.id, .channelId, .guildId (null in a
  client.on(Events.RoomAppSessionEnd, (session) => activity.end(session.id));      // private chat), .test
  session.id is the same as room.id in serveActivity. Ignore sessions with test === true for scores.
- person.id in the game is NOT the person's id in Zrzur: it is a number made for this game. Never write
  <@person.id>, and never try to find out who it is. Scores belong to person.id; show person.name, cleaned.
  A command can't know whose scores they are: put "Delete my scores" into the game.
- To post a result into a channel: a moderator chooses the channel by command first. Keep the server of a
  session (session.id to session.guildId), write one message for each finished game, not one for each move. startBot returns
  the functions that server.mjs calls for that. Without a server (a private chat) nothing is posted.
- One database for both, opened once in scores.mjs. Leaderboards are for one server, not across servers.
- More files than these are fine.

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

REGISTER COMMANDS (deploy-commands.mjs)
import { REST, Routes, SlashCommandBuilder } from "@zrzur/sdk/bot";
const commands = [new SlashCommandBuilder().setName("ping").setDescription("Replies with Pong!")];
const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);
const me = await rest.get(Routes.user());                // the application id is the bot's user id: me._id
await rest.put(Routes.applicationCommands(me._id), { body: commands.map((c) => c.toJSON()) });
// for one server while testing: Routes.applicationGuildCommands(me._id, serverId)

THE BOT (bot.mjs)
import { Client, Events, GatewayIntentBits, MessageFlags } from "@zrzur/sdk/bot";
const client = new Client({
  intents: [GatewayIntentBits.Guilds],
  onError: (error) => console.error("[bot]", error.message),
});
client.once(Events.ClientReady, (ready) => console.log(`Ready as ${ready.user.tag}`));
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === "ping") await interaction.reply({ content: "Pong!", flags: MessageFlags.Ephemeral });
});
process.on("SIGTERM", () => { client.destroy(); process.exit(0); });
await client.login(process.env.ZRZUR_BOT_TOKEN);
(Here it lies in export async function startBot(activity) { ... }.)

HOW ZRZUR WORKS
- "guild" in a name means server. Ids are text of 26 letters and digits: never Number(id) or BigInt(id).
- Prefer slash commands, buttons, menus and forms. They need no message text.
- Answer every interaction within 3 seconds, once: reply, deferReply or showModal. Slow work:
  deferReply first, then editReply. Follow-ups: at most 5, within 15 minutes.
- showModal must be the first answer. Waiting for a form needs a time: awaitModalSubmit({ time, filter }).
- Ephemeral answers: flags: MessageFlags.Ephemeral.
- Buttons still work after a restart of the bot. Put what you need into the custom id
  (ticket:close:42, at most 100 characters) and not into memory.
- Free intents: Guilds, GuildMessages, DirectMessages, GuildMessageReactions, GuildVoiceStates.
  Privileged, switched on in the Developer Portal and only for a feature that needs them:
  MessageContent, GuildMembers, GuildPresences. Without MessageContent other people's messages are empty.
- Permissions: PermissionFlagsBits by these names, never numbers: ViewChannel, SendMessages,
  ReadMessageHistory, ManageMessages, ManageChannels, ManageGuild (the server's settings), ManageRoles,
  AssignRoles, KickMembers, BanMembers, ModerateMembers (timeout), EmbedLinks, AttachFiles, AddReactions.
  Giving a role needs AssignRoles (ManageRoles does not include it), and only roles below the bot's own.
- A channel for a few people: guild.channels.create({ name, type: ChannelType.GuildText, permissionOverwrites: [
  { id: botId, allow: [...] }, { id: personId, allow: [...] }, { id: moderatorRoleId, allow: [...] },
  { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] }] }). The overwrites are set one after the other once
  the channel exists: write nothing private into it before create() is done, and if it throws, find
  the channel and delete it. Private threads can't be made by a bot.
- channelTypes of a command's option or a menu: only GuildText and GuildVoice.
- Mentions: <@userId>, role <%roleId>, custom emoji :emojiId:. allowedMentions does not
  hold anybody back (only repliedUser works): take mentions and @everyone out of user text yourself.
- No sharding, no OAuth2 invite address with scopes: client.generateInvite() gives the invite link, without permissions in it: say in the
  README which role permissions the bot needs on the server.

BUTTONS AND FORMS
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, LabelBuilder, ModalBuilder, TextInputStyle } from "@zrzur/sdk/bot";
const row = new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId("ticket:open").setLabel("Open a ticket").setStyle(ButtonStyle.Primary));
await interaction.reply({ content: "Need help?", components: [row] });   // or channel.send({ ... })
// interaction.isButton() && interaction.customId === "ticket:open":
const form = new ModalBuilder().setCustomId("ticket:form").setTitle("Your question").addLabelComponents(
  new LabelBuilder().setLabel("What happened?").setTextInputComponent((input) =>
    input.setCustomId("text").setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1000)));
await interaction.showModal(form);
// interaction.isModalSubmit() && interaction.customId === "ticket:form":
const text = interaction.fields.getTextInputValue("text");
Options of a command are added with addStringOption, addIntegerOption, addBooleanOption, addUserOption, addChannelOption, addRoleOption:
new SlashCommandBuilder().setName("results").setDescription("Where results go")
  .setDescriptionLocalizations({ ar: "...", de: "...", fr: "...", es: "...", ru: "...", "zh-Hans": "..." })
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)      // hides it from everybody else
  .addChannelOption((o) => o.setName("channel").setDescription("The channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
Choices: o.addChoices({ name: "Blue", value: "blue" }). Limits: setMinValue, setMaxValue, setMinLength, setMaxLength.
Read them: interaction.options.getString("name", true), getInteger, getBoolean, getUser, getMember, getChannel, getRole.
An empty option gives null. interaction.guildId is the server's id, null in a private chat.
Write to a channel later: const channel = await client.channels.fetch(id); if (channel?.isTextBased()) await channel.send({ content });
Already answered? interaction.replied || interaction.deferred: then followUp, else reply.
ChannelType, PermissionFlagsBits and everything else of the bot comes from "@zrzur/sdk/bot".
A moment in everybody's own time: <t:SECONDS:R>.

LIMITS
- Message 2000 characters, 10 embeds with 6000 characters together, 5 files.
- Row: 5 buttons or one menu. Menu: 25 options. Button label 80 characters.
- 100 slash commands, 25 options each, names 1 to 32 lower-case letters, digits, - and _,
  descriptions 100 characters.
- The library waits for short rate limits by itself. Do not loop over members or channels to send
  messages, and do not edit a message every second.

SECURITY OF THE GAME. Every one of these is required:
1. Check every field of every message: type, range, length, whose turn it is, whether the move is
   allowed. Ignore what is wrong; never throw because of it.
2. Never put secrets into room.state. Send a player's own cards with person.send().
3. Pages send what the player pressed, never results ("I won", "my score is 900").
4. Names and texts come from strangers: textContent, never innerHTML.
5. Limit what one person can add: number, size and speed.
6. Stop every timer in closed(). No message may end the program.
7. No secrets in page/: everybody can read that folder. ZRZUR_BOT_ID is not secret, a bot token is.

SECURITY OF THE BOT. Every one of these is required:
1. The token comes from process.env.ZRZUR_BOT_TOKEN only. Never in code, logs, messages or git.
2. Check in the bot, every time, what the person may do (interaction.memberPermissions.has(...)), also
   when the command is hidden from others. For buttons and forms check again who pressed.
3. Before kicking, banning or timing out: the target is not the person, not the bot, not the owner,
   and below both of them (member.bannable, member.roles.highest.comparePositionTo).
   Ask for a confirmation and write a reason.
4. Options, forms and messages are typed by strangers: check length and kind. No eval, no shell
   command and no file path made from them. Database queries with parameters only.
5. Addresses given by users: do not fetch them, or only https hosts from a fixed list.
6. Catch errors, tell the person in a short private answer, and never show a stack trace.
7. Ask for the fewest permissions. Never Administrator.

RULES OF ZRZUR FOR THE GAME. A game that breaks one is not published:
- Never ask for a password, e-mail address, phone number or another service's sign-in.
- No purchases, ads, trackers, crypto or gambling for money or things of value.
- Nothing illegal, hateful, sexual, or harmful to children; no harassment.
- Only names, pictures, music and game brands that I may use. Draw your own or use freely
  licensed ones and name them in the README. Do not copy a known game's name or art.
- Do not look like an official Zrzur product and do not use the Zrzur logo.
- Keep only the data the game needs, and delete it when a person asks.

RULES OF ZRZUR FOR THE BOT. A bot that breaks one is stopped:
- A bot is marked as a bot and never runs on a person's account. Never ask for a password or token.
- No spam, no unwanted direct messages, no same message to many people or channels, no raids, no
  way around bans or limits.
- No collecting or selling of messages, profiles or member lists, no profiles of people across
  servers, no training of AI with messages without everybody's clear consent.
- Keep as little data as possible, say what is kept and for how long in a privacy notice, and
  delete it when a person asks or the bot is removed from the server (Events.GuildDelete, with the guild;
  it is not sent for an outage).
- The owner answers for everything the bot posts, also text made by AI.
- Nothing illegal, hateful, sexual or harmful to children. No gambling for money.
- Do not look like an official Zrzur bot and do not use the Zrzur logo.
- Paid functions: honest, with the price before paying.

HOW THE GAME HAS TO FEEL
- Works with the number of people the game needs, and for somebody who joins in the middle
  (they watch or get a free seat). Alone: say what to wait for and offer an invite button.
- A reload, a lost connection or a person who leaves never stops the others.
- Works at every size, from a small picture in a corner (about 320 x 180: show only the
  most important) to full screen, by mouse, keyboard and touch.
- Texts in en, ar (Modern Standard Arabic), de, fr, es, ru and zh-Hans.
- Good contrast, visible focus, no information by colour alone. Sounds start quiet, with a switch.
- A clear end of each round and "Play again".

HOW THE BOT HAS TO FEEL
- Short, friendly answers; private ones where only one person needs them. No walls of text.
- Answer in the person's language: interaction.locale, with en, ar (Modern Standard Arabic), de, fr,
  es, ru and zh-Hans, else en. Servers have no language: for public posts
  add a setting. Translate command descriptions with setDescriptionLocalizations.
- A /help command, settings that a person with ManageGuild changes by command, and data that
  survives a restart (a file or node:sqlite is enough for a small bot).

BEFORE YOU ANSWER, go through it once more: every rule above, every message of a page checked on the
server, every permission checked, every interaction answered within 3 seconds, every text in seven
languages, no outside address in page/, no invented function, no token anywhere.

THEN GIVE ME
1. all files, each complete, with its path,
2. how to test the game: npm install, npm run dev. A test room opens in the browser with two people side by
   side; no account is needed. Messages there about "webrtc" or "Permissions-Policy" are normal,
3. how to start the bot: create it at https://developers.zrzur.com, copy its id and its token into .env on
   my own computer, add it to a test server, npm run deploy, npm start; the permissions it needs and why,
4. how to publish the game: run it on a server with https (npm start behind a web server with a
   certificate), open Activity on the bot's page in the Developer Portal, enter the https address, prove it with
   the line that Zrzur shows (page/.well-known/zrzur-verification.txt), let up to 10 testers in, and send it to
   review. Write me short drafts of the pages it needs: terms, privacy (also what the bot keeps) and support.
   A cover of at least 1280 x 720 is needed too.

MY GAME AND ITS BOT
Name:
Idea and rules of the game:
How many people:
How it should look:
What the bot should do besides opening the game:
~~~~

## After that

- The test room, step by step: [First game in five minutes](activities.md#first-game-in-five-minutes).
- How a bot opens a game: [A bot that opens it too](activities.md#a-bot-that-opens-it-too-optional).
- Keep the bot running: [Gateway and production](gateway-and-production.md).
