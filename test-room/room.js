// The "app": a room with test people, each with the activity in a box and the
// same rules as in Zrzur (`bridge.js`).
import { Bridge } from "./bridge.js";

const LANGUAGES = ["en", "ar", "de", "fr", "es", "ru", "zh-Hans"];
const REASONS = { "voice.read": "see who is speaking", "place.read": "see the names of the room and the server", "presence.write": "show on your profile what you play", "friends.read": "know which of your friends play it too" };
/** What stands in for a picture from somebody's computer */
const PICTURE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";
const PLACE = { server: { id: "SERVER", name: "Test server" }, room: { id: "ROOM", name: "Test room", topic: null }, rights: String(1 << 20 | 1 << 21) };
const LEARNS = { identify: "your name, username and picture, and the number of your account", "servers.read": "the list of your servers" };
/** A press in the page counts so long for its wish to fill the screen */
const PRESSED_MS = 1500;
const query = new URLSearchParams(location.search);
const wanted = (query.get("people") ?? "en,ar").split(",");

const api = async (name, data = {}) => {
  const response = await fetch(`/api/${name}`, { method: "POST", body: JSON.stringify(data) });
  return response.ok ? response.json() : null;
};
const { session, appId, registered, place } = await api("session");
/** A private chat has no server and no name; the page never learns which one it is */
const placeOf = (nick) =>
  place === "private"
    ? { server: null, room: { id: "ROOM", name: "", topic: null, type: 1 }, nick: null }
    : { ...PLACE, room: { ...PLACE.room, type: place === "chat" ? 0 : 2 }, nick };
/** What everybody allowed on Zrzur's start card, such as `allow=voice.read` */
const atStart = (query.get("allow") ?? "").split(",").filter((p) => registered.includes(p));
const people = new Map();
const SECRET = new Set(["code", "access_token", "launch_token"]);
const list = () => [...people.values()].map(({ id, name }) => ({ id, name }));
const everybody = () => people.forEach((p) => p.bridge.setPeople(list()));

/** As if by a shared link: `?custom=level-3&referrer=<number of a person>`, at the first start only */
let from = { custom: query.get("custom"), referrer: query.get("referrer") };

