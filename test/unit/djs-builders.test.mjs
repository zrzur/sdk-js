// discord.js-style builders: commands, embeds, layout blocks, form fields.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ActionRowBuilder,
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  CheckboxBuilder,
  CheckboxGroupBuilder,
  CheckboxGroupOptionBuilder,
  Colors,
  ContainerBuilder,
  ContextMenuCommandBuilder,
  EmbedBuilder,
  FileBuilder,
  FileUploadBuilder,
  InteractionContextType,
  LabelBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  Permissions,
  RadioGroupBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  SlashCommandBuilder,
  SlashCommandStringOption,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThumbnailBuilder,
  contextCommand,
  resetUnsupportedWarnings,
  toCommandJSON,
} from "../../lib/bot/index.js";

function captureWarnings(run) {
  const warnings = [];
  const original = process.emitWarning;
  process.emitWarning = (message, options) => warnings.push({ message, options });
  try {
    resetUnsupportedWarnings();
    run();
  } finally {
    process.emitWarning = original;
  }
  return warnings;
}

// --- commands ----------------------------------------------------------------

test("the discord.js style and the short style give the same command", () => {
  const long = new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Ban a member")
    .setDescriptionLocalizations({ ar: "حظر عضو" })
    .addStringOption((o) => o.setName("reason").setDescription("Why").setMaxLength(200))
    .addUserOption((o) => o.setName("member").setDescription("Who").setRequired(true))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .toJSON();
  const short = new SlashCommandBuilder("ban", "Ban a member")
    .describe({ ar: "حظر عضو" })
    .string("reason", "Why", { maxLength: 200 })
    .user("member", "Who", { required: true })
    .permissions(Permissions.BanMembers)
    .toJSON();
  const strip = (json) => JSON.parse(JSON.stringify(json));
  assert.deepEqual(strip(long), strip(short));
  assert.equal(long.type, "ChatInput");
  assert.equal(long.options[0].name, "member", "required options come first");
  assert.equal(long.default_member_permissions, 2 ** 7);
});

test("every option type, choices, ranges, autocomplete and localizations", () => {
  const json = new SlashCommandBuilder()
    .setName("all")
    .setDescription("All options")
    .setNameLocalization("ar", "الكل")
    .addStringOption((o) =>
      o
        .setName("colour")
        .setDescription("Pick")
        .addChoices({ name: "Red", value: "red" }, { name: "Blue", value: "blue" })
        .setNameLocalization("ar", "لون"),
    )
    .addIntegerOption((o) => o.setName("count").setDescription("n").setMinValue(1).setMaxValue(10))
    .addNumberOption((o) => o.setName("ratio").setDescription("r").setAutocomplete(true))
    .addBooleanOption((o) => o.setName("private").setDescription("p"))
    .addChannelOption((o) =>
      o.setName("where").setDescription("w").addChannelTypes(ChannelType.GuildText, ChannelType.GuildVoice),
    )
    .addRoleOption((o) => o.setName("role").setDescription("r"))
    .addMentionableOption((o) => o.setName("who").setDescription("w"))
    .addAttachmentOption((o) => o.setName("file").setDescription("f"))
    .setNSFW(true)
    .toJSON();
  assert.deepEqual(
    json.options.map((o) => o.type),
    ["String", "Integer", "Number", "Boolean", "Channel", "Role", "Mentionable", "Attachment"],
  );
  assert.deepEqual(json.options[0].choices, [
    { name: "Red", value: "red" },
    { name: "Blue", value: "blue" },
  ]);
  assert.deepEqual(json.options[0].name_localizations, { ar: "لون" });
  assert.equal(json.options[1].min_value, 1);
  assert.equal(json.options[1].max_value, 10);
  assert.equal(json.options[2].autocomplete, true);
  assert.deepEqual(json.options[4].channel_types, ["Text", "Voice"]);
  assert.deepEqual(json.name_localizations, { ar: "الكل" });
  assert.equal(json.nsfw, true);
});

