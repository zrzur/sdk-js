# Build a complete bot

This tutorial builds one bot with moderation and utility features:

- `/ping` shows the round trip and the gateway ping;
- `/ban` checks permissions, asks for confirmation with buttons, then bans;
- `/report` opens a form and sends the report to a moderators' channel;
- a welcome message when someone joins;
- reaction roles: react to get a role, remove the reaction to lose it.

It uses the `Client` API only. Every call on this page exists in
`@zrzur/sdk/bot` 2.2.0.

## 0. Before you start

You need:

- a bot and its token from the Developer Portal ([Getting started](getting-started.md));
- the privileged `GuildMembers` intent switched on for the bot in the portal;
- the bot in a test server, with these permissions: View Channel, Send Messages, Embed Links, Add Reactions, Ban Members and Assign Roles. Its role must rank above the members it bans and gives roles to.

Environment variables:

```sh
export ZRZUR_BOT_TOKEN=your-token
export MOD_LOG_CHANNEL_ID=id-of-the-moderators-channel
export WELCOME_CHANNEL_ID=id-of-the-welcome-channel   # used when the server has no system channel
```

Files:

```
my-bot/
  commands.mjs
  deploy-commands.mjs
  bot.mjs
```

## 1. The commands

```js
// commands.mjs
import { PermissionFlagsBits, SlashCommandBuilder } from "@zrzur/sdk/bot";

export const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Check that the bot is alive"),

  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member")
    .addUserOption((o) => o.setName("member").setDescription("Who to ban").setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Why").setMaxLength(200))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  new SlashCommandBuilder().setName("report").setDescription("Report a problem to the moderators"),

  new SlashCommandBuilder()
    .setName("rolemenu")
    .setDescription("Post a message: react to it to get a role")
    .addRoleOption((o) => o.setName("role").setDescription("The role to give").setRequired(true))
    .addStringOption((o) => o.setName("emoji").setDescription("The emoji to react with").setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),
];
```

`setDefaultMemberPermissions` hides `/ban` and `/rolemenu` from members who
lack those permissions. The server checks it again when the command is
used. We check again in the bot too, because server admins can change who
sees a command.

## 2. Register the commands

```js
// deploy-commands.mjs
import { REST, Routes } from "@zrzur/sdk/bot";

import { commands } from "./commands.mjs";

const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);
const me = await rest.get(Routes.user()); // on Zrzur the application id is the bot's id

const body = commands.map((command) => command.toJSON());
const route = process.env.ZRZUR_SERVER_ID
  ? Routes.applicationGuildCommands(me._id, process.env.ZRZUR_SERVER_ID) // one server
  : Routes.applicationCommands(me._id); // everywhere

await rest.put(route, { body });
console.log(`Registered ${body.length} commands.`);
```

Run it once, and again whenever the commands change:

```sh
node deploy-commands.mjs
```

## 3. The client

