import type { Setter } from "solid-js";
import { batch } from "solid-js";

import { ReactiveSet } from "@solid-primitives/set";

import type {
  DesignEvent,
  E2eeEvent,
  GameJoinEvent,
  ServerMessage,
  StickerEvent,
  VoiceEvent,
} from "../../core/protocol.js";
import type { Client } from "../Client.js";
import { MessageEmbed } from "../classes/MessageEmbed.js";
import { ServerRole } from "../classes/ServerRole.js";
import { VoiceParticipant } from "../classes/VoiceParticipant.js";
import { hydrate } from "../hydration/index.js";

export type { ProtocolV1 } from "../../core/protocol.js";
/**
 * Handle an event for the Client
 * @param client Client
 * @param event Event
 * @param setReady Signal state change
 */
export async function handleEvent(
  client: Client,
  event: ServerMessage,
  setReady: Setter<boolean>,
): Promise<void> {
  if (client.options.debug) {
    console.debug("[S->C]", event);
  }

  switch (event.type) {
    case "Resumed": {
      // the missed events were handled before this one: the state is current
      setReady(true);
      client.emit("resumed");
      break;
    }
    case "Ready": {
      // events may have changed while the gateway was away
      client.serverEvents.resetLoaded();
      batch(() => {
        if (event.users) {
          for (const user of event.users) {
            const u = client.users.getOrCreate(user._id, user, true);

            if (u.relationship === "User") {
              client.user = u;
            }
          }
        }

        // A reconnect without a page reload keeps what it knew. Ready is
        // the truth: what is known is refreshed, and a server or room it
        // leaves out is gone (owner report 2026-11-28: a member still saw
        // staff rooms after losing access while he was away, with the
        // rights they had when they were briefly open)
        if (event.servers) {
          const listed = new Set<string>();
          for (const server of event.servers) {
            listed.add(server._id);
            if (refresh(client, client.servers, "server", server._id, server))
              continue;
            client.servers.getOrCreate(server._id, server);
          }
          for (const server of client.servers.toList()) {
            if (
              !listed.has(server.id) &&
              !client.servers.isPartial(server.id)
            ) {
              client.serverEvents.forgetServer(server.id);
              server.$delete();
            }
          }
        }

        if (event.members) {
          for (const member of event.members) {
            if (refreshMember(client, member)) continue;
            client.serverMembers.getOrCreate(member._id, member);
          }
        }

        if (event.channels) {
          const listed = new Set<string>();
          for (const channel of event.channels) {
            listed.add(channel._id);
            if (
              refresh(client, client.channels, "channel", channel._id, channel)
            )
              continue;
            client.channels.getOrCreate(channel._id, channel);
          }
          // server rooms only: direct messages and groups are left alone,
          // and a thread goes with its room (threads are fetched as needed)
          const gone: string[] = [];
          client.channels.forEach((channel, id) => {
            if (client.channels.isPartial(id) || !channel.serverId) return;
            if (channel.parentId) {
              if (!listed.has(channel.parentId) && !listed.has(id))
                gone.push(id);
            } else if (!listed.has(id)) gone.push(id);
          });
          for (const id of gone) {
            client.emit(
              "channelDelete",
              client.channels.getUnderlyingObject(id),
            );
            client.channels.delete(id);
          }
        }

        if (event.voice_states) {
          // Ready lists every live room: a room left out emptied while we were
          // disconnected, so it must not keep the participants we knew before.
          const live = new Set(event.voice_states.map((state) => state.id));
          for (const channel of client.channels.values()) {
            if (!live.has(channel.id) && channel.voiceParticipants.size) {
              channel.voiceParticipants.clear();
            }
          }

          for (const state of event.voice_states) {
            const channel = client.channels.get(state.id);
            if (channel) {
              channel.voiceParticipants.clear();

              for (const participant of state.participants) {
                channel.voiceParticipants.set(
                  participant.id,
                  new VoiceParticipant(client, participant),
                );
              }
            }
          }
        }
        if (event.emojis) {
          for (const emoji of event.emojis) {
            client.emojis.getOrCreate(emoji._id, emoji);
          }
        }
      });

      if (client.options.syncUnreads) {
        // never block Ready on unread state: a 429 here kept the app on
        // "Connecting…"; the sync retries later with backoff
        client.channelUnreads.syncInBackground();
      }

      setReady(true);
      client.emit("ready");

      if (event.policy_changes?.length) {
        client.emit("policyChanges", event.policy_changes, async () =>
          client.api.post("/policy/acknowledge"),
        );
      }

      break;
    }
    case "Message": {
      if (!client.messages.has(event._id)) {
        batch(() => {
          if (event.member) {
            client.serverMembers.getOrCreate(event.member._id, event.member);
          }

          if (event.user) {
            client.users.getOrCreate(event.user._id, event.user, true);
          }

          delete event.member;
          delete event.user;

          client.messages.getOrCreate(event._id, event, true);

          const channel = client.channels.get(event.channel);
          if (!channel) return;

          // whoever just sent a message has stopped typing
          if (channel.typingIds.has(event.author)) {
            handleEvent(
              client,
              { type: "ChannelStopTyping", id: channel.id, user: event.author },
              setReady,
            );
          }

          client.channels.updateUnderlyingObject(
            channel.id,
            "lastMessageId",
            event._id,
          );

          // this account's own message (from here or another session) is
          // read: the server acks it for the author when it is sent
          if (event.author === client.user?.id) {
            if (client.options.syncUnreads) {
              client.channelUnreads.advance(channel.id, event._id);
            }
          } else if (
            event.mentions?.includes(client.user!.id) &&
            client.options.syncUnreads
          ) {
            const unread = client.channelUnreads.for(channel);
            client.channelUnreads.markLocal(channel.id, "mention");
            unread.messageMentionIds.add(event._id);
            client.channels.updateUnderlyingObject(
              event.channel,
              "lastMessageId",
              event._id,
            );
          }
        });
      }
      break;
    }
    case "MessageUpdate": {
      const message = client.messages.getOrPartial(event.id);
      if (message) {
        const previousMessage = {
          ...client.messages.getUnderlyingObject(event.id),
          channelId: event.channel,
        };

        client.messages.updateUnderlyingObject(event.id, {
          ...hydrate(
            "message",
            { ...event.data, channel: event.channel },
            client,
            false,
          ),
          // only real edits carry `edited`; a bot updating its message from a
          // button or menu does not
        });

        // an edit of an encrypted message: the new ciphertext is read again
        if (event.data.e2ee) {
          client.messages.updateUnderlyingObject(event.id, {
            content: undefined,
            e2eeState: "pending",
          });
          client.messageCodec?.decode(message);
        }

        client.emit("messageUpdate", message, previousMessage);
      }
      break;
    }
    case "MessageAppend": {
      const message = client.messages.getOrPartial(event.id);
      if (message) {
        const previousMessage = {
          ...client.messages.getUnderlyingObject(event.id),
          channelId: event.channel,
        };

        client.messages.updateUnderlyingObject(event.id, "embeds", (embeds) => [
          ...(embeds ?? []),
          ...(event.append.embeds?.map((embed) =>
            MessageEmbed.from(client, embed),
          ) ?? []),
        ]);

        client.messages.updateUnderlyingObject(
          event.id,
          "channelId",
          event.channel,
        );

        client.emit("messageUpdate", message, previousMessage);
      }
      break;
    }
    case "MessageDelete": {
      // the mention goes with its message, seen here before or not
      client.channelUnreads.dropMentions(event.channel, [event.id]);
      if (client.messages.getOrPartial(event.id)) {
        const message = client.messages.getUnderlyingObject(event.id);
        client.emit("messageDelete", message);
        client.messages.delete(event.id);
      }
      break;
    }
    case "BulkMessageDelete": {
      client.channelUnreads.dropMentions(event.channel, event.ids);
      batch(() =>
        client.emit(
          "messageDeleteBulk",
          event.ids
            .map((id) => {
              if (client.messages.has(id)) {
                const message = client.messages.getUnderlyingObject(id);
                client.messages.delete(id);
                return message!;
              }

              return undefined!;
            })
            .filter((x) => x),
          client.channels.get(event.channel),
        ),
      );
      break;
    }
    case "MessageReact": {
      const message = client.messages.getOrPartial(event.id);
      if (message) {
        const reactions = message.reactions;
        const set = reactions.get(event.emoji_id)!;
        if (set) {
          if (set.has(event.user_id)) return;
          set.add(event.user_id);
        } else {
          reactions.set(event.emoji_id, new ReactiveSet([event.user_id]));
        }

        client.emit(
          "messageReactionAdd",
          message,
          event.user_id,
          event.emoji_id,
        );
      }
      break;
    }
    case "MessageUnreact": {
      const message = client.messages.getOrPartial(event.id);
      if (message) {
        const set = message.reactions.get(event.emoji_id);
        if (set?.has(event.user_id)) {
          if (
            set.size === 1 &&
            !message.interactions?.reactions?.includes(event.emoji_id)
          ) {
            message.reactions.delete(event.emoji_id);
          } else {
            set.delete(event.user_id);
          }
        } else if (!client.messages.isPartial(event.id)) {
          return;
        }

        client.emit(
          "messageReactionRemove",
          message,
          event.user_id,
          event.emoji_id,
        );
      }
      break;
    }
    case "MessagePollVoteAdd":
    case "MessagePollVoteRemove":
    case "MessagePollEnd": {
      const message = client.messages.get(event.id);
      const poll = message?.poll;
      // events can arrive out of order (or after the answer to our own
      // vote): one that is not newer than what we have is dropped
      if (message && poll && event.version > (poll.version ?? 0)) {
        const counts = new Map(event.answers.map((a) => [a.id, a.count]));
        client.messages.updateUnderlyingObject(event.id, "poll", {
          ...poll,
          answers: poll.answers.map((answer) => ({
            ...answer,
            count: counts.get(answer.id) ?? answer.count ?? 0,
          })),
          ended: event.type === "MessagePollEnd" ? true : poll.ended,
          version: event.version,
        });
        client.emit("messagePollUpdate", message);
      }
      break;
    }
    case "MessagePollChoice": {
      const message = client.messages.get(event.id);
      const poll = message?.poll;
      // your choice as of an older version than ours is out of date
      if (message && poll && event.version >= (poll.version ?? 0)) {
        client.messages.updateUnderlyingObject(event.id, "poll", {
          ...poll,
          me: event.answers,
        });
        client.emit("messagePollUpdate", message);
      }
      break;
    }
    case "MessageRemoveReaction": {
      const message = client.messages.getOrPartial(event.id);
      if (message) {
        const reactions = message.reactions;
        if (reactions.has(event.emoji_id)) {
          reactions.delete(event.emoji_id);
        } else if (!client.messages.isPartial(event.id)) {
          return;
        }

        client.emit("messageReactionRemoveEmoji", message, event.emoji_id);
      }
      break;
    }
    case "ChannelCreate": {
      if (!client.channels.has(event._id)) {
        const channel = client.channels.getOrCreate(event._id, event, true);
        // a channel that became visible again (a role or permission change)
        // was dropped from its server's list when it was hidden
        const server = channel.server;
        // threads live in the threads panel and under their parent, never
        // in the server's channel list
        if (
          server &&
          !channel.parentId &&
          !channel.isThread &&
          !server.channelIds.has(channel.id)
        ) {
          server.channelIds.add(channel.id);
        }
      }
      break;
    }
    case "ChannelUpdate": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        const previousChannel = {
          ...client.channels.getUnderlyingObject(event.id),
        };

        const changes = hydrate("channel", event.data, client, false);

        if (event.clear) {
          for (const remove of event.clear) {
            switch (remove) {
              case "Description":
                changes["description"] = undefined;
                break;
              case "DefaultPermissions":
                changes["defaultPermissions"] = undefined;
                break;
              case "Icon":
                changes["icon"] = undefined;
                break;
            }
            // slow mode and voice settings turned off
            switch (remove as string) {
              case "Slowmode":
                changes["slowmode"] = 0;
                break;
              case "Voice":
                changes["voice"] = undefined;
                break;
              // a message request was accepted
              case "RequestFor":
                changes["requestFor"] = undefined;
                break;
              // it left the Spam folder
              case "RequestSpam":
                changes["requestSpam"] = false;
                break;
            }
          }
        }

        client.channels.updateUnderlyingObject(event.id, changes);
        client.emit("channelUpdate", channel, previousChannel);
      }
      break;
    }
    case "ChannelDelete": {
      if (client.channels.getOrPartial(event.id)) {
        const channel = client.channels.getUnderlyingObject(event.id);
        client.emit("channelDelete", channel);
        client.channels.delete(event.id);
      }
      break;
    }
    case "ChannelGroupJoin": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        if (!channel.recipientIds.has(event.user)) {
          channel.recipientIds.add(event.user);
        } else if (!client.channels.isPartial(event.id)) {
          return;
        }

        client.emit(
          "channelGroupJoin",
          channel,
          await client.users.fetch(event.user),
        );
      }
      break;
    }
    case "ChannelGroupLeave": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        if (channel.recipientIds.has(event.user)) {
          channel.recipientIds.delete(event.user);
        } else if (!client.channels.isPartial(event.id)) {
          return;
        }

        client.emit(
          "channelGroupLeave",
          channel,
          client.users.getOrPartial(event.user)!,
        );
      }
      break;
    }
    case "ChannelStartTyping": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        if (!channel.typingIds.has(event.user)) {
          channel.typingIds.add(event.user);

          clearTimeout(channel._typingTimers[event.user]);
          channel._typingTimers[event.user] = setTimeout(
            () =>
              handleEvent(
                client,
                { ...event, type: "ChannelStopTyping" },
                setReady,
              ),
            4000,
          );

          client.emit(
            "channelStartTyping",
            channel,
            client.users.getOrPartial(event.user)!,
          );
        }
      }
      break;
    }
    case "ChannelStopTyping": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        if (channel.typingIds.has(event.user)) {
          channel.typingIds.delete(event.user);

          clearTimeout(channel._typingTimers[event.user]);
          delete channel._typingTimers[event.user];

          client.emit(
            "channelStopTyping",
            channel,
            client.users.getOrPartial(event.user)!,
          );
        }
      }
      break;
    }
    case "ChannelAck": {
      const channel = client.channels.getOrPartial(event.id);
      // another session of this account read the channel: it is read here too
      if (client.options.syncUnreads && event.user === client.user?.id) {
        client.channelUnreads.advance(event.id, event.message_id);
      }
      if (channel) {
        client.emit("channelAcknowledged", channel, event.message_id);
      }
      break;
    }
    case "ServerCreate": {
      if (!client.servers.has(event.server._id)) {
        batch(() => {
          for (const channel of event.channels) {
            client.channels.getOrCreate(channel._id, channel);
          }

          client.servers.getOrCreate(event.server._id, event.server, true);

          // the server's own emoji and who is in its voice rooms, as Ready
          // gives them for servers you were in already
          for (const emoji of event.emojis ?? []) {
            client.emojis.getOrCreate(emoji._id, emoji);
          }
          for (const state of event.voice_states ?? []) {
            const channel = client.channels.get(state.id);
            if (!channel) continue;
            channel.voiceParticipants.clear();
            for (const participant of state.participants) {
              channel.voiceParticipants.set(
                participant.id,
                new VoiceParticipant(client, participant),
              );
            }
          }
        });
      }
      break;
    }
    case "ServerUpdate": {
      const server = client.servers.getOrPartial(event.id);
      if (server) {
        const previousServer = {
          ...client.servers.getUnderlyingObject(event.id),
        };

        const changes = hydrate("server", event.data, client, false);

        if (event.clear) {
          for (const remove of event.clear) {
            switch (remove) {
              case "Banner":
                changes["banner"] = undefined;
                break;
              case "Categories":
                changes["categories"] = undefined;
                break;
              case "SystemMessages":
                changes["systemMessages"] = undefined;
                break;
              case "Description":
                changes["description"] = undefined;
                break;
              case "Icon":
                changes["icon"] = undefined;
                break;
            }
            // Zrzur fields, not in the upstream API types
            switch (remove as string) {
              case "RulesChannel":
                changes["rulesChannelId"] = undefined;
                break;
              case "Stats":
                changes["stats"] = undefined;
                break;
              case "Lobby":
                changes["lobby"] = undefined;
                break;
              case "VanityInvite":
                changes["vanityInvite"] = undefined;
                break;
              case "Tickets":
                changes["tickets"] = undefined;
                break;
              case "RulesScreening":
                changes["rulesScreeningSince"] = undefined;
                break;
            }
          }
        }

        client.servers.updateUnderlyingObject(event.id, changes);
        client.emit("serverUpdate", server, previousServer);
      }
      break;
    }
    case "ServerDelete": {
      client.serverEvents.forgetServer(event.id);
      const server = client.servers.getOrPartial(event.id);
      if (server) {
        // TODO: server should tell us if it's a leave or delete on our end
        server.$delete();
      }
      break;
    }
    case "ServerRoleUpdate": {
      const server = client.servers.getOrPartial(event.id);
      if (server) {
        const role = server.roles.get(event.role_id);
        // a colour or icon taken away comes as a clear, not in the data
        const cleared: Record<string, null> = {};
        for (const field of (event as { clear?: string[] }).clear ?? []) {
          if (field === "Colour") cleared.colour = null;
          if (field === "Icon") cleared.icon = null;
          if (field === "NameStyle") cleared.name_style = null;
        }
        server.roles.set(
          event.role_id,
          role
            ? role.with({ ...event.data, ...cleared } as typeof event.data)
            : new ServerRole(client, server.id, event.role_id, {
                _id: event.role_id,
                name: "",
                permissions: { a: 0, d: 0 },
                ...event.data,
              }),
        );

        client.emit("serverRoleUpdate", server, event.role_id, role?.data);
      }
      break;
    }
    case "ServerRoleRanksUpdate": {
      const server = client.servers.getOrPartial(event.id);
      if (server && event.ranks) {
        event.ranks.forEach((roleId: string, idx: number) => {
          const role = server.roles.get(roleId);
          if (role) {
            server.roles.set(roleId, role.with({ rank: idx }));
          }
        });
        client.emit("serverRoleRanksUpdate", server, event.ranks);
      }
      break;
    }
    case "ServerRoleDelete": {
      const server = client.servers.getOrPartial(event.id);
      if (server) {
        const roles = server.roles;
        const role = roles.get(event.role_id);
        if (role) {
          roles.delete(event.role_id);
        } else if (!client.servers.isPartial(event.id)) {
          return;
        }

        client.emit("serverRoleDelete", server, event.role_id, role?.data);
      }
      break;
    }
    case "ServerMemberJoin": {
      const id = {
        server: event.id,
        user: event.user,
      };

      if (!client.serverMembers.hasByKey(id)) {
        if (!client.users.has(id.user)) {
          if (client.options.eagerFetching) {
            await client.users.fetch(id.user);
          }
        }

        client.emit(
          "serverMemberJoin",
          // the server sends the whole member: the roles given on joining
          // show at once (their colour, their place in the list)
          client.serverMembers.getOrCreate(
            id,
            (
              event as {
                member?: Parameters<typeof client.serverMembers.getOrCreate>[1];
              }
            ).member ?? {
              _id: id,
              joined_at: new Date().toUTCString(),
            },
          ),
        );
      }
      break;
    }
    case "ServerMemberUpdate": {
      const member = client.serverMembers.getOrPartial(event.id);
      if (member) {
        const previousMember = {
          ...client.serverMembers.getUnderlyingObject(
            event.id.server + event.id.user,
          ),
        };

        const changes = hydrate("serverMember", event.data, client, false);

        if (event.clear) {
          for (const remove of event.clear) {
            switch (remove) {
              case "Nickname":
                changes["nickname"] = undefined;
                break;
              case "Avatar":
                changes["avatar"] = undefined;
                break;
              case "Roles":
                changes["roles"] = [];
                break;
              case "Timeout":
                changes["timeout"] = undefined;
                break;
              case "Pronouns":
                changes["pronouns"] = undefined;
                break;
              case "CanPublish":
                changes["canPublish"] = undefined;
                break;
              case "CanReceive":
                changes["canReceive"] = undefined;
                break;
            }
          }
        }

        client.serverMembers.updateUnderlyingObject(
          event.id.server + event.id.user,
          changes,
        );

        client.emit("serverMemberUpdate", member, previousMember);
      }
      break;
    }
    case "ServerMemberLeave": {
      if (event.user && event.user === client.user!.id) {
        handleEvent(
          client,
          {
            type: "ServerDelete",
            id: event.id,
          },
          setReady,
        );

        return;
      }

      const id = {
        server: event.id,
        user: event.user,
      };

      if (client.serverMembers.getOrPartial(id)) {
        const member = client.serverMembers.getUnderlyingObject(
          id.server + id.user,
        );

        client.emit("serverMemberLeave", member);
        client.serverMembers.delete(id.server + id.user);
      }
      break;
    }
    case "UserUpdate": {
      const user = client.users.getOrPartial(event.id);
      if (user) {
        const previousUser = {
          ...client.users.getUnderlyingObject(event.id),
        };

        const changes = hydrate("user", event.data, client, false);

        if (event.clear) {
          // the server clears first and then writes the new data (an
          // emoji-only status is a StatusText clear plus a new emoji): every
          // clear applies to the old status, the new status goes on top once
          const newStatus = changes["status"];
          let cleared: typeof previousUser.status | undefined;
          for (const remove of event.clear) {
            switch (remove) {
              case "Avatar":
                changes["avatar"] = undefined;
                break;
              case "StatusPresence":
                cleared = {
                  ...(cleared ?? previousUser.status ?? {}),
                  presence: undefined,
                };
                break;
              case "StatusText":
                cleared = {
                  ...(cleared ?? previousUser.status ?? {}),
                  // the emoji and expiry belong to the text
                  text: undefined,
                  emoji: undefined,
                  expires_at: undefined,
                };
                break;
              case "Pronouns":
                changes["pronouns"] = undefined;
                break;
              case "Style":
                changes["style"] = undefined;
                break;
            }
            if ((remove as string) === "DisplayName") {
              changes["displayName"] = undefined;
            }
          }
          if (cleared) {
            changes["status"] = { ...cleared, ...(newStatus ?? {}) };
          }
        }

        // the owner id of a bot reaches only its owner and staff: an update
        // without it keeps the one this client already knew
        if (changes.bot && !changes.bot.owner && previousUser.bot?.owner) {
          changes.bot = { ...changes.bot, owner: previousUser.bot.owner };
        }

        client.users.updateUnderlyingObject(event.id, changes);
        client.users.noteGatewayUpdate(event.id);
        client.emit("userUpdate", user, previousUser);
      }
      break;
    }
    case "UserRelationship": {
      // Live UserUpdate events are dropped for unknown users (see UserUpdate
      // below), so make sure this user exists in the cache before delegating.
      client.users.getOrCreate(event.user._id, event.user, true);

      handleEvent(
        client,
        {
          type: "UserUpdate",
          id: event.user._id,
          data: {
            relationship: event.user.relationship!,
          },
        },
        setReady,
      );
      break;
    }
    case "ActivityRefused": {
      client.emit("activityRefused", event.source, event.error as never);
      break;
    }
    case "PrivacyUpdate": {
      client.emit("privacyUpdate", event.privacy);
      break;
    }
    case "UserPresence": {
      handleEvent(
        client,
        {
          type: "UserUpdate",
          id: event.id,
          data: {
            online: event.online,
          },
        },
        setReady,
      );
      break;
    }
    case "UserSettingsUpdate": {
      client.emit("userSettingsUpdate", event.id, event.update);
      break;
    }
    case "UserPlatformWipe": {
      batch(() => {
        handleEvent(
          client,
          {
            type: "BulkMessageDelete",
            channel: "0",
            ids: client.messages
              .toList()
              .filter((message) => message.authorId === event.user_id)
              .map((message) => message.id),
          },
          setReady,
        );

        handleEvent(
          client,
          {
            type: "UserUpdate",
            id: event.user_id,
            data: {
              username: `Deleted User`,
              online: false,
              flags: event.flags,
              badges: 0,
              relationship: "None",
            },
            clear: ["Avatar", "StatusPresence", "StatusText"],
          },
          setReady,
        );
      });

      break;
    }
    case "EmojiCreate": {
      if (!client.emojis.has(event._id)) {
        client.emojis.getOrCreate(event._id, event, true);
      }
      break;
    }
    case "EmojiUpdate": {
      // a renamed emoji: the picker, completion and settings follow
      const update = event as unknown as { id: string; data: object };
      if (client.emojis.getOrPartial(update.id)) {
        client.emojis.updateUnderlyingObject(
          update.id,
          hydrate("emoji", update.data as never, client, false),
        );
      }
      break;
    }
    case "EmojiDelete": {
      if (client.emojis.getOrPartial(event.id)) {
        const emoji = client.emojis.getUnderlyingObject(event.id);
        client.emit("emojiDelete", emoji);
        client.emojis.delete(event.id);
      }
      break;
    }
    case "Auth": {
      // TODO: implement DeleteSession and DeleteAllSessions
      break;
    }
    case "ServerEventCreate": {
      const { type: _, ...created } = event;
      client.serverEvents.upsert(created);
      break;
    }
    case "ServerEventUpdate": {
      const before = client.serverEvents.upsert(event.event);
      if (
        event.event.status === "Active" &&
        before?.status !== "Active" &&
        client.serverEvents.isInterested(event.event._id)
      ) {
        client.emit("serverEventStarted", event.event);
      }
      break;
    }
    case "ServerEventDelete": {
      client.serverEvents.remove(event.id);
      break;
    }
    case "ServerEventInterest": {
      client.serverEvents.interest(
        event.id,
        event.user,
        event.interested,
        event.count,
      );
      break;
    }
    case "ServerEventCounts": {
      client.serverEvents.counts(event.id, event.counts);
      break;
    }
    case "ServerEventRsvpUpdate": {
      client.serverEvents.ownAnswer(event.id, event.rsvp);
      break;
    }
    case "AccountAgeUpdate": {
      client.emit("accountAgeUpdate", event.band);
      break;
    }
    case "VoiceChannelJoin": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        channel.voiceParticipants.set(
          event.state.id,
          new VoiceParticipant(client, event.state),
        );
        // todo: event
      }
      break;
    }
    case "VoiceChannelLeave": {
      const channel = client.channels.getOrPartial(event.id);
      if (channel) {
        channel.voiceParticipants.delete(event.user);
        // todo: event
      }
      client.emit("voiceChannelLeave", event.id, event.user);
      break;
    }
    case "VoiceChannelMove": {
      client.channels
        .getOrPartial(event.from)
        ?.voiceParticipants.delete(event.user);
      client.channels
        .getOrPartial(event.to)
        ?.voiceParticipants.set(
          event.user,
          new VoiceParticipant(client, event.state),
        );
      break;
    }
    case "UserVoiceStateUpdate": {
      const channel = client.channels.getOrPartial(event.channel_id);
      if (channel) {
        channel.voiceParticipants.get(event.id)?.update(event.data);
        // todo: event
      }
      break;
    }
    case "UserMoveVoiceChannel": {
      client.emit("userMoveVoiceChannel", {
        node: event.node,
        from: event.from,
        to: event.to,
        token: event.token,
      });
      break;
    }
    case "UserSlowmodes": {
      for (const slowmode of event.slowmodes) {
        const channel = client.channels.getOrPartial(slowmode.channel_id);
        if (channel) {
          channel.setUserSlowmode(slowmode);
        }
      }
      client.emit("userSlowmodes");
      break;
    }
    // stage, soundboard and call ringing events: handed to the app's voice
    // screens as they are (the one test keeps the first download small)
    default:
      if (/^(S(tage|oundboard)|Voice(CallUpdate|RingEnd)$)/.test(event.type))
        client.emit("voiceEvent", event as VoiceEvent);
      // the Designs gallery keeps its own list
      else if (event.type.startsWith("CommunityItem"))
        client.emit("designEvent", event as DesignEvent);
      // server stickers: kept by the screens that show them
      else if (/^Sticker(Create|Update|Delete)$/.test(event.type))
        client.emit("stickerEvent", event as StickerEvent);
      // Ask to Join: shown by the app, nothing is kept here
      else if (/^GameJoin(Request|Answer)$/.test(event.type))
        client.emit("gameJoinEvent", event as GameJoinEvent);
      // end-to-end encryption: the app's codec follows the chat's group
      else if (event.type === "E2eeCommit" || event.type === "E2eeWelcome")
        client.emit("e2eeEvent", event as E2eeEvent);
  }
}

