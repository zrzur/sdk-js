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
modal, and you can't answer a submitted form or an autocomplete with a
form. Forms work in servers and in DMs with the bot.

The person has until the opening interaction's token expires (15 minutes
after it was created) to send the form. Each form can be sent once. Nobody
is told when a person closes a form without sending it.

A form opened from a button or menu remembers that message. Its submit can
answer with `update` or `deferUpdate` to change the message;
`interaction.isFromMessage()` tells you whether that is the case.

## ModalBuilder

| Method | Notes |
|---|---|
| `setCustomId(id)`, `setTitle(title)` | Both required. |
| `addLabelComponents(...labels)` | Labelled fields (the current form). |
| `addTextDisplayComponents(...texts)` | Paragraphs of text (`TextDisplayBuilder`). |
| `addComponents(...rows)`, `addActionRowComponents(...rows)` | The older form: rows with one `TextInputBuilder` each. The input's `setLabel` is the label. |
| `setComponents(...parts)`, `setLabelComponents(...labels)`, `spliceLabelComponents(i, n, ...labels)` | Replace parts. |

The server checks every form:

| Limit | Value |
|---|---|
| Form `custom_id` | 1 to 100 characters |
| Title | 1 to 45 characters |
| Blocks (fields and text paragraphs) | 1 to 10 |
| Fields | 1 to 5 |
| Field label | 1 to 45 characters |
| Field description | 1 to 100 characters |
| Text of all paragraphs together | 4000 characters |
| Field `custom_id` | 1 to 100 characters, unique in the form |

Forms hold labelled fields, older-style rows with exactly one field, and
text. Buttons are not allowed. Fields cannot be disabled or restricted.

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
(`TextInputStyle.Short`, the default, or `.Paragraph`), `setPlaceholder`
(up to 100 characters), `setMinLength`, `setMaxLength` (up to 4000, the
default), `setValue` (pre-filled text, not longer than the maximum) and
`setRequired` (default `true`). In an older-style row the input needs its
own `setLabel` (1 to 45 characters). The server checks the length of what
the person typed.

### Select menus

Every select menu builder works in a form, inside a label. The same
limits as on messages apply (see [Components](components.md#select-menus)):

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

It has 1 to 10 options. `required` defaults to `true`. `minValues`
defaults to 1 when required, else 0, and must be at least 1 when required.
`maxValues` defaults to the number of options and cannot be more.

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

A radio group has 2 to 10 options and at most one default. `required`
defaults to `true`.

### File upload

```js
import { FileUploadBuilder } from "@zrzur/sdk/bot";

new LabelBuilder().setLabel("Screenshot").setFileUploadComponent(
  new FileUploadBuilder().setCustomId("shot").setMaxValues(2).setFileTypes("image", ".pdf"),
);
```

It has `setCustomId`, `setMinValues`, `setMaxValues`, `setRequired` and,
Zrzur only, `setFileTypes(...)`: `image`, `video`, `audio`, or extensions
such as `.pdf` (a dot and 1 to 15 letters or digits).

`maxValues` defaults to 1 and is at most 10. `required` defaults to `true`;
then `minValues` defaults to (and must be at least) 1. Up to 10 file types.
No file types means any file. The server checks each uploaded file's type
(`image`, `video` and `audio` by its content type, extensions by its name).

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
| `getUploadedFiles(id)` | the uploaded files, as the API's file objects (`_id`, `tag`, `filename`, `content_type`, `size`, …) |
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

`interaction.awaitModalSubmit` already waits only for forms from the person
who used that interaction. Still pass a `filter` that checks the custom id:
that person may send another of your forms. `client.awaitModalSubmit` sees
every form, so filter it by user and custom id too.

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

## Zrzur specifics

- Selected users, roles, channels and mentionables come back as arrays of ids, not as collections of structures.
- `CheckboxBuilder`, `CheckboxGroupBuilder` and `RadioGroupBuilder` exist on Zrzur. `setFileTypes` on `FileUploadBuilder` is Zrzur only.
- `interaction.awaitModalSubmit` waits only for forms from the person who used that interaction. `client.awaitModalSubmit` sees every form, so filter it by user and custom id.
- The server checks every answer against the form you opened (lengths, counts, options, file types) before your bot gets it.
- Selected users, roles, channels and uploaded files are also in `interaction.raw.modal.resolved`.
- The Zrzur app tells users that answers go to your bot and never to share passwords. Treat form answers as untrusted input.
