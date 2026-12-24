import type * as APITypes from "../api/types.js";
import type {
  Channel,
  ChannelUnread,
  Emoji,
  Error,
  FieldsChannel,
  FieldsMember,
  FieldsRole,
  FieldsServer,
  FieldsUser,
  Member,
  MemberCompositeKey,
  Message,
  RelationshipStatus,
  Role,
  Server,
  User,
} from "../api/types.js";

/** Optional fields of a message that an update can remove */
export type FieldsMessage = "Pinned";

/** Why a member is no longer in a server */
export type RemovalIntention = "Leave" | "Kick" | "Ban";

/** Age group of an account */
export type AgeBand = APITypes.AgeBand;

/** Vote count of one poll answer, as poll events carry it (Zrzur) */
export type PollAnswerCount = { id: number; count: number };

/**
 * An activity as an app sends it (`SetActivity`): a `UserActivity` without
 * its `source`. Only in the gateway schema, so not in the generated types.
 */
export type DataActivity = Omit<
  APITypes.UserActivity,
  "source" | "join_requests"
> & {
  /**
   * The game set a join secret, so it can take people in (Zrzur, P7-08).
   * The server works out who may ask; the secret itself is never sent here.
   */
  joinable?: boolean;
};

/**
 * Version 1 of the events protocol
 */
export type ProtocolV1 = {
  client: ClientMessage;
  server: ServerMessage;

  types: {
    policyChange: PolicyChange;
  };
};

/**
 * Messages sent to the server
 */
export type ClientMessage =
  | {
      type: "Authenticate";
      token: string;
      intents?: number;
      /** Keep the session for a short time after a drop so it can be resumed */
      resumable?: boolean;
    }
  | {
      /** Continue a dropped resumable session from the last `seq` seen */
      type: "Resume";
      token: string;
      session_id: string;
      seq: number;
    }
  | {
      type: "BeginTyping";
      channel: string;
    }
  | {
      type: "EndTyping";
      channel: string;
    }
  | {
      /** Receive the member and presence events of one server for a while (apps) */
      type: "Subscribe";
      server_id: string;
    }
  | {
      type: "Ping";
      data: number;
    }
  | {
      type: "Pong";
      data: number;
    }
  | {
      /**
       * Set what you are doing right now, or clear it with `activity: null`.
       * People use `Rpc` (an app that told the desktop app) or `Desktop` (a
       * program it saw running); a bot uses `Bot` and nothing else (Playing,
       * Listening, Watching or Competing; name, details, state and times
       * only). Refusals arrive as an `ActivityRefused` event. At most 5
       * changes in 20 s.
       */
      type: "SetActivity";
      source: "Rpc" | "Desktop" | "Bot";
      activity: DataActivity | null;
    };

/**
 * Messages sent from the server
 */
