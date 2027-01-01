# A prompt for AI: build a bot for Zrzur

Copy the whole box into the AI you use, and write what your bot should do in the last lines.
It tells the AI how a Zrzur bot is built, its limits, and the rules it has to keep. Any
language works: write your idea in yours.

What it makes is yours, and you answer for what your bot does. Try it on a server of your own
first. **Never paste your bot's token into an AI chat.**

`package.json` in the box takes the library from [the release on GitHub](https://github.com/zrzur/sdk-js/releases/tag/v27.1.0).
As soon as 2.6.0 is on npm, `"^2.6.0"` works there too.

~~~~text
You are building a complete bot for Zrzur, an open-source group chat app with servers, channels and
roles. Answer me in the language I write in. My idea is at the end. If it is missing or unclear, ask
me up to three short questions first. Then write ALL files completely: no placeholders, no "add
your code here". Never ask me for the bot's token.

THE LIBRARY
- Use only @zrzur/sdk (2.6.0 or newer), import from "@zrzur/sdk/bot". Node.js 22.13 or newer, ES
  modules. Do not use the library of another chat platform: it does not connect to Zrzur.
- Many names look familiar (Client, Events, SlashCommandBuilder, EmbedBuilder), but Zrzur differs.
  Do not invent functions. When you are not sure, look it up or say so.
  Guide: https://github.com/zrzur/sdk-js/blob/main/docs/guide/README.md

FILES
package.json         { "type": "module", "engines": { "node": ">=22.13" },
                       "scripts": { "deploy": "node --env-file=.env deploy-commands.mjs",
                                    "start": "node --env-file=.env bot.mjs" },
                       "dependencies": { "@zrzur/sdk": "https://github.com/zrzur/sdk-js/releases/download/v27.1.0/zrzur-sdk-2.6.0.tgz" } }
deploy-commands.mjs  registers the commands, run once after a change
bot.mjs              the bot (split larger bots into files)
.env.example         ZRZUR_BOT_TOKEN=
.gitignore           node_modules, .env and the bot's data
README.md            how to set it up, which permissions and intents it needs and why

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

SECURITY. Every one of these is required:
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

RULES OF ZRZUR. A bot that breaks one is stopped:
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

HOW IT HAS TO FEEL
- Short, friendly answers; private ones where only one person needs them. No walls of text.
- Answer in the person's language: interaction.locale, with en, ar (Modern Standard Arabic), de, fr,
  es, ru and zh-Hans, else en. Servers have no language: for public posts
  add a setting. Translate command descriptions with setDescriptionLocalizations.
- A /help command, settings that a person with ManageGuild changes by command, and data that
  survives a restart (a file or node:sqlite is enough for a small bot).

BEFORE YOU ANSWER, go through it once more: every rule above, every permission checked, every
interaction answered within 3 seconds, no invented function, no token anywhere.

THEN GIVE ME
1. all files, each complete, with its path,
2. how to set it up: create the bot at https://developers.zrzur.com, copy the token into .env on my own
   computer, switch on only the intents it needs, add it to a test server, npm install, npm run deploy,
   npm start,
3. the permissions it needs and why, and what I should try,
4. a short privacy notice I can publish.

MY BOT
Name:
What it should do:
Who may use which command:
~~~~

## After that

- Step by step: [Getting started](getting-started.md) and [Build a complete bot](complete-bot.md).
- Keep it running: [Gateway and production](gateway-and-production.md).
- For a game instead of a bot: [A prompt for a game](prompt-activity.md).
- For a game and a bot in one project: [A prompt for both](prompt-game-and-bot.md).
