import { ReactiveMap } from "@solid-primitives/map";
import { ReactiveSet } from "@solid-primitives/set";

import type * as APITypes from "../../api/types.js";
import type {
  Server as APIServer,
  Category,
  SystemMessageChannels,
} from "../../api/types.js";
import type { Client } from "../Client.js";
import { File } from "../classes/File.js";
import { ServerRole } from "../classes/ServerRole.js";
import { type WithoutNull, withoutNull } from "../lib/withoutNull.js";

import type { Hydrate } from "./index.js";

export type HydratedServer = {
  id: string;
  ownerId: string;

  name: string;
  description?: string;

  icon?: File;
  banner?: File;

  channelIds: ReactiveSet<string>;
  categories?: Category[];

  systemMessages?: SystemMessageChannels;
  roles: ReactiveMap<string, ServerRole>;
  defaultPermissions: bigint;

  flags: ServerFlags;
  analytics: boolean;
  discoverable: boolean;
  /** Who can become a member (separate from Discover listing) */
  access: ServerAccess;
  /** What members without a role need before they can talk */
  verificationLevel: ServerVerificationLevel;
  /** Notifications for members who never chose a level (missing = mentions only) */
  defaultNotifications?: ServerNotificationLevel;
  /** Security actions: until when invites / DMs between non-friends are paused */
  invitesPausedUntil?: Date;
  dmsPausedUntil?: Date;
  /** Rules screening: members who joined since then accept the rules first */
  rulesScreeningSince?: Date;
  nsfw: boolean;
  approximateMemberCount: number;
  /** Zrzur supercharges on the server and the level they reach */
  supercharge?: ServerSupercharge;
  /** Channel that holds the server rules */
  rulesChannelId?: string;
  /** Live counters shown at the top of the channel list, in order */
  stats?: ServerStat[];
  /** Welcome page shown before the channels */
  lobby?: ServerLobby;
  /** Tickets: members open a private channel with the server's staff */
  tickets?: ServerTickets;
  /** Threads are switched off: nothing new, existing ones stay readable */
  threadsDisabled: boolean;
  /** Role name styles are switched off: members show their own */
  roleNameStylesDisabled: boolean;
  /** Forums are switched off: nothing new, existing ones stay readable */
  forumsDisabled: boolean;
  /** Scheduled events are switched on in this server (off unless a manager turns them on) */
  eventsEnabled: boolean;
  /** Members' apps blur pictures their on-device check flags (sensitive-media filter) */
  mediaFilter: boolean;
  /** Custom invite link (zrzur.cc/<code>), a Wings level perk */
  vanityInvite?: ServerVanityInvite;
};

/** Ticket settings of a server */
export type ServerTickets = {
  /** Members can open tickets */
  enabled: boolean;
  /** Category new tickets are put in */
  category?: string;
  /** Roles that see and answer tickets */
  staff_roles: string[];
  /** First message of every new ticket */
  message?: string;
  /** Name of the "Open a ticket" entry, when the server set its own */
  label?: string;
  /** Tickets opened so far */
  opened: number;
  /** Kinds of ticket a member chooses from (none: one kind) */
  types: TicketType[];
};

/** A kind of ticket */
export type TicketType = {
  id: string;
  name: string;
  /** Roles that answer this kind; none: the server's ticket roles */
  staff_roles?: string[];
};

/**
 * A live counter shown at the top of a server's channel list
 */
export type ServerStat = APITypes.ServerStat;

/**
 * Who can become a member of a server:
 * - `Open`: a join link or invite joins right away
 * - `Approval`: a join link creates a request a reviewer approves
 * - `Locked`: only invites from people allowed to invite; no requests
 *
 * Discover listing is separate and only possible for `Open`.
 */
export type ServerAccess = APITypes.ServerAccess;

/**
 * What members without a role need before they can send messages, react
 * or join voice (members with a role, bots and the owner are exempt):
 * - `Low`: a verified email
 * - `Medium`: Low, and an account older than 5 minutes
 * - `High`: Medium, and a member for 10 minutes
 */
export type ServerVerificationLevel = "None" | "Low" | "Medium" | "High";

/**
 * What a member who never chose a notification level for a server is
 * notified about: `All` messages or only `Mentions`
 */
