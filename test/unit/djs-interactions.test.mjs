// Interactions as discord.js code uses them, against a fake Zrzur.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  Events,
  GuildMember,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  User,
} from "../../lib/bot/index.js";
import {
  BOT,
  GENERAL,
  MEMBER_ROLE,
  SAMI,
  SERVER,
  id,
  member,
  startBot,
  tick,
  user,
} from "./helpers/fake-zrzur.mjs";

const IID = id(300);
const callback = `POST /interactions/${IID}/TOKEN/callback`;

function interaction(extra = {}) {
  return {
    _id: IID,
    version: 1,
    application_id: BOT,
    type: "Command",
    token: "TOKEN",
    user: user(SAMI, { display_name: "Sami" }),
    member: member(SAMI, { roles: [MEMBER_ROLE] }),
    server_id: SERVER,
    channel_id: GENERAL,
    user_permissions: Number(PermissionFlagsBits.SendMessages | PermissionFlagsBits.ViewChannel),
    app_permissions: Number(PermissionFlagsBits.BanMembers),
    respond_by: new Date(Date.now() + 3000).toISOString(),
    expires_at: new Date(Date.now() + 900000).toISOString(),
    ...extra,
  };
}

const command = (name, options = [], extra = {}) => ({
  command: { id: id(301), name, type: "ChatInput", version: "1", options, ...extra },
});

async function run(client, push, data, handler) {
  let done;
  let failure;
  const finished = new Promise((r) => (done = r));
  const listener = async (i) => {
    try {
      await handler(i);
    } catch (error) {
      failure = error;
    } finally {
      done();
    }
  };
  client.on(Events.InteractionCreate, listener);
  push({ type: "InteractionCreate", interaction: interaction(data) });
  await finished;
  client.off(Events.InteractionCreate, listener);
  if (failure) throw failure;
}

test("a chat input command, read and answered the discord.js way", async () => {
  const { client, fetch, push } = await startBot();
  await run(
    client,
    push,
    command(
      "ban",
      [
        { name: "member", type: "User", value: SAMI },
        { name: "reason", type: "String", value: "spam" },
        { name: "days", type: "Integer", value: 2 },
      ],
      { resolved: { users: { [SAMI]: user(SAMI) }, members: { [SAMI]: member(SAMI) } } },
    ),
    async (interaction) => {
      assert.ok(interaction.isChatInputCommand());
      assert.ok(interaction.isRepliable());
      assert.ok(interaction.inGuild());
      assert.equal(interaction.commandName, "ban");
      assert.equal(interaction.commandId, id(301));
      assert.equal(interaction.options.getString("reason"), "spam");
      assert.equal(interaction.options.getInteger("days"), 2);
      assert.equal(interaction.options.getBoolean("missing"), null);
      assert.throws(() => interaction.options.getString("missing", true), /required/);
      assert.throws(() => interaction.options.getInteger("reason"), /String option/);
      const target = interaction.options.getUser("member");
      assert.ok(target instanceof User);
      assert.equal(target.id, SAMI);
      assert.ok(interaction.options.getMember("member") instanceof GuildMember);
      assert.equal(interaction.user.username, "user03");
      assert.equal(interaction.user._id, SAMI, "2.1.0 fields stay");
      assert.ok(interaction.user instanceof User);
      assert.ok(interaction.member.roles.cache.has(MEMBER_ROLE));
      assert.deepEqual([...interaction.member.roles], [MEMBER_ROLE]);
      assert.ok(interaction.memberPermissions.has(PermissionFlagsBits.SendMessages));
      assert.ok(!interaction.memberPermissions.has(PermissionFlagsBits.BanMembers));
      assert.ok(interaction.appPermissions.has(PermissionFlagsBits.BanMembers));
      assert.equal(interaction.channel.id, GENERAL);
      assert.equal(interaction.guild.id, SERVER);
      assert.equal(interaction.client, client);
      await interaction.reply({ content: "Banned!", flags: MessageFlags.Ephemeral });
    },
  );
  const answer = fetch.calls.find((c) => `${c.method} ${c.path}` === callback);
  assert.deepEqual(answer.body, { type: "Message", data: { content: "Banned!", ephemeral: true } });
  client.destroy();
});

