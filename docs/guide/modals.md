# Modals

A modal is a form. You open it as the first answer to a command or a
component with `interaction.showModal(modal)`. When the user sends it, a
`ModalSubmit` interaction arrives.

## A first form

```js
import { Events, LabelBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } from "@zrzur/sdk/bot";

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === "feedback") {
    const modal = new ModalBuilder()
      .setCustomId("feedback")
      .setTitle("Feedback")
      .addLabelComponents(
        new LabelBuilder()
          .setLabel("What do you think?")
          .setDescription("Be honest, we read everything.")
          .setTextInputComponent((input) =>
            input.setCustomId("text").setStyle(TextInputStyle.Paragraph).setMaxLength(1000),
          ),
      );
    await interaction.showModal(modal);
  }

  if (interaction.isModalSubmit() && interaction.customId === "feedback") {
    const text = interaction.fields.getTextInputValue("text");
    await interaction.reply({ content: `Thanks! You wrote: ${text}`, flags: MessageFlags.Ephemeral });
  }
});
```

`showModal` must be the first answer. You can't defer and then show a
modal, and you can't answer a submitted form with another form.

## ModalBuilder

| Method | Notes |
|---|---|
| `setCustomId(id)`, `setTitle(title)` | Both required. |
| `addLabelComponents(...labels)` | Labelled fields (the current discord.js form). |
| `addTextDisplayComponents(...texts)` | Paragraphs of text (`TextDisplayBuilder`). |
| `addComponents(...rows)`, `addActionRowComponents(...rows)` | The older form: rows with one `TextInputBuilder` each. The input's `setLabel` is the label. |
| `setComponents(...parts)`, `setLabelComponents(...labels)`, `spliceLabelComponents(i, n, ...labels)` | Replace parts. |

A form holds up to five fields.

## LabelBuilder

A label wraps one field and gives it a title and an optional line of help.

| Method | Field |
|---|---|
| `setLabel(text)` | Required. |
| `setDescription(text)`, `clearDescription()` | Help under the label. |
| `setTextInputComponent(input)` | `TextInputBuilder` |
| `setStringSelectMenuComponent(menu)` | `StringSelectMenuBuilder` |
| `setUserSelectMenuComponent(menu)` | `UserSelectMenuBuilder` |
| `setRoleSelectMenuComponent(menu)` | `RoleSelectMenuBuilder` |
| `setChannelSelectMenuComponent(menu)` | `ChannelSelectMenuBuilder` |
| `setMentionableSelectMenuComponent(menu)` | `MentionableSelectMenuBuilder` |
| `setCheckboxComponent(box)` | `CheckboxBuilder` |
| `setCheckboxGroupComponent(group)` | `CheckboxGroupBuilder` |
| `setRadioGroupComponent(group)` | `RadioGroupBuilder` |
| `setFileUploadComponent(upload)` | `FileUploadBuilder` |

`setTextInputComponent` and `setStringSelectMenuComponent` also take a
function that gets a new builder.

## Fields

### Text input

`TextInputBuilder` has `setCustomId` (required), `setStyle`
(`TextInputStyle.Short`, the default, or `.Paragraph`), `setPlaceholder`,
`setMinLength`, `setMaxLength`, `setValue` (pre-filled text) and
`setRequired`.

### Select menus

Every select menu builder works in a form, inside a label:

```js
new LabelBuilder()
  .setLabel("Topic")
  .setStringSelectMenuComponent((menu) =>
    menu.setCustomId("topic").addOptions({ label: "Bug", value: "bug" }, { label: "Idea", value: "idea" }),
  );
```

### Check box

One yes / no tick.

```js
import { CheckboxBuilder } from "@zrzur/sdk/bot";

new LabelBuilder().setLabel("Subscribe to news").setCheckboxComponent(new CheckboxBuilder().setCustomId("news").setDefault(false));
```

### Check box group

Any number of ticks.

```js
import { CheckboxGroupBuilder, CheckboxGroupOptionBuilder } from "@zrzur/sdk/bot";

new LabelBuilder().setLabel("Languages").setCheckboxGroupComponent(
  new CheckboxGroupBuilder()
    .setCustomId("langs")
    .setMinValues(1)
    .setMaxValues(3)
    .addOptions(
      new CheckboxGroupOptionBuilder().setLabel("Arabic").setValue("ar"),
      new CheckboxGroupOptionBuilder().setLabel("English").setValue("en"),
      { label: "German", value: "de" },
    ),
);
```

