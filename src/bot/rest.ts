/**
 * `REST` and `Routes`:
 *
 * ```ts
 * const rest = new REST().setToken(process.env.ZRZUR_BOT_TOKEN);
 * await rest.put(Routes.applicationCommands(botId), { body: commands });
 * ```
 *
 * `REST` is the SDK's typed `API` client (rate limits, retries, errors),
 * so the old form `rest.put(path, body)` keeps working too. The second
 * argument is read as request data when it holds `body`, `files`,
 * `reason`, `headers`, `auth` or a `URLSearchParams` `query`, and nothing
 * else; no Zrzur route a bot may call takes a body shaped like that.
 *
 * Bodies are Zrzur's JSON. Builders (`SlashCommandBuilder`,
 * `EmbedBuilder`, `ButtonBuilder`, …) produce it, and plain objects that
 * use the SDK's enums (`ApplicationCommandOptionType.String`, …) are
 * already in that shape.
 */
import {
  API,
  type APIOptions,
  type Args,
  type PickRoutes,
  type RequestOptions,
  type RouteOf,
} from "../core/API.js";

import { resolve } from "./builders.js";
import { toBlocks } from "./components.js";
import { DEFAULT_API_URL } from "./defaults.js";

/** A file to upload with a request */
export interface RawFile {
  name: string;
  data: Blob | ArrayBuffer | Uint8Array | string;
  contentType?: string;
  /** Ignored: Zrzur takes every file under `attachments` */
  key?: string;
}

/** The second argument of `rest.get/post/put/patch/delete` */
export interface RequestData {
  /** JSON body */
  body?: unknown;
  /** Files to upload first; their ids go into the body's `attachments` */
  files?: RawFile[];
  query?: URLSearchParams;
  /** Written to the audit log (`X-Audit-Log-Reason`) */
  reason?: string;
  headers?: Record<string, string>;
  /** `false` sends the request without the bot token */
  auth?: boolean;
  signal?: AbortSignal;
}

const REQUEST_DATA_KEYS = new Set([
  "body",
  "files",
  "query",
  "reason",
  "headers",
  "auth",
  "signal",
  // options with no meaning here
  "passThroughBody",
  "appendToFormData",
  "versioned",
  "authPrefix",
]);

/** Whether `value` is `RequestData` rather than a Zrzur body */
export function isRequestData(
  value: unknown,
  method?: string,
  path?: string,
): value is RequestData {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Object.keys(value);
  if (!keys.length || !keys.every((key) => REQUEST_DATA_KEYS.has(key)))
    return false;
  const data = value as RequestData;
  // a few Zrzur bodies are `{ reason }` or `{ body: "text" }` alone: those
  // stay bodies, except a ban's reason (body and audit log) and a DELETE's
  if (keys.length === 1 && keys[0] === "reason" && method && path)
    return (
      method === "delete" ||
      (method === "put" && /^\/servers\/[^/]+\/bans\/[^/]+$/.test(path))
    );
  if (keys.length === 1 && keys[0] === "body" && typeof data.body === "string")
    return false;
  return (
    "body" in data ||
    "files" in data ||
    "reason" in data ||
    "headers" in data ||
    "auth" in data ||
    data.query instanceof URLSearchParams
  );
}

export interface RESTOptions {
  /** Address of the API (default https://api.zrzur.com) */
  api?: string;
  /** Ignored: Zrzur's API has no version in its paths */
  version?: string;
  /** Retries after a short 429 (default 2) */
  retries?: number;
  /** Milliseconds before a request is given up (default: none) */
  timeout?: number;
  /** Custom fetch (tests, proxies) */
  fetch?: typeof fetch;
  /** Ignored: Zrzur bots authenticate with `x-bot-token` */
  authPrefix?: string;
}

/** `rest.on(RESTEvents.RateLimited, …)` */
export const RESTEvents = {
  RateLimited: "rateLimited",
  Response: "response",
  Debug: "restDebug",
} as const;

