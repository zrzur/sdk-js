# Slash commands

Zrzur has slash commands, user commands and message commands, as Discord
does. They can be global or for one server.

## SlashCommandBuilder

`SlashCommandBuilder` takes two styles. Both give the same JSON.

```js
import { PermissionFlagsBits, Permissions, SlashCommandBuilder } from "@zrzur/sdk/bot";

// discord.js style
const ban = new SlashCommandBuilder()
  .setName("ban")
  .setDescription("Ban a member")
  .addUserOption((o) => o.setName("member").setDescription("Who to ban").setRequired(true))
  .addStringOption((o) => o.setName("reason").setDescription("Why"))
  .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers);

// short style (2.1.0)
const ban2 = new SlashCommandBuilder("ban", "Ban a member")
  .user("member", "Who to ban", { required: true })
  .string("reason", "Why")
  .permissions(Permissions.BanMembers);
```

Command names are lowercase letters of any script, digits, `-` and `_`.

### Builder methods

| discord.js method | Short form (2.1.0) | Notes |
|---|---|---|
| `setName(name)` | `new SlashCommandBuilder(name, …)` | |
| `setDescription(text)` | `new SlashCommandBuilder(…, text)` | Required. |
| `setNameLocalization(locale, name)`, `setNameLocalizations(map)` | `names(map)` | `null` removes. |
| `setDescriptionLocalization(locale, text)`, `setDescriptionLocalizations(map)` | `describe(map)` | |
| `setDefaultMemberPermissions(perms)` | `permissions(bits)` | Hides the command from members who lack the permissions. Takes `PermissionFlagsBits` values, a `PermissionsBitField`, a number, a string or `null`. `null` shows it to everyone; `0` to administrators only. The server checks again on use. |
| `setNSFW(nsfw = true)` | `nsfw(value = true)` | |
| `setDMPermission()`, `setContexts()`, `setIntegrationTypes()` | none | Accepted so ported code runs. They warn once and send nothing. |
| `addSubcommand(fn)` | `subcommand(name, desc, fn?)` | |
| `addSubcommandGroup(fn)` | `subcommandGroup(name, desc, fn)` | |
| `toJSON()` | | Throws if the name or description is missing. |

## Options

| discord.js method | Short form | Option builder |
|---|---|---|
| `addStringOption` | `string(name, desc, extra?)` | `SlashCommandStringOption` |
| `addIntegerOption` | `integer(…)` | `SlashCommandIntegerOption` |
| `addNumberOption` | `number(…)` | `SlashCommandNumberOption` |
| `addBooleanOption` | `boolean(…)` | `SlashCommandBooleanOption` |
| `addUserOption` | `user(…)` | `SlashCommandUserOption` |
| `addChannelOption` | `channel(…)` | `SlashCommandChannelOption` |
| `addRoleOption` | `role(…)` | `SlashCommandRoleOption` |
| `addMentionableOption` | `mentionable(…)` | `SlashCommandMentionableOption` |
| `addAttachmentOption` | `attachment(…)` | `SlashCommandAttachmentOption` |

Each `add…Option` takes a function or a ready option builder.

Every option builder has `setName`, `setDescription`, `setRequired`,
`setNameLocalization(s)` and `setDescriptionLocalization(s)`. Some have more:

| Builder | Extra methods |
|---|---|
| String | `setMinLength`, `setMaxLength`, `addChoices`, `setChoices`, `setAutocomplete` |
| Integer, Number | `setMinValue`, `setMaxValue`, `addChoices`, `setChoices`, `setAutocomplete` |
| Channel | `addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)` |

The short form's `extra` object takes `required`, `choices`, `autocomplete`,
`min`, `max`, `minLength`, `maxLength`, `channelTypes`, `names` and
`descriptions`:

```js
new SlashCommandBuilder("roll", "Roll a die")
  .integer("sides", "Number of sides", { min: 2, max: 100, required: true });
```

Required options are moved before optional ones for you.

### Choices

```js
new SlashCommandBuilder()
  .setName("color")
  .setDescription("Pick a color")
  .addStringOption((o) =>
    o
      .setName("value")
      .setDescription("The color")
      .setRequired(true)
      .addChoices(
        { name: "Red", value: "red" },
        { name: "Blue", value: "blue", name_localizations: { de: "Blau" } },
      ),
  );
```

### Autocomplete

```js
new SlashCommandBuilder()
  .setName("city")
  .setDescription("Find a city")
  .addStringOption((o) => o.setName("name").setDescription("City name").setAutocomplete(true));
```