async function join(person, language) {
  const { id, name, open, launch } = await api("join", { session, person, ...from });
  const box = document.getElementById("person").content.firstElementChild.cloneNode(true);
  const page = box.querySelector(".page");
  const log = box.querySelector("pre");
  const control = (what) => box.querySelector(`[data-do="${what}"]`);
  box.dataset.person = id;
  box.querySelector("strong").textContent = name;
  control("language").append(...LANGUAGES.map((l) => new Option(l, l, l === language, l === language)));

  const frame = document.createElement("iframe");
  frame.title = `The activity for ${name}`;
  frame.allow = "autoplay; gamepad"; // full screen only through the room, see `full`
  const address = new URL(open).origin;
  const note = (who, text) => {
    log.textContent = `${log.textContent}${who} ${text.slice(0, 400)}\n`.slice(-8000);
    log.scrollTop = log.scrollHeight;
  };

  /* full screen: the page wishes it, the person's press grants it, the room does it */
  let pressed = -Infinity;
  const tellFull = (on, refused = false) => frame.contentWindow?.postMessage({ zrzur: "full", on, refused }, address);
  const isFull = () => page.classList.contains("full");
  function full(on) {
    if (on && !isFull() && performance.now() - pressed > PRESSED_MS) return tellFull(false, true);
    if (on !== isFull()) {
      page.classList.toggle("full", on);
      // where the browser itself says no, the page fills its window
      if (on) page.requestFullscreen().then(() => isFull() || document.exitFullscreen(), () => {});
      else if (document.fullscreenElement) document.exitFullscreen();
      pressed = -Infinity; // an older press is none for a new wish
    }
    tellFull(on);
  }
  const fullChanged = () => !document.fullscreenElement && isFull() && full(false);

  /** Zrzur's own box, over the page: the page can't press its buttons */
  let closeBox = () => {};
  const ask = (text, yes, no) =>
    new Promise((resolve) => {
      // every box of Zrzur leaves full screen first
      if (isFull()) full(false);
      const over = document.createElement("div");
      over.className = "ask";
      const inside = document.createElement("div");
      const words = document.createElement("p");
      words.textContent = text;
      inside.append(words);
      for (const [label, answer] of [[yes, true], [no, false]]) {
        if (!label) continue;
        const button = document.createElement("button");
        button.textContent = label;
        button.className = answer ? "yes" : "no";
        button.onclick = () => (over.remove(), resolve(answer));
        inside.append(button);
      }
      over.append(inside);
      page.append(over);
      closeBox = () => (over.remove(), resolve(false));
    });

  const me = {
    id, name, allowed: [...atStart],
    bridge: new Bridge({
      app: appId, me: { id, name }, people: [...list(), { id, name }], language, layout: "focused", channelId: "ROOM", registered, allowed: atStart, launch,
      send(message) {
        // a code or a token stands in no log, not even here
        note("app: ", JSON.stringify(message, (key, value) => (SECRET.has(key) && value ? "(hidden)" : value)));
        frame.contentWindow?.postMessage(message, address);
      },
      launchToken: async () => (await api("token", { session, person }))?.token,
      askLink: (url) => ask(`Open this page outside of Zrzur? ${url}`, "Open", "Stay here"),
      async askPermissions(open) {
        const yes = await ask(`The activity wants to ${open.map((p) => REASONS[p]).join(", and ")}.`, "Allow", "Not now");
        if (yes) me.allowed.push(...open);
        return yes ? open : [];
      },
      invite: () => ask("Here Zrzur shows its own box to invite friends.", "Done"),
      askSignIn: (scopes) => ask(`Sign in with Zrzur? The activity gets ${scopes.map((s) => LEARNS[s]).join(", and ")}. It never gets your password, your e-mail address or your messages.`, "Sign in", "Cancel"),
      code: async (scopes, challenge) => (await api("code", { session, person, scopes, challenge })).code,
      checkToken: (token) => api("check", { session, person, token }),
      // here all are friends, but only who allowed it too is named; one more plays it at another time
      friends: () => [...people.values()].filter((p) => p.id !== id && p.allowed.includes("friends.read")).map((p) => p.id), awayFriends: [{ id: "2001", name: "Noor" }],
      place: placeOf(name), address,
      choosePicture: async () => ((await ask("The activity wants a picture from your computer. The test room gives it a sample.", "Give the sample", "Cancel")) ? PICTURE : null),
      sharePicture: (url) => ask(`Share this picture in a chat? ${url.slice(0, 120)}`, "Send", "Cancel"),
      share: (words, { custom_id, link_id }) => ask(`Send an invite to a chat? ${words ?? ""}${custom_id ? ` (whoever comes by it gets custom_id ${custom_id})` : ""}${link_id ? ` (with the title and the picture of link ${link_id})` : ""}`, "Send", "Cancel"),
      openProfile: (who) => ask(`Here Zrzur shows the profile of person ${who}.`, "Done"),
      show: (playing) => (box.querySelector(".playing").textContent = playing ? `On the profile: ${[playing.details, playing.state, playing.party?.size.join("/")].filter(Boolean).join(" · ")}` : ""),
      closeBox: () => closeBox(),
      close: (reason) => leave(reason),
    }),
    hear(event) {
      if (event.source !== frame.contentWindow || event.origin !== address) return;
      if (typeof event.data?.page !== "string") return;
      const wish = event.data.page.length <= 64 && /^\{"zrzur":"(pressed|full)"(?:,"on":(true|false))?\}$/.exec(event.data.page);
      if (wish) return wish[1] === "pressed" ? void (pressed = performance.now()) : full(wish[2] === "true");
      note("page:", event.data.page.replace(/("access_token":")[^"]+/g, "$1(hidden)"));
      me.bridge.hear(event.data.page);
    },
  };

  function leave(reason) {
    if (!people.delete(person)) return;
    removeEventListener("message", me.hear);
    document.removeEventListener("fullscreenchange", fullChanged);
    box.dataset.left = reason;
    api("leave", { session, person });
    box.remove();
    everybody();
  }
  me.end = () => {
    me.bridge.end(1000, "The session is over");
    setTimeout(() => leave("over"), 400);
  };

  control("speak").onclick = ({ currentTarget }) => {
    const now = currentTarget.ariaPressed !== "true";
    currentTarget.ariaPressed = String(now);
    // about those who allowed it themselves, and to those who did
    if (me.allowed.includes("voice.read")) people.forEach((p) => p.bridge.setSpeaking(id, now));
  };
  control("mute").onclick = ({ currentTarget }) => {
    const muted = currentTarget.ariaPressed !== "true";
    currentTarget.ariaPressed = String(muted);
    if (me.allowed.includes("voice.read")) people.forEach((p) => p.bridge.setVoice(id, { muted }));
  };
  control("language").onchange = (e) => me.bridge.setLanguage(e.target.value);
  control("layout").onchange = (e) => {
    page.className = `page ${e.target.value}`;
    me.bridge.setLayout(e.target.value);
  };
  control("forget").onclick = () => {
    if (me.allowed.includes("voice.read")) people.forEach((p) => p.bridge.setSpeaking(id, false));
    me.bridge.setAllowed((me.allowed = []));
    me.bridge.signOut();
    api("forget", { session, person });
  };
  control("reload").onclick = () => (frame.src = `${address}/.zrzur/frame?${Date.now()}`);
  control("leave").onclick = () => leave("left");

  me.reload = control("reload").onclick;

  people.set(person, me);
  addEventListener("message", me.hear);
  document.addEventListener("fullscreenchange", fullChanged);
  everybody();
  frame.src = open;
  page.append(frame);
  document.getElementById("people").append(box);
}

for (const [person, language] of wanted.entries()) await join(person, language);
from = {};
document.getElementById("more").onclick = () => {
  const free = [0, 1, 2, 3].find((person) => !people.has(person));
  if (free !== undefined) join(free, "en");
};
/* `npm run dev`: a file was saved */
new EventSource("news").onmessage = ({ data }) => {
  const { problem } = JSON.parse(data);
  const line = document.getElementById("problem");
  line.textContent = problem;
  line.hidden = !problem;
  if (!problem) people.forEach((p) => p.reload());
};
document.getElementById("end").onclick = () => people.forEach((p) => p.end());
