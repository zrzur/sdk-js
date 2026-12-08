# Slash commands

Zrzur has slash commands, user commands and message commands. They can be
global or for one server.

## SlashCommandBuilder

`SlashCommandBuilder` takes two styles. Both give the same JSON.

```js
import { PermissionFlagsBits, Permissions, SlashCommandBuilder } from "@zrzur/sdk/bot";

// setter style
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

Slash command and option names are 1 to 32 characters: lowercase letters
of any script, digits, `-` and `_`. User and message command names are 1
to 32 characters of any text, without spaces at the start or end.

### Builder methods

| Method | Short form (2.1.0) | Notes |
|---|---|---|
| `setName(name)` | `new SlashCommandBuilder(name, …)` | |
| `setDescription(text)` | `new SlashCommandBuilder(…, text)` | Required. |
| `setNameLocalization(locale, name)`, `setNameLocalizations(map)` | `names(map)` | `null` removes. |
| `setDescriptionLocalization(locale, text)`, `setDescriptionLocalizations(map)` | `describe(map)` | |
| `setDefaultMemberPermissions(perms)` | `permissions(bits)` | Hides the command from members who lack all of these permissions. Takes `PermissionFlagsBits` values, a `PermissionsBitField`, a number, a string or `null`. `null` (the default) shows it to everyone. `0` asks for no permission, so in a server everyone sees it. Any value, `0` included, makes the command unavailable in DMs. The server checks again on use. See [Command permissions](#command-permissions-in-a-server). |
| `setNSFW(nsfw = true)` | `nsfw(value = true)` | The command works only in channels marked as mature. |
| `setDMPermission()`, `setContexts()`, `setIntegrationTypes()` | none | Accepted, but Zrzur has no such settings. They warn once and send nothing. |
| `addSubcommand(fn)` | `subcommand(name, desc, fn?)` | |
| `addSubcommandGroup(fn)` | `subcommandGroup(name, desc, fn)` | |
| `toJSON()` | | Throws if the name or description is missing. |

## Options

| Method | Short form | Option builder |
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
`SlashCommandUserOption` is not exported by the SDK, so pass a function to
`addUserOption`. All the other option builders can be imported.

Every option builder has `setName`, `setDescription`, `setRequired`,
`setNameLocalization(s)` and `setDescriptionLocalization(s)`. Some have more:

| Builder | Extra methods |
|---|---|
| String | `setMinLength`, `setMaxLength`, `addChoices`, `setChoices`, `setAutocomplete` |
| Integer, Number | `setMinValue`, `setMaxValue`, `addChoices`, `setChoices`, `setAutocomplete` |
| Channel | `addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice)` |

Rules the server checks:

- Choices and autocomplete work on string, integer and number options only.
- `min_value` and `max_value` work on integer and number options only. On
  integer options they must be whole numbers. Both must lie within ±2^53−1
  (`Number.MAX_SAFE_INTEGER`).
- `min_length` and `max_length` work on string options only. They lie
  within 0 to 6000, and `max_length` is at least 1.
- A string option's value can be up to 6000 characters.

The short form's `extra` object takes `required`, `choices`, `autocomplete`,
`min`, `max`, `minLength`, `maxLength`, `channelTypes`, `names` and
`descriptions`:

```js
new SlashCommandBuilder("roll", "Roll a die")
  .integer("sides", "Number of sides", { min: 2, max: 100, required: true });
```

Required options must come before optional ones. The builders move them
there for you; plain JSON with a required option after an optional one is
refused.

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

Rules: groups only sit at the top level and hold only sub-commands (at
least one). A sub-command holds plain options only. One level holds either
sub-commands and groups, or plain options, never both. Sub-commands and
groups take only a name, a description and options.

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
or the numbers `2` and `3`. The builder also has
`setNameLocalization(s)`, `setDefaultMemberPermissions` and `setNSFW`.
User and message commands have no description and no options.

`ApplicationCommandType` and `ApplicationCommandOptionType` hold Zrzur's
wire names (`"ChatInput"`, `"String"`, …), not numbers.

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
await client.application.commands.set([ban, config], serverId); // one server
await client.guilds.cache.get(serverId).commands.set([ban, config]); // one server

// the 2.1.0 form
await client.syncCommands([ban, config, userInfo]);
await client.syncCommands([ban, config], { serverId });
```

`set` and `syncCommands` take builders or JSON. A sync replaces the whole
list. Commands are matched by type and name: commands that did not change
keep their id and version, changed ones keep their id and get a new
version. The list is checked as a whole before anything changes. Global and
server commands both show up at once: the servers are told to fetch them
again (`ApplicationCommandsUpdate`).

Server commands need the bot to be in that server. Creating a command with
a type and name that already exists in the scope is a conflict; use `edit`
or a sync instead. A command cannot change its type.