export type ServerMessage =
  | { type: "Error"; data: Error }
  /**
   * A `SetActivity` was refused (rich presence). Not an error of the
   * connection: the session goes on; do not send the same activity again.
   */
  | {
      type: "ActivityRefused";
      source: "Rpc" | "Desktop" | "Bot";
      error: Error;
    }
  /** Your own privacy settings changed (from any of your sessions) */
  | { type: "PrivacyUpdate"; privacy: APITypes.UserPrivacy }
  | { type: "InteractionCreate"; interaction: Interaction }
  | {
      type: "InteractionStateUpdate";
      id: string;
      channel_id: string;
      state: InteractionState;
      message_id?: string;
    }
  | { type: "EphemeralMessageCreate"; message: EphemeralMessage }
  | { type: "EphemeralMessageUpdate"; message: EphemeralMessage }
  | { type: "EphemeralMessageDelete"; id: string; channel_id: string }
  | {
      type: "InteractionModal";
      id: string;
      channel_id: string;
      modal: APITypes.Modal;
    }
  | {
      type: "InteractionAutocompleteResult";
      id: string;
      choices: APITypes.CommandOptionChoice[];
    }
  | {
      type: "ApplicationCommandsUpdate";
      application_id: string;
      server_id: string;
    }
  | { type: "Bulk"; v: ServerMessage[] }
  | { type: "Authenticated" }
  | ({ type: "Ready" } & Partial<ReadyData>)
  /** A resume worked: the missed events came before this */
  | { type: "Resumed" }
  /** A resume did not work; the gateway authenticates anew on the same socket */
  | { type: "InvalidSession"; resumable: boolean }
  | { type: "Ping"; data: number }
  | { type: "Pong"; data: number }
  | ({ type: "Message" } & Message)
  | {
      type: "MessageUpdate";
      id: string;
      channel: string;
      data: Partial<Message>;
      /** Fields that were removed from the message */
      clear?: FieldsMessage[];
    }
  | {
      type: "MessageAppend";
      id: string;
      channel: string;
      append: Pick<Partial<Message>, "embeds">;
    }
  | { type: "MessageDelete"; id: string; channel: string }
  | {
      type: "MessageReact";
      id: string;
      channel_id: string;
      user_id: string;
      emoji_id: string;
    }
  | {
      type: "MessageUnreact";
      id: string;
      channel_id: string;
      user_id: string;
      emoji_id: string;
    }
  | {
      type: "MessageRemoveReaction";
      id: string;
      channel_id: string;
      emoji_id: string;
    }
  | {
      /** Someone chose an answer: counts of every answer after it (Zrzur) */
      type: "MessagePollVoteAdd";
      id: string;
      channel_id: string;
      answer_id: number;
      answers: PollAnswerCount[];
      /** Votes of every answer together */
      total: number;
      /** Poll version after this change; drop events older than the stored poll */
      version: number;
    }
  | {
      /** Someone took back an answer: counts after it (Zrzur) */
      type: "MessagePollVoteRemove";
      id: string;
      channel_id: string;
      answer_id: number;
      answers: PollAnswerCount[];
      /** Votes of every answer together */
      total: number;
      /** Poll version after this change; drop events older than the stored poll */
      version: number;
    }
  | {
      /** Your own choice on a poll changed; to your sessions only (Zrzur) */
      type: "MessagePollChoice";
      id: string;
      channel_id: string;
      answers: number[];
      version: number;
    }
  | {
      /** A poll closed: final counts (Zrzur) */
      type: "MessagePollEnd";
      id: string;
      channel_id: string;
      answers: PollAnswerCount[];
      /** Votes of every answer together */
      total: number;
      /** Poll version after this change; drop events older than the stored poll */
      version: number;
    }
  | { type: "BulkMessageDelete"; channel: string; ids: string[] }
  | ({ type: "ChannelCreate" } & Channel)
  | {
      type: "ChannelUpdate";
      id: string;
      data: Partial<Channel>;
      clear?: FieldsChannel[];
    }
  | { type: "ChannelDelete"; id: string }
  | { type: "ChannelGroupJoin"; id: string; user: string }
  | { type: "ChannelGroupLeave"; id: string; user: string }
  | { type: "Logout" }
  | { type: "Bees" }
  | { type: "EmojiUpdate"; id: string; data: Partial<APITypes.Emoji> }
  | {
      /** A new report (to staff sessions only) */
      type: "ReportCreate";
      _id: string;
      author_id: string;
      content: unknown;
      additional_context: string;
      status: "Created" | "Rejected" | "Resolved";
      rejection_reason?: string;
      closed_at?: string | null;
      notes?: string;
    }
  | ({ type: "WebhookCreate" } & APITypes.Webhook)
  | {
      type: "WebhookUpdate";
      id: string;
      channel_id: string;
      data: Partial<APITypes.Webhook>;
      remove: APITypes.FieldsWebhook[];
    }
  | { type: "WebhookDelete"; id: string; channel_id: string }
  | { type: "ChannelStartTyping"; id: string; user: string }
  | { type: "ChannelStopTyping"; id: string; user: string }
  | { type: "ChannelAck"; id: string; user: string; message_id: string }
  | {
      type: "ServerCreate";
      id: string;
      server: Server;
      channels: Channel[];
      emojis: Emoji[];
      voice_states: ChannelVoiceState[];
    }
  | {
      type: "ServerUpdate";
      id: string;
      data: Partial<Server>;
      clear?: FieldsServer[];
    }
  | { type: "ServerDelete"; id: string }
  | {
      type: "ServerMemberUpdate";
      id: MemberCompositeKey;
      data: Partial<Member>;
      clear?: FieldsMember[];
    }
  | {
      type: "ServerMemberJoin";
      /** Server id */
      id: string;
      /** User id (the same as `member._id.user`) */
      user: string;
      member: Member;
    }
  | {
      type: "ServerMemberLeave";
      /** Server id */
      id: string;
      /** User id */
      user: string;
      /** Whether the member left, was kicked or was banned */
      reason: RemovalIntention;
    }
  | {
      type: "ServerRoleUpdate";
      id: string;
      role_id: string;
      data: Partial<Role>;
      clear?: FieldsRole[];
    }
  | { type: "ServerRoleRanksUpdate"; id: string; ranks: string[] }
  | { type: "ServerRoleDelete"; id: string; role_id: string }
  | {
      type: "UserUpdate";
      id: string;
      data: Partial<User>;
      clear?: FieldsUser[];
      event_id?: string | null;
    }
  | {
      type: "UserRelationship";
      /** Your own user id */
      id: string;
      /** The other user; `user.relationship` is the new relationship */
      user: User;
      /** @deprecated Never sent by the server: read `user.relationship` */
      status?: RelationshipStatus;
    }
  /** @deprecated Not sent by current servers: presence arrives in `UserUpdate` */
  | { type: "UserPresence"; id: string; online: boolean }
  | {
      type: "UserSettingsUpdate";
      id: string;
      update: { [key: string]: [number, string] };
    }
  | { type: "UserPlatformWipe"; user_id: string; flags: number }
  | ({ type: "EmojiCreate" } & Emoji)
  | { type: "EmojiDelete"; id: string }
  | ({ type: "ServerEventCreate" } & APITypes.ServerEvent)
  | { type: "ServerEventUpdate"; event: APITypes.ServerEvent }
  | { type: "ServerEventDelete"; id: string; server: string }
  /** Bots only, about their own activity: somebody opened it in a voice room */
  | { type: "RoomAppSessionStart"; session: APITypes.RoomAppSession }
  /** Somebody came or left */
  | { type: "RoomAppSessionUpdate"; session: APITypes.RoomAppSession }
  /** The last person left, or it was ended */
  | {
      type: "RoomAppSessionEnd";
      /** Id of the session */
      id: string;
      app_id: string;
      channel_id: string;
      server_id?: string;
    }
  | {
      /**
       * The number of people taking part changed (the older form of
       * `ServerEventCounts`). `user` is empty, except on the copy sent to
       * the person who answered.
       */
      type: "ServerEventInterest";
      id: string;
      server: string;
      /** The place's channel, for channel places */
      channel?: string;
      user: string;
      interested: boolean;
      count: number;
    }
  | {
      /** The answer counts of an event changed. It does not say who answered. */
      type: "ServerEventCounts";
      id: string;
      server: string;
      /** The place's channel, for channel places */
      channel?: string;
      counts: APITypes.ServerEventCounts;
    }
  | {
      /**
       * Your own answer to an event changed (sent only to you): you answered
       * on another device, a seat became yours, or an organiser removed you.
       * Without `rsvp` you have no answer now.
       */
      type: "ServerEventRsvpUpdate";
      id: string;
      server: string;
      rsvp?: APITypes.ServerEventRsvp;
    }
  | { type: "AccountAgeUpdate"; band: AgeBand }
  | ({
      type: "Auth";
    } & (
      | {
          event_type: "DeleteSession";
          user_id: string;
          session_id: string;
        }
      | {
          event_type: "DeleteAllSessions";
          user_id: string;
          exclude_session_id: string;
        }
    ))
  | {
      type: "VoiceChannelJoin";
      id: string;
      state: UserVoiceState;
    }
  | {
      type: "VoiceChannelLeave";
      id: string;
      user: string;
    }
  | {
      type: "VoiceChannelMove";
      user: string;
      from: string;
      to: string;
      state: UserVoiceState;
    }
  | {
      type: "UserVoiceStateUpdate";
      id: string;
      channel_id: string;
      data: Partial<UserVoiceState>;
    }
  | {
      type: "UserMoveVoiceChannel";
      node: string;
      from: string;
      to: string;
      token: string;
    }
  | {
      type: "UserSlowmodes";
      slowmodes: UserSlowmodes[];
    }
  | {
      /** Clips or recording in a voice room changed: the whole state */
      type: "VoiceCaptureUpdate";
      /** The voice channel */
      id: string;
      data: APITypes.VoiceCaptureState;
    }
  | {
      /** A reminder the person set on a message is due (to their sessions only) */
      type: "MessageReminderDue";
      reminder: APITypes.MessageReminder;
      /** The message, when it can still be read */
      message?: Message | null;
      /** Its author, when the message is there */
      user?: User | null;
    }
  | VoiceEvent
  | DesignEvent
  | StickerEvent
  | GameJoinEvent
  | E2eeEvent;

