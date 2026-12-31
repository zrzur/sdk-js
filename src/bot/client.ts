import type { DataEditApplicationCommand } from "../api/types.js";
import type * as APITypes from "../api/types.js";
import {
  CLOSE_DISALLOWED_INTENTS,
  ConnectionState,
  Gateway,
  backoff,
} from "../core/Gateway.js";
import type { RemovalIntention, ServerMessage } from "../core/protocol.js";

import {
  GatewayIntentBits,
  IntentsBitField,
  type IntentsResolvable,
} from "./bitfield.js";
import { type EmbedBuilder, resolve, toCommandJSON } from "./builders.js";
import { Collection } from "./collection.js";
import { type CollectorOptions, InteractionCollector } from "./collector.js";
import {
  MessageCollector,
  type MessageCollectorOptions,
  ReactionCollector,
  type ReactionCollectorOptions,
  awaitCollector,
} from "./collectors.js";
import { type ComponentInput, toBlocks } from "./components.js";
import { DEFAULT_API_URL, DEFAULT_WS_URL } from "./defaults.js";
import { InteractionCollectorError } from "./errors.js";
import {
  type ClientEvents,
  Events as EventNames,
  UNSUPPORTED_EVENTS,
  dispatch,
} from "./events.js";
import {
  type InteractionHandlerOptions,
  createInteractionHandler,
  serveInteractions,
} from "./http.js";
import { Interaction, type InteractionContext } from "./interaction.js";
import {
  ForumManager,
  InviteManager,
  MemberManager,
  MessageManager,
  type Presence,
  RoleManager,
  ServerManager,
  ThreadManager,
  VoiceManager,
  WebhookManager,
} from "./managers.js";
import { inTurn } from "./managers.js";
import { REST } from "./rest.js";
import { hybrid } from "./structures/base.js";
import { CategoryChannel } from "./structures/channel.js";
import {
  ClientChannelManager,
  ClientEmojiManager,
  ClientUserManager,
  GuildManager,
} from "./structures/client-managers.js";
import type { Guild } from "./structures/guild.js";
import { Message as MessageStructure } from "./structures/message.js";
import { type MessagePayload, prepareMessage } from "./structures/payload.js";
import {
  type ActivityLink,
  type ActivityLinkInput,
  RoomAppSession,
} from "./structures/room-app.js";
import {
  type BotActivity,
  ClientUser,
  type PresenceData,
} from "./structures/user.js";
import { Webhook } from "./structures/webhook.js";
import type {
  CommandDefinition,
  ComponentBlock,
  Member,
  Message,
  OptionChoice,
  RawInteraction,
  SendableEmbed,
  User,
} from "./types.js";
import { onUnsupported, warnUnsupported } from "./unsupported.js";

type EventListener = (...args: never[]) => unknown;

/** The audit-log reason header, when there is a reason */
/** How long `setPresence` waits for the server to show the bot's activity */
const ACTIVITY_ANSWER_MS = 5_000;

const reasonConfig = (reason?: string) =>
  reason
    ? { headers: { "x-audit-log-reason": encodeURIComponent(reason) } }
    : undefined;
/** Event names that go to `#eventListeners` */
const STRUCTURE_EVENTS = new Set<string>(
  Object.values(EventNames).filter(
    (name) => name !== "interactionCreate" && name !== "start",
  ),
);

export { DEFAULT_API_URL, DEFAULT_WS_URL };

export interface BotOptions {
  /** Bot token, or pass it to `login(token)`; read it from the environment, never hard-code it */
  token?: string;
  /** Default https://api.zrzur.com; e.g. http://127.0.0.1:14702 locally */
  apiUrl?: string;
  /** Default wss://events.zrzur.com; e.g. ws://127.0.0.1:14703 locally */
  wsUrl?: string;
  /**
   * Gateway intents: `[GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]`,
   * `[Intents.Default, Intents.MessageContent]` or a number; the free ones when
   * left out. Interactions always arrive. Privileged intents must be enabled
   * for the bot in the developer portal, or login fails.
   */
  intents?: IntentsResolvable | IntentsBitField;
  /** Accepted and ignored: Zrzur sends whole objects, and uncached ones come as partials anyway */
  partials?: readonly unknown[];
  /** The presence to set once the bot is ready */
  presence?: PresenceData;
  /** File server of a self-hosted Zrzur (default https://cdn.zrzur.com), for links to files */
  cdnUrl?: string;
  /** Messages kept per channel (default 200) */
  messageCacheSize?: number;
  /** REST options; `api` is the same as `apiUrl` */
  rest?: { api?: string; retries?: number; timeout?: number };
  /** Called when a handler throws or its promise rejects; defaults to console.error */
  onError?: (error: unknown, interaction?: Interaction) => void;
  /** Custom fetch (other runtimes, tests) */
  fetch?: typeof fetch;
  /** Custom WebSocket class (other runtimes, tests) */
  WebSocket?: typeof WebSocket;
}

/** Gateway packets, plus the two the bot client adds itself */
export type BotPacket =
  | ServerMessage
  | { type: "DisallowedIntents"; reason: string }
  | { type: "Disconnected" };

type Handler = (interaction: Interaction) => unknown | Promise<unknown>;
type AutocompleteHandler = (
  interaction: Interaction,
) => OptionChoice[] | Promise<OptionChoice[]>;
type Matcher = string | RegExp | ((customId: string) => boolean);

const matches = (matcher: Matcher, value: string) =>
  typeof matcher === "string"
    ? matcher === value || (matcher.endsWith(":") && value.startsWith(matcher))
    : matcher instanceof RegExp
      ? matcher.test(value)
      : matcher(value);

/** A message the bot sent or edited, with collector helpers */
export type SentMessage = Message & {
  readonly id: string;
  readonly channelId: string;
  createMessageComponentCollector(
    options?: CollectorOptions,
  ): InteractionCollector;
  awaitMessageComponent(options?: CollectorOptions): Promise<Interaction>;
};

export interface SendOptions {
  content?: string;
  embeds?: (SendableEmbed | EmbedBuilder)[];
  components?: ComponentInput[];
}

/**
 * A Zrzur bot: REST client, gateway connection, caches,
 * events with structures, and an interaction router.
 *
 * ```ts
 * const client = new Client({ intents: [GatewayIntentBits.Guilds] });
 * client.on(Events.InteractionCreate, async (interaction) => {
 *   if (interaction.isChatInputCommand() && interaction.commandName === "ping")
 *     await interaction.reply("Pong!");
 * });
 * client.login(process.env.ZRZUR_BOT_TOKEN);
 *
 * // or the short form of 2.1.0
 * client.command("hello", (i) => i.reply("Welcome to Zrzur!"));
 * ```
 */