An option has choices or autocomplete, not both. The builder throws if you
set both. Answering autocomplete is in [Interactions](interactions.md#autocomplete).

## Sub-commands and groups

```js
// /config roles add, /config roles remove, /config show
const config = new SlashCommandBuilder()
  .setName("config")
  .setDescription("Settings")
  .addSubcommandGroup((group) =>
    group
      .setName("roles")
      .setDescription("Role settings")
      .addSubcommand((s) =>
        s.setName("add").setDescription("Add a role")
          .addRoleOption((o) => o.setName("role").setDescription("The role").setRequired(true)),
      )
      .addSubcommand((s) =>
        s.setName("remove").setDescription("Remove a role")
          .addRoleOption((o) => o.setName("role").setDescription("The role").setRequired(true)),
      ),
  )
  .addSubcommand((s) => s.setName("show").setDescription("Show the settings"));
```

The same in the short style:

```js
new SlashCommandBuilder("config", "Settings")
  .subcommandGroup("roles", "Role settings", (g) =>
    g
      .subcommand("add", "Add a role", (s) => s.role("role", "The role", { required: true }))
      .subcommand("remove", "Remove a role", (s) => s.role("role", "The role", { required: true })),
  )
  .subcommand("show", "Show the settings");
```

Read the chosen sub-command with `interaction.options.getSubcommand()` and
`getSubcommandGroup()`.

## Context menu commands

User and message commands appear in the Apps menu.

```js
import { ApplicationCommandType, ContextMenuCommandBuilder, contextCommand } from "@zrzur/sdk/bot";

const userInfo = new ContextMenuCommandBuilder()
  .setName("User info")
  .setType(ApplicationCommandType.User);

const report = new ContextMenuCommandBuilder()
  .setName("Report message")
  .setType(ApplicationCommandType.Message);

// short form (2.1.0): plain JSON
const userInfo2 = contextCommand("User", "User info");
```

`setType` is required. It takes `ApplicationCommandType.User`, `.Message`,
or discord.js's numbers `2` and `3`. The builder also has
`setNameLocalization(s)`, `setDefaultMemberPermissions` and `setNSFW`.

`ApplicationCommandType` and `ApplicationCommandOptionType` hold Zrzur's
wire names (`"ChatInput"`, `"String"`, …), not Discord's numbers.

## Registering

All of these replace or change the bot's commands on the server.

```js
import { REST, Routes } from "@zrzur/sdk/bot";

const body = [ban, config, userInfo].map((c) => c.toJSON());

// with REST, before or without login
const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);
await rest.put(Routes.applicationCommands(botId), { body });
await rest.put(Routes.applicationGuildCommands(botId, serverId), { body });

// with a logged-in client
await client.application.commands.set([ban, config, userInfo]); // global
await client.guilds.cache.get(serverId).commands.set([ban, config]); // one server

// the 2.1.0 form
await client.syncCommands([ban, config, userInfo]);
await client.syncCommands([ban, config], { serverId });
```

`set` and `syncCommands` take builders or JSON. Commands that did not change
keep their ids. Server commands show up at once.

Other command methods:

| Client (2.1.0) | `client.application.commands` | `guild.commands` |
|---|---|---|
| `fetchCommands({ serverId? })` | `fetch()` | `fetch()` (a `Collection` by id) |
| `createCommand(cmd, { serverId? })` | `create(cmd)` | `create(cmd)` |
| `editCommand(id, changes, { serverId? })` | `edit(id, changes)` | `edit(id, changes)` |
| `deleteCommand(id, { serverId? })` | `delete(id)` | `delete(id)` |
| `fetchCommand(id, { serverId? })` | | |

### JSON copied from Discord

`toCommandJSON(json)` (used by every method above) fixes plain command JSON
written for Discord:

- numeric `type` values become Zrzur's names;
- bigint or string `default_member_permissions` become a number;
- `channel_types` `0` and `2` become `Text` and `Voice`; other values throw;
- `dm_permission`, `contexts` and `integration_types` are dropped with a warning.

Permission numbers copied from Discord mean other permissions on Zrzur. Use
`PermissionFlagsBits` names. See [Permissions](permissions.md).

## Limits

| Limit | Value |
|---|---|
| Options per command or sub-command | 25 |
| Choices per option | 25 |
| Autocomplete suggestions | 25 (the SDK drops the rest) |
| Option names | unique within a command |

The builder throws at once when you pass a limit. Other rules (name length
and characters) are checked by the server.

## Differences from Discord

- No command contexts, DM permission or integration types. Commands work wherever the bot is. The three setters warn and send nothing.
- Channel options can only be limited to text (`ChannelType.GuildText`) and voice (`ChannelType.GuildVoice`) channels. Other channel types throw.
- `ApplicationCommandType` and `ApplicationCommandOptionType` values are strings, not numbers.
- Permission bits are Zrzur's. A Discord permission number means another permission.
- `client.application.commands.set(list)` takes no server id; use `guild.commands.set(list)`.