/**
 * Changes to a server's stickers (the client hands them on as
 * `stickerEvent`; the stickers themselves are fetched when needed)
 */
export type StickerEvent =
  | ({ type: "StickerCreate" } & APITypes.Sticker)
  | ({ type: "StickerUpdate" } & APITypes.Sticker)
  | { type: "StickerDelete"; id: string; server: string };

/**
 * Ask to Join (Zrzur): someone asks to join your game, or your request was
 * answered. Only ever sent to you. An accepted answer may carry the game's
 * join secret: hand it to the desktop app, never show or keep it.
 */
export type GameJoinEvent =
  | ({ type: "GameJoinRequest" } & APITypes.GameJoinRequest)
  | {
      type: "GameJoinAnswer";
      id: string;
      accepted: boolean;
      join?: APITypes.GameJoin;
    };

/**
 * Changes to the public Designs gallery (decorations, nameplates, effects,
 * profile frames), sent to every signed-in person (the client hands them on
 * as `designEvent`). Only the public view of a design travels: `favourite`
 * is always false, so keep your own.
 */
export type DesignEvent =
  /** A design joined the gallery (published or approved) */
  | ({ type: "CommunityItemCreate" } & APITypes.CommunityItem)
  /** A design in the gallery changed (name, image, tags...) */
  | ({ type: "CommunityItemUpdate" } & APITypes.CommunityItem)
  /** A design left the gallery; ids you never saw can arrive too */
  | { type: "CommunityItemDelete"; id: string }
  /** More people applied a design */
  | { type: "CommunityItemPopularity"; id: string; popularity: number };

