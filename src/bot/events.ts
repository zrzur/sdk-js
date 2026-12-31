/**
 * Client events, from Zrzur's gateway packets. The client keeps its
 * caches up to date from the same packets, then emits the event with
 * structures: `client.on(Events.MessageCreate, (message) => …)`.
 *
 * The 2.1.0 packet events (`client.on("Message", packet => …)`) are still
 * emitted, unchanged, after these.
 */
import type * as APITypes from "../api/types.js";
import type { ServerMessage } from "../core/protocol.js";

import type { Client } from "./client.js";
import { Collection } from "./collection.js";
import { ulidTimestamp } from "./structures/base.js";
import type { Channel } from "./structures/channel.js";
import { ThreadChannel } from "./structures/channel.js";
import { GuildBan, GuildMember, VoiceState } from "./structures/guild.js";
import { Message, MessageReaction } from "./structures/message.js";
import { RoomAppSession } from "./structures/room-app.js";
import type { User } from "./structures/user.js";

/** Event names (the values are what `client.on` takes) */
export const Events = {
  ClientReady: "clientReady",
  /** @deprecated Older name of `ClientReady`; both are emitted */
  Ready: "ready",
  Error: "error",
  Warn: "warn",
  Debug: "debug",
  Raw: "raw",
  ShardReady: "shardReady",
  ShardResume: "shardResume",
  ShardDisconnect: "shardDisconnect",
  ShardReconnecting: "shardReconnecting",
  ShardError: "shardError",
  Invalidated: "invalidated",
  InteractionCreate: "interactionCreate",
  MessageCreate: "messageCreate",
  MessageUpdate: "messageUpdate",
  MessageDelete: "messageDelete",
  MessageBulkDelete: "messageDeleteBulk",
  MessageReactionAdd: "messageReactionAdd",
  MessageReactionRemove: "messageReactionRemove",
  MessageReactionRemoveAll: "messageReactionRemoveAll",
  MessageReactionRemoveEmoji: "messageReactionRemoveEmoji",
  MessagePollVoteAdd: "messagePollVoteAdd",
  MessagePollVoteRemove: "messagePollVoteRemove",
  TypingStart: "typingStart",
  GuildCreate: "guildCreate",
  GuildUpdate: "guildUpdate",
  GuildDelete: "guildDelete",
  GuildAvailable: "guildAvailable",
  GuildMemberAdd: "guildMemberAdd",
  GuildMemberUpdate: "guildMemberUpdate",
  GuildMemberRemove: "guildMemberRemove",
  GuildBanAdd: "guildBanAdd",
  GuildRoleCreate: "roleCreate",
  GuildRoleUpdate: "roleUpdate",
  GuildRoleDelete: "roleDelete",
  ChannelCreate: "channelCreate",
  ChannelUpdate: "channelUpdate",
  ChannelDelete: "channelDelete",
  ThreadCreate: "threadCreate",
  ThreadUpdate: "threadUpdate",
  ThreadDelete: "threadDelete",
  GuildEmojiCreate: "emojiCreate",
  GuildEmojiUpdate: "emojiUpdate",
  GuildEmojiDelete: "emojiDelete",
  UserUpdate: "userUpdate",
  PresenceUpdate: "presenceUpdate",
  VoiceStateUpdate: "voiceStateUpdate",
  WebhooksUpdate: "webhooksUpdate",
  GuildScheduledEventCreate: "guildScheduledEventCreate",
  GuildScheduledEventUpdate: "guildScheduledEventUpdate",
  GuildScheduledEventDelete: "guildScheduledEventDelete",
  /** Zrzur only: someone pressed Start in their direct message with the bot */
  Start: "start",
  /** Zrzur only: somebody opened the bot's activity in a voice room */
  RoomAppSessionStart: "roomAppSessionStart",
  /** Zrzur only: somebody came into a session of the bot's activity, or left */
  RoomAppSessionUpdate: "roomAppSessionUpdate",
  /** Zrzur only: a session of the bot's activity is over */
  RoomAppSessionEnd: "roomAppSessionEnd",
} as const;

