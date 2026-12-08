# Components

Components are buttons and menus on a message, plus layout blocks that
arrange a message. Only bots can send components. A webhook may send
components nobody can use (link buttons, text, images, files, separators,
containers). A webhook made by a bot may send any component; clicks then go
to that bot. People cannot send components.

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
| `setCustomId(id)` | Required, except on link buttons. 1 to 100 characters, unique within the message. |
| `setLabel(text)` | Up to 80 characters. A button needs a label or an emoji. |
| `setStyle(style)` | `ButtonStyle.Primary` (1), `Secondary` (2), `Success` (3), `Danger` (4), `Link` (5), or the names as strings. On the wire the style is the name. |
| `setEmoji(emoji)` | `"🎮"`, a custom emoji id, `"<:name:id>"`, or `{ id }` / `{ name }`. Sent as one string of up to 32 characters without spaces. |
| `setURL(url)` | Link buttons only. An `http` or `https` address, up to 512 characters, no spaces. |
| `setDisabled(disabled = true)` | |
| `setRestrict({ users, roles })` | Zrzur only. See below. |
| `ButtonBuilder.from(button)` | A builder from JSON or another builder. |

Link buttons have no custom id and send no interaction. They cannot be
restricted. Zrzur shows a warning before it opens a link, unless the reader
trusts the site. A disabled component sends no interaction either.

## Select menus

| Builder | Picks | Extra methods |
|---|---|---|
| `StringSelectMenuBuilder` | your options | `addOptions`, `setOptions`, `spliceOptions` |
| `UserSelectMenuBuilder` | users | `setDefaultUsers`, `addDefaultUsers` |
| `RoleSelectMenuBuilder` | roles | `setDefaultRoles`, `addDefaultRoles` |
| `MentionableSelectMenuBuilder` | users and roles | `setDefaultValues`, `addDefaultUsers`, `addDefaultRoles` |
| `ChannelSelectMenuBuilder` | channels | `setChannelTypes`, `addChannelTypes`, `setDefaultChannels`, `addDefaultChannels` |

Every menu has `setCustomId` (required), `setPlaceholder`, `setMinValues`,
`setMaxValues`, `setDisabled` and `setRestrict`. A menu always takes a whole
row.

`minValues` and `maxValues` both default to 1. They must satisfy
`0 <= minValues <= maxValues <= 25`, with `maxValues` at least 1. A string
menu cannot ask for more values than it has options.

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
`setEmoji` and `setDefault`. A string menu has 1 to 25 options. Label,
value and description are each 1 to 100 characters on one line. Values are
unique. Options marked default count against `maxValues`.

Channel menus can be limited to `ChannelType.GuildText` and
`ChannelType.GuildVoice` only. Other types throw. On the wire these are
`channel_types: ["Text", "Voice"]`.

Default values for user, role, mentionable and channel menus are ids: up
to 25, no repeats, and no more than `maxValues`.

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
it. Anyone in `users`, or anyone with one of the `roles`, may use it. Empty
lists mean everyone who can see the message. Each list holds up to 25 ids.
Menus have `setRestrict` too. Link buttons and form fields cannot be
restricted.

## Layout blocks

Layout blocks arrange text, media, separators and buttons in a message. On
Zrzur, text, embeds and blocks can be mixed in any message, so `MessageFlags.IsComponentsV2` is not
needed. It is accepted and changes nothing.

| Builder | Wire block | Methods |
|---|---|---|
| `TextDisplayBuilder` | Text | `setContent(markdown)` |
| `SectionBuilder` | Section | `addTextDisplayComponents(...)` (1 to 3), `setButtonAccessory(button)` or `setThumbnailAccessory(thumbnail)` (one, not both) |
| `ThumbnailBuilder` | (inside a section) | `setURL`, `setDescription` (alt text, up to 1024 characters), `setSpoiler` |
| `SeparatorBuilder` | Separator | `setDivider(bool)`, `setSpacing(SeparatorSpacingSize.Small or .Large)`. Defaults: a line, small spacing. |
| `MediaGalleryBuilder` | Gallery | `addItems(...)` (1 to 10), `spliceItems` |
| `MediaGalleryItemBuilder` | (one image) | `setURL`, `setDescription`, `setSpoiler` |
| `FileBuilder` | File | `setURL("attachment://name")`, `setSpoiler` |
| `ContainerBuilder` | Container | `addTextDisplayComponents`, `addSectionComponents`, `addSeparatorComponents`, `addMediaGalleryComponents`, `addFileComponents`, `addActionRowComponents`, `setAccentColor`, `setSpoiler`. Holds at least one block. |

`ComponentType` gives these numbers in the SDK: `ActionRow` 1, `Button` 2,
`StringSelect` 3, `TextInput` 4, `UserSelect` 5, `RoleSelect` 6,
`MentionableSelect` 7, `ChannelSelect` 8, `Section` 9, `TextDisplay` 10,
`Thumbnail` 11, `MediaGallery` 12, `File` 13, `Separator` 14,
`Container` 17, `Label` 18, `FileUpload` 19. On the wire every block and
component has a name as its `type` instead: `ActionRow`, `Text`,
`Section`, `Gallery`, `File`, `Separator`, `Container`, `Button`,
`StringSelect`, and so on. Apps skip block types they do not know.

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
only shows a file of the same message. Interaction answers carry no files,
so blocks there can only use web addresses.

Colors (`setAccentColor`) take a number (`0xE0195F`), `"#E0195F"` or
`[r, g, b]`. On the wire the color is `accent: "#RRGGBB"`.

Text in blocks is Markdown, shown like message text, never as HTML.

## Limits

The server checks these when a message is sent or edited:

| Limit | Value |
|---|---|
| Rows at the top level, and rows in one container | 5 |
| Buttons per row | 1 to 5, or one menu alone |
| Components per message (every block and component, nested ones included) | 40 |
| Options per string menu | 1 to 25 |
| Values picked at once (`maxValues`) | 25 |
| Default values | 25 |
| `custom_id` | 1 to 100 characters, unique within the message |
| Button label | 80 characters |
| Emoji | 32 characters, no spaces |
| Link and image URL | 512 characters, `http` or `https` |
| Menu option label, value and description | 1 to 100 characters each, one line |
| Placeholder | 150 characters, one line |
| All text of all text blocks and sections together | 4000 characters |
| Image description | 1024 characters |
| Gallery items | 1 to 10 |
| Text displays in a section | 1 to 3 |
| `restrict` users, `restrict` roles | 25 ids each |
| Containers | not inside another container, not empty |

No text may hold control characters (line breaks are fine except on
one-line fields). A message with mistakes is refused with
`FailedValidation` and the reason.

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
| `componentType` | `ComponentType.Button`, `.StringSelect`, … (or the name, `"Button"`) |
| `interactionType` | `"Component"` (the default) or `"ModalSubmit"`. |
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

In TypeScript, the listener arguments of `collector.on(...)` are not typed.
Annotate them yourself, for example `(i: Interaction) => …`.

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
- Text, embeds and layout blocks mix freely in one message.
- Webhooks may send only components nobody can use, unless a bot made the webhook.
- Premium buttons (SKUs) do not exist.
- After a restart, `interaction.message.components` is empty until you fetch the message.