/**
 * What changed on a stage (`StageUpdate`); only the fields that changed
 * are present. Gateway only, so not in the OpenAPI document.
 */
export type StageChange = {
  /** New topic; an empty string clears it */
  topic?: string | null;
  /** Became speakers */
  speakers_added?: string[];
  /** Went back to the audience (or left) */
  speakers_removed?: string[];
  /** Raised a hand */
  hands_raised?: string[];
  /** Hand went down */
  hands_lowered?: string[];
  /** The stage ended: topic, speakers and hands are gone */
  ended?: boolean;
};

/**
 * End-to-end encryption events (Zrzur, proposal 0023; the client hands them
 * on as `e2eeEvent`). Every byte field is base64 the server cannot read.
 */
export type E2eeEvent =
  | {
      /** A chat's MLS group moved from `epoch` to the next */
      type: "E2eeCommit";
      channel: string;
      epoch: number;
      device: string;
      data: string;
    }
  | {
      /** A Welcome waits for one of this account's sessions */
      type: "E2eeWelcome";
      channel: string;
      device: string;
    };

/**
 * Stage and soundboard events (the client hands them on as `voiceEvent`)
 */
export type VoiceEvent =
  | {
      /** What changed on a stage */
      type: "StageUpdate";
      id: string;
      data: StageChange;
    }
  | {
      /** Someone played a soundboard sound in a call you are in */
      type: "SoundboardPlay";
      channel_id: string;
      sound_id: string;
      user: string;
    }
  | ({ type: "SoundboardSoundCreate" } & APITypes.SoundboardSound)
  | ({ type: "SoundboardSoundUpdate" } & APITypes.SoundboardSound)
  | { type: "SoundboardSoundDelete"; id: string; server: string }
  | {
      /**
       * A DM or group call started (sent to the people it rings) or ended
       * (sent to the channel)
       */
      type: "VoiceCallUpdate";
      initiator_id: string;
      channel_id: string;
      started_at?: string | null;
      ended: boolean;
    }
  | {
      /** One person stopped being rung in a DM or group call */
      type: "VoiceRingEnd";
      channel_id: string;
      user: string;
      reason: RingEndReason;
    };