/** Events Zrzur's gateway never sends, with why */
export const UNSUPPORTED_EVENTS: Readonly<Record<string, string>> = {
  inviteCreate: "Zrzur sends no invite events",
  inviteDelete: "Zrzur sends no invite events",
  guildBanRemove: "Zrzur sends no event when a ban is lifted",
  channelPinsUpdate: "pins arrive as messageUpdate (message.pinned)",
  guildAuditLogEntryCreate:
    "Zrzur's audit log is REST only (guild.fetchAuditLogs())",
  autoModerationRuleCreate: "Zrzur's automod is REST only",
  autoModerationRuleUpdate: "Zrzur's automod is REST only",
  autoModerationRuleDelete: "Zrzur's automod is REST only",
  autoModerationActionExecution: "Zrzur's automod is REST only",
  stickerCreate: "Zrzur has no stickers",
  stickerUpdate: "Zrzur has no stickers",
  stickerDelete: "Zrzur has no stickers",
  stageInstanceCreate:
    "Zrzur stages are voice channel settings (channelUpdate)",
  stageInstanceUpdate:
    "Zrzur stages are voice channel settings (channelUpdate)",
  stageInstanceDelete:
    "Zrzur stages are voice channel settings (channelUpdate)",
  threadMembersUpdate: "Zrzur threads have no member list",
  threadMemberUpdate: "Zrzur threads have no member list",
  threadListSync: "Zrzur sends threads as channel events",
  guildMembersChunk: "use guild.members.fetch()",
  guildIntegrationsUpdate: "Zrzur has no integrations",
  entitlementCreate: "Zrzur bots have no entitlements",
  entitlementUpdate: "Zrzur bots have no entitlements",
  entitlementDelete: "Zrzur bots have no entitlements",
  applicationCommandPermissionsUpdate: "Zrzur sends no such event",
  guildUnavailable: "Zrzur servers are never unavailable",
};

/** Someone started typing */
export class Typing {
  readonly startedTimestamp = Date.now();
  constructor(
    readonly channel: Channel,
    readonly user: User,
  ) {}
  get startedAt() {
    return new Date(this.startedTimestamp);
  }
  get guild() {
    return (this.channel as { guild?: unknown }).guild ?? null;
  }
  get member() {
    const guild = (
      this.channel as {
        guild?: { members: { cache: Map<string, GuildMember> } };
      }
    ).guild;
    return guild?.members.cache.get(this.user.id) ?? null;
  }
  inGuild() {
    return !!this.guild;
  }
}

type Emit = (event: string, ...args: unknown[]) => void;
type Packet = ServerMessage;
type Voice = {
  is_receiving?: boolean;
  is_publishing?: boolean;
  screensharing?: boolean;
  camera?: boolean;
};

function guildOfChannel(client: Client, channelId: string) {
  const guildId = (
    client.channels.cache.get(channelId) as { guildId?: string } | undefined
  )?.guildId;
  return guildId ? client.guilds.cache.get(guildId) : undefined;
}

function removeGuild(client: Client, guildId: string) {
  const guild = client.guilds.cache.get(guildId);
  if (!guild) return;
  client.guilds.cache.delete(guildId);
  for (const channel of [...client.channels.cache.values()])
    if ((channel as { guildId?: string }).guildId === guildId)
      client.channels.cache.delete(channel.id);
  for (const emoji of [...client.emojis.cache.values()])
    if (emoji.guildId === guildId) client.emojis.cache.delete(emoji.id);
  return guild;
}

function voiceState(
  client: Client,
  userId: string,
  channelId: string | null,
  state?: Voice,
) {
  const guild = channelId ? guildOfChannel(client, channelId) : undefined;
  return guild ? new VoiceState(guild, userId, channelId, state) : null;
}

