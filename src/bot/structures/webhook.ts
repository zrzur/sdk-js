/**
 * Webhooks: `channel.createWebhook()` and `fetchWebhooks()` give `Webhook`;
 * `new WebhookClient({ url })` posts through one without a bot.
 */
import type * as APITypes from "../../api/types.js";
import { API } from "../../core/API.js";
import type { Client } from "../client.js";
import { MessageFlags } from "../component-builders.js";
import { DEFAULT_API_URL } from "../defaults.js";

import { hidden } from "./base.js";
import { type MessageCreateOptions, prepareMessage } from "./payload.js";

export type APIWebhook = APITypes.Webhook;

/** Extra options of a webhook message */
export interface WebhookMessageCreateOptions extends MessageCreateOptions {
  /** Name shown on this message */
  username?: string;
  /** Avatar shown on this message (a web address) */
  avatarURL?: string;
  /** Post into this thread of the webhook's channel */
  threadId?: string;
  /** Forum: start a post with this name */
  threadName?: string;
  /** Forum: tags of the new post */
  appliedTags?: string[];
}

/** Zrzur's embed fields for images, in the shape the webhook route takes */
function webhookEmbed(embed: Record<string, unknown>) {
  const { image_url, thumbnail_url, thumbnail, ...rest } = embed;
  return {
    ...rest,
    ...(image_url ? { image: { url: image_url } } : {}),
    ...(thumbnail_url
      ? { thumbnail: { url: thumbnail_url } }
      : thumbnail
        ? { thumbnail }
        : {}),
  };
}

async function execute(
  rest: API,
  id: string,
  token: string,
  options: string | WebhookMessageCreateOptions,
) {
  const message: WebhookMessageCreateOptions =
    typeof options === "string" ? { content: options } : options;
  const { body } = await prepareMessage(rest, {
    ...message,
    flags: undefined,
    silent: false,
  });
  const flags = Array.isArray(message.flags)
    ? message.flags.reduce((a: number, b: number) => a | b, 0)
    : ((message.flags as number | undefined) ?? 0);
  const query = new URLSearchParams({ wait: "true" });
  if (message.threadId) query.set("thread_id", message.threadId);
  return rest.raw<APITypes.Message>(
    "post",
    `/webhooks/${id}/${token}?${query}`,
    {
      ...body,
      embeds: (body.embeds as Record<string, unknown>[] | undefined)?.map(
        webhookEmbed,
      ),
      // the webhook route takes Discord's flag values
      flags:
        flags &
          (MessageFlags.SuppressEmbeds | MessageFlags.SuppressNotifications) ||
        (message.silent ? MessageFlags.SuppressNotifications : undefined),
      username: message.username,
      avatar_url: message.avatarURL,
      thread_name: message.threadName,
      applied_tags: message.appliedTags,
      allowed_mentions: message.allowedMentions
        ? {
            parse: message.allowedMentions.parse,
            users: message.allowedMentions.users,
            roles: message.allowedMentions.roles,
          }
        : undefined,
      replies: undefined,
    },
  );
}

