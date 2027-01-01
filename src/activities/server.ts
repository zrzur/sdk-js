/**
 * The server of an activity, ready made: it hands out the page's folder, checks
 * who comes in, keeps the people of one session together, brings them back after
 * a lost connection, and sends everybody the shared state. What is left for the
 * developer is the game. Runs in Node.js only and needs nothing else.
 *
 * ```js
 * import { serveActivity } from "@zrzur/sdk/activities/server";
 *
 * serveActivity({
 *   page: new URL("page/", import.meta.url),
 *   state: () => ({ count: 0 }),
 *   message(room, person, { add }) {
 *     if (add === true) room.state.count += 1; // everybody sees it at once
 *   },
 * });
 * ```
 */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { LaunchTokenError, verifyLaunchToken } from "../bot/launch-token.js";
import type { Launch, VerifyLaunchTokenOptions } from "../bot/launch-token.js";

import { PageFiles, pathOf } from "./files.js";
import { acceptSocket, refuse } from "./socket.js";
import type { Socket } from "./socket.js";

/** Seconds a connection may stay open without a good launch token */
const HELLO_MS = 10_000;
/** Connections at once, and those of them that have shown no token yet */
const MAX_CONNECTIONS = 2000;
const MAX_WAITING = 500;
/** Bytes of one message from a page */
const MAX_MESSAGE = 16 * 1024;
/** Messages of one person: so many at once, so many a second. As at Zrzur's gateway */
const BURST = 300;
const PER_SECOND = 150;
/** Zrzur's gateway passes on 256 KB at most in one message */
const MAX_SENT = 250_000;
/** The state goes out at most this often */
const SHARE_MS = 50;
/** So that a page notices a dead connection */
const BEAT_MS = 25_000;

/** Somebody in a room */
export interface ActivityPerson {
  /** Their id in this activity: the same every time. Not their Zrzur id */
  readonly id: string;
  /** What others call them. Typed by a stranger: text, never HTML */
  readonly name: string;
  /** `false` while their connection is lost and they may still come back */
  readonly connected: boolean;
  /** To this person only */
  send(message: object): void;
}

/** One session of the activity: the people who have it open together */
export interface ActivityRoomOnServer<S = unknown> {
  /** The session's id, as in the bot's `RoomAppSession` */
  readonly id: string;
  /** What everybody may see. Change it: every page gets it, latecomers too */
  state: S;
  /** For you: never sent to anybody. Hidden cards, timers, the right answer */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly secret: Record<string, any>;
  /** Who is here, in the order they came */
  readonly people: readonly ActivityPerson[];
  /** To everybody; with `except`, to everybody else */
  send(message: object, except?: ActivityPerson): void;
  /**
   * Send the state now. Needed only after a change outside of the functions you
   * gave to `serveActivity`, such as in a timer.
   */
  share(): void;
  /** The session is over: everybody's page hears it, and the room is gone */
  end(): void;
}

export interface ServeActivityOptions<S> {
  /** The folder with `index.html`. Everybody can read everything in it */
  page: URL | string;
  /** What a new room starts with */
  state?: () => S;
  /** Somebody opened the activity */
  joined?(room: ActivityRoomOnServer<S>, person: ActivityPerson): unknown;
  /** Somebody is gone, and did not come back within `graceSeconds` */
  left?(room: ActivityRoomOnServer<S>, person: ActivityPerson): unknown;
  /**
   * A page sent something: always an object, of at most 16 KB. Who sent it is
   * certain. What is in it is not: check it.
   */
  message?(
    room: ActivityRoomOnServer<S>,
    person: ActivityPerson,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    message: any,
  ): unknown;
  /** The session is over, or nobody came back: save now, stop your timers */
  closed?(room: ActivityRoomOnServer<S>): unknown;

