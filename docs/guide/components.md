# Components

Components are buttons and menus on a message, plus layout blocks that
arrange a message. Only bots can send components.

Everywhere a message takes `components`, it takes builders, the wire JSON,
or the 2.1.0 short objects.

## Buttons

```js
import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from "@zrzur/sdk/bot";

const row = new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId("yes").setLabel("Yes").setStyle(ButtonStyle.Success),
  new ButtonBuilder().setCustomId("no").setLabel("No").setStyle(ButtonStyle.Danger),
  new ButtonBuilder().setLabel("Docs").setStyle(ButtonStyle.Link).setURL("https://zrzur.com"),
);

await channel.send({ content: "Are you sure?", components: [row] });
```

| Method | Notes |
|---|---|
| `setCustomId(id)` | Required, except on link buttons. |
| `setLabel(text)` | A button needs a label or an emoji. |
| `setStyle(style)` | `ButtonStyle.Primary`, `Secondary`, `Success`, `Danger`, `Link` (or the names as strings). |
| `setEmoji(emoji)` | `"🎮"`, a custom emoji id, `"<:name:id>"`, or `{ id }` / `{ name }`. |
| `setURL(url)` | Link buttons only. `http` or `https`. |
| `setDisabled(disabled = true)` | |
| `setRestrict({ users, roles })` | Zrzur only. See below. |
| `ButtonBuilder.from(button)` | A builder from JSON or another builder. |

Link buttons have no custom id and send no interaction. Zrzur shows a
warning before it opens a link, unless the reader trusts the site.

## Select menus

| Builder | Picks | Extra methods |
|---|---|---|
| `StringSelectMenuBuilder` | your options | `addOptions`, `setOptions`, `spliceOptions` |
| `UserSelectMenuBuilder` | users | `setDefaultUsers`, `addDefaultUsers` |
| `RoleSelectMenuBuilder` | roles | `setDefaultRoles`, `addDefaultRoles` |
| `MentionableSelectMenuBuilder` | users and roles | `setDefaultValues`, `addDefaultUsers`, `addDefaultRoles` |
| `ChannelSelectMenuBuilder` | channels | `setChannelTypes`, `addChannelTypes`, `setDefaultChannels`, `addDefaultChannels` |

Every menu has `setCustomId` (required), `setPlaceholder`, `setMinValues`,
`setMaxValues`, `setDisabled` and `setRestrict`.

```js
import { ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } from "@zrzur/sdk/bot";

const menu = new StringSelectMenuBuilder()
  .setCustomId("starter")
  .setPlaceholder("Pick a starter")
  .addOptions(
    new StringSelectMenuOptionBuilder().setLabel("Fire").setValue("fire").setEmoji("🔥"),
    new StringSelectMenuOptionBuilder().setLabel("Water").setValue("water").setDescription("Calm and strong"),
    { label: "Grass", value: "grass" },
  );

await channel.send({ content: "Choose:", components: [new ActionRowBuilder().addComponents(menu)] });
```

`StringSelectMenuOptionBuilder` has `setLabel`, `setValue`, `setDescription`,
`setEmoji` and `setDefault`.

Channel menus can be limited to `ChannelType.GuildText` and
`ChannelType.GuildVoice` only. Other types throw.

Default values for user, role, mentionable and channel menus are ids.

## Action rows

`ActionRowBuilder` holds up to 5 buttons, or one menu. It has
`addComponents`, `setComponents`, `spliceComponents` and
`ActionRowBuilder.from(row)`, which reads a row from a received message:

```js
const rows = interaction.message.components.map((row) => ActionRowBuilder.from(row));
rows[0].components[0].setDisabled(true);
await interaction.update({ components: rows });
```

Loose buttons and menus (not in a row) are packed into rows for you: up to
5 buttons per row, one menu per row.

## Zrzur only: restrict who may use a component

```js
new ButtonBuilder()
  .setCustomId("approve")
  .setLabel("Approve")
  .setStyle(ButtonStyle.Primary)
  .setRestrict({ roles: [moderatorRoleId], users: [ownerId] });
```

It limits the component to those users and roles, and the server enforces
it. Menus have `setRestrict` too.

## Layout blocks

Layout blocks arrange text, media, separators and buttons in a message. On
Zrzur, text, embeds and blocks can be mixed in any message, so `MessageFlags.IsComponentsV2` is not
needed. It is accepted and changes nothing.

| Builder | Wire block | Methods |
|---|---|---|
| `TextDisplayBuilder` | Text | `setContent(markdown)` |
| `SectionBuilder` | Section | `addTextDisplayComponents(...)` (1 to 3), `setButtonAccessory(button)`, `setThumbnailAccessory(thumbnail)` |
| `ThumbnailBuilder` | (inside a section) | `setURL`, `setDescription`, `setSpoiler` |
| `SeparatorBuilder` | Separator | `setDivider(true)`, `setSpacing(SeparatorSpacingSize.Small or .Large)` |
| `MediaGalleryBuilder` | Gallery | `addItems(...)` (1 to 10), `spliceItems` |
| `MediaGalleryItemBuilder` | (one image) | `setURL`, `setDescription`, `setSpoiler` |
| `FileBuilder` | File | `setURL("attachment://name")`, `setSpoiler` |
| `ContainerBuilder` | Container | `addTextDisplayComponents`, `addSectionComponents`, `addSeparatorComponents`, `addMediaGalleryComponents`, `addFileComponents`, `addActionRowComponents`, `setAccentColor`, `setSpoiler` |

