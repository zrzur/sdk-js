// What the Zrzur app does with the messages of a page: judge every one, answer
// the few it knows, and ask the person where it matters. Plain logic without a
// window, so it is tested in Node and used by `room.js` in the browser.
// The page may be hostile: nothing it says is taken for true.

export const MAX_MESSAGE = 64 * 1024;
const BURST = 150;
const PER_SECOND = 50;
/** So many too many in one session, and the page is closed */
const FLOOD = 2000;
const TOKEN_EVERY_MS = 5000;
/** After a box is gone, the next one can come this much later */
const ASK_AGAIN_MS = 3000;
/** So many times "no" to one kind of box, and it does not come again */
const REFUSALS = 2;

/** What a page may learn when somebody signs in: Discord's names, and ours */
const SCOPES = { identify: "identify", guilds: "servers.read", "servers.read": "servers.read" };
/** Asked for too by Discord's pages. The first two are permissions: the start card and `ZRZUR_ASK_PERMISSIONS` are for them */
const NO_SCOPES = new Set(["rpc.voice.read", "rpc.activities.write", "applications.commands"]);
const LAYOUTS = { focused: 0, small: 1, grid: 2 };
const FREE_EVENTS = new Set(["ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", "ACTIVITY_LAYOUT_MODE_UPDATE", "ZRZUR_LANGUAGE_UPDATE", "ZRZUR_PERMISSIONS_UPDATE", "ORIENTATION_UPDATE", "THERMAL_STATE_UPDATE"]);
const VOICE_EVENTS = new Set(["VOICE_STATE_UPDATE", "SPEAKING_START", "SPEAKING_STOP"]);