/** What a `rateLimited` listener receives (`RateLimitData`) */
export interface RateLimitData {
  method: string;
  url: string;
  route: string;
  hash: string;
  global: boolean;
  /** Milliseconds */
  timeToReset: number;
  retryAfter: number;
  limit: number;
  majorParameter: string;
  sublimitTimeout: number;
  scope: "user" | "global";
}

type Listener = (...args: never[]) => unknown;

/**
 * The REST client. `new REST().setToken(token)` for scripts (registering
 * commands); a bot's `client.rest` is one too.
 */
export class REST extends API {
  #listeners = new Map<string, Set<Listener>>();

  constructor(options: RESTOptions & Partial<APIOptions> = {}) {
    const timeout = options.timeout;
    const base =
      options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    super({
      ...options,
      baseURL: options.baseURL ?? options.api ?? DEFAULT_API_URL,
      maxRetries: options.maxRetries ?? options.retries,
      // the timeout covers every request, whichever method sends it
      fetch: timeout
        ? (input, init = {}) =>
            base(input, {
              ...init,
              signal: init.signal
                ? AbortSignal.any([init.signal, AbortSignal.timeout(timeout)])
                : AbortSignal.timeout(timeout),
            })
        : options.fetch,
    });
    this.hooks = {
      rateLimited: (info) =>
        this.#emit(RESTEvents.RateLimited, {
          method: info.method,
          url: info.path,
          route: info.path,
          hash: info.bucket ?? info.path,
          global: info.global,
          timeToReset: info.retryAfter,
          retryAfter: info.retryAfter,
          limit: info.limit ?? Infinity,
          majorParameter: info.path.split("/")[2] ?? "",
          sublimitTimeout: 0,
          scope: info.global ? "global" : "user",
        } satisfies RateLimitData),
      response: (request, response) =>
        this.#emit(RESTEvents.Response, request, response),
    };
  }

  /** Authenticate with a bot token; returns the client */
  setToken(token: string) {
    this.authenticate({ bot: token });
    return this;
  }

  on(event: "rateLimited", listener: (data: RateLimitData) => void): this;
  on(
    event: "response",
    listener: (
      request: { method: string; path: string },
      response: Response,
    ) => void,
  ): this;
  on(event: string, listener: Listener): this;
  on(event: string, listener: Listener) {
    let set = this.#listeners.get(event);
    if (!set) this.#listeners.set(event, (set = new Set()));
    set.add(listener);
    return this;
  }

  once(event: string, listener: Listener) {
    const once = (...args: never[]) => {
      this.off(event, once);
      return listener(...args);
    };
    return this.on(event, once);
  }

  off(event: string, listener: Listener) {
    this.#listeners.get(event)?.delete(listener);
    return this;
  }

  removeAllListeners(event?: string) {
    if (event) this.#listeners.delete(event);
    else this.#listeners.clear();
    return this;
  }

  #emit(event: string, ...args: unknown[]) {
    for (const listener of [...(this.#listeners.get(event) ?? [])])
      (listener as (...args: unknown[]) => unknown)(...args);
  }

  /** `rest.request({ fullRoute, method, ...data })` */
  request(
    options: RequestData & {
      fullRoute: string;
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | string;
    },
  ) {
    const { fullRoute, method, ...data } = options;
    return this.#send(
      method.toLowerCase(),
      fullRoute,
      Object.keys(data).length ? data : undefined,
      undefined,
    );
  }

  // the typed signatures of `API` stay; the `RequestData` form goes through the same code
  get<
    Path extends PickRoutes<"get">["path"],
    Route extends { params: unknown; response: unknown } = RouteOf<"get", Path>,
  >(path: Path, ...args: Args<Route["params"]>): Promise<Route["response"]>;
  get(route: string, data?: RequestData): Promise<unknown>;
  get(path: string, ...args: unknown[]) {
    return this.#send("get", path, args[0], args[1] as RequestOptions);
  }
  post<
    Path extends PickRoutes<"post">["path"],
    Route extends { params: unknown; response: unknown } = RouteOf<
      "post",
      Path
    >,
  >(path: Path, ...args: Args<Route["params"]>): Promise<Route["response"]>;
  post(route: string, data?: RequestData): Promise<unknown>;
  post(path: string, ...args: unknown[]) {
    return this.#send("post", path, args[0], args[1] as RequestOptions);
  }
  put<
    Path extends PickRoutes<"put">["path"],
    Route extends { params: unknown; response: unknown } = RouteOf<"put", Path>,
  >(path: Path, ...args: Args<Route["params"]>): Promise<Route["response"]>;
  put(route: string, data?: RequestData): Promise<unknown>;
  put(path: string, ...args: unknown[]) {
    return this.#send("put", path, args[0], args[1] as RequestOptions);
  }
  patch<
    Path extends PickRoutes<"patch">["path"],
    Route extends { params: unknown; response: unknown } = RouteOf<
      "patch",
      Path
    >,
  >(path: Path, ...args: Args<Route["params"]>): Promise<Route["response"]>;
  patch(route: string, data?: RequestData): Promise<unknown>;
  patch(path: string, ...args: unknown[]) {
    return this.#send("patch", path, args[0], args[1] as RequestOptions);
  }
  delete<
    Path extends PickRoutes<"delete">["path"],
    Route extends { params: unknown; response: unknown } = RouteOf<
      "delete",
      Path
    >,
  >(path: Path, ...args: Args<Route["params"]>): Promise<Route["response"]>;
  delete(route: string, data?: RequestData): Promise<unknown>;
  delete(path: string, ...args: unknown[]) {
    return this.#send("delete", path, args[0], args[1] as RequestOptions);
  }

  async #send(
    method: string,
    path: string,
    params: unknown,
    config: RequestOptions | undefined,
  ): Promise<never> {
    let body = params;
    let options = config;
    if (isRequestData(params, method, path)) {
      ({ body, config: options } = await this.#translate(
        method,
        path,
        params,
        config,
      ));
    }
    return this.raw(method as "get", path, body, options) as Promise<never>;
  }

  async #translate(
    method: string,
    path: string,
    data: RequestData,
    config: RequestOptions | undefined,
  ) {
    const headers: Record<string, string> = { ...config?.headers };
    Object.assign(headers, data.headers);
    if (data.reason !== undefined) {
      headers["x-audit-log-reason"] = encodeURIComponent(data.reason);
    }
    let query = config?.query;
    if (data.query) {
      query = { ...query };
      for (const [key, value] of data.query) query[key] = value;
    }
    let body = normaliseBody(data.body);
    // a ban's reason is part of its body on Zrzur, not only of the audit log
    if (
      data.reason !== undefined &&
      method === "put" &&
      /^\/servers\/[^/]+\/bans\/[^/]+$/.test(path)
    ) {
      body = { reason: data.reason, ...(body as object) };
    }
    if (data.files?.length) {
      const ids: string[] = [];
      for (const file of data.files) {
        const bytes =
          typeof file.data === "string"
            ? new TextEncoder().encode(file.data)
            : file.data;
        ids.push(
          await this.uploadFile(
            "attachments",
            bytes,
            file.name,
            file.contentType,
          ),
        );
      }
      const current = (body ?? {}) as { attachments?: string[] };
      body = {
        ...current,
        attachments: [...(current.attachments ?? []), ...ids],
      };
    }
    return {
      body,
      config: {
        ...config,
        headers,
        query,
        signal: data.signal ?? config?.signal,
        anonymous: data.auth === false ? true : config?.anonymous,
      } satisfies RequestOptions,
    };
  }
}

