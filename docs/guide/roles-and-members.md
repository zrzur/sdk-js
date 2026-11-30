# Roles and members

## Guild

A `Guild` is a Zrzur server. Get one from the cache or the API:

```js
const guild = client.guilds.cache.get(serverId);
const fresh = await client.guilds.fetch(serverId);
```

| Property | Notes |
|---|---|
| `id`, `name`, `description`, `ownerId`, `nsfw` | |
| `icon`, `banner`, `iconURL()`, `bannerURL()` | |
| `memberCount` | The server's approximate count, or the cached members. |
| `createdAt`, `createdTimestamp` | From the ULID. |
| `systemChannel`, `systemChannelId` | Where join messages go. |
| `rulesChannel`, `rulesChannelId` | |
| `categories` | Zrzur's categories, as the API sends them. |
| `members`, `roles`, `channels`, `emojis`, `bans`, `invites`, `commands` | Managers. |

| Method | Notes |
|---|---|
| `fetch()` | Reloads the server. |
| `fetchOwner()` | The owner's `GuildMember`. |
| `edit({ name, description, nsfw, systemChannel, rulesChannel, reason })` | `null` removes the description, system channel or rules channel. |
| `setName(name, reason?)`, `setSystemChannel(channel, reason?)` | |
| `fetchAuditLogs({ limit, before, user, type })` | Needs View Audit Log. Returns the API's JSON. |
| `fetchWebhooks()` | A `Collection` of `Webhook`. |
| `leave()` | The bot leaves the server. |

## GuildMember

```js
const member = await guild.members.fetch(userId);
console.log(member.displayName, member.roles.cache.map((r) => r.name));
```

| Property | Notes |
|---|---|
| `id`, `user`, `guild` | |
| `nickname`, `displayName` | `displayName` is the nickname, else the user's display name, else the username. |
| `joinedAt`, `joinedTimestamp` | |
| `avatar`, `avatarURL()`, `displayAvatarURL()` | Server avatar, then the user's. |
| `communicationDisabledUntil`, `communicationDisabledUntilTimestamp`, `isCommunicationDisabled()` | Timeout. |
| `roles` | The role manager (see below). |
| `permissions`, `permissionsIn(channel)` | See [Permissions](permissions.md). |
| `presence` | See [Presence](presence.md). |
| `voice` | A `VoiceState` (see below). |
| `rank` | Zrzur only: the rank of the member's highest role. The owner's rank is `-Infinity`. |
| `manageable`, `kickable`, `bannable`, `moderatable` | Whether the bot can act on this member. See below. |
| `pronouns` | Zrzur only. |

| Method | Notes |
|---|---|
| `setNickname(nick, reason?)` | `null` or `""` removes it. |
| `timeout(ms, reason?)` | Up to 28 days. `null` ends the timeout. |
| `disableCommunicationUntil(date, reason?)` | The same, with an end date. |
| `kick(reason?)` | |
| `ban({ reason, deleteMessageSeconds })` | |
| `edit({ nick, roles, mute, deaf, channel, communicationDisabledUntil, reason })` | |
| `send(options)`, `createDM()` | A direct message. |
| `fetch()` | Reloads the member. |

### member.roles

`member.roles` is two things at once:

- the array of role ids, as in 2.1.0 (`member.roles.includes(id)`, `member.roles.length`, `JSON.stringify` and `Array.isArray` are unchanged);
- a role manager (`cache`, `highest`, `add`, `remove`, …).

```js
member.roles.cache; // Collection of Role, including @everyone
member.roles.highest; // the highest Role
member.roles.hoist; // the highest hoisted role, or null
member.roles.color; // the highest role with a color, or null
await member.roles.add(roleId, "Verified");
await member.roles.add([roleA, roleB]);
await member.roles.remove(role);
await member.roles.set([roleA]);
```

`add`, `remove` and `set` send the member's whole new role list. The bot
needs `AssignRoles` (`ManageRoles` is not enough), and the member must rank below the
bot.

### Can the bot act on a member?

Zrzur decides by rank:

| Getter | True when |
|---|---|
| `manageable` | The member is not the owner and not the bot, and the bot's highest role is higher (a lower rank number) than the member's. Always true if the bot owns the server. |
| `kickable` | `manageable`, and the bot has Kick Members. |
| `bannable` | `manageable`, and the bot has Ban Members. |
| `moderatable` | `manageable`, the member is not an administrator, and the bot has Timeout Members (`ModerateMembers`). |

A member without roles has the lowest rank. So does the bot if it has no
role: then it can't manage anyone.

### Voice state

```js
const state = member.voice;
state.channel; // the voice channel, or null
state.mute; state.deaf; // not speaking, not hearing
state.serverMute; state.serverDeaf; // set by a moderator
state.streaming; state.selfVideo;

await state.setMute(true, "Too loud");
await state.setDeaf(true);
await state.setChannel(otherVoiceChannel);
```