```js
// bot.mjs
import {
  ActionRowBuilder,
  ActivityType,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Colors,
  ComponentType,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputStyle,
  userMention,
} from "@zrzur/sdk/bot";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, // servers, channels, roles
    GatewayIntentBits.GuildMembers, // member lists (privileged)
    GatewayIntentBits.GuildMessages, // messages, so withResponse can find our replies
    GatewayIntentBits.GuildMessageReactions, // reaction roles
  ],
  presence: { status: "online", activities: [{ name: "Type / for commands", type: ActivityType.Custom }] },
  onError: (error) => console.error("[bot]", error),
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag} in ${readyClient.guilds.cache.size} servers`);
});
```

`onError` catches errors thrown by any listener, so one bad interaction
never stops the bot.

## 4. Route the commands

```js
const handlers = { ping, ban, report, rolemenu };

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const handler = handlers[interaction.commandName];
  if (!handler) return;
  try {
    await handler(interaction);
  } catch (error) {
    console.error(`/${interaction.commandName} failed`, error);
    const answer = { content: "Something went wrong.", flags: MessageFlags.Ephemeral };
    if (interaction.replied || interaction.deferred) await interaction.followUp(answer).catch(() => {});
    else await interaction.reply(answer).catch(() => {});
  }
});
```

## 5. /ping

```js
async function ping(interaction) {
  const response = await interaction.reply({ content: "Pinging…", withResponse: true });
  const sent = response.resource.message;
  const roundTrip = sent ? `${sent.createdTimestamp - interaction.createdTimestamp} ms` : "unknown";
  await interaction.editReply(`Pong! Round trip: ${roundTrip}. Gateway: ${client.ws.ping} ms.`);
}
```

`withResponse: true` gives the message the answer became. Zrzur's API does
not return it, so the SDK waits for it on the gateway. That is why the bot
asks for `GuildMessages`. If it does not arrive in 5 seconds, `message` is
`null`.

## 6. /ban with a permission check and a confirmation

```js
async function ban(interaction) {
  const target = interaction.options.getMember("member");
  const reason = interaction.options.getString("reason") ?? "No reason given";
  const privately = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral });

  // 1. may the person who typed the command ban?
  if (!interaction.memberPermissions.has(PermissionFlagsBits.BanMembers)) {
    return privately("You need the Ban Members permission.");
  }
  if (!target) return privately("That user is not a member of this server.");
  if (target.id === interaction.user.id) return privately("You can't ban yourself.");

  // 2. do they outrank the target? (a higher role has a larger position)
  const isOwner = interaction.user.id === interaction.guild.ownerId;
  if (!isOwner && interaction.member.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
    return privately("You can only ban members below your highest role.");
  }

  // 3. can the bot ban them? (needs Ban Members and a higher role than the target)
  await interaction.guild.members.fetchMe();
  if (!target.bannable) return privately("I can't ban that member. Is my role above theirs?");

  // 4. ask for confirmation
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId("ban-confirm").setLabel("Ban").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("ban-cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
  );
  const response = await interaction.reply({
    content: `Ban ${target.user.tag}? Reason: ${reason}`,
    components: [row],
    withResponse: true,
  });
  const message = response.resource.message;
  if (!message) {
    return interaction.editReply({ content: "Could not show the buttons. Try again.", components: [] });
  }

  let click;
  try {
    click = await message.awaitMessageComponent({
      componentType: ComponentType.Button,
      filter: (i) => i.user.id === interaction.user.id,
      time: 60_000,
    });
  } catch {
    // InteractionCollectorError: nobody clicked in time
    return interaction.editReply({ content: "No answer within a minute. Ban cancelled.", components: [] });
  }

  if (click.customId !== "ban-confirm") {
    return click.update({ content: "Ban cancelled.", components: [] });
  }
  await target.ban({ reason: `${reason} (by ${interaction.user.tag})` });
  await click.update({ content: `${target.user.tag} was banned. Reason: ${reason}`, components: [] });
}
```

What happens here:

- `interaction.memberPermissions` is what Zrzur computed for the user in this channel.
- `roles.highest.comparePositionTo()` compares role positions, where a larger position is higher. On Zrzur a lower rank number is a higher role; the SDK turns ranks into positions for you.
- `fetchMe()` makes sure the bot's own member is cached, so `target.bannable` can compare the bot's rank and permissions.
- `awaitMessageComponent` waits for the first matching click on that message. The filter ignores clicks by anyone else.
- `target.ban({ reason })` stores the reason with the ban and writes it to the audit log.

## 7. /report with a form

```js
async function report(interaction) {
  const modal = new ModalBuilder()
    .setCustomId(`report:${interaction.id}`)
    .setTitle("Report a problem")
    .addLabelComponents(
      new LabelBuilder()
        .setLabel("Category")
        .setStringSelectMenuComponent((menu) =>
          menu
            .setCustomId("category")
            .addOptions(
              { label: "Spam", value: "spam" },
              { label: "Harassment", value: "harassment" },
              { label: "Something else", value: "other" },
            ),
        ),
      new LabelBuilder()
        .setLabel("What happened?")
        .setDescription("Include names and links to messages if you can.")
        .setTextInputComponent((input) =>
          input.setCustomId("details").setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1000),
        ),
    );

  await interaction.showModal(modal);

  let submitted;
  try {
    submitted = await interaction.awaitModalSubmit({
      time: 5 * 60_000,
      filter: (i) => i.customId === `report:${interaction.id}` && i.user.id === interaction.user.id,
    });
  } catch {
    return; // the form was closed or not sent in 5 minutes
  }

  const category = submitted.fields.getStringSelectValues("category")[0] ?? "other";
  const details = submitted.fields.getTextInputValue("details");

  const log =
    client.channels.cache.get(process.env.MOD_LOG_CHANNEL_ID) ??
    (await client.channels.fetch(process.env.MOD_LOG_CHANNEL_ID));
  if (!log?.isSendable()) throw new Error("MOD_LOG_CHANNEL_ID is not a channel the bot can post in");
  await log.send({
    embeds: [
      new EmbedBuilder()
        .setTitle(`Report: ${category}`)
        .setDescription(details)
        .setColor(Colors.Orange)
        .setAuthor({ name: submitted.user.tag, iconURL: submitted.user.displayAvatarURL() })
        .addFields({ name: "Channel", value: `<#${submitted.channelId}>`, inline: true })
        .setTimestamp(),
    ],
  });

  await submitted.reply({ content: "Thanks, the moderators got your report.", flags: MessageFlags.Ephemeral });
}
```

Notes:

- `showModal` must be the first answer. We can't defer before it.
- `interaction.awaitModalSubmit` waits only for that person's forms. The filter also checks the custom id (made unique with the interaction id), so a second form they open elsewhere doesn't count.
- `time` is required: Zrzur does not tell the bot when a user closes a form.
- The embed author icon must be a web address. `displayAvatarURL()` always gives one.

## 8. Welcome messages

```js
client.on(Events.GuildMemberAdd, async (member) => {
  const channel =
    member.guild.systemChannel ?? client.channels.cache.get(process.env.WELCOME_CHANNEL_ID);
  if (!channel?.isTextBased()) return;

  await channel.send({
    content: `Welcome, ${userMention(member.id)}!`,
    embeds: [
      new EmbedBuilder()
        .setTitle(`Welcome to ${member.guild.name}`)
        .setDescription("Read the rules, then say hello.")
        .setThumbnail(member.displayAvatarURL())
        .setColor(Colors.Zrzur),
    ],
  });
});
```

`member.guild.systemChannel` is the channel the server set for join
messages. The SDK fetches the new member's user before it emits the event,
so `member.user` and `member.displayAvatarURL()` are complete.

## 9. Reaction roles

`/rolemenu` posts a message and reacts to it. When someone adds that
reaction, the bot gives them the role. When they remove it, the bot takes
the role away.

```js
// message id → { emoji, roleId }. Keep this in a database in a real bot:
// it is lost when the bot restarts.
const reactionRoles = new Map();

