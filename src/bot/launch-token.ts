/**
 * Launch tokens: how a developer's own server knows who opened its activity.
 * The page gets the token from Zrzur and hands it to its server, which checks
 * it here with Zrzur's public key. Works in every runtime with WebCrypto.
 */
import { withoutTrailingSlashes } from "../core/trailingSlash.js";

import { DEFAULT_API_URL } from "./defaults.js";

/** Longest life of a token, in seconds */
export const LAUNCH_TOKEN_SECONDS = 120;

const KIND = "zrzur-launch+jwt";
const MAX_LENGTH = 4096;
/** Keys are read again after this long, and at most every half minute for an unknown one */
const KEYS_FRESH_MS = 3600_000;
const KEYS_AGAIN_MS = 30_000;

export type LaunchTokenProblem =
  /** Not a launch token at all, or a field is missing */
  | "malformed"
  /** Not signed with a key of this Zrzur */
  | "signature"
  /** From another Zrzur host */
  | "issuer"
  /** For another bot */
  | "app"
  /** Too old: ask the page for a new one */
  | "expired"
  /** From the future: check this computer's clock */
  | "clock"
  /** It was used before: ask the page for a new one */
  | "used"
  /** Zrzur's public keys could not be read; try again */
  | "keys";

/** Why a launch token was refused */
export class LaunchTokenError extends Error {
  override name = "LaunchTokenError";
  constructor(
    readonly reason: LaunchTokenProblem,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** Who opened the activity, and where */
export interface Launch {
  /** The person's id in this activity (another one in every activity) */
  userId: string;
  /** The name others see them by */
  name: string;
  /** The bot's id */
  appId: string;
  /** The session: people with the same one play together */
  sessionId: string;
  /**
   * The voice room or text channel. In a private chat or group: a number made
   * for your activity and this chat. The same for a test and the public
   * version, so keep the state of a game by `sessionId`.
   */
  roomId: string;
  /** A session of your test version: only you and your testers are in it */
  test: boolean;
  issuedAt: Date;
  expiresAt: Date;
  /** Different for every token */
  tokenId: string;
}

export interface VerifyLaunchTokenOptions {
  /** Your bot's id */
  appId: string;
  /** Address of the API (default https://api.zrzur.com) */
  apiUrl?: string;
  /**
   * Remember a token and say whether it is new. The default keeps them in this
   * process; with several processes, use one shared store, in one step
   * (`SET key 1 NX PX …` in Redis).
   */
  claim?: (tokenId: string, expiresAt: Date) => boolean | Promise<boolean>;
  /** Seconds this computer's clock may be off (default 5) */
  clockTolerance?: number;
  /** Zrzur's public keys, when you don't want them to be fetched */
  keys?: LaunchKeySet;
  /** Milliseconds since 1970; for tests */
  now?: number;
  fetch?: typeof fetch;
}

/** What `<api>/activities/keys` answers */
export interface LaunchKeySet {
  keys: { kty: string; crv: string; kid: string; x: string }[];
}

type Keys = Map<string, CryptoKey>;
const fetched = new Map<
  string,
  { keys: Keys; at: number; asked: number; loading?: Promise<Keys> }
>();

const used = new Map<string, number>();
function claimHere(tokenId: string, expiresAt: Date, now: number) {
  for (const [id, until] of used) if (until <= now) used.delete(id);
  if (used.has(tokenId)) return false;
  used.set(tokenId, expiresAt.getTime());
  return true;
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("not Base64");
  const plain = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(plain, (char) => char.charCodeAt(0));
}

function json(text: string): Record<string, unknown> {
  const value: unknown = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes(text)),
  );
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("not an object");
  return value as Record<string, unknown>;
}

async function readKeys(set: LaunchKeySet): Promise<Keys> {
  const keys: Keys = new Map();
  for (const key of set.keys) {
    if (key.kty !== "OKP" || key.crv !== "Ed25519") continue;
    keys.set(
      key.kid,
      await crypto.subtle.importKey(
        "raw",
        bytes(key.x),
        { name: "Ed25519" },
        false,
        ["verify"],
      ),
    );
  }
  return keys;
}

async function loadKeys(api: string, load: typeof fetch) {
  const response = await load(`${api}/activities/keys`, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`GET /activities/keys: ${response.status}`);
  return readKeys((await response.json()) as LaunchKeySet);
}

