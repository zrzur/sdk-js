// A discord.js-style bot on Zrzur. Port of the discord.js guide's first bot,
// with buttons, a form and autocomplete. Only the import differs from
// discord.js.
//
//   ZRZUR_BOT_TOKEN=... node examples/discordjs/bot.mjs

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  ComponentType,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  LabelBuilder,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  time,
  TimestampStyles,
} from "@zrzur/sdk/bot";

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
  apiUrl: process.env.ZRZUR_API_URL,
  wsUrl: process.env.ZRZUR_WS_URL,
});

const CITIES = ["Amman", "Beirut", "Berlin", "Cairo", "Damascus", "Vienna"];

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Ready! Logged in as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isAutocomplete()) {
    const focused = interaction.options.getFocused().toLowerCase();
    await interaction.respond(
      CITIES.filter((city) => city.toLowerCase().startsWith(focused)).map((city) => ({ name: city, value: city })),
    );
    return;
  }

  if (interaction.isModalSubmit() && interaction.customId === "feedback") {
    const text = interaction.fields.getTextInputValue("text");
    await interaction.reply({ content: `Thanks! You wrote: ${text}`, flags: MessageFlags.Ephemeral });
    return;
  }

  if (interaction.isUserContextMenuCommand()) {
    await interaction.reply({ content: `${interaction.targetUser.tag} joined Zrzur ${time(interaction.targetUser.createdAt, TimestampStyles.RelativeTime)}.`, flags: MessageFlags.Ephemeral });
    return;
  }

  if (!interaction.isChatInputCommand()) return;

  switch (interaction.commandName) {
    case "ping": {
      const response = await interaction.reply({ content: "Pong!", withResponse: true });
      const sent = response.resource.message;
      if (sent) await interaction.editReply(`Pong! Round trip: ${sent.createdTimestamp - interaction.createdTimestamp} ms, gateway: ${client.ws.ping} ms`);
      break;
    }
    case "server":
      await interaction.reply(
        `This server is ${interaction.guild.name} and has ${interaction.guild.memberCount} members.`,
      );
      break;
    case "user": {
      const user = interaction.options.getUser("target") ?? interaction.user;
      const embed = new EmbedBuilder()
        .setTitle(user.displayName)
        .setThumbnail(user.displayAvatarURL())
        .addFields({ name: "Username", value: user.username, inline: true }, { name: "Joined Zrzur", value: time(user.createdAt), inline: true })
        .setColor(0xe0195f);
      await interaction.reply({ embeds: [embed] });
      break;
    }
    case "ban": {
      const target = interaction.options.getUser("target", true);
      const reason = interaction.options.getString("reason") ?? "No reason given";
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId("confirm").setLabel("Ban").setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId("cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary),
      );
      const response = await interaction.reply({
        content: `Are you sure you want to ban ${target} for: ${reason}?`,
        components: [row],
        withResponse: true,
      });
      try {
        const confirmation = await response.resource.message.awaitMessageComponent({
          filter: (i) => i.user.id === interaction.user.id,
          componentType: ComponentType.Button,
          time: 60_000,
        });
        if (confirmation.customId === "confirm") {
          await interaction.guild.members.ban(target, { reason });
          await confirmation.update({ content: `${target.username} has been banned for: ${reason}`, components: [] });
        } else {
          await confirmation.update({ content: "Action cancelled", components: [] });
        }
      } catch {
        await interaction.editReply({ content: "No answer within a minute, cancelling", components: [] });
      }
      break;
    }
    case "feedback": {
      const modal = new ModalBuilder()
        .setCustomId("feedback")
        .setTitle("Feedback")
        .addLabelComponents(
          new LabelBuilder()
            .setLabel("What do you think?")
            .setTextInputComponent(new TextInputBuilder().setCustomId("text").setStyle(TextInputStyle.Paragraph).setMaxLength(1000)),
        );
      await interaction.showModal(modal);
      break;
    }
    case "city":
      await interaction.reply(`You picked ${interaction.options.getString("name", true)}.`);
      break;
  }
});

client.login(process.env.ZRZUR_BOT_TOKEN);