Each `add…` method takes builders or functions that get a new builder.

```js
import {
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  FileBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from "@zrzur/sdk/bot";

const card = new ContainerBuilder()
  .setAccentColor(0xe0195f)
  .addTextDisplayComponents((t) => t.setContent("## Weekly report"))
  .addSectionComponents((s) =>
    s
      .addTextDisplayComponents((t) => t.setContent("New members: **42**"))
      .setButtonAccessory((b) => b.setCustomId("details").setLabel("Details").setStyle(ButtonStyle.Secondary)),
  )
  .addSeparatorComponents((sep) => sep.setDivider(true))
  .addMediaGalleryComponents((g) => g.addItems((i) => i.setURL("https://example.com/chart.png")))
  .addFileComponents((f) => f.setURL("attachment://report.pdf"));

await channel.send({
  components: [card],
  files: [new AttachmentBuilder("./report.pdf", { name: "report.pdf" })],
});
```

Images are web addresses (loaded through Zrzur's media proxy) or
`attachment://name` for a file sent with the same message. A `FileBuilder`
only shows a file of the same message.

Colors (`setAccentColor`) take a number (`0xE0195F`), `"#E0195F"` or
`[r, g, b]`.

## Limits

| Limit | Value |
|---|---|
| Rows per message (per level) | 5 |
| Buttons per row | 5 |
| Components per message | 40 |
| Options per string menu | 25 (at least 1) |
| Values picked at once (`maxValues`) | 25 |
| Default values | 25 |
| `custom_id` | 100 characters |
| Button label | 80 characters |
| Menu option label, value and description | 100 characters each |
| Placeholder | 150 characters |
| Text in blocks | 4000 characters |
| Gallery items | 1 to 10 |
| Text displays in a section | 1 to 3 |
| Containers | not inside another container |

The SDK checks menus when the message is built (option counts, lengths,
duplicate values, min and max), so mistakes throw before the request.

## Component collectors

A collector gathers clicks and choices on a message, without a global
`interactionCreate` handler.

```js
import { ComponentType, MessageFlags } from "@zrzur/sdk/bot";

const message = await channel.send({ content: "Vote!", components: [row] });

const collector = message.createMessageComponentCollector({
  componentType: ComponentType.Button,
  time: 60_000,
});

collector.on("collect", async (i) => {
  await i.reply({ content: `You voted ${i.customId}`, flags: MessageFlags.Ephemeral });
});

collector.on("end", (collected, reason) => {
  console.log(`${collected.size} votes, ended by ${reason}`);
});
```

Wait for one click:

```js
try {
  const click = await message.awaitMessageComponent({
    filter: (i) => i.user.id === interaction.user.id,
    time: 30_000,
  });
  await click.update({ content: `You chose ${click.customId}`, components: [] });
} catch {
  await message.edit({ content: "No answer in time.", components: [] });
}
```

`awaitMessageComponent` rejects with `InteractionCollectorError` (its
`reason` is `time`, `idle`, …) when nothing was collected.

Where collectors exist:

- `message.createMessageComponentCollector()`, `message.awaitMessageComponent()`
- `channel.createMessageComponentCollector()`, `channel.awaitMessageComponent()` (the whole channel)
- `client.createMessageComponentCollector()`, `client.awaitMessageComponent()` (every message; pass `message` or `channelId`)
- the `InteractionResponse` from `interaction.reply()` has both too. For a private answer it collects the same user's clicks on private messages in that channel.

| Option | Meaning |
|---|---|
| `filter(interaction, collected)` | Return `false` to skip. Skipped interactions are not answered for you. |
| `componentType` | `ComponentType.Button`, `.StringSelect`, … |
| `time` | End after this many milliseconds. |
| `idle` | End after this many milliseconds without a collected interaction. |
| `max` | End after this many collected interactions. |
| `maxComponents` | End after this many distinct collected interactions. |
| `maxUsers` | End after this many different people. |
| `message`, `channelId` | Limit to one message or channel. |

Events: `collect` (interaction), `ignore` (skipped by the filter) and `end`
(collected, reason). End reasons: `time`, `idle`, `limit`,
`componentLimit`, `userLimit`, `messageDelete`, `channelDelete`,
`clientDestroy`, `user` (you called `stop()`), or what you passed to
`stop(reason)`.

A collector without `time` or `idle` runs until it is stopped. It also
supports `for await (const [id, interaction] of collector)`, `next()`,
`resetTimer()` and `checkEnd()`.

### The 2.1.0 short objects

```js
await client.send(channelId, {
  content: "Pick one",
  components: [
    { type: "button", label: "A", customId: "a" },
    { type: "button", style: "link", label: "Docs", url: "https://zrzur.com" },
    { type: "select", customId: "s", options: [{ label: "One", value: "1" }] },
  ],
});
```

## Zrzur specifics

- `MessageFlags.IsComponentsV2` is not needed and changes nothing.
- Channel menus filter by text and voice only.
- `setRestrict` is Zrzur only: the server limits who may use a component.
- Premium buttons (SKUs) do not exist.
- After a restart, `interaction.message.components` is empty until you fetch the message.