export type ServerNotificationLevel = APITypes.ServerNotificationLevel;

/** What an AutoMod rule looks for */
export type AutoModTrigger = APITypes.AutoModTrigger;

/** An AutoMod rule (Manage Server only; never part of the server object) */
export type AutoModRule = APITypes.AutoModRule;

/**
 * A request to join a server that needs approval
 */
export type ServerJoinRequest = APITypes.ServerJoinRequest;

/**
 * A server's welcome page: what it is about, where to start, common
 * questions and who runs it
 */
export type ServerLobby = WithoutNull<APITypes.ServerLobby>;

/**
 * A part of the lobby page
 */
export type LobbySection = WithoutNull<APITypes.LobbySection>;

/**
 * Zrzur supercharge state of a server
 */
export type ServerSupercharge = APITypes.ServerSupercharge;

/**
 * A server's custom invite link
 */
export type ServerVanityInvite = {
  /** Name after zrzur.cc/, lowercase */
  code: string;
  /** Channel new members land in */
  channel: string;
  claimedAt: Date;
  /** Set while the server does not meet the rule for a custom link */
  belowLevelSince?: Date;
  /** The way the server last met the rule; decides how long the link lasts after a drop */
  via?: VanityPath;
  /** When the owner was told the link will end */
  noticeSentAt?: Date;
};

/**
 * How a server may hold a custom invite link: official (flag 1), a Zrzur
 * partner (flag 4), enough members and an active community, or the Wings
 * level that unlocks it (billing on only)
 */
export type VanityPath = "Official" | "Partner" | "Community" | "Wings";

/** What a server lacks for a custom invite link */
export type VanityMissing = "Members" | "Activity" | "Both";

/**
 * Whether a server may hold a custom invite link, with its numbers against
 * the rule (`GET /servers/{target}/vanity/eligibility`)
 */
export type VanityEligibility = {
  eligible: boolean;
  via?: VanityPath;
  missing?: VanityMissing;
  members: number;
  minMembers: number;
  /** Messages from members (no bots, webhooks or system messages) in the last `days` days */
  messages: number;
  minMessages: number;
  /** Different members who wrote them */
  authors: number;
  minAuthors: number;
  days: number;
  /** When the server's current link stops working, if it is counting down */
  linkEndsAt?: Date;
};

export type APIVanityEligibility = {
  eligible: boolean;
  via?: VanityPath | null;
  missing?: VanityMissing | null;
  members: number;
  min_members: number;
  messages: number;
  min_messages: number;
  authors: number;
  min_authors: number;
  days: number;
  link_ends_at?: string | null;
};

/** Read a custom link eligibility from its API shape */
export function hydrateVanityEligibility(
  data: APIVanityEligibility,
): VanityEligibility {
  return {
    eligible: data.eligible,
    via: data.via ?? undefined,
    missing: data.missing ?? undefined,
    members: data.members,
    minMembers: data.min_members,
    messages: data.messages,
    minMessages: data.min_messages,
    authors: data.authors,
    minAuthors: data.min_authors,
    days: data.days,
    linkEndsAt: data.link_ends_at ? new Date(data.link_ends_at) : undefined,
  };
}

export type APIServerVanityInvite = {
  code: string;
  channel: string;
  claimed_at: string;
  below_level_since?: string | null;
  via?: VanityPath | null;
  notice_sent_at?: string | null;
};

/** Read a custom link from its API shape */
export function hydrateVanityInvite(
  data?: APIServerVanityInvite | null,
): ServerVanityInvite | undefined {
  if (!data) return undefined;
  return {
    code: data.code,
    channel: data.channel,
    claimedAt: new Date(data.claimed_at),
    belowLevelSince: data.below_level_since
      ? new Date(data.below_level_since)
      : undefined,
    via: data.via ?? undefined,
    noticeSentAt: data.notice_sent_at
      ? new Date(data.notice_sent_at)
      : undefined,
  };
}

