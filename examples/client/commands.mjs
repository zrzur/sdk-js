// The commands of the example bot, built with SlashCommandBuilder.

import {
  ApplicationCommandType,
  ContextMenuCommandBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from "@zrzur/sdk/bot";

export const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Replies with Pong!"),
  new SlashCommandBuilder().setName("server").setDescription("Shows information about this server"),
  new SlashCommandBuilder()
    .setName("user")
    .setDescription("Shows information about a user")
    .addUserOption((option) => option.setName("target").setDescription("The user")),
  new SlashCommandBuilder()
    .setName("ban")
    .setDescription("Bans a member")
    .addUserOption((option) => option.setName("target").setDescription("Who to ban").setRequired(true))
    .addStringOption((option) => option.setName("reason").setDescription("Why").setMaxLength(512))
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),
  new SlashCommandBuilder()
    .setName("feedback")
    .setDescription("Sends feedback to the team"),
  new SlashCommandBuilder()
    .setName("city")
    .setDescription("Looks up a city")
    .addStringOption((option) => option.setName("name").setDescription("City").setAutocomplete(true).setRequired(true)),
  new ContextMenuCommandBuilder().setName("User info").setType(ApplicationCommandType.User),
];