export class Client {
  /**
   * HTTP client of the API (typed routes, rate limits). Also takes the
   * `Routes` form: `client.rest.put(Routes.applicationCommands(id), { body })`.
   */
  readonly rest: REST;
  readonly gateway: Gateway;
  /** Send, edit, delete, react to and pin messages */
  readonly messages: MessageManager;
  /** Kick, ban, time out members and change their roles */
  readonly members: MemberManager;
  readonly roles: RoleManager;
  /** Channels: the 2.1.0 methods, and the `cache` and `fetch` */
  readonly channels: ClientChannelManager;
  /** Users: fetch them and send direct messages; the `cache` too */
  readonly users: ClientUserManager;
  readonly servers: ServerManager;
  /** Servers the bot is in (`client.guilds.cache`) */
  readonly guilds: GuildManager;
  /** Custom emojis of servers: list, add, remove; the `cache` too */
  readonly emojis: ClientEmojiManager;
  /** Tickets for voice channels */
  readonly voice: VoiceManager;
  /** Channel webhooks: create, edit, delete, post through them */
  readonly webhooks: WebhookManager;
  /** Threads: start, list, rename, archive, lock */
  readonly threads: ThreadManager;
  /** Forums: posts and tags */
  readonly forums: ForumManager;
  /** Invites: create, look up, list, remove */
  readonly invites: InviteManager;
  /**
   * The bot's own account after login: a `ClientUser`
   * (`setPresence`, `tag`, …) with the API's fields on it as in 2.1.0
   */
  user?: ClientUser & User;
  /** The options the client was made with */
  readonly options: BotOptions;
  /**
   * Address of the file server, for avatar, icon and attachment links
   * (`cdnUrl` option; https://cdn.zrzur.com by default)
   */
  cdnUrl: string;
  /** When the bot became ready */
  readyAt: Date | null = null;
  /** Who is in which voice channel, by channel id */
  readonly _voiceStates = new Map<
    string,
    Map<
      string,
      {
        is_receiving?: boolean;
        is_publishing?: boolean;
        screensharing?: boolean;
        camera?: boolean;
      }
    >
  >();
  #cooldowns = new Map<string, number>();

