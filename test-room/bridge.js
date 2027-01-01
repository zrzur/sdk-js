// What the Zrzur app does with the messages of a page: judge every one, answer
// the few it knows, and ask the person where it matters. Plain logic without a
// window, so it is tested in Node and used by `room.js` in the browser.
// The page may be hostile: nothing it says is taken for true.
import protocol from "./protocol.js";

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
const SCOPES = protocol.scopes;
/** Asked for too by Discord's pages; most stand for a permission here */
const NO_SCOPES = new Set(protocol.scopesWithoutEffect);
const LAYOUTS = { focused: 0, small: 1, grid: 2 };
/** What the profile shows changes at most this often */
const SHOW_EVERY_MS = 500;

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

/** Somebody, by their number here. `avatar_url` only with a picture */
const userOf = ({ id, name, avatar }) => ({ id, username: name, global_name: name, discriminator: "0", avatar: null, avatar_decoration_data: null, flags: 0, public_flags: 0, bot: false, ...(avatar && { avatar_url: avatar }) });
const memberOf = (user_id, guild_id, nick = null) => ({
  user_id, guild_id, nick, avatar: null, avatar_decoration_data: null, banner: null, roles: [], joined_at: null, premium_since: null, communication_disabled_until: null, pending: false, flags: 0,
});
const voiceOf = (person, { muted = false, deafened = false }) => ({
  mute: false, nick: person.name, user: userOf(person), volume: 100, pan: { left: 1, right: 1 },
  voice_state: { mute: false, deaf: false, self_mute: muted, self_deaf: deafened, suppress: false },
});

/** Text of a page that others will see: one plain line without addresses and mentions */
export function plain(text, max = 128) {
  const bad = (word) => {
    const bare = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").split(/[/?#:]/)[0];
    return /:\/\/|www\.|\]\(|[@<>]/i.test(word) || /[^.]\.\p{L}{2,}$/u.test(bare);
  };
  const clean = (word) => word.replace(/[\p{Cc}\p{Cf}]/gu, "");
  const line = text.split(/\s+/u).map(clean).filter((word) => word && !bad(word)).join(" ");
  return [...line].slice(0, max).join("").trim() || null;
}

/** `SET_ACTIVITY` as it is taken; everything else in it is left out */
function playingOf(activity, now) {
  if (activity === null || activity === undefined) return null;
  if (typeof activity !== "object" || Array.isArray(activity)) throw new Refused(4000, "Invalid activity: details and state are texts");
  const out = {};
  for (const key of ["details", "state"]) {
    const text = activity[key] ?? null;
    if (text !== null && typeof text !== "string") throw new Refused(4000, "Invalid activity: details and state are texts");
    const line = text && plain(text);
    if (line) out[key] = line;
  }
  const time = (key) => {
    const t = activity.timestamps?.[key];
    return typeof t === "number" && t > 0 ? Math.trunc(t < 1e11 ? t * 1000 : t) : null;
  };
  const [start, end] = [time("start"), time("end")];
  if (start && start <= now) out.timestamps = { start };
  if (end && end > (out.timestamps?.start ?? now) && end <= now + 7 * 86400_000) out.timestamps = { ...out.timestamps, end };
  const size = activity.party?.size;
  if (Array.isArray(size) && size.length === 2 && size.every((n) => Number.isInteger(n) && n >= 1 && n <= 9999) && size[0] <= size[1]) out.party = { size };
  return out;
}