/** Fill the caches from Ready */
function ready(client: Client, packet: Extract<Packet, { type: "Ready" }>) {
  for (const user of packet.users ?? []) client.users._add(user);
  for (const server of packet.servers ?? []) client.guilds._add(server);
  for (const channel of packet.channels ?? [])
    if (channel.channel_type !== "SavedMessages") client.channels._add(channel);
  for (const member of packet.members ?? [])
    client.guilds.cache.get(member._id.server)?.members._add(member);
  for (const emoji of packet.emojis ?? []) client.emojis._add(emoji);
  client._voiceStates.clear();
  for (const channel of packet.voice_states ?? []) {
    const users = new Map<string, Voice>();
    for (const state of channel.participants) users.set(state.id, state);
    client._voiceStates.set(channel.id, users);
  }
}

/**
 * Update the caches for one packet and emit the client event(s).
 * Returns a promise only when the event waits for data (a new member's user).
 */
export function dispatch(
  client: Client,
  packet: Packet,
  emit: Emit,
): void | Promise<void> {
  switch (packet.type) {
    case "Ready":
      // what ran before this connection may be over: nothing old is kept
      client._roomAppSessions.clear();
      ready(client, packet);
      return;
    case "Message": {
      const { type: _type, ...data } = packet;
      const message = client._message(data as APITypes.Message);
      const channel = client.channels.cache.get(message.channelId);
      channel?._patch({ last_message_id: message.id } as never);
      client._noteReply(message);
      emit("messageCreate", message);
      for (const collector of [...client._collectors().messages])
        void collector.offer(message);
      return;
    }
    case "MessageUpdate":
    case "MessageAppend": {
      const channel = client.channels._get(packet.channel) as {
        messages?: { cache: Collection<string, Message> };
      };
      const cached = channel.messages?.cache.get(packet.id);
      const old = cached
        ? cached._clone()
        : partialMessage(client, packet.id, packet.channel);
      const data =
        packet.type === "MessageAppend"
          ? {
              embeds: [
                ...(cached?.raw.embeds ?? []),
                ...(packet.append.embeds ?? []),
              ],
            }
          : packet.data;
      const updated = cached
        ? cached._patch(
            data as Partial<APITypes.Message>,
            packet.type === "MessageUpdate" ? (packet.clear ?? []) : [],
          )
        : new Message(client, {
            _id: packet.id,
            channel: packet.channel,
            ...data,
          } as APITypes.Message);
      emit("messageUpdate", old, updated);
      // clearing every reaction comes as an update with no reactions left
      const before = old.raw.reactions ?? {};
      if (
        packet.type === "MessageUpdate" &&
        packet.data.reactions &&
        !Object.keys(packet.data.reactions).length &&
        Object.keys(before).length
      )
        emit(
          "messageReactionRemoveAll",
          updated,
          new Collection(
            Object.keys(before).map((emoji) => [
              emoji,
              new MessageReaction(old, emoji),
            ]),
          ),
        );
      return;
    }
    case "MessageDelete": {
      const channel = client.channels._get(packet.channel) as {
        messages?: { cache: Collection<string, Message> };
      };
      const message =
        channel.messages?.cache.get(packet.id) ??
        partialMessage(client, packet.id, packet.channel);
      channel.messages?.cache.delete(packet.id);
      for (const collector of client._collectors().messages)
        collector.dispose(packet.id);
      emit("messageDelete", message);
      return;
    }
    case "BulkMessageDelete": {
      const channel = client.channels._get(packet.channel) as {
        messages?: { cache: Collection<string, Message> };
      };
      const messages = new Collection<string, Message>();
      for (const id of packet.ids) {
        messages.set(
          id,
          channel.messages?.cache.get(id) ??
            partialMessage(client, id, packet.channel),
        );
        channel.messages?.cache.delete(id);
        for (const collector of client._collectors().messages)
          collector.dispose(id);
      }
      emit("messageDeleteBulk", messages, channel);
      return;
    }
    case "MessageReact":
    case "MessageUnreact": {
      const message = cachedMessage(client, packet.channel_id, packet.id);
      const users = new Set(message.raw.reactions?.[packet.emoji_id] ?? []);
      if (packet.type === "MessageReact") users.add(packet.user_id);
      else users.delete(packet.user_id);
      const reactions = { ...(message.raw.reactions ?? {}) };
      if (users.size) reactions[packet.emoji_id] = [...users];
      else delete reactions[packet.emoji_id];
      message._patch({ reactions });
      const reaction = new MessageReaction(message, packet.emoji_id);
      const user = client.users._get(packet.user_id);
      if (packet.type === "MessageReact") {
        emit("messageReactionAdd", reaction, user, { type: 0, burst: false });
        for (const collector of [...client._collectors().reactions])
          if (collector.messageId === packet.id)
            void collector.handle(reaction, user);
      } else {
        emit("messageReactionRemove", reaction, user, {
          type: 0,
          burst: false,
        });
        // gone from the collector only when nobody reacts with it any more
        if (!users.size)
          for (const collector of client._collectors().reactions)
            if (collector.messageId === packet.id)
              collector.dispose(packet.emoji_id, user);
      }
      return;
    }
    case "MessageRemoveReaction": {
      const message = cachedMessage(client, packet.channel_id, packet.id);
      const reaction = new MessageReaction(message, packet.emoji_id);
      const reactions = { ...(message.raw.reactions ?? {}) };
      delete reactions[packet.emoji_id];
      message._patch({ reactions });
      emit("messageReactionRemoveEmoji", reaction);
      return;
    }
    case "MessagePollEnd": {
      const message = cachedMessage(client, packet.channel_id, packet.id);
      const old = message._clone();
      patchPoll(message, packet.answers, true);
      emit("messageUpdate", old, message);
      return;
    }
    case "MessagePollVoteAdd":
    case "MessagePollVoteRemove": {
      const message = cachedMessage(client, packet.channel_id, packet.id);
      patchPoll(message, packet.answers, false);
      const answer = {
        id: packet.answer_id,
        poll: message.raw.poll ?? null,
        message,
        voteCount:
          packet.answers.find(
            (a) => (a as { id?: number }).id === packet.answer_id,
          )?.count ?? 0,
      };
      // Zrzur's polls are anonymous on the gateway: no user id
      emit(
        packet.type === "MessagePollVoteAdd"
          ? "messagePollVoteAdd"
          : "messagePollVoteRemove",
        answer,
        null,
      );
      return;
    }
    case "ChannelStartTyping": {
      const channel = client.channels._get(packet.id);
      emit("typingStart", new Typing(channel, client.users._get(packet.user)));
      return;
    }
    case "ChannelCreate": {
      const { type: _type, ...data } = packet;
      if (data.channel_type === "SavedMessages") return;
      const channel = client.channels._add(data as APITypes.Channel);
      const guild = (channel as { guildId?: string }).guildId
        ? client.guilds.cache.get((channel as { guildId: string }).guildId)
        : undefined;
      if (
        guild &&
        !(guild.raw.channels ?? []).includes(channel.id) &&
        !(channel instanceof ThreadChannel)
      )
        guild._patch({ channels: [...(guild.raw.channels ?? []), channel.id] });
      if (channel instanceof ThreadChannel) emit("threadCreate", channel, true);
      else emit("channelCreate", channel);
      return;
    }
    case "ChannelUpdate": {
      const cached = client.channels.cache.get(packet.id);
      if (!cached) return;
      const old = cached._clone();
      cached._patch(packet.data as never, packet.clear ?? []);
      emit(
        cached instanceof ThreadChannel ? "threadUpdate" : "channelUpdate",
        old,
        cached,
      );
      return;
    }
    case "ChannelDelete": {
      const channel = client.channels.cache.get(packet.id);
      if (!channel) return;
      client.channels.cache.delete(packet.id);
      const guildId = (channel as { guildId?: string }).guildId;
      const guild = guildId ? client.guilds.cache.get(guildId) : undefined;
      if (guild)
        guild._patch({
          channels: (guild.raw.channels ?? []).filter((id) => id !== packet.id),
        });
      emit(
        channel instanceof ThreadChannel ? "threadDelete" : "channelDelete",
        channel,
      );
      return;
    }
    case "ServerCreate": {
      const guild = client.guilds._add(packet.server);
      for (const channel of packet.channels) client.channels._add(channel);
      for (const emoji of packet.emojis) client.emojis._add(emoji);
      for (const voice of packet.voice_states ?? []) {
        const users = new Map<string, Voice>();
        for (const state of voice.participants) users.set(state.id, state);
        client._voiceStates.set(voice.id, users);
      }
      emit("guildCreate", guild);
      return;
    }
    case "ServerUpdate": {
      const guild = client.guilds.cache.get(packet.id);
      if (!guild) return;
      const old = guild._clone();
      guild._patch(packet.data, packet.clear ?? []);
      guild.roles._sync();
      emit("guildUpdate", old, guild);
      return;
    }
    case "ServerDelete": {
      const guild = removeGuild(client, packet.id);
      if (!guild) return;
      emit("guildDelete", guild);
      return;
    }
    case "ServerMemberJoin": {
      const guild = client.guilds.cache.get(packet.id);
      if (!guild) return;
      const member = guild.members._add(packet.member);
      if (client.users.cache.has(packet.user)) {
        emit("guildMemberAdd", member);
        return;
      }
      // the packet has no user: fetch it so member.user is whole
      return client.users
        .fetch(packet.user)
        .catch(() => undefined)
        .then(() => emit("guildMemberAdd", member));
    }
    case "ServerMemberLeave": {
      const guild = client.guilds.cache.get(packet.id);
      if (!guild) return;
      const member =
        guild.members.cache.get(packet.user) ??
        new GuildMember(
          client,
          {
            _id: { server: packet.id, user: packet.user },
            joined_at: "",
          } as APITypes.Member,
          guild,
        );
      guild.members.cache.delete(packet.user);
      emit("guildMemberRemove", member);
      if (packet.reason === "Ban")
        emit(
          "guildBanAdd",
          new GuildBan(guild, client.users._get(packet.user), null),
        );
      if (packet.user === client.user?.id) {
        const removedGuild = removeGuild(client, packet.id);
        if (removedGuild) emit("guildDelete", removedGuild);
      }
      return;
    }
    case "ServerMemberUpdate": {
      const guild = client.guilds.cache.get(packet.id.server);
      if (!guild) return;
      const cached = guild.members.cache.get(packet.id.user);
      const old = cached?._clone() ?? null;
      const member = cached
        ? cached._patch(packet.data, packet.clear ?? [])
        : guild.members._add({
            _id: packet.id,
            joined_at: "",
            ...packet.data,
          } as APITypes.Member);
      emit("guildMemberUpdate", old ?? member, member);
      return;
    }
    case "ServerRoleUpdate": {
      const guild = client.guilds.cache.get(packet.id);
      if (!guild) return;
      const roles = { ...(guild.raw.roles ?? {}) };
      const existed = !!roles[packet.role_id];
      const old = guild.roles.cache.get(packet.role_id)?._clone();
      const role = {
        ...(roles[packet.role_id] ?? {}),
        ...packet.data,
      } as APITypes.Role;
      for (const field of packet.clear ?? [])
        delete (role as Record<string, unknown>)[
          field === "NameStyle" ? "name_style" : field.toLowerCase()
        ];
      roles[packet.role_id] = role;
      guild._patch({ roles });
      guild.roles._sync();
      const current = guild.roles.cache.get(packet.role_id)!;
      if (existed && old) emit("roleUpdate", old, current);
      else emit("roleCreate", current);
      return;
    }
    case "ServerRoleRanksUpdate": {
      const guild = client.guilds.cache.get(packet.id);
      if (!guild) return;
      const olds = new Map(
        packet.ranks.map((id) => [id, guild.roles.cache.get(id)?._clone()]),
      );
      const roles = { ...(guild.raw.roles ?? {}) };
      packet.ranks.forEach((id, rank) => {
        if (roles[id]) roles[id] = { ...roles[id], rank };
      });
      guild._patch({ roles });
      guild.roles._sync();
      for (const [id, old] of olds) {
        const role = guild.roles.cache.get(id);
        if (old && role && old.rawPosition !== role.rawPosition)
          emit("roleUpdate", old, role);
      }
      return;
    }
    case "ServerRoleDelete": {
      const guild = client.guilds.cache.get(packet.id);
      if (!guild) return;
      const role = guild.roles.cache.get(packet.role_id);
      const roles = { ...(guild.raw.roles ?? {}) };
      delete roles[packet.role_id];
      guild._patch({ roles });
      guild.roles._sync();
      if (role) emit("roleDelete", role);
      return;
    }
    case "UserUpdate": {
      const user = client.users.cache.get(packet.id);
      if (!user) return;
      const old = user._clone();
      const oldPresence = old.presence;
      user._patch(packet.data, packet.clear ?? []);
      const keys = Object.keys(packet.data);
      const clears = packet.clear ?? [];
      if (
        keys.some((k) => ["status", "online", "activities"].includes(k)) ||
        clears.some((c) => c.startsWith("Status"))
      )
        emit("presenceUpdate", oldPresence, user.presence);
      if (
        keys.some((k) =>
          [
            "username",
            "display_name",
            "avatar",
            "discriminator",
            "flags",
          ].includes(k),
        ) ||
        clears.some((c) => ["Avatar", "DisplayName"].includes(c))
      )
        emit("userUpdate", old, user);
      return;
    }
    case "UserPresence": {
      const user = client.users.cache.get(packet.id);
      if (!user) return;
      const oldPresence = user.presence;
      user._patch({ online: packet.online });
      emit("presenceUpdate", oldPresence, user.presence);
      return;
    }
    case "EmojiCreate": {
      const { type: _type, ...data } = packet;
      emit("emojiCreate", client.emojis._add(data as APITypes.Emoji));
      return;
    }
    case "EmojiUpdate": {
      const emoji = client.emojis.cache.get(packet.id);
      if (!emoji) return;
      const old = emoji._clone();
      emit("emojiUpdate", old, emoji._patch(packet.data));
      return;
    }
    case "EmojiDelete": {
      const emoji = client.emojis.cache.get(packet.id);
      if (!emoji) return;
      client.emojis.cache.delete(packet.id);
      emit("emojiDelete", emoji);
      return;
    }
    case "WebhookCreate":
    case "WebhookUpdate":
    case "WebhookDelete": {
      const channelId =
        packet.type === "WebhookCreate" ? packet.channel_id : packet.channel_id;
      emit("webhooksUpdate", client.channels._get(channelId));
      return;
    }
    case "VoiceChannelJoin": {
      const old =
        voiceState(client, packet.state.id, null) ??
        voiceState(client, packet.state.id, packet.id);
      let users = client._voiceStates.get(packet.id);
      if (!users) client._voiceStates.set(packet.id, (users = new Map()));
      users.set(packet.state.id, packet.state);
      const now = voiceState(client, packet.state.id, packet.id, packet.state);
      if (now)
        emit(
          "voiceStateUpdate",
          old ? new VoiceState(now.guild, now.id, null) : now,
          now,
        );
      return;
    }
    case "VoiceChannelLeave": {
      const state = client._voiceStates.get(packet.id)?.get(packet.user);
      client._voiceStates.get(packet.id)?.delete(packet.user);
      const old = voiceState(client, packet.user, packet.id, state);
      if (old)
        emit(
          "voiceStateUpdate",
          old,
          new VoiceState(old.guild, packet.user, null),
        );
      return;
    }
    case "VoiceChannelMove": {
      const before = client._voiceStates.get(packet.from)?.get(packet.user);
      client._voiceStates.get(packet.from)?.delete(packet.user);
      let users = client._voiceStates.get(packet.to);
      if (!users) client._voiceStates.set(packet.to, (users = new Map()));
      users.set(packet.user, packet.state);
      const old = voiceState(client, packet.user, packet.from, before);
      const now = voiceState(client, packet.user, packet.to, packet.state);
      if (old && now) emit("voiceStateUpdate", old, now);
      return;
    }
    case "UserVoiceStateUpdate": {
      const users = client._voiceStates.get(packet.channel_id);
      const before = users?.get(packet.id);
      const after = { ...(before ?? {}), ...packet.data };
      users?.set(packet.id, after);
      const old = voiceState(client, packet.id, packet.channel_id, before);
      const now = voiceState(client, packet.id, packet.channel_id, after);
      if (old && now) emit("voiceStateUpdate", old, now);
      return;
    }
    case "ServerEventCreate": {
      const { type: _type, ...event } = packet;
      emit("guildScheduledEventCreate", event);
      return;
    }
    case "ServerEventUpdate":
      emit("guildScheduledEventUpdate", null, packet.event);
      return;
    case "ServerEventDelete":
      emit("guildScheduledEventDelete", {
        _id: packet.id,
        server: packet.server,
      });
      return;
    case "RoomAppSessionStart":
      client._roomAppSessions.set(packet.session._id, packet.session);
      emit("roomAppSessionStart", new RoomAppSession(client, packet.session));
      return;
    case "RoomAppSessionUpdate": {
      const old = client._roomAppSessions.get(packet.session._id);
      // an older state that arrives late
      if (old && old.revision >= packet.session.revision) return;
      client._roomAppSessions.set(packet.session._id, packet.session);
      emit(
        "roomAppSessionUpdate",
        old ? new RoomAppSession(client, old) : null,
        new RoomAppSession(client, packet.session),
      );
      return;
    }
    case "RoomAppSessionEnd": {
      const last = client._roomAppSessions.get(packet.id);
      client._roomAppSessions.delete(packet.id);
      emit(
        "roomAppSessionEnd",
        new RoomAppSession(client, {
          started_at: last?.started_at ?? ulidTimestamp(packet.id),
          revision: last?.revision ?? 0,
          _id: packet.id,
          app_id: packet.app_id,
          channel_id: packet.channel_id,
          server_id: packet.server_id,
          people: [],
        }),
      );
      return;
    }
  }
}