class Refused extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** http(s) with a plain host, nothing hidden in it */
export function safeLink(url) {
  if (typeof url !== "string" || url.length > 2048 || !/^https?:\/\/[\x21-\x7e]+$/.test(url)) return null;
  const host = url.split("//")[1].split(/[/?#]/)[0];
  return host && !/[@\\%]/.test(host) && URL.canParse(url) ? url : null;
}

const userOf = ({ id, name }) => ({ id, username: name, global_name: name, discriminator: "0", avatar: null, flags: 0, public_flags: 0, bot: false });

export class Bridge {
  #o;
  #hello = false;
  #events = new Set();
  /** What the page showed a token for */
  #scopes = new Set();
  /** What the person allowed when they signed in */
  #signedIn = new Set();
  #asking = false;
  #askedAt = -Infinity;
  /** kind of box -> how often the person said no */
  #refused = new Map();
  #left = BURST;
  #since;
  #over = 0;
  #tokenAt = -Infinity;
  #opens = 0;

  /**
   * `app`, `me: {id, name}`, `people`, `language`, `layout`, `channelId`, `registered` (permissions the
   * activity may ask for), `allowed` (what the person allowed so far), and what the app does:
   * `send(message)`, `launchToken()`, `askLink(url)`, `askPermissions(list)`, `invite()`,
   * `askSignIn(scopes)`, `code(scopes, challenge)`, `checkToken(token)`, `close(reason)`, and
   * `closeBox()`: the page that asked is gone, so its open box goes too, as a no.
   */
  constructor(options) {
    this.#o = { now: Date.now, ...options, allowed: new Set(options.allowed) };
    this.#since = this.#o.now();
  }

  #frame(cmd, evt, data, nonce) {
    this.#o.send([1, { cmd, evt, data, nonce }]);
  }
  #event(evt, data) {
    if (this.#hello && this.#events.has(evt)) this.#frame("DISPATCH", evt, data, null);
  }
  #participants() {
    return { participants: this.#o.people.map(userOf) };
  }

  setPeople(people) {
    this.#o.people = people;
    this.#event("ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", this.#participants());
  }
  setLanguage(language) {
    this.#o.language = language;
    this.#event("ZRZUR_LANGUAGE_UPDATE", { language });
  }
  setLayout(layout) {
    this.#o.layout = layout;
    this.#event("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: LAYOUTS[layout] });
  }
  /** The person takes something back in the settings, or allows it there */
  setAllowed(allowed) {
    this.#o.allowed = new Set(allowed);
    this.#event("ZRZUR_PERMISSIONS_UPDATE", { permissions: [...allowed] });
  }
  /** The person took everything back: they are asked again */
  signOut() {
    this.#signedIn.clear();
    this.#scopes.clear();
  }
  /** `person` allowed it themselves: whoever calls this has checked that */
  setSpeaking(person, speaking) {
    if (this.#o.allowed.has("voice.read")) this.#event(speaking ? "SPEAKING_START" : "SPEAKING_STOP", { channel_id: this.#o.channelId, user_id: person });
  }
  /** Tell the page that it is over, before it is taken away */
  end(code, message) {
    this.#o.send([2, { code, message }]);
    this.#hello = false;
  }

  /** One message, as text */
  async hear(raw) {
    const now = this.#o.now();
    this.#left = Math.min(BURST, this.#left + ((now - this.#since) / 1000) * PER_SECOND);
    this.#since = now;
    if (this.#left < 1 || typeof raw !== "string" || raw.length > MAX_MESSAGE) {
      if (++this.#over > FLOOD) this.#o.close("too many messages");
      return;
    }
    this.#left -= 1;
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(message) || !message[1] || typeof message[1] !== "object") return;
    const [op, data] = message;
    if (op === 0) return this.#handshake(data);
    if (op === 1 && this.#hello) return this.#command(data);
    if (op === 2) this.#o.close([...String(data.message ?? "")].filter((c) => c >= " ").slice(0, 120).join(""));
  }

  async #handshake({ v, encoding, client_id }) {
    // a page that loaded itself anew starts from nothing
    this.#hello = false;
    this.#events.clear();
    this.#scopes.clear();
    const opened = ++this.#opens;
    // `#asking` stays until the box is really gone: no second one over it
    if (this.#asking) this.#o.closeBox?.();
    if (v !== 1) return this.#o.send([2, { code: 4004, message: "Invalid version" }]);
    if (encoding !== "json") return this.#o.send([2, { code: 4005, message: "Invalid encoding" }]);
    if (client_id !== this.#o.app) return this.#o.send([2, { code: 4001, message: "Invalid client id" }]);
    const launch_token = await this.#o.launchToken();
    if (opened !== this.#opens) return;
    this.#hello = true;
    const { id, name } = this.#o.me;
    this.#frame("DISPATCH", "READY", {
      v: 1,
      config: { cdn_host: "", api_endpoint: "", environment: "production" },
      user: { id, username: name, discriminator: "0" },
      zrzur: { launch_token, language: this.#o.language, permissions: [...this.#o.allowed], ...this.#participants() },
    }, null);
  }

  async #command({ cmd, args, evt, nonce }) {
    const short = (text) => typeof text === "string" && text !== "" && text.length <= 64;
    if (!short(cmd) || !short(nonce)) return;
    const opened = this.#opens;
    let answer;
    try {
      answer = [null, await this.#do(cmd, args && typeof args === "object" ? args : {}, evt)];
    } catch (error) {
      if (!(error instanceof Refused)) console.error(error);
      answer = ["ERROR", { code: error.code ?? 4000, message: error instanceof Refused ? error.message : "Something went wrong" }];
    }
    // the page that asked is gone
    if (opened !== this.#opens || !this.#hello) return;
    this.#frame(cmd, ...answer, nonce);
    if (cmd === "SUBSCRIBE" && !answer[0]) this.#tellNow(evt);
  }

  /** One question at a time: a page can't bury the person in boxes */
  async #ask(kind, question, isNo = (answer) => !answer) {
    if (this.#asking || this.#o.now() - this.#askedAt < ASK_AGAIN_MS) throw new Refused(4000, "Another question is open");
    if ((this.#refused.get(kind) ?? 0) >= REFUSALS) throw new Refused(4000, "The person said no");
    this.#asking = true;
    const opened = this.#opens;
    let answer;
    try {
      answer = await question();
    } finally {
      this.#asking = false;
      this.#askedAt = this.#o.now();
    }
    // the page that asked is gone: its answer is not for the next one
    if (opened !== this.#opens) throw new Refused(4000, "The page was loaded again");
    if (isNo(answer)) this.#refused.set(kind, (this.#refused.get(kind) ?? 0) + 1);
    return answer;
  }

  async #do(cmd, args, evt) {
    const o = this.#o;
    switch (cmd) {
      case "SUBSCRIBE":
      case "UNSUBSCRIBE": {
        const voice = VOICE_EVENTS.has(evt);
        const user = evt === "CURRENT_USER_UPDATE";
        if (!voice && !user && !FREE_EVENTS.has(evt)) throw new Refused(4004, "Invalid event");
        if (cmd === "UNSUBSCRIBE") this.#events.delete(evt);
        else if ((voice && !o.allowed.has("voice.read")) || (user && !this.#scopes.has("identify"))) throw new Refused(4006, "Not authenticated or invalid scope");
        else this.#events.add(evt);
        return { evt };
      }
      case "GET_ACTIVITY_INSTANCE_CONNECTED_PARTICIPANTS":
      case "GET_INSTANCE_CONNECTED_PARTICIPANTS":
        return this.#participants();
      case "GET_PLATFORM_BEHAVIORS":
        return { iosKeyboardResizesView: false };
      case "USER_SETTINGS_GET_LOCALE":
        return { locale: o.language };
      case "ENCOURAGE_HW_ACCELERATION":
        return { enabled: true };
      case "SET_ORIENTATION_LOCK_STATE":
      case "CAPTURE_LOG":
        return null;
      case "SET_CONFIG":
        return { use_interactive_pip: false };
      case "OPEN_EXTERNAL_LINK": {
        const url = safeLink(args.url);
        if (!url) throw new Refused(4000, "Invalid address");
        return { opened: await this.#ask("link", () => o.askLink(url)) };
      }
      case "OPEN_INVITE_DIALOG":
        await this.#ask("invite", () => o.invite(), () => false);
        return null;
      case "ZRZUR_LAUNCH_TOKEN": {
        if (o.now() - this.#tokenAt < TOKEN_EVERY_MS) throw new Refused(4000, "One launch token every five seconds");
        this.#tokenAt = o.now();
        return { launch_token: await o.launchToken() };
      }
      case "ZRZUR_ASK_PERMISSIONS": {
        const wanted = Array.isArray(args.permissions) ? args.permissions : [];
        // only what the developer registered, and what was not allowed yet
        const open = o.registered.filter((p) => wanted.includes(p) && !o.allowed.has(p));
        if (open.length) this.#allow(await this.#ask("permissions", () => o.askPermissions(open), (given) => !given.length), open);
        return { permissions: [...o.allowed] };
      }
      case "AUTHORIZE": {
        if (args.client_id !== undefined && args.client_id !== o.app) throw new Refused(4007, "Invalid client id");
        const wanted = args.scope ?? [];
        if (!Array.isArray(wanted) || wanted.some((s) => !NO_SCOPES.has(s) && !Object.hasOwn(SCOPES, s))) throw new Refused(4002, "Invalid scope");
        const scopes = [...new Set(wanted.filter((s) => !NO_SCOPES.has(s)).map((s) => SCOPES[s]))].sort();
        if (!scopes.length) scopes.push("identify");
        const challenge = args.code_challenge ?? null;
        if (challenge !== null && (!/^[\w-]{43}$/.test(challenge) || (args.code_challenge_method ?? "S256") !== "S256")) throw new Refused(4000, "code_challenge must be one of S256");
        // our own box, once: the page never sees a password
        if (scopes.some((s) => !this.#signedIn.has(s))) {
          if (!(await this.#ask("sign-in", () => o.askSignIn(scopes)))) throw new Refused(4000, "The person did not sign in");
          for (const s of scopes) this.#signedIn.add(s);
        }
        return { code: await o.code(scopes, challenge) };
      }
      case "AUTHENTICATE": {
        const known = typeof args.access_token === "string" ? await o.checkToken(args.access_token) : null;
        if (!known) throw new Refused(4009, "Invalid token");
        const { user, scopes } = known;
        this.#scopes = new Set(scopes);
        return {
          access_token: args.access_token,
          // without `identify` it is the person's number here, as in the list
          user: user ? { id: user._id, username: user.username, global_name: user.display_name ?? null, discriminator: user.discriminator, avatar: user.avatar?._id ?? null, flags: 0, public_flags: 0, bot: false } : userOf(o.me),
          scopes: scopes.flatMap((s) => (s === "servers.read" ? [s, "guilds"] : [s])),
          expires: new Date(o.now() + 3600_000).toISOString(),
          application: { id: o.app, name: "", description: "", icon: null, rpc_origins: [] },
        };
      }
      case "GET_CHANNEL":
      case "GET_CHANNEL_PERMISSIONS":
      case "SET_ACTIVITY":
        throw new Refused(4006, "Not authenticated or invalid scope");
    }
    throw new Refused(4002, "Invalid command");
  }

  #allow(given, asked) {
    const now = [...this.#o.allowed, ...given.filter((p) => asked.includes(p))];
    if (now.length !== this.#o.allowed.size) this.setAllowed(now);
  }

  /** A new listener hears at once how things are */
  #tellNow(evt) {
    if (evt === "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE") this.#event(evt, this.#participants());
    if (evt === "ACTIVITY_LAYOUT_MODE_UPDATE") this.#event(evt, { layout_mode: LAYOUTS[this.#o.layout] });
    if (evt === "CURRENT_USER_UPDATE") this.#event(evt, userOf(this.#o.me));
  }
}