  /** Your bot's id (default `ZRZUR_BOT_ID` of the environment) */
  appId?: string;
  /** Default `ZRZUR_API_URL`, or https://api.zrzur.com */
  apiUrl?: string;
  /** Default `PORT`, or 4180. 0 takes a free one */
  port?: number;
  /** Default `HOST`, or 127.0.0.1: only for a web server on the same computer */
  hostname?: string;
  /** Seconds in which somebody can come back without having left (default 10) */
  graceSeconds?: number;
  /** Seconds an empty room is kept (default 300) */
  keepSeconds?: number;
  /** For several processes: see `verifyLaunchToken` */
  claim?: VerifyLaunchTokenOptions["claim"];
  /** Where lines for you go (default the console) */
  log?: (line: string) => void;
}

export interface RunningActivity<S> {
  /** Where it listens, such as `http://127.0.0.1:4180` */
  readonly address: string;
  /** The rooms by the session's id */
  readonly rooms: ReadonlyMap<string, ActivityRoomOnServer<S>>;
  /** End a room, such as when the bot hears `RoomAppSessionEnd` */
  end(sessionId: string): void;
  stop(): Promise<void>;
}

class Person implements ActivityPerson {
  socket: Socket | null = null;
  gone: NodeJS.Timeout | undefined;

  constructor(
    readonly id: string,
    public name: string,
    readonly fail: (error: unknown) => void,
  ) {}

  get connected() {
    return this.socket !== null;
  }
  send(message: object) {
    if (!this.socket) return;
    const text = pack("message", message, this.fail);
    if (text) this.socket.send(text);
  }
  toJSON() {
    return { id: this.id, name: this.name };
  }
}

/** `null` when it can't be sent: too large, or a circle in it */
function pack(kind: string, value: unknown, fail: (error: unknown) => void) {
  try {
    // what JSON has no word for, such as a missing state, is `null`
    const text = `["${kind}",${JSON.stringify(value) ?? "null"}]`;
    if (Buffer.byteLength(text) <= MAX_SENT) return text;
    throw new Error(
      `The ${kind} is over ${MAX_SENT / 1000} KB and was not sent`,
    );
  } catch (error) {
    fail(error);
    return null;
  }
}

class Room<S> implements ActivityRoomOnServer<S> {
  state: S;
  readonly secret = {};
  readonly all = new Map<string, Person>();
  over = false;
  empty: NodeJS.Timeout | undefined;
  #sent: string | null = null;
  #sentAt = 0;
  #timer: NodeJS.Timeout | undefined;

  constructor(
    readonly id: string,
    state: S,
    readonly fail: (error: unknown) => void,
    readonly onEnd: (room: Room<S>) => void,
  ) {
    this.state = state;
  }

  get people(): Person[] {
    return [...this.all.values()];
  }

  /** To every open connection, already as text */
  tell(text: string | null, except?: ActivityPerson) {
    if (!text) return;
    for (const person of this.all.values())
      if (person !== except) person.socket?.send(text);
  }
  send(message: object, except?: ActivityPerson) {
    this.tell(pack("message", message, this.fail), except);
  }

  share() {
    if (this.over || this.#timer) return;
    const wait = SHARE_MS - (Date.now() - this.#sentAt);
    if (wait <= 0) return this.#shareNow();
    // many changes at once are one message
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      this.#shareNow();
    }, wait);
  }
  #shareNow() {
    const text = pack("state", this.state, this.fail);
    if (!text || text === this.#sent) return;
    this.#sent = text;
    this.#sentAt = Date.now();
    this.tell(text);
  }

