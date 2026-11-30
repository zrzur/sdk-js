/**
 * Message and reaction collectors in the discord.js shape:
 * `channel.createMessageCollector({ filter, time, max })`,
 * `channel.awaitMessages(...)`, `message.createReactionCollector(...)`,
 * `message.awaitReactions(...)`. Events: `collect`, `ignore`, `dispose`
 * (a collected message was deleted, a reaction removed) and `end`
 * (collected, reason).
 */
import { Collection } from "./collection.js";
import { Emitter } from "./collector.js";
import type { Message, MessageReaction } from "./structures/message.js";
import type { User } from "./structures/user.js";

export interface BaseCollectorOptions<T, Extra extends unknown[] = []> {
  filter?: (item: T, ...extra: Extra) => boolean | Promise<boolean>;
  /** End after this many milliseconds */
  time?: number;
  /** End after this many milliseconds without anything collected */
  idle?: number;
  /** End after this many collected items */
  max?: number;
  /** End after this many items were looked at (passed the filter or not) */
  maxProcessed?: number;
  /** Also emit `dispose` when a collected item goes away */
  dispose?: boolean;
}

/** What collectors have in common */
export abstract class Collector<
  K,
  V,
  Extra extends unknown[] = [],
> extends Emitter {
  readonly collected = new Collection<K, V>();
  ended = false;
  endReason: string | null = null;
  #processed = 0;
  #timer?: ReturnType<typeof setTimeout>;
  #idleTimer?: ReturnType<typeof setTimeout>;

  constructor(
    readonly options: BaseCollectorOptions<V, Extra>,
    private readonly onEnd: (collector: Collector<K, V, Extra>) => void,
    report?: (error: unknown) => void,
  ) {
    super(report);
    this.resetTimer();
  }

  abstract key(item: V): K;

  resetTimer(options: { time?: number; idle?: number } = {}) {
    const time = options.time ?? this.options.time;
    const idle = options.idle ?? this.options.idle;
    if (this.#timer) clearTimeout(this.#timer);
    if (this.#idleTimer) clearTimeout(this.#idleTimer);
    if (time) this.#timer = setTimeout(() => this.stop("time"), time);
    if (idle) this.#idleTimer = setTimeout(() => this.stop("idle"), idle);
  }

  /** Offer an item to the collector (the client calls this) */
  async handle(item: V, ...extra: Extra) {
    if (this.ended) return;
    this.#processed += 1;
    let pass = true;
    if (this.options.filter) {
      try {
        pass = await this.options.filter(item, ...extra);
      } catch (error) {
        this.emit("error", error);
        return;
      }
    }
    if (this.ended) return;
    if (!pass) {
      this.emit("ignore", item, ...extra);
    } else {
      this.collected.set(this.key(item), item);
      this.emit("collect", item, ...extra);
      if (this.options.idle) {
        if (this.#idleTimer) clearTimeout(this.#idleTimer);
        this.#idleTimer = setTimeout(
          () => this.stop("idle"),
          this.options.idle,
        );
      }
    }
    this.checkEnd();
  }

  /** A collected item went away */
  dispose(key: K, ...extra: Extra) {
    const item = this.collected.get(key);
    if (!item || this.ended) return;
    if (this.options.dispose) {
      this.collected.delete(key);
      this.emit("dispose", item, ...extra);
    }
  }

  get endReasonNow(): string | null {
    if (this.options.max && this.collected.size >= this.options.max)
      return "limit";
    if (
      this.options.maxProcessed &&
      this.#processed >= this.options.maxProcessed
    )
      return "processedLimit";
    return null;
  }

  checkEnd() {
    const reason = this.endReasonNow;
    if (reason) this.stop(reason);
    return !!reason;
  }

  stop(reason = "user") {
    if (this.ended) return;
    this.ended = true;
    this.endReason = reason;
    if (this.#timer) clearTimeout(this.#timer);
    if (this.#idleTimer) clearTimeout(this.#idleTimer);
    this.onEnd(this);
    this.emit("end", this.collected, reason);
  }

  /** The next collected item */
  next(): Promise<V> {
    return new Promise((resolve, reject) => {
      if (this.ended) return reject(this.collected);
      const onCollect = (item: V) => {
        this.off("end", onEnd);
        resolve(item);
      };
      const onEnd = () => {
        this.off("collect", onCollect);
        reject(this.collected);
      };
      this.once("collect", onCollect);
      this.once("end", onEnd);
    });
  }

  /** `for await (const [key, item] of collector)` */
  async *[Symbol.asyncIterator](): AsyncGenerator<[K, V]> {
    while (!this.ended) {
      try {
        const item = await this.next();
        yield [this.key(item), item];
      } catch {
        return;
      }
    }
  }
}

export interface MessageCollectorOptions extends BaseCollectorOptions<Message> {
  channelId?: string;
}

/** Collects messages of a channel */
export class MessageCollector extends Collector<string, Message> {
  readonly channelId: string | null;
  constructor(
    options: MessageCollectorOptions,
    onEnd: (collector: Collector<string, Message>) => void,
    report?: (error: unknown) => void,
  ) {
    super(options, onEnd, report);
    this.channelId = options.channelId ?? null;
  }
  key(message: Message) {
    return message.id;
  }
  /** Called by the client for every new message */
  offer(message: Message) {
    if (this.channelId && message.channelId !== this.channelId) return;
    return this.handle(message);
  }
}

export interface ReactionCollectorOptions extends BaseCollectorOptions<
  MessageReaction,
  [User]
> {
  /** End after this many different emojis */
  maxEmojis?: number;
  /** End after this many different people */
  maxUsers?: number;
}

/** Collects reactions on a message */
export class ReactionCollector extends Collector<
  string,
  MessageReaction,
  [User]
> {
  readonly messageId: string;
  readonly channelId: string;
  readonly users = new Collection<string, User>();
  constructor(
    options: ReactionCollectorOptions & {
      messageId: string;
      channelId: string;
    },
    onEnd: (collector: Collector<string, MessageReaction, [User]>) => void,
    report?: (error: unknown) => void,
  ) {
    super(options, onEnd, report);
    this.messageId = options.messageId;
    this.channelId = options.channelId;
    this.on("collect", (_reaction: MessageReaction, user: User) => {
      this.users.set(user.id, user);
    });
  }
  key(reaction: MessageReaction) {
    return reaction.emojiId;
  }
  override get endReasonNow() {
    const options = this.options as ReactionCollectorOptions;
    if (options.maxEmojis && this.collected.size >= options.maxEmojis)
      return "emojiLimit";
    if (options.maxUsers && this.users.size >= options.maxUsers)
      return "userLimit";
    return super.endReasonNow;
  }
}

/**
 * Resolves with what was collected when the collector ends; rejects with
 * it when the end reason is in `errors` (`errors: ["time"]`)
 */
export function awaitCollector<K, V, Extra extends unknown[]>(
  collector: Collector<K, V, Extra>,
  errors: string[] = [],
) {
  return new Promise<Collection<K, V>>((resolve, reject) => {
    collector.once("end", (collected: Collection<K, V>, reason: string) => {
      if (errors.includes(reason)) reject(collected);
      else resolve(collected);
    });
  });
}
