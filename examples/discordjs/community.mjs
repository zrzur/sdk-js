// Welcome messages, reaction roles and a message filter, discord.js style.
// Needs the GuildMembers and MessageContent intents (privileged: switch them
// on for the bot in the developer portal).
//
//   ZRZUR_BOT_TOKEN=... ROLES_MESSAGE_ID=... node examples/discordjs/community.mjs

import { Client, Events, GatewayIntentBits, PermissionFlagsBits } from "@zrzur/sdk/bot";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.MessageContent,
  ],
  presence: { status: "online", activities: [{ name: "Welcoming people" }] },
});

// emoji → role name
const REACTION_ROLES = { "🎮": "Gamers", "🎨": "Artists" };

client.on(Events.GuildMemberAdd, async (member) => {
  const channel = member.guild.systemChannel;
  if (channel?.isTextBased()) await channel.send(`Welcome ${member} to ${member.guild.name}!`);
});

async function toggleRole(reaction, user, add) {
  if (user.bot || reaction.message.id !== process.env.ROLES_MESSAGE_ID) return;
  const guild = reaction.message.guild;
  const roleName = REACTION_ROLES[reaction.emoji.name];
  const role = guild?.roles.cache.find((r) => r.name === roleName);
  if (!role) return;
  const member = await guild.members.fetch(user.id);
  if (add) await member.roles.add(role, "reaction role");
  else await member.roles.remove(role, "reaction role");
}
client.on(Events.MessageReactionAdd, (reaction, user) => toggleRole(reaction, user, true));
client.on(Events.MessageReactionRemove, (reaction, user) => toggleRole(reaction, user, false));

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.inGuild()) return;
  if (!/https?:\/\/\S*invite/i.test(message.content)) return;
  if (message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) return;
  await message.delete();
  await message.channel.send(`${message.author}, invite links are not allowed here.`);
});

client.login(process.env.ZRZUR_BOT_TOKEN);