test("sub-commands and groups", async () => {
  const { client, push } = await startBot();
  await run(
    client,
    push,
    command("config", [
      { name: "roles", type: "SubCommandGroup", options: [{ name: "add", type: "SubCommand", options: [{ name: "role", type: "Role", value: MEMBER_ROLE }] }] },
    ], { resolved: { roles: { [MEMBER_ROLE]: { name: "Members", permissions: { a: 0, d: 0 }, rank: 5 } } } }),
    async (interaction) => {
      assert.equal(interaction.options.getSubcommandGroup(), "roles");
      assert.equal(interaction.options.getSubcommand(), "add");
      assert.equal(interaction.options.getRole("role").name, "Members");
      assert.equal(interaction.options.getRole("role").id, MEMBER_ROLE);
      await interaction.reply("ok");
    },
  );
  await run(client, push, command("plain"), async (interaction) => {
    assert.throws(() => interaction.options.getSubcommand(), /No sub-command/);
    assert.equal(interaction.options.getSubcommand(false), null);
    await interaction.reply("ok");
  });
  client.destroy();
});

test("deferReply, editReply, followUp and deleteReply", async () => {
  const { client, fetch, push } = await startBot({
    routes: { [`POST /interactions/${IID}/TOKEN/followups`]: { _id: id(310), ephemeral: false } },
  });
  await run(client, push, command("slow"), async (interaction) => {
    await interaction.deferReply();
    assert.ok(interaction.deferred);
    await interaction.editReply({ content: "Done", embeds: [{ title: "Result", color: 0xff0000 }] });
    assert.ok(interaction.replied);
    const followUp = await interaction.followUp({ content: "More", flags: MessageFlags.Ephemeral });
    assert.equal(followUp._id, id(310));
    await interaction.deleteReply();
  });
  const calls = fetch.calls.filter((c) => c.path.startsWith("/interactions/"));
  assert.deepEqual(calls.map((c) => [c.method, c.path.split("/").slice(3).join("/")]), [
    ["POST", "TOKEN/callback"],
    ["PATCH", "TOKEN/original"],
    ["POST", "TOKEN/followups"],
    ["DELETE", "TOKEN/original"],
  ]);
  assert.deepEqual(calls[0].body, { type: "DeferredMessage", data: { ephemeral: false } });
  assert.deepEqual(calls[1].body, { content: "Done", embeds: [{ title: "Result", colour: "#FF0000" }] });
  assert.deepEqual(calls[2].body, { content: "More", ephemeral: true });
  client.destroy();
});

test("reply with withResponse gives the message the gateway brought; buttons on it are collected", async () => {
  const REPLY = id(320);
  const { client, push } = await startBot();
  let collected;
  await run(client, push, command("confirm"), async (interaction) => {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId("yes").setLabel("Yes").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId("no").setLabel("No").setStyle(ButtonStyle.Danger),
    );
    const replied = interaction.reply({ content: "Sure?", components: [row], withResponse: true });
    // the answer arrives as a channel message, tied to the interaction
    setTimeout(() => push({ type: "Message", _id: REPLY, channel: GENERAL, author: BOT, content: "Sure?", interaction: { _id: IID, type: "Command", user: SAMI } }), 5);
    const response = await replied;
    assert.equal(response.resource.message.id, REPLY);
    const waiting = response.resource.message.awaitMessageComponent({ componentType: ComponentType.Button, time: 1000 });
    setTimeout(
      () =>
        push({
          type: "InteractionCreate",
          interaction: interaction_({ _id: id(321), type: "Component", message_id: REPLY, component: { custom_id: "yes", component_type: "Button" } }),
        }),
      5,
    );
    collected = await waiting;
  });
  assert.equal(collected.customId, "yes");
  assert.ok(collected.isButton());
  assert.equal(collected.message.id, REPLY);
  client.destroy();
});

function interaction_(extra) {
  return interaction(extra);
}

test("a reply can't carry files on Zrzur", async () => {
  const { client, push } = await startBot();
  await run(client, push, command("file"), async (interaction) => {
    await assert.rejects(
      () => interaction.reply({ files: [{ attachment: new Uint8Array([1]), name: "a.txt" }] }),
      /interaction answers carry no files/,
    );
  });
  client.destroy();
});

test("buttons: update and deferUpdate", async () => {
  const { client, fetch, push } = await startBot();
  await run(
    client,
    push,
    { type: "Component", message_id: id(330), component: { custom_id: "page:2", component_type: "Button" } },
    async (interaction) => {
      assert.ok(interaction.isButton());
      assert.ok(interaction.isMessageComponent());
      assert.equal(interaction.customId, "page:2");
      assert.equal(interaction.componentType, ComponentType.Button);
      assert.equal(interaction.message.id, id(330));
      await interaction.update({ content: "Page 2", components: [] });
    },
  );
  assert.deepEqual(fetch.calls.at(-1).body, { type: "UpdateMessage", data: { content: "Page 2", components: [] } });
  client.destroy();
});