  end() {
    if (this.over) return;
    this.over = true;
    clearTimeout(this.#timer);
    clearTimeout(this.empty);
    for (const person of this.all.values()) {
      clearTimeout(person.gone);
      person.socket?.close(4410, "over");
      person.socket = null;
    }
    this.onEnd(this);
  }
}

/** One line a second at most: a stranger must not be able to fill the log */
function calm(log: (line: string) => void) {
  let last = -Infinity;
  let left = 0;
  return (line: string) => {
    const now = Date.now();
    if (now - last < 1000) return void (left += 1);
    log(left ? `${line} (and ${left} more like it)` : line);
    last = now;
    left = 0;
  };
}

/** No page of ours sends this, and it is dangerous when objects are merged */
const noProto = (key: string, value: unknown) =>
  key === "__proto__" ? undefined : value;

const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Starts the server. Resolves once it listens */
export async function serveActivity<S = unknown>(
  options: ServeActivityOptions<S>,
): Promise<RunningActivity<S>> {
  const { env } = process;
  const appId: string = options.appId ?? env.ZRZUR_BOT_ID ?? "";
  if (!appId)
    throw new Error(
      "The bot's id is missing. Set ZRZUR_BOT_ID, such as in the file .env, or try the activity in the test room: npm run dev",
    );
  const apiUrl = options.apiUrl ?? (env.ZRZUR_API_URL || undefined);
  const port = options.port ?? Number(env.PORT || 4180);
  const hostname = options.hostname ?? (env.HOST || "127.0.0.1");
  const graceMs = (options.graceSeconds ?? 10) * 1000;
  const keepMs = (options.keepSeconds ?? 300) * 1000;
  const developing = env.ZRZUR_DEV === "1";
  const log = options.log ?? ((line: string) => console.log(line));
  const warn = calm(log);

  const folder =
    options.page instanceof URL || /^file:/.test(options.page)
      ? fileURLToPath(options.page)
      : resolve(options.page);
  const files = new PageFiles(folder, appId, developing);
  const rooms = new Map<string, Room<S>>();
  const sockets = new Set<Socket>();
  let waiting = 0;

  const failed = (what: string) => (error: unknown) =>
    warn(
      `${what}: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    );

  /** One of the developer's functions. An error in it ends nothing */
  const run = (
    room: Room<S>,
    name: "joined" | "left" | "message" | "closed",
    call: () => unknown,
  ) => {
    const fail = failed(`Error in ${name}()`);
    try {
      const result = call();
      if (result instanceof Promise)
        result.catch(fail).finally(() => room.share());
    } catch (error) {
      fail(error);
    }
    room.share();
  };

  const peopleChanged = (room: Room<S>, except?: Person) =>
    room.tell(pack("people", room.people, room.fail), except);

  function roomOf(id: string) {
    let room = rooms.get(id);
    if (room) return room;
    room = new Room<S>(
      id,
      options.state?.() as S,
      failed("Not sent"),
      (ended) => {
        rooms.delete(id);
        run(ended, "closed", () => options.closed?.(ended));
      },
    );
    rooms.set(id, room);
    return room;
  }

  /** Somebody whose launch token was checked comes in, or comes back */
  function enter({ sessionId, userId, name }: Launch, socket: Socket) {
    const room = roomOf(sessionId);
    clearTimeout(room.empty);
    const known = room.all.get(userId);
    const person =
      known ?? new Person(userId, name, failed(`Not sent to ${userId}`));
    clearTimeout(person.gone);
    // one person, one connection: the old one is dead, or a second window
    person.socket?.close(4409, "elsewhere");
    person.socket = socket;
    person.name = name;
    room.all.set(userId, person);
    const welcome = pack(
      "welcome",
      { you: userId, people: room.people, state: room.state ?? null },
      room.fail,
    );
    if (welcome) socket.send(welcome);
    peopleChanged(room, person);
    if (!known) run(room, "joined", () => options.joined?.(room, person));

    return {
      hear(message: object) {
        if (person.socket !== socket || room.over) return;
        run(room, "message", () => options.message?.(room, person, message));
      },
      gone() {
        if (person.socket !== socket) return; // came back, or the room is over
        person.socket = null;
        person.gone = setTimeout(() => {
          room.all.delete(userId);
          peopleChanged(room);
          run(room, "left", () => options.left?.(room, person));
          if (!room.all.size && !room.over)
            room.empty = setTimeout(() => room.end(), keepMs);
        }, graceMs);
      },
    };
  }

  /** A stranger, until the launch token in their first message is checked */
  function listen(socket: Socket) {
    let seat: ReturnType<typeof enter> | null = null;
    let state: "new" | "checking" | "in" | "gone" = "new";
    let left = BURST;
    let since = Date.now();
    waiting += 1;
    sockets.add(socket);
    const known = () => {
      if (state === "new" || state === "checking") waiting -= 1;
      clearTimeout(late);
    };
    /** From here on nothing of theirs counts, also not a token being checked */
    const bye = (code: number, reason: string) => {
      known();
      state = "gone";
      socket.close(code, reason);
      seat?.gone();
      seat = null;
    };
    const late = setTimeout(() => bye(4401, "expired"), HELLO_MS);

    socket.onmessage = (text) => {
      const now = Date.now();
      left = Math.min(BURST, left + ((now - since) / 1000) * PER_SECOND) - 1;
      since = now;
      if (left < 0) return bye(1008, "too fast");
      let kind: unknown;
      let value: unknown;
      try {
        [kind, value] = JSON.parse(text, noProto) as unknown[];
      } catch {
        return bye(1008, "not our page");
      }
      if (state === "in" && kind === "message" && isObject(value))
        return seat?.hear(value);
      // the launch token comes first, and nothing else before it is checked
      if (state !== "new" || kind !== "hello") return bye(1008, "not our page");
      state = "checking";
      verifyLaunchToken(value as string, {
        appId,
        apiUrl,
        claim: options.claim,
      })
        .then((launch) => {
          if (state !== "checking") return;
          known();
          state = "in";
          seat = enter(launch, socket);
        })
        .catch((error: unknown) => {
          if (state === "gone") return;
          const reason =
            error instanceof LaunchTokenError ? error.reason : "error";
          if (error instanceof LaunchTokenError)
            warn(`Somebody was not let in: ${error.message}`);
          else failed("Error in state()")(error);
          // a new token doesn't help against a wrong bot id or address
          const forGood = reason === "app" || reason === "issuer";
          bye(forGood ? 4403 : 4401, reason);
        });
    };
    socket.onclose = () => {
      known();
      state = "gone";
      sockets.delete(socket);
      seat?.gone();
    };
  }

  // whoever sends a request slowly, or only half of it, does not keep the line
  const server = createServer(
    {
      headersTimeout: 10_000,
      requestTimeout: 15_000,
      connectionsCheckingInterval: 2000,
    },
    (request, response) => {
      // whatever goes wrong with one request is the end of that request only
      files.answer(request, response).catch(() => {
        if (response.headersSent) response.destroy();
        else response.writeHead(500).end();
      });
    },
  );
  server.maxConnections = MAX_CONNECTIONS;
  // whoever asks for a file and never takes it. Node gives a connection that
  // took a little at first a second turn (always on Linux): 30 seconds at most
  server.setTimeout(15_000);
  server.on("upgrade", (request, io, head) => {
    // first of all: an error that nobody hears ends the whole program
    io.on("error", () => io.destroy());
    const path = pathOf(request.url);
    if (path !== "/live")
      return refuse(io, path === null ? "400 Bad Request" : "404 Not Found");
    if (waiting >= MAX_WAITING) return refuse(io, "503 Service Unavailable");
    const socket = acceptSocket(request, io, head, MAX_MESSAGE);
    if (socket) listen(socket);
  });

  await new Promise<void>((done, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) =>
      reject(
        error.code === "EADDRINUSE"
          ? new Error(
              `Port ${port} is already used by another program. Set PORT to another number.`,
            )
          : error,
      ),
    );
    server.listen(port, hostname, done);
  });
  const beat = setInterval(() => {
    for (const room of rooms.values()) room.tell('["beat"]');
  }, BEAT_MS);
  const { port: at } = server.address() as AddressInfo;
  const address = `http://${hostname.includes(":") ? `[${hostname}]` : hostname}:${at}`;
  // the test room starts this program, and says itself where to look
  if (!developing) log(`Your activity listens on ${address}`);
  else if (process.connected) process.on("disconnect", () => process.exit());

  return {
    address,
    rooms,
    end: (sessionId) => rooms.get(sessionId)?.end(),
    async stop() {
      clearInterval(beat);
      for (const socket of sockets) socket.close(1001, "the server stops");
      for (const room of rooms.values()) {
        clearTimeout(room.empty);
        for (const person of room.people) {
          person.socket = null;
          clearTimeout(person.gone);
        }
        run(room, "closed", () => options.closed?.(room));
      }
      rooms.clear();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    },
  };
}