test("an option builder can be passed directly, and mistakes are caught early", () => {
  const option = new SlashCommandStringOption().setName("q").setDescription("Query");
  const json = new SlashCommandBuilder().setName("s").setDescription("d").addStringOption(option).toJSON();
  assert.equal(json.options[0].name, "q");
  assert.throws(
    () => new SlashCommandStringOption().setName("x").setDescription("y").addChoices({ name: "a", value: "a" }).setAutocomplete(true),
    /choices or autocomplete/,
  );
  assert.throws(() => new SlashCommandBuilder().setDescription("x").toJSON(), /setName/);
  assert.throws(() => new SlashCommandBuilder().setName("x").toJSON(), /setDescription/);
  assert.throws(
    () => new SlashCommandBuilder().setName("x").setDescription("y").addStringOption((o) => o.setName("a")),
    /setDescription/,
  );
  assert.throws(
    () =>
      new SlashCommandBuilder()
        .setName("x")
        .setDescription("y")
        .addChannelOption((o) => o.setName("c").setDescription("c").addChannelTypes(ChannelType.GuildForum)),
    /text .* and voice/,
  );
  const many = new SlashCommandBuilder().setName("x").setDescription("y");
  for (let i = 0; i < 25; i++) many.addBooleanOption((o) => o.setName(`o${i}`).setDescription("d"));
  assert.throws(() => many.addBooleanOption((o) => o.setName("z").setDescription("d")), /25 options/);
  assert.throws(
    () =>
      new SlashCommandBuilder()
        .setName("x")
        .setDescription("y")
        .addBooleanOption((o) => o.setName("a").setDescription("d"))
        .addBooleanOption((o) => o.setName("a").setDescription("d")),
    /Two options/,
  );
});

test("sub-commands and groups, in both styles", () => {
  const long = new SlashCommandBuilder()
    .setName("config")
    .setDescription("Settings")
    .addSubcommandGroup((g) =>
      g
        .setName("roles")
        .setDescription("Roles")
        .addSubcommand((s) =>
          s.setName("add").setDescription("Add").addRoleOption((o) => o.setName("role").setDescription("r").setRequired(true)),
        ),
    )
    .addSubcommand((s) => s.setName("show").setDescription("Show"))
    .toJSON();
  const short = new SlashCommandBuilder("config", "Settings")
    .subcommandGroup("roles", "Roles", (g) => g.subcommand("add", "Add", (s) => s.role("role", "r", { required: true })))
    .subcommand("show", "Show")
    .toJSON();
  const strip = (json) => JSON.parse(JSON.stringify(json));
  assert.deepEqual(strip(long), strip(short));
  assert.equal(long.options[0].type, "SubCommandGroup");
  assert.equal(long.options[0].options[0].type, "SubCommand");
  assert.equal(long.options[0].options[0].options[0].type, "Role");
});

test("setDefaultMemberPermissions takes bigints, numbers, strings, fields and null", () => {
  const make = (p) => new SlashCommandBuilder().setName("a").setDescription("b").setDefaultMemberPermissions(p).toJSON();
  assert.equal(make(PermissionFlagsBits.ManageGuild).default_member_permissions, 2);
  assert.equal(make(2).default_member_permissions, 2);
  assert.equal(make("2").default_member_permissions, 2);
  assert.equal(make({ bitfield: 2n }).default_member_permissions, 2);
  assert.equal(make(null).default_member_permissions, null);
  assert.equal(make(0n).default_member_permissions, 0);
});

test("setContexts, setIntegrationTypes and setDMPermission warn once and send nothing", () => {
  let json;
  const warnings = captureWarnings(() => {
    json = new SlashCommandBuilder()
      .setName("a")
      .setDescription("b")
      .setContexts(InteractionContextType.Guild)
      .setIntegrationTypes(0)
      .setDMPermission(false)
      .setDMPermission(false)
      .toJSON();
  });
  assert.equal(warnings.length, 3);
  assert.ok(warnings.every((w) => w.options.code === "ZRZUR_UNSUPPORTED"));
  assert.ok(!("contexts" in json) && !("dm_permission" in json));
});

test("context menu commands", () => {
  const user = new ContextMenuCommandBuilder()
    .setName("Report")
    .setType(ApplicationCommandType.User)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .toJSON();
  assert.deepEqual(user, {
    type: "User",
    name: "Report",
    default_member_permissions: Number(PermissionFlagsBits.ManageMessages),
  });
  assert.equal(new ContextMenuCommandBuilder().setName("Quote").setType(3).toJSON().type, "Message");
  assert.throws(() => new ContextMenuCommandBuilder().setName("x").toJSON(), /setType/);
  assert.throws(() => new ContextMenuCommandBuilder().setType(1), RangeError);
  assert.deepEqual(contextCommand("Message", "Quote"), { type: "Message", name: "Quote", name_localizations: undefined });
});

test("command JSON copied from Discord is fixed up", () => {
  let json;
  const warnings = captureWarnings(() => {
    json = toCommandJSON({
      type: 1,
      name: "ping",
      description: "Pong",
      dm_permission: false,
      contexts: [0],
      default_member_permissions: "8",
      options: [
        { type: 3, name: "text", description: "t" },
        { type: 1, name: "sub", description: "s", options: [{ type: 7, name: "c", description: "c", channel_types: [0, 2] }] },
      ],
    });
  });
  assert.equal(json.type, "ChatInput");
  assert.equal(json.default_member_permissions, 8);
  assert.equal(json.options[0].type, "String");
  assert.equal(json.options[1].type, "SubCommand");
  assert.equal(json.options[1].options[0].type, "Channel");
  assert.deepEqual(json.options[1].options[0].channel_types, ["Text", "Voice"]);
  assert.ok(!("dm_permission" in json) && !("contexts" in json));
  assert.equal(warnings.length, 2);
  assert.equal(ApplicationCommandOptionType.String, "String");
  assert.equal(ApplicationCommandOptionType.Subcommand, "SubCommand");
});