/**
 * Why someone stopped being rung: they declined, joined (on any device),
 * nobody answered, the caller stopped ringing them, or the call ended
 */
export type RingEndReason =
  "Declined" | "Answered" | "Missed" | "Stopped" | "Ended";

/**
 * Policy change type
 */
export type PolicyChange = {
  created_time: string;
  effective_time: string;
  description: string;
  url: string;
};

/**
 * Voice state for a user
 */
export type UserVoiceState = {
  id: string;
  joined_at: number;
  is_receiving: boolean;
  is_publishing: boolean;
  screensharing: boolean;
  camera: boolean;
};

/**
 * Voice state for a channel
 */
export type ChannelVoiceState = {
  id: string;
  participants: UserVoiceState[];
};

/**
 * Channel slowmodes for the active user
 */
export type UserSlowmodes = {
  channel_id: string;
  duration: number;
  retry_after: number;
  receivedAt?: number;
};

/**
 * Initial synchronisation packet
 */
export type ReadyData = {
  users: User[];
  servers: Server[];
  channels: Channel[];
  members: Member[];
  emojis: Emoji[];
  voice_states: ChannelVoiceState[];

  user_settings: Record<string, unknown>;
  channel_unreads: ChannelUnread[];

  policy_changes: PolicyChange[];

  /** Id of a resumable session (only when one was asked for) */
  session_id: string;
};

/* Interactions (gateway only, so not in the OpenAPI document) */

/** Users, members, roles, channels and files an interaction refers to */
export type InteractionResolved = {
  users?: Record<string, User>;
  members?: Record<string, Member>;
  roles?: Record<string, Role>;
  channels?: Record<string, Channel>;
  /** Files given to `Attachment` options, by file id */
  attachments?: Record<string, APITypes.File>;
};

/** An interaction as the gateway delivers it to the bot (`InteractionCreate`) */
export type Interaction = {
  _id: string;
  /** Protocol version */
  version: number;
  application_id: string;
  type: APITypes.InteractionType;
  /** Token for the callback, edits and follow-ups; only sent to the bot */
  token?: string;
  /** User who triggered the interaction */
  user: User;
  member?: Member;
  server_id?: string;
  channel_id: string;
  /** The user's effective permissions in the channel */
  user_permissions: number;
  /** The bot's effective permissions in the channel */
  app_permissions: number;
  /** Decimal strings of the two values above; lose no bits in JavaScript. Absent on older servers. */
  user_permissions_string?: string;
  app_permissions_string?: string;
  locale?: string;
  command?: {
    id: string;
    name: string;
    type: APITypes.ApplicationCommandType;
    /** Command revision the user saw */
    version: string;
    options?: APITypes.InteractionDataOption[];
    /** Target user or message of a context menu command */
    target_id?: string;
    /** Autocomplete only: the option being typed into */
    focused?: string;
    resolved?: InteractionResolved;
  };
  /** Message the component sits on (components, and modals opened from one) */
  message_id?: string;
  /** Whether `message_id` is an ephemeral message */
  message_ephemeral?: boolean;
  component?: {
    custom_id: string;
    /** `Button`, `StringSelect`, `UserSelect`, `RoleSelect`, `MentionableSelect` or `ChannelSelect` */
    component_type: string;
    /** Chosen values of a select */
    values?: string[];
    resolved?: InteractionResolved;
  };
  modal?: {
    custom_id: string;
    fields: APITypes.ModalFieldValue[];
    resolved?: InteractionResolved;
  };
  /** `Start` only: the person pressed Start in their direct message with the bot */
  start?: {
    /** `?start=` of the bot link they opened (1-64 of `A-Z a-z 0-9 _ -`) */
    payload?: string;
  };
  /** The bot must call back before this time */
  respond_by: string;
  /** The token stops working at this time */
  expires_at: string;
};

/** Progress of an interaction, sent to the user who started it */
export type InteractionState =
  "Deferred" | "DeferredUpdate" | "Responded" | "Failed";

/** A message only the invoking user sees; never stored in the channel */
export type EphemeralMessage = {
  _id: string;
  interaction_id: string;
  author: string;
  channel_id: string;
  content?: string;
  embeds?: APITypes.SendableEmbed[];
  components?: APITypes.ComponentBlock[];
  edited?: string;
};