async function rolemenu(interaction) {
  const role = interaction.options.getRole("role", true);
  const emoji = interaction.options.getString("emoji", true);

  if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageRoles)) {
    return interaction.reply({ content: "You need the Manage Roles permission.", flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const message = await interaction.channel.send(`React with ${emoji} to get ${role}.`);
  const reaction = await message.react(emoji);
  reactionRoles.set(message.id, { emoji: reaction.emojiId, roleId: role.id });

  await interaction.editReply(`Done. The role menu for ${role.name} is posted.`);
}

async function memberFor(reaction, user) {
  if (user.bot) return null;
  const entry = reactionRoles.get(reaction.message.id);
  if (!entry || entry.emoji !== reaction.emojiId) return null;
  const guild = reaction.message.guild;
  if (!guild) return null;
  const member = await guild.members.fetch(user.id);
  return { member, roleId: entry.roleId };
}

client.on(Events.MessageReactionAdd, async (reaction, user) => {
  const found = await memberFor(reaction, user);
  if (found) await found.member.roles.add(found.roleId, "Reaction role");
});

client.on(Events.MessageReactionRemove, async (reaction, user) => {
  const found = await memberFor(reaction, user);
  if (found) await found.member.roles.remove(found.roleId, "Reaction role removed");
});
```

Notes:

- `${role}` writes Zrzur's role mention, `<%id>`.
- `message.react()` resolves with a `MessageReaction`. Its `emojiId` is the Unicode emoji or the custom emoji id, the same value the reaction events carry. Comparing it works for both kinds of emoji.
- The bot's own reaction also fires `messageReactionAdd`. `user.bot` skips it.
- `member.roles.add()` needs `AssignRoles` (`ManageRoles` alone does not cover it), and the member must rank below the bot.

## 10. Log in

At the end of `bot.mjs`:

```js
process.on("SIGTERM", () => {
  client.destroy();
  process.exit(0);
});

await client.login(process.env.ZRZUR_BOT_TOKEN);
```

Run it:

```sh
node bot.mjs
```

## What to try next

- Add `/timeout` with `target.timeout(minutes * 60_000, reason)` and check `target.moderatable`.
- Log deleted messages with `Events.MessageDelete` (add `GatewayIntentBits.MessageContent` to see their text).
- Store reaction roles in a database and load them at start.
- Move to HTTP interactions with `client.listen()` ([Interactions](interactions.md#interactions-over-http)).

## Zrzur specifics

- Giving roles needs `AssignRoles`; `ManageRoles` alone is not enough.
- `withResponse` waits for the message on the gateway; it needs `GuildMessages`, and is `null` for private answers.
- The form wait is not tied to the command: filter by custom id and user.
- Role mentions are `<%id>`.
- Ids are ULIDs: keep them as strings.