// --- embeds ------------------------------------------------------------------

test("EmbedBuilder takes discord.js's setters", () => {
  const time = new Date("2026-01-01T00:00:00Z");
  const json = new EmbedBuilder()
    .setTitle("Welcome")
    .setDescription("Read the rules")
    .setURL("https://zrzur.com")
    .setColor(0xe0195f)
    .setAuthor({ name: "Zrzur", iconURL: "https://zrzur.com/a.png", url: "https://zrzur.com" })
    .setFooter({ text: "Footer", iconURL: "https://zrzur.com/f.png" })
    .setTimestamp(time)
    .setImage("https://zrzur.com/big.png")
    .setThumbnail("https://zrzur.com/small.png")
    .addFields({ name: "A", value: "1", inline: true }, { name: "B", value: "2" })
    .toJSON();
  assert.deepEqual(json, {
    title: "Welcome",
    description: "Read the rules",
    url: "https://zrzur.com",
    colour: "#E0195F",
    author: { name: "Zrzur", icon_url: "https://zrzur.com/a.png", url: "https://zrzur.com" },
    footer: { text: "Footer", icon_url: "https://zrzur.com/f.png" },
    timestamp: time.toISOString(),
    image_url: "https://zrzur.com/big.png",
    thumbnail_url: "https://zrzur.com/small.png",
    fields: [
      { name: "A", value: "1", inline: true },
      { name: "B", value: "2" },
    ],
  });
});

test("colours, null to clear, attachment images and field splicing", () => {
  assert.equal(new EmbedBuilder().setColor(Colors.Red).toJSON().colour, "#ED4245");
  assert.equal(new EmbedBuilder().setColor("#00ff00").toJSON().colour, "#00FF00");
  assert.equal(new EmbedBuilder().setColor([255, 0, 0]).toJSON().colour, "#FF0000");
  assert.throws(() => new EmbedBuilder().setColor(0x1000000), RangeError);
  assert.equal(new EmbedBuilder().setTitle("x").setTitle(null).toJSON().title, undefined);
  const withFile = new EmbedBuilder().setImage("attachment://chart.png").setThumbnail("attachment://icon.png").toJSON();
  assert.equal(withFile.media, "attachment://chart.png");
  assert.equal(withFile.thumbnail, "attachment://icon.png");
  const spliced = new EmbedBuilder()
    .addFields({ name: "a", value: "1" }, { name: "c", value: "3" })
    .spliceFields(1, 0, { name: "b", value: "2" })
    .toJSON();
  assert.deepEqual(spliced.fields.map((f) => f.name), ["a", "b", "c"]);
  assert.deepEqual(
    new EmbedBuilder().addFields({ name: "a", value: "1" }).setFields({ name: "z", value: "9" }).toJSON().fields,
    [{ name: "z", value: "9" }],
  );
  assert.throws(() => new EmbedBuilder().setTitle("x".repeat(257)), /title/);
  assert.throws(() => new EmbedBuilder().setImage("ftp://x"), /http/);
});

test("EmbedBuilder.from reads Zrzur and Discord shapes, and .data shows the JSON", () => {
  const discord = EmbedBuilder.from({
    title: "T",
    color: 0xff0000,
    image: { url: "https://x.test/i.png" },
    author: { name: "A", icon_url: "https://x.test/a.png" },
    footer: { text: "F" },
    fields: [{ name: "n", value: "v" }],
  });
  assert.equal(discord.data.colour, "#FF0000");
  assert.equal(discord.data.image_url, "https://x.test/i.png");
  assert.equal(discord.data.author.icon_url, "https://x.test/a.png");
  const copy = EmbedBuilder.from(discord).setTitle("U");
  assert.equal(copy.data.title, "U");
  assert.equal(discord.data.title, "T");
  // the 2.1.0 names still work
  assert.deepEqual(new EmbedBuilder().title("x").colour("red").toJSON(), { title: "x", colour: "red" });
});

// --- layout blocks -------------------------------------------------------------