  #commands = new Map<string, Handler>();
  #components: [Matcher, Handler][] = [];
  #modals: [Matcher, Handler][] = [];
  #autocomplete = new Map<string, AutocompleteHandler>();
  #listeners = new Map<string, Set<(packet: BotPacket) => unknown>>();
  /** Events with structures (`messageCreate`, …) */
  #eventListeners = new Map<string, Set<EventListener>>();
  /** `once` wrappers by event, then by the listener they wrap */
  #onceWrappers = new Map<string, Map<EventListener, EventListener>>();
  #token?: string;
  #lastClose = { code: 1006, reason: "" };
  #stopWarnings?: () => void;
  #interactionListeners = new Set<(interaction: Interaction) => unknown>();
  #startListeners = new Set<(interaction: Interaction) => unknown>();
  #readyResolvers: (() => void)[] = [];
  #readyRejecters: ((error: Error) => void)[] = [];
  #collectors = new Set<InteractionCollector>();
  /** Components the bot last gave its messages, for `interaction.message.components` */
  #componentsOf = new Map<string, ComponentBlock[]>();
  #context: InteractionContext = {
    components: (id) => this.#componentsOf.get(id),
    remember: (id, components) => this.#remember(id, components),
    awaitModalSubmit: (options) => this.awaitModalSubmit(options),
    client: this,
    waitForReply: (id, ms) => this.#waitForReply(id, ms),
    knownReply: (id) => this.#replies.get(id),
  };
  /** Channel messages that answered an interaction, by interaction id (the latest few hundred) */
  #replies = new Map<string, MessageStructure>();
  #replyWaiters = new Map<string, ((message: MessageStructure) => void)[]>();

  /** @internal A message the gateway brought that answers an interaction */
  _noteReply(message: MessageStructure) {
    const interactionId = message.raw.interaction?._id;
    if (!interactionId) return;
    this.#replies.set(interactionId, message);
    if (this.#replies.size > 300)
      this.#replies.delete(this.#replies.keys().next().value!);
    for (const resolve of this.#replyWaiters.get(interactionId) ?? [])
      resolve(message);
    this.#replyWaiters.delete(interactionId);
  }

  #waitForReply(interactionId: string, ms: number) {
    const known = this.#replies.get(interactionId);
    if (known) return Promise.resolve(known);
    return new Promise<MessageStructure>((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = this.#replyWaiters.get(interactionId) ?? [];
        this.#replyWaiters.set(
          interactionId,
          list.filter((r) => r !== done),
        );
        reject(
          new Error(
            "The answer's message did not arrive (is the bot in the channel, with the Messages intent?)",
          ),
        );
      }, ms);
      const done = (message: MessageStructure) => {
        clearTimeout(timer);
        resolve(message);
      };
      let list = this.#replyWaiters.get(interactionId);
      if (!list) this.#replyWaiters.set(interactionId, (list = []));
      list.push(done);
    });
  }

  constructor(options: BotOptions = {}) {
    this.options = options;
    this.cdnUrl = (options.cdnUrl ?? "https://cdn.zrzur.com").replace(
      /\/$/,
      "",
    );
    this.rest = new REST({
      baseURL: options.apiUrl ?? options.rest?.api ?? DEFAULT_API_URL,
      authentication: options.token ? { bot: options.token } : {},
      fetch: options.fetch,
      retries: options.rest?.retries,
      timeout: options.rest?.timeout,
    });
    this.gateway = new Gateway({
      intents:
        options.intents === undefined
          ? undefined
          : // interactions always arrive
            IntentsBitField.resolve(options.intents) |
            GatewayIntentBits.Interactions,
      WebSocket: options.WebSocket,
      reconnect: backoff,
      // after a drop the missed events come again instead of being lost
      resume: true,
    });
    this.#wire(this.gateway);
    // warnings about unsupported options are emitted as "warn" too
    this.#stopWarnings = onUnsupported((message) => this.emit("warn", message));
    this.messages = new MessageManager(this.rest);
    this.members = new MemberManager(this.rest);
    this.roles = new RoleManager(this.rest);
    this.channels = new ClientChannelManager(this);
    this.users = new ClientUserManager(this);
    this.servers = new ServerManager(this.rest);
    this.guilds = new GuildManager(this);
    this.emojis = new ClientEmojiManager(this);
    this.voice = new VoiceManager(this.rest);
    this.webhooks = new WebhookManager(this.rest);
    this.threads = new ThreadManager(this.rest);
    this.forums = new ForumManager(this.rest);
    this.invites = new InviteManager(this.rest);
  }

  /** The bot's activity as last set; sent again on every new connection */
  #activity: BotActivity | null = null;
  /** Whether the server showed `#activity` */
  #activityShown = false;
  /** `_setActivity` calls waiting for the server's answer */
  #activityWaiters: ((shown: boolean) => void)[] = [];

  /**
   * Set (or with `null` clear) the bot's activity over the gateway
   * (`SetActivity`, source `Bot`). Resolves whether the server shows it:
   * false when it was refused, nothing answered within a few seconds (an
   * older server), the bot is not connected (it is sent once it is) or it
   * was cleared.
   * @internal used by `ClientUser.setPresence`
   */
  async _setActivity(activity: BotActivity | null): Promise<boolean> {
    const before = this.#activity;
    const wasShown = this.#activityShown;
    const connected = this.gateway.state === ConnectionState.Connected;
    this.#activity = activity;
    if (!activity) {
      this.#activityShown = false;
      // only what the server showed needs taking away
      if (before && wasShown && connected) await this.#sendActivity(null);
      return false;
    }
    if (wasShown && JSON.stringify(activity) === JSON.stringify(before))
      return true;
    if (!connected) {
      this.#activityShown = false;
      return false;
    }
    this.#activityShown = await this.#sendActivity(activity);
    return this.#activityShown;
  }

  #sendActivity(activity: BotActivity | null): Promise<boolean> {
    const answer = new Promise<boolean>((resolve) => {
      const finish = (shown: boolean) => {
        clearTimeout(timer);
        const at = this.#activityWaiters.indexOf(finish);
        if (at >= 0) this.#activityWaiters.splice(at, 1);
        resolve(shown);
      };
      const timer = setTimeout(() => finish(false), ACTIVITY_ANSWER_MS);
      (timer as { unref?: () => void }).unref?.();
      this.#activityWaiters.push(finish);
    });
    this.gateway.send({ type: "SetActivity", source: "Bot", activity });
    return answer;
  }

  /** The server's answer to a `SetActivity`: the bot's own update, or a refusal */
  #activityAnswer(packet: BotPacket) {
    if (!this.#activityWaiters.length) return;
    let shown: boolean | undefined;
    if (packet.type === "ActivityRefused" && packet.source === "Bot") {
      shown = false;
      this.emit(
        "warn",
        `The bot's activity was not shown (${packet.error?.type ?? "refused"}); its status text says it instead`,
      );
    } else if (
      packet.type === "UserUpdate" &&
      packet.id === this.user?.id &&
      packet.data.activities
    ) {
      shown = this.#activity
        ? packet.data.activities.some((activity) => activity.source === "Bot")
        : true;
    }
    if (shown === undefined) return;
    for (const finish of [...this.#activityWaiters]) finish(shown);
  }

  #wire(gateway: Gateway) {
    gateway.on("event", (packet) => this.#onPacket(packet));
    // without a listener an error event would throw; a refused intent is
    // told through login() and `DisallowedIntents` instead
    gateway.on("error", (error) => {
      if ((error as { type?: string }).type !== "MissingIntent") {
        this.emit("shardError", error, 0);
        this.#report(error);
      }
    });
    gateway.on("close", (code, reason) => {
      this.#lastClose = { code, reason };
      if (code === CLOSE_DISALLOWED_INTENTS) {
        this.#onPacket({ type: "DisallowedIntents", reason });
      }
    });
    gateway.on("state", (state) => {
      this.emit("debug", `[gateway] ${ConnectionState[state]}`);
      if (state === ConnectionState.Connecting && this.readyAt)
        this.emit("shardReconnecting", 0);
      if (state !== ConnectionState.Disconnected) return;
      this.#onPacket({ type: "Disconnected" });
      // the gateway gave up (e.g. a token refused again and again): a
      // login() still waiting for Ready fails instead of waiting for ever
      if (gateway.closed) {
        // the session can't be resumed and won't come back
        if (this.readyAt) this.emit("invalidated");
        const last = gateway.lastError;
        const type =
          last?.type === "server"
            ? String((last.data as { type?: string }).type ?? "Error")
            : undefined;
        this.#failLogin(
          new Error(
            type
              ? `The gateway refused the bot (${type}). Check the token.`
              : "The gateway connection was closed before the bot was ready.",
          ),
        );
      }
    });
  }

  /** Handle a slash command (or user / message context command) by name */
  command(name: string, handler: Handler, options: { cooldown?: number } = {}) {
    const cooldown = (options.cooldown ?? 0) * 1000;
    if (!cooldown) {
      this.#commands.set(name, handler);
      return this;
    }
    // per user: a second use inside the cooldown gets a private "wait" reply
    this.#commands.set(name, (i) => {
      const key = `${name}:${i.user._id}`;
      const until = this.#cooldowns.get(key) ?? 0;
      if (Date.now() < until) {
        const seconds = Math.ceil((until - Date.now()) / 1000);
        return i.reply({
          content: `Please wait ${seconds} s before using /${name} again.`,
          ephemeral: true,
        });
      }
      this.#cooldowns.set(key, Date.now() + cooldown);
      const timer = setTimeout(() => this.#cooldowns.delete(key), cooldown) as {
        unref?: () => void;
      };
      timer.unref?.();
      return handler(i);
    });
    return this;
  }

  /**
   * Handle buttons and selects. A string ending in `:` matches every
   * `custom_id` starting with it (`"ticket:"` matches `"ticket:close:42"`).
   */
  component(matcher: Matcher, handler: Handler) {
    this.#components.push([matcher, handler]);
    return this;
  }

  /** Handle submitted forms by their `custom_id` */
  modal(matcher: Matcher, handler: Handler) {
    this.#modals.push([matcher, handler]);
    return this;
  }

  /** Suggest values while a user types into `command`'s `option` */
  autocomplete(command: string, option: string, handler: AutocompleteHandler) {
    this.#autocomplete.set(`${command}:${option}`, handler);
    return this;
  }

  /**
   * Collect clicks and choices on a message. Messages from `bot.send`
   * have this method too (`message.createMessageComponentCollector`).
   */
  createMessageComponentCollector(options: CollectorOptions = {}) {
    const collector = new InteractionCollector(
      { ...options, interactionType: "Component" },
      (c) => this.#collectors.delete(c),
      (error) => this.#report(error),
    );
    this.#collectors.add(collector);
    return collector;
  }

  /** The first matching click or choice */
  awaitMessageComponent(options: CollectorOptions = {}) {
    return this.#awaitOne({ ...options, interactionType: "Component" });
  }

  /** The first matching submitted form */
  awaitModalSubmit(options: CollectorOptions & { time: number }) {
    if (typeof options?.time !== "number")
      throw new TypeError("awaitModalSubmit needs a time in milliseconds");
    return this.#awaitOne({ ...options, interactionType: "ModalSubmit" });
  }

  #awaitOne(options: CollectorOptions) {
    const collector = new InteractionCollector(
      { ...options, max: 1 },
      (c) => this.#collectors.delete(c),
      (error) => this.#report(error),
    );
    this.#collectors.add(collector);
    return new Promise<Interaction>((resolve, reject) => {
      collector.once(
        "end",
        (collected: Map<string, Interaction>, reason: string) => {
          const first = collected.values().next().value;
          if (first) resolve(first);
          else reject(new InteractionCollectorError(reason));
        },
      );
    });
  }

  #remember(messageId: string, components: ComponentBlock[] | undefined) {
    if (!components) return;
    this.#componentsOf.delete(messageId);
    this.#componentsOf.set(messageId, components);
    // keep the most recent few hundred
    if (this.#componentsOf.size > 500)
      this.#componentsOf.delete(this.#componentsOf.keys().next().value!);
  }

  /** A sent message with collector helpers (not part of its JSON) */
  #withHelpers(message: Message, sent?: ComponentBlock[]) {
    this.#remember(message._id, message.components ?? sent);
    Object.defineProperties(message, {
      id: { value: message._id, enumerable: false },
      channelId: { value: message.channel, enumerable: false },
      createMessageComponentCollector: {
        value: (options: CollectorOptions = {}) =>
          this.createMessageComponentCollector({
            ...options,
            message: message._id,
          }),
        enumerable: false,
      },
      awaitMessageComponent: {
        value: (options: CollectorOptions = {}) =>
          this.awaitMessageComponent({ ...options, message: message._id }),
        enumerable: false,
      },
    });
    return message as SentMessage;
  }

  /**
   * Listen to any gateway event (`Message`, `ServerMemberJoin`, ...), to
   * `"interactionCreate"` (`Events.InteractionCreate`) for every interaction,
   * or to `"start"` when a person presses Start in their direct message with
   * the bot (`interaction.startPayload` holds the bot link's `?start=`).
   */
  on(
    type: "interactionCreate" | "start",
    listener: (interaction: Interaction) => unknown,
  ): this;
  on<E extends Exclude<keyof ClientEvents, "interactionCreate">>(
    event: E,
    listener: (...args: ClientEvents[E]) => unknown,
  ): this;
  on<T extends BotPacket["type"]>(
    type: T,
    listener: (packet: Extract<BotPacket, { type: T }>) => unknown,
  ): this;
  on(
    type: string,
    listener:
      ((interaction: Interaction) => unknown) | ((packet: never) => unknown),
  ) {
    if (STRUCTURE_EVENTS.has(type)) {
      let set = this.#eventListeners.get(type);
      if (!set) this.#eventListeners.set(type, (set = new Set()));
      set.add(listener as EventListener);
      return this;
    }
    if (type in UNSUPPORTED_EVENTS)
      warnUnsupported(type, UNSUPPORTED_EVENTS[type]);
    if (type === "interactionCreate") {
      this.#interactionListeners.add(
        listener as (interaction: Interaction) => unknown,
      );
      return this;
    }
    if (type === "start") {
      this.#startListeners.add(
        listener as (interaction: Interaction) => unknown,
      );
      return this;
    }
    let set = this.#listeners.get(type);
    if (!set) this.#listeners.set(type, (set = new Set()));
    // a listener only ever receives packets of the type it was added for
    set.add(listener as (packet: BotPacket) => unknown);
    return this;
  }

  /** Stop a listener added with `on` (the same function) */
  off(
    type: "interactionCreate" | "start",
    listener: (interaction: Interaction) => unknown,
  ): this;
  off<E extends Exclude<keyof ClientEvents, "interactionCreate">>(
    event: E,
    listener: (...args: ClientEvents[E]) => unknown,
  ): this;
  off<T extends BotPacket["type"]>(
    type: T,
    listener: (packet: Extract<BotPacket, { type: T }>) => unknown,
  ): this;
  off(
    type: string,
    listener:
      ((interaction: Interaction) => unknown) | ((packet: never) => unknown),
  ) {
    const wrappers = this.#onceWrappers.get(type);
    const wrapped = wrappers?.get(listener as EventListener);
    if (wrapped) {
      wrappers!.delete(listener as EventListener);
      this.off(type as "start", wrapped as never);
    }
    if (STRUCTURE_EVENTS.has(type)) {
      this.#eventListeners.get(type)?.delete(listener as EventListener);
      return this;
    }
    if (type === "interactionCreate") {
      this.#interactionListeners.delete(
        listener as (interaction: Interaction) => unknown,
      );
      return this;
    }
    if (type === "start") {
      this.#startListeners.delete(
        listener as (interaction: Interaction) => unknown,
      );
      return this;
    }
    this.#listeners
      .get(type)
      ?.delete(listener as (packet: BotPacket) => unknown);
    return this;
  }

  /** Like `on`, for the first time only */
  once(
    type: "interactionCreate" | "start",
    listener: (interaction: Interaction) => unknown,
  ): this;
  once<E extends Exclude<keyof ClientEvents, "interactionCreate">>(
    event: E,
    listener: (...args: ClientEvents[E]) => unknown,
  ): this;
  once<T extends BotPacket["type"]>(
    type: T,
    listener: (packet: Extract<BotPacket, { type: T }>) => unknown,
  ): this;
  once(type: string, listener: EventListener) {
    const once: EventListener = (...args) => {
      // remove only this wrapper (a plain `on` of the same function stays)
      this.#onceWrappers.get(type)?.delete(listener);
      this.off(type as "start", once as never);
      return listener(...args);
    };
    let wrappers = this.#onceWrappers.get(type);
    if (!wrappers) this.#onceWrappers.set(type, (wrappers = new Map()));
    wrappers.set(listener, once);
    return this.on(type as "start", once as never);
  }

  /** Same as `on` (EventEmitter's name) */
  addListener(type: string, listener: EventListener) {
    return this.on(type as "start", listener as never);
  }
  /** Same as `off` (EventEmitter's name) */
  removeListener(type: string, listener: EventListener) {
    return this.off(type as "start", listener as never);
  }
  /** Stop every listener of an event, or of every event */
  removeAllListeners(type?: string) {
    if (!type || type === "interactionCreate")
      this.#interactionListeners.clear();
    if (!type || type === "start") this.#startListeners.clear();
    if (type) {
      this.#eventListeners.delete(type);
      this.#listeners.delete(type);
    } else {
      this.#eventListeners.clear();
      this.#listeners.clear();
    }
    return this;
  }
  listenerCount(type: string) {
    if (type === "interactionCreate") return this.#interactionListeners.size;
    if (type === "start") return this.#startListeners.size;
    return (
      (this.#eventListeners.get(type)?.size ?? 0) +
      (this.#listeners.get(type)?.size ?? 0)
    );
  }

  /** Emit an event to its listeners (as EventEmitter's `emit`) */
  emit(event: string, ...args: unknown[]) {
    const set = this.#eventListeners.get(event);
    if (!set?.size) return false;
    for (const listener of [...set]) {
      try {
        const result = (listener as (...a: unknown[]) => unknown)(...args);
        if (result && typeof (result as Promise<unknown>).then === "function")
          (result as Promise<unknown>).then(undefined, (error) =>
            event === "error"
              ? console.error("[@zrzur/sdk]", error)
              : this.#report(error),
          );
      } catch (error) {
        if (event === "error") console.error("[@zrzur/sdk]", error);
        else this.#report(error);
      }
    }
    return true;
  }

  /** Whether the client is logged in and ready */
  isReady() {
    return this.readyAt !== null;
  }
  get readyTimestamp() {
    return this.readyAt?.getTime() ?? null;
  }
  /** Milliseconds since the bot became ready */
  get uptime() {
    return this.readyAt ? Date.now() - this.readyAt.getTime() : null;
  }
  /** The gateway connection: `client.ws.ping` (ms, -1 before the first answer) */
  get ws() {
    const gateway = this.gateway;
    return {
      get ping() {
        return gateway.ping;
      },
      get status() {
        return gateway.state;
      },
      shards: new Collection([
        [
          0,
          {
            id: 0,
            get ping() {
              return gateway.ping;
            },
          },
        ],
      ]),
    };
  }
  /** The bot's application (its id is the bot's id) and its global commands */
  get application() {
    if (!this.user) return null;
    return {
      id: this.user.id,
      commands: {
        fetch: () => this.fetchCommands(),
        /** `set(commands)`, or `set(commands, serverId)` for one server */
        set: (
          commands: Parameters<Client["syncCommands"]>[0],
          guildId?: string,
        ) => this.syncCommands(commands, guildId ? { serverId: guildId } : {}),
        create: (command: Parameters<Client["createCommand"]>[0]) =>
          this.createCommand(command),
        edit: (id: string, command: Parameters<Client["editCommand"]>[1]) =>
          this.editCommand(id, command),
        delete: (id: string) => this.deleteCommand(id),
      },
      fetch: async () => this.application,
    };
  }
  /** The bot's token (`client.token`) */
  get token() {
    return this.#token ?? this.options.token ?? null;
  }
  /** A link that adds the bot to a server */
  generateInvite(_options: { scopes?: string[]; permissions?: unknown } = {}) {
    if (!this.user) throw new Error("Call login() first");
    return `https://zrzur.com/bot/${this.user.id}`;
  }
  /** A server invite by its code or link */
  async fetchInvite(invite: string) {
    const code = invite.replace(/^.*\/(invite\/)?/, "");
    return this.rest.get(`/invites/${code}`);
  }
  /** A webhook by id (with its token, the webhook as the token sees it) */
  async fetchWebhook(id: string, token?: string) {
    const data = token
      ? await this.webhooks.fetchWithToken({ id, token })
      : await this.webhooks.fetch(id);
    return new Webhook(this, data as never);
  }

  /**
   * New messages in channels the bot can see. The bot's own messages are
   * skipped, and other bots' too unless `includeBots`.
   */
  onMessage(
    listener: (message: Message) => unknown,
    options: { includeBots?: boolean } = {},
  ) {
    return this.on("Message", (packet) => {
      if (packet.author === this.user?._id) return;
      if (!options.includeBots && packet.user?.bot) return;
      const { type: _type, ...message } = packet;
      return listener(message as Message);
    });
  }

  /** A member joined a server the bot is in */
  onMemberJoin(
    listener: (event: {
      serverId: string;
      userId: string;
      /** The new member, as the server sent it */
      member: Member;
    }) => unknown,
  ) {
    return this.on("ServerMemberJoin", (packet) =>
      listener({
        serverId: packet.id,
        userId: packet.user,
        member: packet.member,
      }),
    );
  }

  /** A member left or was removed */
  onMemberLeave(
    listener: (event: {
      serverId: string;
      userId: string;
      /** `Leave`, `Kick` or `Ban` */
      reason: RemovalIntention;
    }) => unknown,
  ) {
    return this.on("ServerMemberLeave", (packet) =>
      listener({
        serverId: packet.id,
        userId: packet.user,
        reason: packet.reason,
      }),
    );
  }

  /**
   * Someone reacted to a message. The bot's own reactions are skipped, as
   * `onMessage` skips its own messages, unless `includeSelf`.
   */
  onReaction(
    listener: (event: {
      channelId: string;
      messageId: string;
      userId: string;
      emoji: string;
    }) => unknown,
    options: { includeSelf?: boolean } = {},
  ) {
    return this.on("MessageReact", (packet) => {
      if (!options.includeSelf && packet.user_id === this.user?._id) return;
      return listener({
        channelId: packet.channel_id,
        messageId: packet.id,
        userId: packet.user_id,
        emoji: packet.emoji_id,
      });
    });
  }

  /** Set the bot's status text (e.g. "Playing chess") and presence */
  setStatus(text: string | null, presence: Presence = "Online") {
    return this.rest.req("patch", "/users/@me", {
      status: { text: text ?? undefined, presence },
      ...(text === null ? { remove: ["StatusText"] } : {}),
    });
  }

  /**
   * Show "is typing…" in a channel for a few seconds. Never rejects, so it is
   * safe without `await`: a failure goes to `onError`.
   */
  async typing(channelId: string) {
    if (this.gateway.state === ConnectionState.Connected) {
      this.gateway.send({ type: "BeginTyping", channel: channelId });
      return;
    }
    try {
      await this.channels.typing(channelId);
    } catch (error) {
      this.#report(error);
    }
  }

  /** `client.user` as in 2.1.0 (the API's fields and `id`), with `ClientUser` behind it */
  #setUser(me: APITypes.User) {
    const user = hybrid(new ClientUser(this, me), me) as ClientUser & User;
    Object.defineProperty(user, "id", { value: me._id, enumerable: true });
    this.user = user;
    this.users.cache.set(me._id, user);
  }

  /**
   * Connect to the gateway with the token given here or to the constructor;
   * resolves once the bot is ready
   */
  async login(token?: string) {
    const use = token ?? this.options.token;
    if (!use)
      throw new TypeError("A bot token is required: client.login(token)");
    this.#token = use;
    this.rest.authenticate({ bot: use });
    const me = await this.rest.req("get", "/users/@me");
    this.#setUser(me);
    const ready = new Promise<void>((resolve, reject) => {
      this.#readyResolvers.push(resolve);
      this.#readyRejecters.push(reject);
    });
    this.gateway.connect(this.options.wsUrl ?? DEFAULT_WS_URL, use);
    await ready;
    return this;
  }

  /**
   * Sign in without a gateway connection, for a bot that receives its
   * interactions over HTTP. Events other than interactions don't arrive.
   */
  async loginHttp(token?: string) {
    const use = token ?? this.options.token;
    if (!use)
      throw new TypeError("A bot token is required: client.loginHttp(token)");
    this.rest.authenticate({ bot: use });
    const me = await this.rest.req("get", "/users/@me");
    this.#setUser(me);
    return this;
  }

  /**
   * A handler for interactions over HTTP (standard `Request` and `Response`)
   * for your own server or framework: `command`, `component` and the others
   * work as they do over the gateway.
   */
  httpHandler(options: InteractionHandlerOptions) {
    return createInteractionHandler(options, (interaction) =>
      this.#onPacket({ type: "InteractionCreate", interaction }),
    );
  }

  /** Receive interactions over HTTP on a port (Node only) */
  listen(
    options: InteractionHandlerOptions & {
      port: number;
      hostname?: string;
      path?: string;
    },
  ) {
    return serveInteractions(this.httpHandler(options), options);
  }

  /**
   * Disconnect for good: closes the gateway, ends every collector (reason
   * `clientDestroy`) and makes a `login()` still waiting fail.
   */
  destroy() {
    this.#failLogin(new Error("The client was destroyed before it was ready."));
    this.gateway.close();
    for (const collector of [...this.#collectors])
      collector.stop("clientDestroy");
    for (const collector of [
      ...this.#messageCollectors,
      ...this.#reactionCollectors,
    ])
      collector.stop("clientDestroy");
    this.readyAt = null;
    this.#stopWarnings?.();
  }

  // --- helpers for the structures (used by them; not part of the public API) ---

  #messageCollectors = new Set<MessageCollector>();
  #reactionCollectors = new Set<ReactionCollector>();

  /** @internal A message structure for an API message (kept in its channel's cache) */
  _message(data: APITypes.Message): MessageStructure {
    const channel = this.channels._get(data.channel) as {
      messages?: {
        cache: Collection<string, MessageStructure>;
        _add(m: MessageStructure): MessageStructure;
      };
    };
    const cached = channel.messages?.cache.get(data._id);
    if (cached) return cached._patch(data);
    if (data.user) this.users._add(data.user);
    const message = new MessageStructure(this, data);
    return channel.messages && this.channels.cache.has(data.channel)
      ? channel.messages._add(message)
      : message;
  }

  /** @internal Send a message from message options */
  async _send(
    channelId: string,
    payload: MessagePayload,
  ): Promise<MessageStructure> {
    const prepared = await prepareMessage(this.rest, payload);
    const sent = await this.rest.req(
      "post",
      `/channels/${channelId}/messages`,
      prepared.body as never,
    );
    const message = this._message(sent as APITypes.Message);
    this.#remember(
      message.id,
      (sent as APITypes.Message).components ?? undefined,
    );
    if (prepared.suppressEmbeds)
      await message.suppressEmbeds().catch((e) => this.#report(e));
    return message;
  }

  /** @internal Edit a message from message options */
  async _edit(channelId: string, messageId: string, payload: MessagePayload) {
    const prepared = await prepareMessage(this.rest, payload, { edit: true });
    const edited = await this.rest.req(
      "patch",
      `/channels/${channelId}/messages/${messageId}`,
      prepared.body as never,
    );
    const message = this._message(edited as APITypes.Message);
    this.#remember(
      message.id,
      (edited as APITypes.Message).components ?? undefined,
    );
    if (prepared.suppressEmbeds)
      await message.suppressEmbeds().catch((e) => this.#report(e));
    return message;
  }

  /** @internal */
  _messageCollector(options: MessageCollectorOptions) {
    const collector = new MessageCollector(
      options,
      (c) => this.#messageCollectors.delete(c as MessageCollector),
      (error) => this.#report(error),
    );
    this.#messageCollectors.add(collector);
    return collector;
  }

  /** @internal */
  _awaitMessages(options: MessageCollectorOptions & { errors?: string[] }) {
    return awaitCollector(this._messageCollector(options), options.errors);
  }

  /** @internal */
  _reactionCollector(
    options: ReactionCollectorOptions & {
      messageId: string;
      channelId: string;
    },
  ) {
    const collector = new ReactionCollector(
      options,
      (c) => this.#reactionCollectors.delete(c as ReactionCollector),
      (error) => this.#report(error),
    );
    this.#reactionCollectors.add(collector);
    return collector;
  }

  /** @internal */
  _awaitReactions(
    options: ReactionCollectorOptions & {
      messageId: string;
      channelId: string;
      errors?: string[];
    },
  ) {
    return awaitCollector(this._reactionCollector(options), options.errors);
  }

  /** @internal Collectors that want this message or reaction */
  _collectors() {
    return {
      messages: this.#messageCollectors,
      reactions: this.#reactionCollectors,
    };
  }

  #categories = new Map<string, Map<string, CategoryChannel>>();

  /** @internal The server's categories as `CategoryChannel`s */
  _categoriesOf(guild: Guild): CategoryChannel[] {
    let known = this.#categories.get(guild.id);
    if (!known) this.#categories.set(guild.id, (known = new Map()));
    const current = guild.raw.categories ?? [];
    for (const id of [...known.keys()])
      if (!current.some((c) => c.id === id)) known.delete(id);
    for (const category of current) {
      const data = { ...category, _id: category.id, server: guild.id };
      const existing = known.get(category.id);
      if (existing) existing._patch(data);
      else known.set(category.id, new CategoryChannel(this, data));
    }
    return [...known.values()];
  }

  /** @internal The category a channel is in */
  _categoryOf(guildId: string, channelId: string) {
    const guild = this.guilds.cache.get(guildId);
    return (
      guild?.raw.categories?.find((c) => c.channels.includes(channelId)) ?? null
    );
  }

  /** @internal Move a channel into a category (or out of every category) */
  _moveToCategory(
    guildId: string,
    channelId: string,
    categoryId: string | null,
    reason?: string,
  ) {
    return inTurn(`categories:${guildId}`, async () => {
      const server = await this.rest.get(`/servers/${guildId}`);
      const categories = (server.categories ?? []).map((c) => ({
        ...c,
        channels: c.channels.filter((id) => id !== channelId),
      }));
      if (categoryId) {
        const target = categories.find((c) => c.id === categoryId);
        if (!target) throw new Error("Unknown category");
        target.channels.push(channelId);
      }
      const updated = await this.rest.raw<APITypes.Server>(
        "patch",
        `/servers/${guildId}`,
        { categories },
        reasonConfig(reason),
      );
      this.guilds.cache.get(guildId)?._patch(updated);
    });
  }

  /** @internal Delete a category; its channels stay, outside any category */
  _deleteCategory(guildId: string, categoryId: string, reason?: string) {
    return inTurn(`categories:${guildId}`, async () => {
      const server = await this.rest.get(`/servers/${guildId}`);
      const categories = (server.categories ?? []).filter(
        (c) => c.id !== categoryId,
      );
      const updated = await this.rest.raw<APITypes.Server>(
        "patch",
        `/servers/${guildId}`,
        { categories },
        reasonConfig(reason),
      );
      this.guilds.cache.get(guildId)?._patch(updated);
    });
  }

  /**
   * The person behind an interaction (and those it refers to) go into the
   * caches, so `member.user`, `member.displayName` and `guild.members.cache`
   * know them even without the GuildMembers intent
   */
  #cacheInteractionPeople(raw: RawInteraction) {
    try {
      if (raw.user) this.users._add(raw.user);
      const guild = raw.server_id
        ? this.guilds.cache.get(raw.server_id)
        : undefined;
      if (guild && raw.member) guild.members._add(raw.member);
      for (const resolved of [
        raw.command?.resolved,
        raw.component?.resolved,
        raw.modal?.resolved,
      ]) {
        for (const user of Object.values(resolved?.users ?? {}))
          this.users._add(user);
        if (guild)
          for (const member of Object.values(resolved?.members ?? {}))
            if (member?._id?.user) guild.members._add(member);
      }
    } catch (error) {
      this.#report(error);
    }
  }

  /** Reject every login() still waiting for Ready */
  #failLogin(error: Error) {
    this.#readyResolvers.splice(0);
    for (const reject of this.#readyRejecters.splice(0)) reject(error);
  }

  /**
   * Replace the bot's commands with exactly this list (global, or for one
   * server). Unchanged commands keep their ids.
   */
  syncCommands(
    commands: (CommandDefinition | { toJSON(): CommandDefinition })[],
    options: { serverId?: string } = {},
  ) {
    const id = this.#selfId();
    const body = commands.map(toCommandJSON);
    return options.serverId
      ? this.rest.put(
          `/applications/${id}/servers/${options.serverId}/commands`,
          body,
        )
      : this.rest.put(`/applications/${id}/commands`, body);
  }

  /** Commands currently registered (global, or for one server) */
  fetchCommands(options: { serverId?: string } = {}) {
    const id = this.#selfId();
    return options.serverId
      ? this.rest.get(
          `/applications/${id}/servers/${options.serverId}/commands`,
        )
      : this.rest.get(`/applications/${id}/commands`);
  }

  /** Add one command (global, or for one server) */
  createCommand(
    command: CommandDefinition | { toJSON(): CommandDefinition },
    options: { serverId?: string } = {},
  ) {
    const id = this.#selfId();
    const body = toCommandJSON(command);
    return options.serverId
      ? this.rest.post(
          `/applications/${id}/servers/${options.serverId}/commands`,
          body,
        )
      : this.rest.post(`/applications/${id}/commands`, body);
  }

  fetchCommand(commandId: string, options: { serverId?: string } = {}) {
    const id = this.#selfId();
    return options.serverId
      ? this.rest.get(
          `/applications/${id}/servers/${options.serverId}/commands/${commandId}`,
        )
      : this.rest.get(`/applications/${id}/commands/${commandId}`);
  }

  /** Change parts of one command; its id stays */
  editCommand(
    commandId: string,
    changes: DataEditApplicationCommand | { toJSON(): CommandDefinition },
    options: { serverId?: string } = {},
  ) {
    const id = this.#selfId();
    const body = resolve(changes);
    return options.serverId
      ? this.rest.patch(
          `/applications/${id}/servers/${options.serverId}/commands/${commandId}`,
          body,
        )
      : this.rest.patch(`/applications/${id}/commands/${commandId}`, body);
  }

  deleteCommand(commandId: string, options: { serverId?: string } = {}) {
    const id = this.#selfId();
    return options.serverId
      ? this.rest.delete(
          `/applications/${id}/servers/${options.serverId}/commands/${commandId}`,
        )
      : this.rest.delete(`/applications/${id}/commands/${commandId}`);
  }

  /** Send a message to a channel */
  async send(channelId: string, message: string | SendOptions) {
    const options =
      typeof message === "string" ? { content: message } : message;
    const components = toBlocks(options.components);
    const sent = await this.rest.req(
      "post",
      `/channels/${channelId}/messages`,
      {
        content: options.content,
        embeds: options.embeds?.map(resolve),
        components,
      },
    );
    return this.#withHelpers(sent, components);
  }

  /** Edit one of the bot's messages */
  async editMessage(
    channelId: string,
    messageId: string,
    message: string | SendOptions,
  ) {
    const options =
      typeof message === "string" ? { content: message } : message;
    const components = toBlocks(options.components);
    const edited = await this.rest.req(
      "patch",
      `/channels/${channelId}/messages/${messageId}`,
      {
        content: options.content,
        embeds: options.embeds?.map(resolve),
        components,
      },
    );
    return this.#withHelpers(edited, components);
  }

  /** Running sessions of the bot's activity, as the gateway last told them */
  readonly _roomAppSessions = new Map<string, APITypes.RoomAppSession>();

  /**
   * Where a session of the bot's activity runs and who is in it. Throws an
   * `ApiError` (404) once it is over, or when it is not the bot's own.
   */
  async fetchRoomAppSession(sessionId: string): Promise<RoomAppSession> {
    const session = await this.rest.req(
      "get",
      `/applications/${this.#selfId()}/room_sessions/${sessionId}`,
    );
    return new RoomAppSession(this, session);
  }

  /**
   * A link to the bot's activity with a title, a line and a picture of its own,
   * such as "Your turn, Lina" with the board. In a message it is shown as a
   * card. Good for 30 days. A page sends one with `app.share(words, { linkId })`.
   */
  async createActivityLink(input: ActivityLinkInput): Promise<ActivityLink> {
    const { picture } = input;
    const made = await this.rest.req(
      "post",
      `/bots/${this.#selfId()}/room_app_links`,
      {
        title: input.title,
        description: input.description ?? "",
        picture: picture
          ? await this.rest.uploadFile(
              "banners",
              picture.data,
              picture.name,
              picture.type,
            )
          : null,
        custom_id: input.customId ?? null,
      },
    );
    return {
      id: made._id,
      path: `/activities/${made.app}?link=${made._id}`,
      title: made.title,
      description: made.description ?? "",
      customId: made.custom_id ?? null,
      createdAt: new Date(made.created_at),
      expiresAt: made.until ? new Date(made.until) : null,
    };
  }

  /** Take a link back before it runs out. Its card becomes the usual one */
  async deleteActivityLink(linkId: string): Promise<void> {
    await this.rest.req(
      "delete",
      `/bots/${this.#selfId()}/room_app_links/${linkId}`,
    );
  }

  #selfId() {
    if (!this.user) throw new Error("Call login() first");
    return this.user._id;
  }

  #emit(packet: BotPacket) {
    for (const listener of [...(this.#listeners.get(packet.type) ?? [])]) {
      try {
        const result = listener(packet);
        // an async listener that fails goes to onError, never to an
        // unhandled rejection that ends the process
        if (result && typeof (result as Promise<unknown>).then === "function")
          (result as Promise<unknown>).then(undefined, (error) =>
            this.#report(error),
          );
      } catch (error) {
        this.#report(error);
      }
    }
  }

  #report(error: unknown, interaction?: Interaction) {
    // listeners for "error" get it; an onError option wins over them
    if (!this.options.onError && this.#eventListeners.get("error")?.size) {
      this.emit("error", error);
      return;
    }
    (this.options.onError ?? ((e) => console.error("[@zrzur/sdk]", e)))(
      error,
      interaction,
    );
  }

  #onPacket(packet: BotPacket) {
    this.#activityAnswer(packet);
    if (packet.type !== "DisallowedIntents" && packet.type !== "Disconnected") {
      this.emit("raw", packet);
      try {
        const pending = dispatch(this, packet, (event, ...args) =>
          this.emit(event, ...args),
        );
        if (pending) pending.catch((error) => this.#report(error));
      } catch (error) {
        this.#report(error);
      }
    }
    if (packet.type === "Resumed") this.emit("shardResume", 0, 0);
    // a new connection (or a resume after the bot was offline) starts with
    // no activity on the server: send it again
    if (
      (packet.type === "Resumed" ||
        (packet.type === "Ready" && this.readyAt)) &&
      this.#activity
    )
      this.#sendActivity(this.#activity).then((shown) => {
        this.#activityShown = shown;
      });
    if (packet.type === "Disconnected")
      this.emit(
        "shardDisconnect",
        { code: this.#lastClose.code, reason: this.#lastClose.reason },
        0,
      );
    if (packet.type === "DisallowedIntents") {
      const error = new Error(
        `${String(packet.reason || "Disallowed intents")}. Switch them on for the bot in the developer portal, or leave them out of \`intents\`.`,
      );
      this.#failLogin(error);
    }
    if (packet.type === "Ready") {
      if (!this.readyAt) {
        this.readyAt = new Date();
        this.emit("shardReady", 0, undefined);
        this.emit("clientReady", this);
        this.emit("ready", this);
        if (this.options.presence && this.user)
          this.user
            .setPresence(this.options.presence)
            .catch((error) => this.#report(error));
      } else {
        // after a fresh start (no resume) every server is there again
        this.emit("shardReady", 0, undefined);
        for (const guild of this.guilds.cache.values())
          this.emit("guildAvailable", guild);
      }
      this.#readyRejecters.splice(0);
      for (const resolve of this.#readyResolvers.splice(0)) resolve();
    }
    if (packet.type === "InteractionCreate") {
      this.#cacheInteractionPeople(packet.interaction);
      const interaction = new Interaction(
        packet.interaction,
        this.rest,
        this.#context,
      );
      // listeners and collectors see every interaction, before the routers
      for (const listener of this.#interactionListeners) {
        try {
          Promise.resolve(listener(interaction)).catch((error) =>
            this.#report(error, interaction),
          );
        } catch (error) {
          this.#report(error, interaction);
        }
      }
      for (const collector of [...this.#collectors]) {
        collector
          .handle(interaction)
          .catch((error) => this.#report(error, interaction));
      }
      this.#route(interaction).catch((error) =>
        this.#report(error, interaction),
      );
    }
    if (packet.type === "MessageDelete") {
      for (const collector of [...this.#collectors]) {
        if (collector.messageId === packet.id) collector.stop("messageDelete");
      }
    }
    if (packet.type === "ChannelDelete") {
      for (const collector of [...this.#collectors]) {
        if (collector.channelId === packet.id) collector.stop("channelDelete");
      }
    }
    // keep up with the bot's own messages, wherever they were changed
    if (
      packet.type === "MessageUpdate" &&
      this.#componentsOf.has(packet.id as string)
    ) {
      const data = packet.data as { components?: ComponentBlock[] } | undefined;
      if (data?.components)
        this.#remember(packet.id as string, data.components);
    }
    this.#emit(packet);
  }

  async #route(interaction: Interaction) {
    const raw = interaction.raw;
    let handler: Handler | undefined;
    switch (raw.type) {
      case "Command":
        handler = this.#commands.get(raw.command!.name);
        break;
      case "Component":
        handler = this.#components.find(([m]) =>
          matches(m, raw.component!.custom_id),
        )?.[1];
        break;
      case "ModalSubmit":
        handler = this.#modals.find(([m]) =>
          matches(m, raw.modal!.custom_id),
        )?.[1];
        break;
      case "Start":
        // every start listener runs; one failing does not stop the others
        await Promise.all(
          [...this.#startListeners].map((listener) =>
            Promise.resolve()
              .then(() => listener(interaction))
              .catch((error) => this.#report(error, interaction)),
          ),
        );
        return;
      case "Autocomplete": {
        const key = `${raw.command!.name}:${raw.command!.focused}`;
        const suggest = this.#autocomplete.get(key);
        if (suggest) {
          await interaction.respond(await suggest(interaction));
        }
        return;
      }
    }
    if (handler) await handler(interaction);
  }
}