test("select menus give values and resolved users", async () => {
  const { client, push } = await startBot();
  await run(
    client,
    push,
    { type: "Component", message_id: id(340), component: { custom_id: "who", component_type: "UserSelect", values: [SAMI], resolved: { users: { [SAMI]: user(SAMI) } } } },
    async (interaction) => {
      assert.ok(interaction.isUserSelectMenu());
      assert.ok(interaction.isAnySelectMenu());
      assert.deepEqual(interaction.values, [SAMI]);
      assert.ok(interaction.users.get(SAMI) instanceof User);
      await interaction.deferUpdate();
    },
  );
  client.destroy();
});

test("modals: showModal and fields.getTextInputValue", async () => {
  const { client, fetch, push } = await startBot();
  await run(client, push, command("feedback"), async (interaction) => {
    const modal = new ModalBuilder()
      .setCustomId("feedback")
      .setTitle("Feedback")
      .addLabelComponents(
        new LabelBuilder().setLabel("What do you think?").setTextInputComponent(new TextInputBuilder().setCustomId("text").setStyle(TextInputStyle.Paragraph)),
      );
    await interaction.showModal(modal);
  });
  assert.equal(fetch.calls.at(-1).body.type, "Modal");
  assert.equal(fetch.calls.at(-1).body.modal.custom_id, "feedback");
  await run(
    client,
    push,
    { type: "ModalSubmit", modal: { custom_id: "feedback", fields: [{ custom_id: "text", value: "Great" }] } },
    async (interaction) => {
      assert.ok(interaction.isModalSubmit());
      assert.equal(interaction.customId, "feedback");
      assert.equal(interaction.fields.getTextInputValue("text"), "Great");
      await interaction.reply({ content: "Thanks!", flags: MessageFlags.Ephemeral });
    },
  );
  client.destroy();
});

test("autocomplete: getFocused and respond", async () => {
  const { client, fetch, push } = await startBot();
  await run(
    client,
    push,
    { type: "Autocomplete", ...command("city", [{ name: "name", type: "String", value: "dam" }], { focused: "name" }) },
    async (interaction) => {
      assert.ok(interaction.isAutocomplete());
      assert.ok(!interaction.isRepliable());
      assert.equal(interaction.options.getFocused(), "dam");
      assert.deepEqual(interaction.options.getFocused(true), { name: "name", type: "String", value: "dam", focused: true });
      await interaction.respond([{ name: "Damascus", value: "damascus" }]);
    },
  );
  assert.deepEqual(fetch.calls.at(-1).body, { type: "AutocompleteResult", choices: [{ name: "Damascus", value: "damascus" }] });
  client.destroy();
});

test("context menus: targetUser, targetMember and targetMessage", async () => {
  const { client, push } = await startBot();
  await run(
    client,
    push,
    { command: { id: id(350), name: "Report", type: "User", version: "1", target_id: SAMI, resolved: { users: { [SAMI]: user(SAMI) }, members: { [SAMI]: member(SAMI) } } } },
    async (interaction) => {
      assert.ok(interaction.isUserContextMenuCommand());
      assert.ok(interaction.isContextMenuCommand());
      assert.equal(interaction.targetUser.id, SAMI);
      assert.equal(interaction.targetMember.id, SAMI);
      await interaction.reply("ok");
    },
  );
  await run(
    client,
    push,
    { command: { id: id(351), name: "Quote", type: "Message", version: "1", target_id: id(360) } },
    async (interaction) => {
      assert.ok(interaction.isMessageContextMenuCommand());
      assert.equal(interaction.targetMessage.id, id(360));
      assert.equal(interaction.targetMessage.channelId, GENERAL);
      await interaction.reply("ok");
    },
  );
  client.destroy();
});

test("answering twice throws discord.js's kind of error", async () => {
  const { client, push } = await startBot();
  await run(client, push, command("x"), async (interaction) => {
    await interaction.reply("one");
    await assert.rejects(() => interaction.reply("two"), /already been acknowledged/);
    await assert.rejects(() => interaction.deferReply(), /already been acknowledged/);
  });
  client.destroy();
});
