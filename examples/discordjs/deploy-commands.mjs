// Register the bot's slash commands, as discord.js's guide does it.
//
//   ZRZUR_BOT_TOKEN=... ZRZUR_BOT_ID=... node examples/discordjs/deploy-commands.mjs
//   (ZRZUR_SERVER_ID=... registers them for one server only, at once)

import { REST, Routes } from "@zrzur/sdk/bot";

import { commands } from "./commands.mjs";

const rest = new REST({ api: process.env.ZRZUR_API_URL }).setToken(process.env.ZRZUR_BOT_TOKEN);

try {
  console.log(`Started refreshing ${commands.length} application (/) commands.`);
  const route = process.env.ZRZUR_SERVER_ID
    ? Routes.applicationGuildCommands(process.env.ZRZUR_BOT_ID, process.env.ZRZUR_SERVER_ID)
    : Routes.applicationCommands(process.env.ZRZUR_BOT_ID);
  const data = await rest.put(route, { body: commands.map((command) => command.toJSON()) });
  console.log(`Successfully reloaded ${data.length} application (/) commands.`);
} catch (error) {
  console.error(error);
}