test("containers, sections, separators, galleries and files become Zrzur blocks", () => {
  const container = new ContainerBuilder()
    .setAccentColor(0x9075ff)
    .addTextDisplayComponents((t) => t.setContent("# Title"))
    .addSeparatorComponents((s) => s.setDivider(false).setSpacing(SeparatorSpacingSize.Large))
    .addSectionComponents((s) =>
      s
        .addTextDisplayComponents((t) => t.setContent("Line"))
        .setButtonAccessory((b) => b.setCustomId("go").setLabel("Go").setStyle(ButtonStyle.Primary)),
    )
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent("With image"))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL("https://x.test/t.png").setDescription("alt")),
    )
    .addMediaGalleryComponents((g) =>
      g.addItems(
        (i) => i.setURL("https://x.test/1.png"),
        new MediaGalleryItemBuilder().setURL("attachment://2.png").setSpoiler(),
      ),
    )
    .addFileComponents((f) => f.setURL("attachment://report.pdf"))
    .addActionRowComponents((r) =>
      r.addComponents(new ButtonBuilder().setURL("https://zrzur.com").setLabel("Site").setStyle(ButtonStyle.Link)),
    )
    .toJSON();
  assert.deepEqual(container, {
    type: "Container",
    accent: "#9075FF",
    components: [
      { type: "Text", content: "# Title" },
      { type: "Separator", divider: false, spacing: "Large" },
      {
        type: "Section",
        text: ["Line"],
        button: { type: "Button", custom_id: "go", label: "Go", style: "Primary", emoji: undefined },
      },
      {
        type: "Section",
        text: ["With image"],
        thumbnail: { url: "https://x.test/t.png", description: "alt" },
      },
      {
        type: "Gallery",
        items: [{ url: "https://x.test/1.png" }, { attachment: "attachment://2.png", spoiler: true }],
      },
      { type: "File", attachment: "attachment://report.pdf" },
      {
        type: "ActionRow",
        components: [{ type: "Button", url: "https://zrzur.com", label: "Site", style: "Link", emoji: undefined }],
      },
    ],
  });
  assert.equal(MessageFlags.IsComponentsV2, 1 << 15);
  assert.throws(() => new MediaGalleryBuilder().toJSON(), /1 to 10/);
  assert.throws(() => new SectionBuilder().toJSON(), /1 to 3/);
  assert.throws(() => new FileBuilder().setURL("https://x.test/a"), /attachment:/);
  assert.deepEqual(new SeparatorBuilder().toJSON(), { type: "Separator" });
});

// --- forms ------------------------------------------------------------------------

test("labels hold every kind of form field", () => {
  const modal = new ModalBuilder()
    .setCustomId("survey")
    .setTitle("Survey")
    .addTextDisplayComponents(new TextDisplayBuilder().setContent("Thanks!"))
    .addLabelComponents(
      new LabelBuilder()
        .setLabel("Name")
        .setTextInputComponent((t) => t.setCustomId("name").setStyle(TextInputStyle.Short)),
      new LabelBuilder()
        .setLabel("Agree")
        .setCheckboxComponent(new CheckboxBuilder().setCustomId("agree").setDefault(false)),
      new LabelBuilder()
        .setLabel("Pets")
        .setDescription("Pick any")
        .setCheckboxGroupComponent(
          new CheckboxGroupBuilder()
            .setCustomId("pets")
            .setMaxValues(2)
            .addOptions(
              new CheckboxGroupOptionBuilder().setLabel("Cat").setValue("cat"),
              { label: "Dog", value: "dog" },
            ),
        ),
      new LabelBuilder()
        .setLabel("Size")
        .setRadioGroupComponent(new RadioGroupBuilder().setCustomId("size").addOptions({ label: "S", value: "s" })),
      new LabelBuilder()
        .setLabel("Photo")
        .setFileUploadComponent(new FileUploadBuilder().setCustomId("photo").setMaxValues(1).setFileTypes("image")),
    )
    .toJSON();
  assert.equal(modal.components.length, 6);
  assert.deepEqual(modal.components[2], {
    type: "Field",
    label: "Agree",
    description: undefined,
    component: { type: "Checkbox", custom_id: "agree", default: false },
  });
  assert.equal(modal.components[3].component.type, "CheckboxGroup");
  assert.deepEqual(modal.components[3].component.options.map((o) => o.value), ["cat", "dog"]);
  assert.equal(modal.components[4].component.type, "RadioGroup");
  assert.deepEqual(modal.components[5].component, {
    type: "FileUpload",
    custom_id: "photo",
    max_values: 1,
    file_types: ["image"],
  });
  assert.throws(() => new RadioGroupBuilder().setCustomId("x").toJSON(), /one option/);
  assert.throws(() => new CheckboxBuilder().toJSON(), /setCustomId/);
});

test("the deprecated discord.js modal form (rows of text inputs) still works", () => {
  const modal = new ModalBuilder()
    .setCustomId("m")
    .setTitle("T")
    .addActionRowComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("a").setLabel("A").setStyle(TextInputStyle.Paragraph)),
    )
    .toJSON();
  assert.equal(modal.components[0].type, "ActionRow");
  assert.equal(modal.components[0].components[0].style, "Paragraph");
});