/** Builders in a body become JSON; components and embeds take the wire shape */
function normaliseBody(body: unknown): unknown {
  if (Array.isArray(body)) return body.map((item) => resolve(item));
  if (!body || typeof body !== "object") return body;
  const plain = resolve(body) as Record<string, unknown>;
  const result: Record<string, unknown> = { ...plain };
  if (Array.isArray(plain.embeds)) result.embeds = plain.embeds.map(resolve);
  if (Array.isArray(plain.components))
    result.components = toBlocks(plain.components as never);
  return result;
}

const enc = encodeURIComponent;

/**
 * Paths of the Zrzur API under `Routes` names. A "guild" in these names
 * is a Zrzur server. Routes Zrzur doesn't have are not here
 * (to open a DM use `Routes.userDM(userId)`, Zrzur's own route).
 */
export const Routes = {
  // commands
  applicationCommands: (applicationId: string) =>
    `/applications/${applicationId}/commands` as const,
  applicationCommand: (applicationId: string, commandId: string) =>
    `/applications/${applicationId}/commands/${commandId}` as const,
  applicationGuildCommands: (applicationId: string, guildId: string) =>
    `/applications/${applicationId}/servers/${guildId}/commands` as const,
  applicationGuildCommand: (
    applicationId: string,
    guildId: string,
    commandId: string,
  ) =>
    `/applications/${applicationId}/servers/${guildId}/commands/${commandId}` as const,
  guildApplicationCommandsPermissions: (
    applicationId: string,
    guildId: string,
  ) => `/servers/${guildId}/applications/${applicationId}/permissions` as const,
  applicationCommandPermissions: (
    applicationId: string,
    guildId: string,
    commandId: string,
  ) =>
    `/servers/${guildId}/applications/${applicationId}/commands/${commandId}/permissions` as const,

  // activities
  /** The activity of a bot (its owner's sign-in, not the bot token) */
  botRoomApp: (botId: string) => `/bots/${botId}/room_app` as const,
  /** Links to the activity with a title and a picture of their own */
  botRoomAppLinks: (botId: string) => `/bots/${botId}/room_app_links` as const,
  botRoomAppLink: (botId: string, linkId: string) =>
    `/bots/${botId}/room_app_links/${linkId}` as const,
  /** A running session of the bot's own activity */
  applicationRoomSession: (applicationId: string, sessionId: string) =>
    `/applications/${applicationId}/room_sessions/${sessionId}` as const,

  // interactions
  interactionCallback: (interactionId: string, token: string) =>
    `/interactions/${interactionId}/${token}/callback` as const,
  /** `messageId` "@original" is the first answer */
  webhookMessage: (
    applicationIdOrInteraction: string,
    token: string,
    messageId = "@original",
  ) =>
    messageId === "@original"
      ? (`/interactions/${applicationIdOrInteraction}/${token}/original` as const)
      : (`/interactions/${applicationIdOrInteraction}/${token}/messages/${messageId}` as const),
  interactionFollowups: (interactionId: string, token: string) =>
    `/interactions/${interactionId}/${token}/followups` as const,

  // channels
  channel: (channelId: string) => `/channels/${channelId}` as const,
  channelMessages: (channelId: string) =>
    `/channels/${channelId}/messages` as const,
  channelMessage: (channelId: string, messageId: string) =>
    `/channels/${channelId}/messages/${messageId}` as const,
  channelBulkDelete: (channelId: string) =>
    `/channels/${channelId}/messages/bulk` as const,
  /** Pin (POST) or unpin (DELETE) a message */
  channelPin: (channelId: string, messageId: string) =>
    `/channels/${channelId}/messages/${messageId}/pin` as const,
  channelTyping: (channelId: string) =>
    `/channels/${channelId}/typing` as const,
  channelInvites: (channelId: string) =>
    `/channels/${channelId}/invites` as const,
  channelWebhooks: (channelId: string) =>
    `/channels/${channelId}/webhooks` as const,
  /**
   * A permission override: a role id, `"default"` for everyone, or a
   * member with `channelMemberPermission`
   */
  channelPermission: (channelId: string, roleId: string) =>
    roleId === "default"
      ? (`/channels/${channelId}/permissions/default` as const)
      : (`/channels/${channelId}/permissions/${roleId}` as const),
  channelMemberPermission: (channelId: string, userId: string) =>
    `/channels/${channelId}/permissions/members/${userId}` as const,
  channelMessageReaction: (
    channelId: string,
    messageId: string,
    emoji: string,
  ) =>
    `/channels/${channelId}/messages/${messageId}/reactions/${enc(emoji)}` as const,
  /** The bot's own reaction (PUT adds, DELETE removes) */
  channelMessageOwnReaction: (
    channelId: string,
    messageId: string,
    emoji: string,
  ) =>
    `/channels/${channelId}/messages/${messageId}/reactions/${enc(emoji)}` as const,
  /** Someone else's reaction: DELETE with `?user_id=` */
  channelMessageUserReaction: (
    channelId: string,
    messageId: string,
    emoji: string,
    userId: string,
  ) =>
    `/channels/${channelId}/messages/${messageId}/reactions/${enc(emoji)}?user_id=${userId}` as const,
  channelMessageAllReactions: (channelId: string, messageId: string) =>
    `/channels/${channelId}/messages/${messageId}/reactions` as const,
  /** Threads of a channel (GET lists, POST starts one) */
  threads: (channelId: string) => `/channels/${channelId}/threads` as const,
  /** Rename, archive or lock a thread (PATCH) */
  thread: (threadId: string) => `/channels/${threadId}/thread` as const,

  // servers
  guild: (guildId: string) => `/servers/${guildId}` as const,
  guildChannels: (guildId: string) => `/servers/${guildId}/channels` as const,
  guildMembers: (guildId: string) => `/servers/${guildId}/members` as const,
  guildMember: (guildId: string, userId: string) =>
    `/servers/${guildId}/members/${userId}` as const,
  guildBans: (guildId: string) => `/servers/${guildId}/bans` as const,
  guildBan: (guildId: string, userId: string) =>
    `/servers/${guildId}/bans/${userId}` as const,
  guildRoles: (guildId: string) => `/servers/${guildId}/roles` as const,
  guildRole: (guildId: string, roleId: string) =>
    `/servers/${guildId}/roles/${roleId}` as const,
  /** A role's server-wide permissions (PUT `{ permissions: { allow, deny } }`) */
  guildRolePermissions: (guildId: string, roleId: string) =>
    `/servers/${guildId}/permissions/${roleId}` as const,
  guildEmojis: (guildId: string) => `/servers/${guildId}/emojis` as const,
  /** Zrzur emojis are addressed by id alone */
  guildEmoji: (_guildId: string, emojiId: string) =>
    `/custom/emoji/${emojiId}` as const,
  guildInvites: (guildId: string) => `/servers/${guildId}/invites` as const,
  guildWebhooks: (guildId: string) => `/servers/${guildId}/webhooks` as const,
  guildAuditLog: (guildId: string) => `/servers/${guildId}/audit_logs` as const,
  guildScheduledEvents: (guildId: string) =>
    `/servers/${guildId}/events` as const,
  guildScheduledEvent: (guildId: string, eventId: string) =>
    `/servers/${guildId}/events/${eventId}` as const,

  // users
  user: (userId = "@me") => `/users/${userId}` as const,
  /** Open (or fetch) the direct message with a user (GET) */
  userDM: (userId: string) => `/users/${userId}/dm` as const,
  /** The bot's direct messages and groups */
  userChannels: () => `/users/dms` as const,

  // invites and webhooks
  invite: (code: string) => `/invites/${code}` as const,
  webhook: (webhookId: string, token?: string) =>
    token
      ? (`/webhooks/${webhookId}/${token}` as const)
      : (`/webhooks/${webhookId}` as const),

  // the API's description of itself (file server, gateway, limits)
  root: () => `/` as const,
} as const;