/**
 * Replace a known object's data with a fresh full copy (Ready), keeping the
 * object the app already holds. False when it is not known yet.
 */
function refresh(
  client: Client,
  collection: {
    has(id: string): boolean;
    isPartial(id: string): boolean;
    getUnderlyingObject(id: string): object;
    updateUnderlyingObject: (id: string, value: never) => void;
  },
  type: "server" | "channel",
  id: string,
  data: object,
): boolean {
  if (!collection.has(id) || collection.isPartial(id)) return false;
  const next = hydrate(type, data as never, client, true) as Record<
    string,
    unknown
  >;
  // what the fresh copy leaves out was taken away (a cleared override)
  for (const key of Object.keys(collection.getUnderlyingObject(id))) {
    if (!(key in next)) next[key] = undefined;
  }
  collection.updateUnderlyingObject(id, next as never);
  return true;
}

/** The same for a member, whose key is { server, user } */
function refreshMember(
  client: Client,
  member: { _id: { server: string; user: string } },
): boolean {
  const id = member._id.server + member._id.user;
  if (!client.serverMembers.has(id) || client.serverMembers.isPartial(id))
    return false;
  const next = hydrate("serverMember", member as never, client, true) as Record<
    string,
    unknown
  >;
  for (const k of Object.keys(client.serverMembers.getUnderlyingObject(id))) {
    if (!(k in next)) next[k] = undefined;
  }
  client.serverMembers.updateUnderlyingObject(id, next as never);
  return true;
}