It has `setCustomId`, `setRequired`, `setMinValues`, `setMaxValues`,
`addOptions` and `setOptions`. Option builders have `setLabel`, `setValue`,
`setDescription` and `setDefault`.

### Radio group

Exactly one choice.

```js
import { RadioGroupBuilder, RadioGroupOptionBuilder } from "@zrzur/sdk/bot";

new LabelBuilder().setLabel("Size").setRadioGroupComponent(
  new RadioGroupBuilder()
    .setCustomId("size")
    .setRequired()
    .addOptions(
      new RadioGroupOptionBuilder().setLabel("Small").setValue("s"),
      new RadioGroupOptionBuilder().setLabel("Large").setValue("l"),
    ),
);
```

### File upload

```js
import { FileUploadBuilder } from "@zrzur/sdk/bot";

new LabelBuilder().setLabel("Screenshot").setFileUploadComponent(
  new FileUploadBuilder().setCustomId("shot").setMaxValues(2).setFileTypes("image", ".pdf"),
);
```

It has `setCustomId`, `setMinValues`, `setMaxValues`, `setRequired` and,
Zrzur only, `setFileTypes(...)`: `image`, `video`, `audio`, or extensions
such as `.pdf`.

## Reading the answers

`interaction.fields` reads a submitted form. Asking for a field the form
does not have throws a `TypeError`.

| Method | Returns |
|---|---|
| `getTextInputValue(id)` | `string` (empty when left blank) |
| `getStringSelectValues(id)` | `string[]` |
| `getSelectedUsers(id)`, `getSelectedRoles(id)`, `getSelectedChannels(id)`, `getSelectedMentionables(id)` | `string[]` of ids |
| `getCheckbox(id)` | `boolean` |
| `getCheckboxGroup(id)` | `string[]` of the ticked values |
| `getRadioGroup(id)` | the chosen value, or `null` |
| `getUploadedFiles(id)` | the uploaded files, as the API's file objects |
| `getField(id)` | the raw field `{ custom_id, value?, values?, checked? }` |
| `fields` | a `Map` of every field by id |

Uploaded files are the API's file objects. `Attachment` turns one into a
link:

```js
import { Attachment } from "@zrzur/sdk/bot";

const files = interaction.fields.getUploadedFiles("shot");
const links = files.map((file) => new Attachment(interaction.client, file).url);
```

2.1.0 short forms: `interaction.field(id)`, `interaction.fieldValues(id)`,
`interaction.fieldChecked(id)` and `interaction.fieldFiles(id)`.

## Waiting for the form

`awaitModalSubmit` waits for the next submitted form. `time` is required,
because Zrzur tells nobody when a user closes a form.

```js
await interaction.showModal(modal);
try {
  const submitted = await interaction.awaitModalSubmit({
    time: 120_000,
    filter: (i) => i.customId === "feedback" && i.user.id === interaction.user.id,
  });
  await submitted.reply({ content: "Got it!", flags: MessageFlags.Ephemeral });
} catch {
  // nobody sent the form in time
}
```

Always pass a `filter` that checks the user and the custom id. The wait sees
every submitted form the bot gets, not only the one you opened.

It rejects with `InteractionCollectorError` when the time runs out.

### The 2.1.0 short form

```js
await interaction.showModal({
  customId: "feedback",
  title: "Feedback",
  fields: [
    { type: "textInput", customId: "text", label: "What do you think?", style: "paragraph" },
    { type: "checkbox", customId: "news", label: "Subscribe to news" },
  ],
});

client.modal("feedback", (i) => i.reply(`Thanks: ${i.field("text")}`));
```

## Differences from Discord

- Selected users, roles, channels and mentionables come back as arrays of ids, not as collections of structures.
- `CheckboxBuilder`, `CheckboxGroupBuilder` and `RadioGroupBuilder` exist on Zrzur. `setFileTypes` on `FileUploadBuilder` is Zrzur only.
- `interaction.awaitModalSubmit` waits only for forms from the person who used that interaction. `client.awaitModalSubmit` sees every form, so filter it by user and custom id.
- The Zrzur app tells users that answers go to your bot and never to share passwords. Treat form answers as untrusted input.