/** A webhook of a channel */
export class Webhook {
  declare readonly client: Client;
  constructor(
    client: Client,
    readonly data: APIWebhook,
  ) {
    hidden(this, "client", client);
  }
  get id() {
    return this.data.id;
  }
  get name() {
    return this.data.name;
  }
  get token() {
    return this.data.token ?? null;
  }
  get channelId() {
    return this.data.channel_id;
  }
  get channel() {
    return this.client.channels.cache.get(this.channelId) ?? null;
  }
  get owner() {
    return this.client.users.cache.get(this.data.creator_id) ?? null;
  }
  get url() {
    return (
      this.data.url ??
      `${this.client.rest.baseURL}/webhooks/${this.id}/${this.token}`
    );
  }
  get avatar() {
    return this.data.avatar?._id ?? null;
  }
  avatarURL() {
    return this.data.avatar
      ? `${this.client.cdnUrl}/avatars/${this.data.avatar._id}`
      : null;
  }
  #token() {
    if (!this.token)
      throw new Error(
        "This webhook's token is unknown (only its creator sees it)",
      );
    return this.token;
  }
  /** Post through the webhook (files go up with the webhook's own token) */
  async send(options: string | WebhookMessageCreateOptions) {
    const sent = await new WebhookClient(
      { id: this.id, token: this.#token() },
      { api: this.client.rest.baseURL, fetch: this.client.options.fetch },
    ).send(options);
    // discord.js's Message (the webhook client alone gives the API's JSON, as discord.js does)
    return this.client._message(sent);
  }
  async edit(options: {
    name?: string;
    avatar?: string | null;
    channel?: string;
    reason?: string;
  }) {
    const data = await this.client.webhooks.edit(this.id, {
      name: options.name,
      avatar: options.avatar ?? undefined,
      channel_id: options.channel,
    });
    Object.assign(this.data, data);
    return this;
  }
  async delete(reason?: string) {
    await this.client.rest.raw(
      "delete",
      `/webhooks/${this.id}`,
      undefined,
      reason
        ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
        : undefined,
    );
  }
  fetchMessage(messageId: string) {
    return this.client.webhooks.fetchMessage(
      { id: this.id, token: this.#token() },
      messageId,
    );
  }
  editMessage(messageId: string, options: string | MessageCreateOptions) {
    return editWebhookMessage(
      this.client.rest,
      this.id,
      this.#token(),
      messageId,
      options,
    );
  }
  deleteMessage(messageId: string) {
    return this.client.webhooks.deleteMessage(
      { id: this.id, token: this.#token() },
      messageId,
    );
  }
  toJSON() {
    return this.data;
  }
}

async function editWebhookMessage(
  rest: API,
  id: string,
  token: string,
  messageId: string,
  options: string | MessageCreateOptions,
) {
  const { body } = await prepareMessage(rest, options, { edit: true });
  return rest.raw<APITypes.Message>(
    "patch",
    `/webhooks/${id}/${token}/messages/${messageId}`,
    {
      ...body,
      embeds: (body.embeds as Record<string, unknown>[] | undefined)?.map(
        webhookEmbed,
      ),
    },
  );
}

/** Files of a webhook message go to the file server's webhook route */
class WebhookAPI extends API {
  constructor(
    readonly webhookId: string,
    options: ConstructorParameters<typeof API>[0],
  ) {
    super(options);
  }
  override async uploadFile(
    _tag: string,
    data: Blob | ArrayBuffer | Uint8Array,
    name = "file",
    type = "application/octet-stream",
  ) {
    const blob =
      data instanceof Blob ? data : new Blob([data as BlobPart], { type });
    const form = new FormData();
    form.append("file", blob, name);
    const url = `${await this.filesUrl()}/webhooks/${this.webhookId}/attachments`;
    return (await this.upload(url, form)).id;
  }
}

/**
 * Post through a webhook with only its address or id and token, no bot:
 * `new WebhookClient({ url: "https://api.zrzur.com/webhooks/ID/TOKEN" })`
 */
export class WebhookClient {
  readonly id: string;
  readonly token: string;
  readonly rest: API;
  constructor(
    data: { url: string } | { id: string; token: string },
    options: { api?: string; fetch?: typeof fetch } = {},
  ) {
    let base = options.api ?? DEFAULT_API_URL;
    if ("url" in data) {
      const match = data.url.match(
        /^(https?:\/\/.+?)\/webhooks\/([^/]+)\/([^/?#]+)/,
      );
      if (!match)
        throw new TypeError("Not a webhook address: …/webhooks/ID/TOKEN");
      [, base, this.id, this.token] = match as unknown as [
        string,
        string,
        string,
        string,
      ];
      base = options.api ?? base;
    } else {
      this.id = data.id;
      this.token = data.token;
    }
    this.rest = new WebhookAPI(this.id, {
      baseURL: base,
      fetch: options.fetch,
      authentication: { headers: { "x-webhook-token": this.token } },
    });
  }
  get url() {
    return `${this.rest.baseURL}/webhooks/${this.id}/${this.token}`;
  }
  send(options: string | WebhookMessageCreateOptions) {
    return execute(this.rest, this.id, this.token, options);
  }
  fetchMessage(messageId: string) {
    return this.rest.raw<APITypes.Message>(
      "get",
      `/webhooks/${this.id}/${this.token}/messages/${messageId}`,
    );
  }
  editMessage(messageId: string, options: string | MessageCreateOptions) {
    return editWebhookMessage(
      this.rest,
      this.id,
      this.token,
      messageId,
      options,
    );
  }
  async deleteMessage(messageId: string) {
    await this.rest.raw(
      "delete",
      `/webhooks/${this.id}/${this.token}/messages/${messageId}`,
    );
  }
  /** Nothing to close: kept for discord.js code that calls it */
  destroy() {}
}