/** The key with this name; Zrzur is asked again when it is not known */
async function keyOf(api: string, kid: string, load: typeof fetch) {
  const now = Date.now();
  let entry = fetched.get(api);
  if (!entry)
    fetched.set(api, (entry = { keys: new Map(), at: 0, asked: -Infinity }));
  const known = entry.keys.get(kid);
  if (known && now - entry.at < KEYS_FRESH_MS) return known;
  // a stranger can send any key name: that must not turn into many requests
  if (!entry.loading && now - entry.asked >= KEYS_AGAIN_MS) {
    const mine = entry;
    mine.asked = now;
    mine.loading = loadKeys(api, load)
      .then((keys) => {
        mine.keys = keys;
        mine.at = Date.now();
        return keys;
      })
      .catch((error: unknown) => {
        // nothing learned: the next token may ask at once
        mine.asked = -Infinity;
        throw error;
      })
      .finally(() => (mine.loading = undefined));
  }
  try {
    return entry.loading ? (await entry.loading).get(kid) : known;
  } catch (cause) {
    throw new LaunchTokenError("keys", "Zrzur's public keys can't be read", {
      cause,
    });
  }
}

/**
 * Check a launch token on your own server: Zrzur's signature, that it is for
 * your bot and still valid, and that nobody used it before. Resolves with who
 * opened the activity; anything wrong throws a `LaunchTokenError`.
 *
 * ```js
 * const { userId, name, sessionId } = await verifyLaunchToken(token, { appId: BOT_ID });
 * ```
 */
export async function verifyLaunchToken(
  token: string,
  options: VerifyLaunchTokenOptions,
): Promise<Launch> {
  if (!options?.appId) throw new TypeError("verifyLaunchToken needs the appId");
  const refuse = (reason: LaunchTokenProblem, message: string): never => {
    throw new LaunchTokenError(reason, message);
  };
  const api = withoutTrailingSlashes(options.apiUrl ?? DEFAULT_API_URL);
  const parts =
    typeof token === "string" && token.length <= MAX_LENGTH
      ? token.split(".")
      : [];
  if (parts.length !== 3) return refuse("malformed", "Not a launch token");

  let head: Record<string, unknown>;
  let body: Record<string, unknown>;
  let signature: Uint8Array<ArrayBuffer>;
  try {
    head = json(parts[0]);
    body = json(parts[1]);
    signature = bytes(parts[2]);
  } catch {
    return refuse("malformed", "Not a launch token");
  }
  // the kind is signed too: another statement of Zrzur is never taken for this one
  if (
    head.alg !== "EdDSA" ||
    head.typ !== KIND ||
    typeof head.kid !== "string" ||
    "crit" in head
  )
    return refuse("malformed", "Not a launch token");

  const key = options.keys
    ? (await readKeys(options.keys)).get(head.kid)
    : await keyOf(api, head.kid, options.fetch ?? fetch);
  if (
    !key ||
    !(await crypto.subtle.verify(
      { name: "Ed25519" },
      key,
      signature,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    ))
  )
    return refuse("signature", "Not signed by this Zrzur");

  const { iss, aud, sub, name, session, room, test, iat, exp, jti } = body;
  const text = (value: unknown): value is string =>
    typeof value === "string" && value !== "";
  if (
    !text(iss) ||
    !text(aud) ||
    !text(sub) ||
    typeof name !== "string" ||
    !text(session) ||
    !text(room) ||
    !text(jti) ||
    !Number.isSafeInteger(iat) ||
    !Number.isSafeInteger(exp)
  )
    return refuse("malformed", "A field of the launch token is missing");
  if (withoutTrailingSlashes(iss) !== api)
    return refuse("issuer", `The token is from ${iss}, not from ${api}`);
  if (aud !== options.appId)
    return refuse("app", "The token is for another activity");

  const from = iat as number;
  const until = exp as number;
  const slack = options.clockTolerance ?? 5;
  const now = (options.now ?? Date.now()) / 1000;
  if (until <= from || until - from > LAUNCH_TOKEN_SECONDS)
    return refuse("malformed", "The token's times are wrong");
  if (from > now + slack)
    return refuse("clock", "The token is from the future: check the clock");
  if (until + slack <= now) return refuse("expired", "The token is too old");

  // last, so that only a good token is remembered
  const forget = new Date((until + slack) * 1000);
  const first = options.claim
    ? await options.claim(jti, forget)
    : claimHere(`${api} ${aud} ${jti}`, forget, now * 1000);
  if (first !== true) return refuse("used", "The token was used before");

  return {
    userId: sub,
    name,
    appId: aud,
    sessionId: session,
    roomId: room,
    test: test === true,
    issuedAt: new Date(from * 1000),
    expiresAt: new Date(until * 1000),
    tokenId: jti,
  };
}
