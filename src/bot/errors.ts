export { ApiError, redact } from "../core/errors.js";

/** The interaction was already answered (locally or by the server) */
export class InteractionAlreadyRepliedError extends Error {
  constructor() {
    super("This interaction has already been acknowledged");
    this.name = "InteractionAlreadyRepliedError";
  }
}

/** `editReply`, `followUp` or `deleteReply` before the first answer */
export class InteractionNotRepliedError extends Error {
  constructor() {
    super("The reply to this interaction has not been sent or deferred");
    this.name = "InteractionNotRepliedError";
  }
}

/** A collector or `await…` ended without collecting anything */
export class InteractionCollectorError extends Error {
  constructor(readonly reason: string) {
    super(`Nothing was collected before the wait ended, reason: ${reason}`);
    this.name = "InteractionCollectorError";
  }
}

/** discord.js's name of `ApiError` */
export { ApiError as DiscordAPIError } from "../core/errors.js";

/**
 * Error codes under discord.js's names. Zrzur's errors are named, not
 * numbered, so each value is the Zrzur `type`: `error.code ===
 * RESTJSONErrorCodes.UnknownMessage` works as in discord.js. Codes Discord
 * has and Zrzur doesn't are not here; every Zrzur code is in `ERROR_CODES`.
 */
export const RESTJSONErrorCodes = {
  UnknownApplication: "UnknownApplication",
  UnknownChannel: "UnknownChannel",
  UnknownGuild: "UnknownServer",
  UnknownMember: "NotFound",
  UnknownMessage: "UnknownMessage",
  UnknownRole: "InvalidRole",
  UnknownUser: "UnknownUser",
  UnknownEmoji: "NotFound",
  UnknownWebhook: "NotFound",
  UnknownBan: "NotFound",
  UnknownInvite: "InvalidInvite",
  UnknownInteraction: "UnknownInteraction",
  UnknownApplicationCommand: "UnknownCommand",
  MissingAccess: "MissingPermission",
  MissingPermissions: "MissingPermission",
  InvalidFormBodyOrContentType: "FailedValidation",
  CannotSendMessagesToThisUser: "DirectMessagesRestricted",
  CannotSendAnEmptyMessage: "EmptyMessage",
  CannotEditAMessageAuthoredByAnotherUser: "CannotEditMessage",
  InteractionHasAlreadyBeenAcknowledged: "InteractionAlreadyAcknowledged",
  MaximumNumberOfGuildsReached: "TooManyServers",
  MaximumNumberOfServerRolesReached: "TooManyRoles",
  MaximumNumberOfEmojisReached: "TooManyEmoji",
  MaximumNumberOfWebhooksReached: "TooManyChannelWebhooks",
  MaximumNumberOfGuildChannelsReached: "TooManyChannels",
  MaximumNumberOfAttachmentsInAMessageReached: "TooManyAttachments",
  RequestEntityTooLarge: "FileTooLarge",
  ThisMessageWasAlreadyPinned: "AlreadyPinned",
  InvalidToken: "InvalidSession",
  BotsCannotUseThisEndpoint: "IsBot",
  OnlyBotsCanUseThisEndpoint: "IsNotBot",
  SlowmodeRateLimit: "InSlowmode",
  ApplicationCommandWithThatNameAlreadyExists: "CommandAlreadyExists",
  DisallowedIntents: "MissingIntent",
  MessageBlockedByAutomaticModeration: "AutoModBlocked",
  PollExpired: "PollEnded",
  UserBannedFromThisGuild: "Banned",
} as const;