export const serverHydration: Hydrate<APIServer, HydratedServer> = {
  keyMapping: {
    _id: "id",
    owner: "ownerId",
    channels: "channelIds",
    system_messages: "systemMessages",
    default_permissions: "defaultPermissions",
    approximate_member_count: "approximateMemberCount",
    rules_channel: "rulesChannelId",
    vanity_invite: "vanityInvite",
    verification_level: "verificationLevel",
    default_notifications: "defaultNotifications",
    threads_disabled: "threadsDisabled",
    role_name_styles_disabled: "roleNameStylesDisabled",
    forums_disabled: "forumsDisabled",
    events_enabled: "eventsEnabled",
    media_filter: "mediaFilter",
    invites_paused_until: "invitesPausedUntil",
    dms_paused_until: "dmsPausedUntil",
    rules_screening_since: "rulesScreeningSince",
  } as Hydrate<APIServer, HydratedServer>["keyMapping"],
  functions: {
    id: (server) => server._id,
    ownerId: (server) => server.owner,
    name: (server) => server.name,
    description: (server) => server.description!,
    channelIds: (server) => new ReactiveSet(server.channels),
    categories: (server) => server.categories ?? [],
    systemMessages: (server) => server.system_messages ?? {},
    roles: (server, ctx) =>
      new ReactiveMap(
        Object.keys(server.roles!).map((id) => [
          id,
          new ServerRole(ctx as Client, server._id, id, server.roles![id]),
        ]),
      ),
    defaultPermissions: (server) => BigInt(server.default_permissions),
    icon: (server, ctx) => new File(ctx as Client, server.icon!),
    banner: (server, ctx) => new File(ctx as Client, server.banner!),
    flags: (server) => server.flags!,
    analytics: (server) => server.analytics || false,
    discoverable: (server) => server.discoverable || false,
    threadsDisabled: (server) => server.threads_disabled || false,
    roleNameStylesDisabled: (server) =>
      server.role_name_styles_disabled || false,
    forumsDisabled: (server) => server.forums_disabled || false,
    eventsEnabled: (server) => server.events_enabled || false,
    mediaFilter: (server) =>
      (server as { media_filter?: boolean }).media_filter === true,
    access: (server) => server.access ?? "Open",
    invitesPausedUntil: (server) => {
      const until = server.invites_paused_until;
      return until ? new Date(until) : undefined;
    },
    rulesScreeningSince: (server) => {
      const since = server.rules_screening_since;
      return since ? new Date(since) : undefined;
    },
    dmsPausedUntil: (server) => {
      const until = server.dms_paused_until;
      return until ? new Date(until) : undefined;
    },
    verificationLevel: (server) => server.verification_level ?? "None",
    defaultNotifications: (server) => server.default_notifications ?? undefined,
    nsfw: (server) => server.nsfw || false,
    approximateMemberCount: (server) => server.approximate_member_count ?? 0,
    supercharge: (server) => server.supercharge ?? undefined,
    rulesChannelId: (server) => server.rules_channel ?? undefined,
    stats: (server) => server.stats ?? undefined,
    lobby: (server) => (server.lobby ? withoutNull(server.lobby) : undefined),
    tickets: (server) =>
      server.tickets
        ? {
            enabled: server.tickets.enabled ?? false,
            category: server.tickets.category ?? undefined,
            staff_roles: server.tickets.staff_roles ?? [],
            message: server.tickets.message ?? undefined,
            label: server.tickets.label ?? undefined,
            opened: server.tickets.opened ?? 0,
            types: (server.tickets.types ?? []).map((type) => ({
              id: type.id,
              name: type.name,
              staff_roles: type.staff_roles ?? [],
            })),
          }
        : undefined,
    vanityInvite: (server) => hydrateVanityInvite(server.vanity_invite),
  },
  initialHydration: () => ({
    channelIds: new ReactiveSet(),
    roles: new ReactiveMap(),
  }),
};

/**
 * Flags attributed to servers
 */
export enum ServerFlags {
  Official = 1,
  Verified = 2,
  /** A Zrzur partner; set by platform staff only */
  Partner = 4,
}

/** Visual controls use bounded numbers, enums and hex colours, never custom CSS. */
export type LobbyAppearance = WithoutNull<APITypes.LobbyAppearance>;

/** Answering grants public interest roles; it never removes existing roles. */
export type LobbyRoleQuestion = WithoutNull<APITypes.LobbyRoleQuestion>;