Or with `member.edit({ mute, deaf, channel })`. Bots can't disconnect
members from voice: `state.disconnect()` and `edit({ channel: null })`
throw. Move them instead.

## Fetching members

```js
const one = await guild.members.fetch(userId); // from the cache unless { force: true }
const again = await guild.members.fetch({ user: userId, force: true });
const all = await guild.members.fetch(); // every member
const some = await guild.members.fetch({ user: [idA, idB] });
const found = await guild.members.fetch({ query: "sam", limit: 5 }); // name starts with "sam"
const me = guild.members.me; // the bot's own member
```

Fetching every member needs the `GuildMembers` intent (privileged). Switch
it on in the Developer Portal and add it to `intents`.

`guild.members.search({ query, limit })` is a short form of the `query`
fetch.

## Role

```js
const role = guild.roles.cache.find((r) => r.name === "Moderator");
```

| Property | Notes |
|---|---|
| `id`, `name`, `hoist`, `icon`, `iconURL()`, `createdAt` | |
| `color`, `hexColor` | The color as a number and as `#rrggbb`. `0` when the role has none, or when its color is not a plain color. |
| `colour` | Zrzur only: the color as written. It may be a gradient. |
| `rawPosition` | Zrzur's rank. Smaller is higher. |
| `position` | The rank as a position: a larger position is higher. `@everyone` is 0. |
| `permissions`, `deniedPermissions` | What it allows and denies server-wide. |
| `members` | Cached members with the role. |
| `editable` | Whether the bot can change it. |
| `managed` | Always `false`. |
| `mentionable` | Always `true`. |

| Method | Notes |
|---|---|
| `edit({ name, color, hoist, permissions, position, icon: null, reason })` | |
| `setName`, `setColor(color)`, `setHoist` | `setColor(null)` removes the color. |
| `setPermissions(allow, deny?)` | See [Permissions](permissions.md#role-permissions). |
| `setPosition(position)` | A larger number is higher, as in `position`. |
| `comparePositionTo(role)` | Positive when this role is higher. |
| `delete(reason?)` | |
| `toString()` | `<%id>`, Zrzur's role mention. |

Colors take a number (`0xE0195F`), `"#E0195F"` or `[r, g, b]`.

### The role manager

```js
const role = await guild.roles.create({
  name: "Helper",
  color: 0x3498db,
  hoist: true,
  permissions: ["ManageMessages"],
  reason: "New team",
});

guild.roles.everyone; // the server's default permissions as a Role
guild.roles.highest;
await guild.roles.fetch(); // reload every role
await guild.roles.setPositions([{ role, position: 3 }]);
guild.roles.comparePositions(roleA, roleB);
```

`create` makes the role, then sets color, hoist, permissions and position
with more requests. A server can have 200 roles.

## Bans

```js
await guild.members.ban(userId, { reason: "Spam", deleteMessageSeconds: 3600 });
await guild.bans.create(userId, { reason: "Spam" }); // the same
await guild.members.unban(userId, "Appeal accepted");
await guild.bans.remove(userId);

const bans = await guild.bans.fetch(); // Collection of GuildBan
const ban = await guild.bans.fetch(userId); // throws if not banned
console.log(ban.user.tag, ban.reason);
```

Zrzur keeps the reason with the ban and in the audit log.

## Moderation and audit-log reasons

Every moderation method takes a `reason`. The SDK sends it as the
`X-Audit-Log-Reason` header, so it shows in the server's audit log.

```js
await member.timeout(10 * 60 * 1000, "Spam"); // 10 minutes
await member.kick("Breaking rule 3");
await member.setNickname(null, "Bad nickname");
await member.roles.add(mutedRole, "Muted by /mute");
```

With `REST`, pass `reason` in the request data:

```js
await rest.delete(Routes.guildMember(serverId, userId), { reason: "Raid" });
```

### The 2.1.0 short forms

```js
await client.members.timeout(serverId, userId, 600); // seconds; 0 ends it
await client.members.addRole(serverId, userId, roleId);
await client.members.removeRole(serverId, userId, roleId);
await client.members.kick(serverId, userId);
await client.members.ban(serverId, userId, { reason: "Spam" });
await client.members.permissions(serverId, userId); // bigint, as the API computes it
await client.members.canManage(serverId, userId); // owner or Manage Server
```

## Zrzur specifics

- Roles are ordered by rank: a lower rank number is a higher role. `position` turns it into a position where larger is higher. `rawPosition` is the rank.
- There is no `@everyone` role. `guild.roles.everyone` stands for the server's default permissions. Its id is the server's id.
- Roles can deny permissions server-wide.
- Giving roles needs `AssignRoles`.
- Role colors may be gradients (`role.colour`); `role.color` is then `0`.
- `role.managed` is always `false`. There is no bot role: `guild.roles.botRoleFor()` returns `null`.
- Bots can't disconnect members from voice.
- `memberCount` is approximate.
- `member.pending` is always `false`. `guild.preferredLocale` is always `"en-US"`: Zrzur servers have no language.
- There is no unban event.