Every command has a `version`. The Zrzur app sends the version the person
saw. If the command changed in the meantime, the server refuses the use and
the person must try again.

Other command methods:

| Client (2.1.0) | `client.application.commands` | `guild.commands` |
|---|---|---|
| `fetchCommands({ serverId? })` | `fetch()` | `fetch()` (a `Collection` by id) |
| `createCommand(cmd, { serverId? })` | `create(cmd)` | `create(cmd)` |
| `editCommand(id, changes, { serverId? })` | `edit(id, changes)` | `edit(id, changes)` |
| `deleteCommand(id, { serverId? })` | `delete(id)` | `delete(id)` |
| `fetchCommand(id, { serverId? })` | | |

### Plain command JSON

`toCommandJSON(json)` (used by every method above) turns plain command JSON
in other shapes into Zrzur's:

- numeric `type` values become Zrzur's names;
- bigint or string `default_member_permissions` become a number;
- `channel_types` `0` and `2` become `Text` and `Voice`; other values throw;
- `dm_permission`, `contexts` and `integration_types` are dropped with a warning.

Permission numbers from other permission schemes mean other permissions on
Zrzur. Use `PermissionFlagsBits` names. See [Permissions](permissions.md).

## Limits

The server checks these for each scope (global, or one server):

| Limit | Value |
|---|---|
| Slash commands | 100 |
| User commands | 5 |
| Message commands | 5 |
| Command and option name | 1 to 32 characters |
| Description (command and option) | 1 to 100 characters, no control characters |
| Options per command, sub-command or group | 25 |
| Choices per option | 1 to 25, names unique |
| Choice name | 1 to 100 characters |
| String choice value | 1 to 100 characters |
| Localizations per name or description | 30; locale keys like `de` or `pt-BR` |
| All names, descriptions and choice names together, localizations included | 8000 characters |
| Autocomplete suggestions | 25 (the SDK drops the rest) |
| Option names | unique on each level |
| Command names | unique per type in a scope |

The builder throws at once for more than 25 options or choices, a missing
name or description, and duplicate option names. The server checks the
rest and answers `FailedValidation` with the reason.

## Command permissions in a server

Server managers can set who may use your commands, and where. They do it in
Server settings → Apps → your bot → Command permissions. The rules are for
the whole app or for one command. A rule targets a role, a member or a
channel, and allows or denies. The server id stands for "everyone" (as a
role) or "every channel" (as a channel).

How a use is decided:

1. Channel rules: the command's own rules first, then the app's. A rule
   for this channel beats the "every channel" rule. A deny stops the
   command here. A thread or forum post uses its channel's rules.
2. The server owner always passes the member and role rules.
3. Member and role rules: the command's own first, then the app's. A rule
   for the member wins. Otherwise a deny on any of their roles beats an
   allow on another role. The "everyone" rule counts only when no role
   matches.
4. With no matching member or role rule, `default_member_permissions`
   decides. A matching allow replaces that check.

The same rules decide who may use the buttons and menus on an answer to
the command.

These routes read and change the rules. They need Manage Server, and
Manage Roles to change anything:

| Route | What it does |
|---|---|
| `GET /servers/{server}/applications/{app}/permissions` | The rules for the app and each of its commands. |
| `GET /servers/{server}/applications/{app}/commands` | Every command of the app in this server, unfiltered. |
| `PUT /servers/{server}/applications/{app}/permissions` | Replace the app's rules. An empty list removes them. |
| `PUT /servers/{server}/applications/{app}/commands/{command}/permissions` | Replace one command's rules. |

The body is `{ "permissions": [{ "id", "type": "Role" | "Member" | "Channel", "permission": true | false }] }`,
at most 100 rules, each id once per type. An editor may only allow
commands whose `default_member_permissions` they hold, and only write rules
about roles below their highest role and members they outrank. The owner
may write any rule.

## Zrzur specifics

- No command contexts, DM permission or integration types. Commands work wherever the bot is. The three setters warn and send nothing.
- Channel options can only be limited to text (`ChannelType.GuildText`) and voice (`ChannelType.GuildVoice`) channels. Other channel types throw.
- `ApplicationCommandType` and `ApplicationCommandOptionType` values are strings, not numbers.
- Permission bits are Zrzur's. Use `PermissionFlagsBits` names, not numbers from elsewhere.
- `client.application.commands.set(list, serverId?)` sets global commands, or with a server id the commands of that server. `guild.commands.set(list)` does the same for one server.
- Commands work in server channels, and in a person's DM with the bot. In that DM only global commands work, and only those without `default_member_permissions`.
- `default_member_permissions: 0` does not limit a command to administrators. It asks for no permission.