/** Keep a cached poll's counts as the server sent them */
function patchPoll(
  message: Message,
  counts: { id?: number; count?: number }[],
  ended: boolean,
) {
  const poll = message.raw.poll;
  if (!poll) return;
  const byId = new Map(counts.map((c) => [c.id, c.count ?? 0]));
  message._patch({
    poll: {
      ...poll,
      ended: ended || poll.ended,
      answers: poll.answers.map((answer) => ({
        ...answer,
        count: byId.get(answer.id) ?? answer.count,
      })),
    },
  });
}

function partialMessage(client: Client, id: string, channel: string) {
  return new Message(client, { _id: id, channel } as APITypes.Message);
}

function cachedMessage(client: Client, channelId: string, id: string) {
  const channel = client.channels._get(channelId) as {
    messages?: { cache: Collection<string, Message> };
  };
  return (
    channel.messages?.cache.get(id) ?? partialMessage(client, id, channelId)
  );
}

/** The arguments of each client event */
export interface ClientEvents {
  clientReady: [client: Client];
  ready: [client: Client];
  error: [error: Error];
  warn: [message: string];
  debug: [message: string];
  raw: [packet: Packet];
  shardReady: [shardId: number, unavailableGuilds: Set<string> | undefined];
  shardResume: [shardId: number, replayedEvents: number];
  shardDisconnect: [event: { code: number; reason: string }, shardId: number];
  shardReconnecting: [shardId: number];
  shardError: [error: Error, shardId: number];
  invalidated: [];
  messageCreate: [message: Message];
  messageUpdate: [oldMessage: Message, newMessage: Message];
  messageDelete: [message: Message];
  messageDeleteBulk: [messages: Collection<string, Message>, channel: Channel];
  messageReactionAdd: [
    reaction: MessageReaction,
    user: User,
    details: { type: number; burst: boolean },
  ];
  messageReactionRemove: [
    reaction: MessageReaction,
    user: User,
    details: { type: number; burst: boolean },
  ];
  messageReactionRemoveAll: [
    message: Message,
    reactions: Collection<string, MessageReaction>,
  ];
  messageReactionRemoveEmoji: [reaction: MessageReaction];
  messagePollVoteAdd: [
    answer: { id: number; message: Message; voteCount: number; poll: unknown },
    userId: string | null,
  ];
  messagePollVoteRemove: [
    answer: { id: number; message: Message; voteCount: number; poll: unknown },
    userId: string | null,
  ];
  typingStart: [typing: Typing];
  guildCreate: [guild: import("./structures/guild.js").Guild];
  guildUpdate: [
    oldGuild: import("./structures/guild.js").Guild,
    newGuild: import("./structures/guild.js").Guild,
  ];
  guildDelete: [guild: import("./structures/guild.js").Guild];
  guildAvailable: [guild: import("./structures/guild.js").Guild];
  guildMemberAdd: [member: GuildMember];
  guildMemberUpdate: [oldMember: GuildMember, newMember: GuildMember];
  guildMemberRemove: [member: GuildMember];
  guildBanAdd: [ban: GuildBan];
  roleCreate: [role: import("./structures/guild.js").Role];
  roleUpdate: [
    oldRole: import("./structures/guild.js").Role,
    newRole: import("./structures/guild.js").Role,
  ];
  roleDelete: [role: import("./structures/guild.js").Role];
  channelCreate: [channel: Channel];
  channelUpdate: [oldChannel: Channel, newChannel: Channel];
  channelDelete: [channel: Channel];
  threadCreate: [thread: ThreadChannel, newlyCreated: boolean];
  threadUpdate: [oldThread: ThreadChannel, newThread: ThreadChannel];
  threadDelete: [thread: ThreadChannel];
  emojiCreate: [emoji: import("./structures/guild.js").GuildEmoji];
  emojiUpdate: [
    oldEmoji: import("./structures/guild.js").GuildEmoji,
    newEmoji: import("./structures/guild.js").GuildEmoji,
  ];
  emojiDelete: [emoji: import("./structures/guild.js").GuildEmoji];
  userUpdate: [oldUser: User, newUser: User];
  presenceUpdate: [
    oldPresence: import("./structures/user.js").Presence | null,
    newPresence: import("./structures/user.js").Presence,
  ];
  voiceStateUpdate: [oldState: VoiceState, newState: VoiceState];
  webhooksUpdate: [channel: Channel];
  guildScheduledEventCreate: [event: APITypes.ServerEvent];
  guildScheduledEventUpdate: [
    oldEvent: APITypes.ServerEvent | null,
    newEvent: APITypes.ServerEvent,
  ];
  guildScheduledEventDelete: [event: Partial<APITypes.ServerEvent>];
  roomAppSessionStart: [session: RoomAppSession];
  roomAppSessionUpdate: [
    oldSession: RoomAppSession | null,
    newSession: RoomAppSession,
  ];
  roomAppSessionEnd: [session: RoomAppSession];
}