/** A picture of the page's own: a path of its address, never Zrzur's; or a small one in the message */
export function ownPicture(url, address) {
  if (typeof url !== "string" || !url) return null;
  if (/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(url)) return url;
  if (!URL.canParse(url, address)) return null;
  const to = new URL(url, address);
  const path = to.pathname.toLowerCase().replace(/%2e/g, ".").replace(/%2f/g, "/").replace(/%[57]a/g, "z");
  return to.origin === new URL(address).origin && !to.username && !to.password && !path.includes("/.zrzur") ? to.href : null;
}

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
  #shownAt = -Infinity;
  /** The account, once the page knows it */
  #who = null;
  /** person -> { muted, deafened }, of those who let others know */
  #voice = new Map();
  #opens = 0;
  /** Friends as the page last heard them */
  #told = [];

  /**
   * `app`, `me: {id, name}`, `people`, `language`, `layout`, `channelId`, `registered` (permissions the
   * activity may ask for), `allowed` (what the person allowed so far), and what the app does:
   * `send(message)`, `launchToken()`, `askLink(url)`, `askPermissions(list)`, `invite()`,
   * `askSignIn(scopes)`, `code(scopes, challenge)`, `checkToken(token)`, `close(reason)`, and
   * `closeBox()`: the page that asked is gone, so its open box goes too, as a no.
   * Also, if they are there: `place` ({ server: {id, name}, room: {id, name, topic, type}, nick, color, rights };
   * a private chat has `server: null`, and `type` is Discord's: 0 text, 1 private chat, 2 voice),
   * `friends()` (ids of those who are friends and allowed it too), `awayFriends` ({ id, name } of those who play it but are not here), `address` (the page's), `choosePicture()`, `sharePicture(url)`, `share(words, { custom_id, link_id, referrer_id })`,
   * `openProfile(id)` and `show(playing)`, and `launch` ({ custom_id, referrer_id }: by which link they came).
   */
  constructor(options) {
    const place = { server: { id: "SERVER", name: "Server" }, room: { id: options.channelId, name: "Room", topic: null }, nick: null, color: null, rights: "0", ...options.place };
    place.room = { type: 2, ...place.room };
    this.#o = { now: Date.now, friends: () => [], awayFriends: [], address: "https://page.invalid", ...options, place, allowed: new Set(options.allowed) };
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

  /** Friends who play it too and allowed it: here, and those who play at another time */
  #friends() {
    const o = this.#o;
    return o.people.filter((p) => o.friends().includes(p.id)).map((p) => ({ type: 1, user: userOf(p), here: true })).concat(o.awayFriends.map((p) => ({ type: 1, user: userOf(p), here: false })));
  }

  setPeople(people) {
    this.#o.people = people;
    this.#event("ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE", this.#participants());
    if (!this.#o.allowed.has("friends.read")) return;
    // one by one, whoever came, went or is a friend no more (type 0)
    const [was, now] = [this.#told, this.#friends()];
    this.#told = now;
    const like = (list, f) => list.find((x) => x.user.id === f.user.id);
    for (const f of was) if (!like(now, f)) this.#event("RELATIONSHIP_UPDATE", { ...f, type: 0, here: people.some((p) => p.id === f.user.id) });
    for (const f of now) if (like(was, f)?.here !== f.here) this.#event("RELATIONSHIP_UPDATE", f);
  }
  setLanguage(language) {
    this.#o.language = language;
    this.#event("ZRZUR_LANGUAGE_UPDATE", { language });
  }
  setLayout(layout) {
    this.#o.layout = layout;
    this.#event("ACTIVITY_LAYOUT_MODE_UPDATE", { layout_mode: LAYOUTS[layout] });
  }
  /** `person` allowed it themselves */
  setVoice(person, voice) {
    this.#voice.set(person, voice);
    const who = this.#o.people.find((p) => p.id === person);
    if (who && this.#inCall && this.#o.allowed.has("voice.read")) this.#event("VOICE_STATE_UPDATE", voiceOf(who, voice));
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
    this.#who = null;
  }
  /** `person` allowed it themselves: whoever calls this has checked that */
  setSpeaking(person, speaking) {
    if (this.#inCall && this.#o.allowed.has("voice.read")) this.#event(speaking ? "SPEAKING_START" : "SPEAKING_STOP", { channel_id: this.#o.channelId, user_id: person });
  }
  /** Nobody is heard in a chat */
  get #inCall() {
    return this.#o.place.room.type === 2;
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
    this.#who = null;
    const opened = ++this.#opens;
    // `#asking` stays until the box is really gone: no second one over it
    if (this.#asking) this.#o.closeBox?.();
    if (v !== 1) return this.#o.send([2, { code: 4004, message: "Invalid version: Zrzur speaks version 1" }]);
    if (encoding !== "json") return this.#o.send([2, { code: 4005, message: "Invalid encoding: only json" }]);
    if (client_id !== this.#o.app) return this.#o.send([2, { code: 4000, message: "Invalid client id: use the id of your Zrzur bot" }]);
    const launch_token = await this.#o.launchToken();
    if (opened !== this.#opens) return;
    this.#hello = true;
    // Discord's library takes no empty picture here
    const { avatar: _, ...user } = userOf(this.#o.me);
    this.#frame("DISPATCH", "READY", {
      v: 1,
      config: { cdn_host: "", api_endpoint: "", environment: "production" },
      user,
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
    if (this.#asking || this.#o.now() - this.#askedAt < ASK_AGAIN_MS) throw new Refused(4000, "Another question is open, or was a moment ago: ask again in a few seconds, from a press");
    if ((this.#refused.get(kind) ?? 0) >= REFUSALS) throw new Refused(4000, "The person said no: don't ask again in this session");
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
    const rule = Object.hasOwn(protocol.commands, cmd) ? protocol.commands[cmd] : { refused: 4002 };
    if (rule.refused) throw new Refused(rule.refused, rule.refused === 4002 ? "Invalid command: Zrzur doesn't have it. Go on without; the guide Coming from Discord lists all" : "Nothing is for sale on Zrzur: getSkus() is empty, hide the shop then");
    this.#need(rule.needs);
    const { server, room } = o.place;
    const one = (id) => o.people.find((p) => p.id === id);
    switch (cmd) {
      case "SUBSCRIBE":
      case "UNSUBSCRIBE": {
        const event = typeof evt === "string" && Object.hasOwn(protocol.events, evt) ? protocol.events[evt] : null;
        if (!event) throw new Refused(4004, "Invalid event: Zrzur doesn't have it. Go on without; the guide Coming from Discord lists all");
        if (cmd === "UNSUBSCRIBE") this.#events.delete(evt);
        else {
          this.#need(event.needs);
          if (event.needs === "voice.read" && (args.channel_id ?? o.place.room.id) !== o.place.room.id) throw new Refused(4005, "Invalid channel: only the room of the activity");
          if (evt === "CURRENT_GUILD_MEMBER_UPDATE") this.#sameServer(args);
          this.#events.add(evt);
        }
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
        if (!url) throw new Refused(4000, "Invalid address: a whole one is needed, such as https://example.com/page");
        return { opened: await this.#ask("link", () => o.askLink(url)) };
      }
      case "OPEN_INVITE_DIALOG":
      case "INVITE_USER_EMBEDDED":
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
        const said = args.scope ?? args.scopes ?? [];
        const wanted = typeof said === "string" ? said.split(/\s+/).filter(Boolean) : said;
        if (!Array.isArray(wanted) || wanted.length > 32 || wanted.some((s) => !NO_SCOPES.has(s) && !Object.hasOwn(SCOPES, s))) throw new Refused(4002, "Invalid scope: identify and guilds can be asked for here");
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
        this.#who = user ? { id: user._id, username: user.username, global_name: user.display_name ?? null, discriminator: user.discriminator, avatar: user.avatar?._id ?? null, avatar_decoration_data: null, flags: 0, public_flags: 0, bot: false, activity_user_id: o.me.id } : null;
        return {
          access_token: args.access_token,
          // without `identify` it is the person's number here, as in the list
          user: this.#who ?? userOf(o.me),
          scopes: scopes.flatMap((s) => (s === "servers.read" ? [s, "guilds"] : [s])),
          expires: new Date(o.now() + 3600_000).toISOString(),
          application: { id: o.app, name: "", description: "", icon: null, rpc_origins: [] },
        };
      }
      case "GET_CHANNEL":
        if (args.channel_id !== room.id) throw new Refused(4005, "Invalid channel");
        return { id: room.id, guild_id: server?.id ?? null, name: room.name, type: room.type, topic: room.topic, voice_states: o.allowed.has("voice.read") ? this.#voices() : [], messages: [] };
      case "GET_CHANNELS":
        this.#sameServer(args);
        return { channels: [{ id: room.id, name: room.name, type: room.type }] };
      case "GET_CHANNEL_PERMISSIONS":
        return { permissions: o.place.rights };
      case "GET_GUILD":
        this.#sameServer(args);
        if (!server) throw new Refused(4003, "Invalid guild");
        return { id: server.id, name: server.name, icon_url: null, vanity_url_code: null };
      case "GET_CURRENT_USER_GUILD_MEMBER":
        this.#sameServer(args);
        return this.#member();
      case "GET_GUILD_MEMBER": {
        this.#sameServer(args);
        if (args.user_id === o.me.id || (this.#who && args.user_id === this.#who.id)) return this.#member();
        const person = one(args.user_id);
        return person ? memberOf(person.id, server?.id ?? null, person.name) : null;
      }
      case "GET_CONTEXT":
        return { surface: { type: room.type, channel_id: room.id, guild_id: server?.id ?? null }, launch: { ...o.launch }, platform: "desktop" };
      case "GET_CURRENT_USER":
        return this.#who ?? userOf(o.me);
      case "GET_USER": {
        if (this.#who && args.id === this.#who.id) return this.#who;
        const person = one(args.id);
        return person ? userOf(person) : null;
      }
      case "GET_RELATIONSHIPS":
        return { relationships: (this.#told = this.#friends()) };
      case "GET_SKUS":
      case "GET_SKUS_EMBEDDED":
        return { skus: [] };
      case "GET_ENTITLEMENTS":
      case "GET_ENTITLEMENTS_EMBEDDED":
        return { entitlements: [] };
      case "GET_QUEST_ENROLLMENT_STATUS":
        if (typeof args.quest_id !== "string" || args.quest_id.length > 64) throw new Refused(4000, "quest_id is missing");
        return { quest_id: args.quest_id, is_enrolled: false, enrolled_at: null };
      case "QUEST_START_TIMER":
        return { success: false };
      case "REQUEST_PROXY_TICKET_REFRESH":
        return { ticket: "not-needed" };
      case "SET_ACTIVITY": {
        const playing = playingOf(args.activity, o.now());
        if (o.now() - this.#shownAt < SHOW_EVERY_MS) throw new Refused(4000, "Too soon: change the activity at most twice a second");
        this.#shownAt = o.now();
        o.show?.(playing);
        return playing && { name: o.name ?? "Activity", type: 0, application_id: o.app, ...playing };
      }
      case "INITIATE_IMAGE_UPLOAD": {
        const image_url = await this.#ask("picture", () => o.choosePicture?.() ?? null);
        if (!image_url) throw new Refused(4000, "No picture was chosen");
        return { image_url };
      }
      case "OPEN_SHARE_MOMENT_DIALOG": {
        if (typeof args.mediaUrl !== "string" || !args.mediaUrl) throw new Refused(4000, "mediaUrl is missing");
        const url = ownPicture(args.mediaUrl, o.address);
        if (!url) throw new Refused(4000, "This picture can't be shared: use a path of your own address (PNG, JPEG, WebP or GIF, up to 16 MB)");
        if (!(await this.#ask("share", () => o.sharePicture?.(url)))) throw new Refused(4000, "The person didn't share it");
        return null;
      }
      case "SHARE_LINK": {
        const words = typeof args.message === "string" ? args.message : "";
        const custom = args.custom_id || null;
        const link = args.link_id || null;
        if ([...words].length > 1000 || (custom !== null && !/^[\w.~-]{1,64}$/.test(custom))) throw new Refused(4000, "message has at most 1000 letters; custom_id 1 to 64 of A-Z a-z 0-9 . _ ~ -");
        if (link !== null && !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(link)) throw new Refused(4000, "link_id is the id of a link made with POST /bots/<bot>/room_app_links");
        const did = !!(await this.#ask("share", () => o.share?.(plain(words, 1000), { custom_id: custom, link_id: link, referrer_id: o.me.id })));
        return { success: did, didCopyLink: false, didSendMessage: did };
      }
      case "OPEN_USER_PROFILE": {
        const person = this.#who && args.user_id === this.#who.id ? o.me : one(args.user_id);
        if (!person) throw new Refused(4010, "Invalid user: only people in the activity");
        await this.#ask("profile", () => o.openProfile?.(person.id), () => false);
        return { opened: true };
      }
    }
    throw new Refused(4002, "Invalid command: Zrzur doesn't have it. Go on without; the guide Coming from Discord lists all");
  }

  #need(what) {
    if (!what) return;
    if (what === "identify") {
      if (!this.#who) throw new Refused(4006, "Sign the person in first, with identify");
    } else if (!this.#o.allowed.has(what)) {
      throw new Refused(4006, `Not allowed by the person: ask for ${what} with ZRZUR_ASK_PERMISSIONS`);
    }
  }
  /** No other server is told of, not even that it exists */
  #sameServer({ guild_id }) {
    if (typeof guild_id === "string" && guild_id !== this.#o.place.server?.id) throw new Refused(4003, "Invalid guild");
  }
  #member() {
    return memberOf((this.#who ?? this.#o.me).id, this.#o.place.server?.id ?? null, this.#o.place.nick);
  }
  #voices() {
    if (!this.#inCall) return [];
    return this.#o.people.filter((p) => this.#voice.has(p.id)).map((p) => voiceOf(p, this.#voice.get(p.id)));
  }

  #allow(given, asked) {
    const now = [...this.#o.allowed, ...given.filter((p) => asked.includes(p))];
    if (now.length !== this.#o.allowed.size) this.setAllowed(now);
  }

  /** A new listener hears at once how things are */
  #tellNow(evt) {
    if (evt === "ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE") this.#event(evt, this.#participants());
    if (evt === "ACTIVITY_LAYOUT_MODE_UPDATE" && this.#o.layout !== "focused") this.#event(evt, { layout_mode: LAYOUTS[this.#o.layout] });
    if (evt === "VOICE_STATE_UPDATE") for (const voice of this.#voices()) this.#event(evt, voice);
    if (evt === "ORIENTATION_UPDATE") this.#event(evt, { screen_orientation: 1 });
    if (evt === "THERMAL_STATE_UPDATE") this.#event(evt, { thermal_state: 0 });
    if (evt === "CURRENT_USER_UPDATE") this.#event(evt, this.#who);
    if (evt === "CURRENT_GUILD_MEMBER_UPDATE") this.#event(evt, { ...this.#member(), color_string: this.#o.place.color });
  }
}
