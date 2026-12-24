// A bot that opens its activity: `/play`, and a button for everybody else.
// The page and its server are in the guide: docs/guide/activities.md
//
//   ZRZUR_BOT_TOKEN=... node examples/client/activity.mjs

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Events,
  GatewayIntentBits,
} from "@zrzur/sdk/bot";

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === "play") {
    const join = new ButtonBuilder()
      .setCustomId("join")
      .setLabel("Play with us")
      .setStyle(ButtonStyle.Primary);
    await interaction.reply({
      content: "Join the voice room, then press the button.",
      components: [new ActionRowBuilder().addComponents(join)],
    });
  } else if (interaction.isButton() && interaction.customId === "join") {
    // Zrzur shows its card first; then the page opens in their voice room
    await interaction.launchActivity();
  }
});

client.on(Events.RoomAppSessionStart, (session) =>
  console.log(`opened in ${session.channelId}`),
);
client.on(Events.RoomAppSessionUpdate, (_before, session) =>
  console.log([...session.people.values()].map((person) => person.name)),
);
client.on(Events.RoomAppSessionEnd, (session) => console.log(`${session.id} is over`));

await client.login(process.env.ZRZUR_BOT_TOKEN);
await client.syncCommands([{ name: "play", description: "Play together in a voice room" }]);
