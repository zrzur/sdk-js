# Permissions

Zrzur's permissions are one 64-bit field, like Discord's. The bits are
different. `PermissionFlagsBits` uses discord.js's names with Zrzur's bits,
so code that uses the names works unchanged. A number copied from Discord
means something else on Zrzur. Always use the names.

```js
import { PermissionFlagsBits } from "@zrzur/sdk/bot";

if (member.permissions.has(PermissionFlagsBits.BanMembers)) {
  // ...
}
```

## PermissionFlagsBits

Values are bigints (`1n << bit`).

| discord.js name | Zrzur permission | Bit |
|---|---|---|
| `ManageChannels` | ManageChannel | 0 |
| `ManageGuild` | ManageServer | 1 |
| `ManageRoles` | ManageRole (create, edit and delete roles) | 3 |
| `ManageGuildExpressions` | ManageCustomisation (emojis and the server's look) | 4 |
| `KickMembers` | KickMembers | 6 |
| `BanMembers` | BanMembers | 7 |
| `ModerateMembers` | TimeoutMembers | 8 |
| `ChangeNickname` | ChangeNickname | 10 |
| `ManageNicknames` | ManageNicknames | 11 |
| `ViewChannel` | ViewChannel | 20 |
| `ReadMessageHistory` | ReadMessageHistory | 21 |
| `SendMessages` | SendMessage | 22 |
| `ManageMessages` | ManageMessages | 23 |
| `ManageThreads` | ManageMessages (Zrzur checks it to rename, archive and lock others' threads) | 23 |
| `PinMessages` | ManageMessages (Zrzur checks it to pin) | 23 |
| `ManageWebhooks` | ManageWebhooks | 24 |
| `CreateInstantInvite` | InviteOthers | 25 |
| `EmbedLinks` | SendEmbeds | 26 |
| `AttachFiles` | UploadFiles | 27 |
| `AddReactions` | React | 29 |
| `Connect` | Connect | 30 |
| `Speak` | Speak | 31 |
| `Stream` | Video | 32 |
| `MuteMembers` | MuteMembers | 33 |
| `DeafenMembers` | DeafenMembers | 34 |
| `MoveMembers` | MoveMembers | 35 |
| `MentionEveryone` | MentionEveryone | 37 |
| `BypassSlowmode` | BypassSlowmode | 39 |
| `ViewAuditLog` | ViewAuditLogs | 40 |
| `UseExternalEmojis` | UseExternalEmojis | 41 |
| `CreatePublicThreads` | CreateThreads | 43 |
| `SendMessagesInThreads` | SendMessageInThreads | 44 |
| `Administrator` | Administrator | 46 |
| `UseSoundboard` | UseSoundboard | 47 |
| `ManageEvents` | ManageEvents | 49 |
| `CreateEvents` | ManageEvents | 49 |

### Zrzur-only flags

| Name | Bit | What it allows |
|---|---|---|
| `ManagePermissions` | 2 | Change permissions of servers and channels. |
| `AssignRoles` | 9 | Give roles to members below you. On Discord this is part of Manage Roles. |
| `ChangeAvatar` | 12 | Change your own server avatar. |
| `RemoveAvatars` | 13 | Remove others' server avatars. |
| `Masquerade` | 28 | Post under another name and avatar. |
| `Video` | 32 | Share video (the same bit as `Stream`). |
| `Listen` | 36 | Hear others in voice. |
| `MentionRoles` | 38 | Mention roles. |
| `ManageJoinRequests` | 42 | Approve or reject requests to join. |
| `CreateForumPosts` | 45 | Start posts in forums. |
| `ManageSoundboard` | 48 | Add, change and remove soundboard sounds. |

### Discord flags Zrzur does not have

These are not in `PermissionFlagsBits`. Passing one by name to
`PermissionsBitField` (or to `permissionOverwrites.edit`) throws a
`RangeError` that says what to use instead. `UNSUPPORTED_PERMISSIONS` lists
them.

| Name | Instead |
|---|---|
| `SendTTSMessages` | Zrzur has no text-to-speech messages. |
| `PrioritySpeaker` | Zrzur has no priority speaker. |
| `UseVAD` | `Speak` covers it. |
| `RequestToSpeak` | Stages use raised hands without a permission. |
| `ViewGuildInsights` | No insights. |
| `UseApplicationCommands` | Every member may use commands. Hide one with `setDefaultMemberPermissions`. |
| `CreatePrivateThreads` | No private threads. |
| `UseExternalStickers` | No stickers. |
| `CreateGuildExpressions`, `ManageEmojisAndStickers` | Use `ManageGuildExpressions`. |
| `UseEmbeddedActivities` | No embedded activities. |
| `SendVoiceMessages` | No separate permission. |
| `SendPolls` | No separate permission. |
| `UseExternalApps` | No user-installed apps. |
| `UseExternalSounds` | Use `UseSoundboard`. |
| `ViewCreatorMonetizationAnalytics` | No monetization. |

## PermissionsBitField

```js
import { PermissionFlagsBits, PermissionsBitField } from "@zrzur/sdk/bot";

const perms = new PermissionsBitField([PermissionFlagsBits.SendMessages, "ViewChannel"]);
perms.has("SendMessages"); // true
perms.any(["BanMembers", "KickMembers"]); // false
perms.missing(["SendMessages", "AttachFiles"]); // ["AttachFiles"]
perms.add("AttachFiles").remove("ViewChannel");
perms.toArray(); // ["SendMessages", "AttachFiles"]
perms.serialize(); // { ManageChannels: false, ... }
```

| Member | Notes |
|---|---|
| `new PermissionsBitField(bits?)` | Takes names, bigints, numbers, decimal strings, other fields or lists of them. |
| `has(bits, checkAdmin = true)` | With `checkAdmin`, Administrator counts as every permission. |
| `any(bits, checkAdmin = true)` | |
| `missing(bits, checkAdmin = true)` | Names of the bits that are not set. |
| `add(...bits)`, `remove(...bits)` | On a frozen field they return a new field. |
| `toArray(checkAdmin = true)` | Names that share a bit are listed once, under the first name (`ManageMessages`, not `ManageThreads`). |
| `serialize(checkAdmin = true)` | Every name with `true` or `false`. |
| `equals(bits)`, `freeze()`, `bitfield`, `toJSON()` (a string), `valueOf()` | |
| `PermissionsBitField.Flags` | The same as `PermissionFlagsBits`. |
| `PermissionsBitField.All` | Every permission. |
| `PermissionsBitField.Default` | What a new member of a new server has in its channels. |
| `PermissionsBitField.resolve(bits)` | Turns any accepted input into a bigint. |

The 2.1.0 forms are unchanged: `Permissions` from `@zrzur/sdk/bot` has
Zrzur's names as numbers (`Permissions.SendMessage`), and `Permission` from
`@zrzur/sdk` has them as bigints.

## How Zrzur computes permissions

### Server-wide (`member.permissions`)

1. The server owner has every permission.
2. Start with the server's default permissions (what `@everyone` has).
3. Apply the member's roles one by one, **lowest role first**. Each role can allow and deny. A higher role is applied later, so it wins.
4. If the result has Administrator, the member has every permission.
5. A server mute takes Speak and Video. A server deafen takes Listen. This also applies to administrators.
6. A member in timeout keeps only ViewChannel and ReadMessageHistory (not an administrator).

Role order: on Zrzur every role has a **rank**. A **lower rank number is a
higher role**. Rank 0 is the top. See [Roles and members](roles-and-members.md).

### In a channel (`channel.permissionsFor(member)`)

1. The server owner has every permission.
2. If the server default plus the member's roles give Administrator, the member has every permission. Channel overrides can't take it away.
3. Otherwise start with the server's default permissions.
4. Apply the channel's default override (the `@everyone` override).
5. Apply the member's server roles, lowest first.
6. Apply the channel's overrides for those roles, lowest first.
7. Apply the channel's override for the member.
8. A member in timeout keeps only ViewChannel and ReadMessageHistory.
9. Without ViewChannel the member has nothing in the channel.

Note step 5: a role's server-wide allow beats an `@everyone` deny on the
channel. An override for the role on the channel beats both.

Threads use their parent channel's permissions.

### Reading permissions

```js
member.permissions; // server-wide, frozen PermissionsBitField
member.permissionsIn(channel); // in one channel
channel.permissionsFor(member); // the same
channel.permissionsFor(role); // what a role (or @everyone) gets in the channel
interaction.memberPermissions; // what the server computed for this interaction
```

`permissionsFor` returns `null` when the member or role is not cached.

## Permission overwrites

`channel.permissionOverwrites` changes Zrzur's channel overrides. Each
override is an allow / deny pair for a role, a member, or `@everyone`.

```js
// change some permissions, keep the rest; null goes back to inherit
await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false });
await channel.permissionOverwrites.edit(modRole, { SendMessages: true, ManageMessages: true, AddReactions: null });
await channel.permissionOverwrites.edit(member, { ViewChannel: true }, { reason: "Helper" });

// replace an override
await channel.permissionOverwrites.create(role, { ViewChannel: true, SendMessages: false });
await channel.permissionOverwrites.create(role, { allow: ["ViewChannel"], deny: ["SendMessages"] });

// remove (everything inherits again)
await channel.permissionOverwrites.delete(role);

// replace every override
await channel.permissionOverwrites.set([
  { id: guild.id, deny: [PermissionFlagsBits.ViewChannel] },
  { id: modRole.id, allow: [PermissionFlagsBits.ViewChannel] },
]);
```

- The target is a `Role`, a `GuildMember` or an id. The server's id (or `guild.roles.everyone`) is the `@everyone` override. A plain id is a role if the role is cached, otherwise a member. Pass `{ type: 0 }` (role) or `{ type: 1 }` (member) in the third argument to be sure.
- `permissionOverwrites.cache` is a `Collection` of `PermissionOverwrites` (`id`, `type`, `allow`, `deny`, `edit()`, `delete()`).
- `delete` stores an empty override. Zrzur keeps it; everything inherits.
- Categories have role and `@everyone` overrides only. A member override on a category throws.
- `channel.lockPermissions()` copies the category's permissions onto the channel. `channel.permissionsLocked` tells whether it follows them.

## Role permissions

```js
await role.setPermissions([PermissionFlagsBits.KickMembers, PermissionFlagsBits.BanMembers]);
await role.setPermissions(["SendMessages"], ["MentionEveryone"]); // Zrzur only: a second list denies
await role.edit({ permissions: ["ViewChannel", "SendMessages"] });

role.permissions; // what it allows
role.deniedPermissions; // Zrzur only: what it denies
```

`setPermissions(allow)` sets the allow list and clears the deny list,
unless you pass a deny list.

## @everyone

Zrzur has no `@everyone` role. The server's default permissions stand in
for it. `guild.roles.everyone` is a `Role` whose id is the server's id:

```js
const everyone = guild.roles.everyone;
everyone.permissions; // the server's default permissions
await everyone.setPermissions(PermissionsBitField.Default); // changes the server defaults
```

`everyone.edit()` only changes permissions; other changes are ignored. It
can't be deleted.

## Differences from Discord

- Different bits. A Discord permission number means another permission on Zrzur.
- Roles can deny server-wide, not only allow (`role.deniedPermissions`).
- Giving roles to members is `AssignRoles`, not `ManageRoles`.
- `ManageThreads` and `PinMessages` are Manage Messages. `CreateEvents` is Manage Events. `Stream` is Video.
- A server mute and deafen change server-wide permissions.
- Sixteen Discord flags do not exist (see above) and throw.
- `@everyone` is the server's default permissions, not a role.
- Masquerade is never given to bots by the server default.
