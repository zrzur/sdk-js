// A test host: plays the Zrzur app, its API and its gateway on this computer, so
// that an activity can be tried before Zrzur knows it. No real people, nothing
// leaves this computer.
//
//   http://room.activity.localhost:4170   the "app": a voice room with test people
//   http://p1.activity.localhost:4170     the activity as the first person has it
//   http://127.0.0.1:4170               the "API" for your server (public keys)
import { generateKeyPairSync, createHash, randomBytes, sign } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { createServer, request as askServer } from "node:http";
import { pathToFileURL } from "node:url";
import { crc32, deflateSync } from "node:zlib";

const COOKIE = "__Host-zrzur-activity";
const TICKET_MS = 30_000;
const CODE_MS = 60_000;
const TOKEN_SECONDS = 120;
const PASS_ON = ["accept", "accept-language", "content-type", "range", "if-none-match", "if-modified-since", "authorization", "user-agent"];
const PASS_BACK = ["content-type", "content-language", "content-range", "accept-ranges", "etag", "last-modified", "retry-after", "cache-control", "content-length"];
const NAMES = ["Lina", "Omar", "Mia", "Sasha"];

/** Who they are on "Zrzur", for an activity they sign in to */
const ACCOUNTS = [["lina", "Lina Haddad", 0xe0568a], ["omar", "Omar K.", 0x3e8fd6], ["mia", "Mia Berger", 0x4fb57a], ["sasha", "Саша", 0xd99a3a]].map(([username, display_name, colour], i) => ({
  user: { _id: `ACCOUNT${i + 1}`, username, discriminator: `000${i + 1}`, display_name, avatar: { _id: `picture${i + 1}`, tag: "avatars" } },
  picture: picture(colour),
}));

/** A PNG of 64 x 64: a head and shoulders in this colour */
function picture(colour) {
  const size = 64;
  const lines = [];
  for (let y = 0; y < size; y++) {
    lines.push(0);
    for (let x = 0; x < size; x++) {
      const inside = (x - 32) ** 2 + (y - 24) ** 2 < 144 || ((x - 32) / 22) ** 2 + ((y - 64) / 24) ** 2 < 1;
      for (const shift of [16, 8, 0]) lines.push(inside ? 0xf4 : (colour >> shift) & 255);
    }
  }
  const part = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.from([0, 0, 0, size, 0, 0, 0, size, 8, 2, 0, 0, 0]);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", head), part("IDAT", deflateSync(Buffer.from(lines))), part("IEND", Buffer.alloc(0))]);
}

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8");
const FILES = { "/": ["text/html; charset=utf-8", read("room.html")], "/room.js": ["text/javascript", read("room.js")], "/bridge.js": ["text/javascript", read("bridge.js")], "/protocol.js": ["text/javascript", read("protocol.js")], "/room.css": ["text/css", read("room.css")] };
const secret = () => randomBytes(24).toString("base64url");
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** As at the real gateway: what is closed here is closed in Zrzur */
const SANDBOX = "sandbox allow-scripts allow-same-origin allow-forms allow-pointer-lock";
const CLOSED = "accelerometer ambient-light-sensor bluetooth browsing-topics camera clipboard-read clipboard-write display-capture fullscreen geolocation gyroscope hid identity-credentials-get idle-detection keyboard-map local-fonts magnetometer microphone midi otp-credentials payment keyboard-lock picture-in-picture publickey-credentials-create publickey-credentials-get screen-wake-lock serial storage-access usb window-management xr-spatial-tracking";
const POLICY = ["autoplay=(self)", "gamepad=(self)", ...CLOSED.split(" ").map((name) => `${name}=()`)].join(", ");
/** Comes before the page's own scripts, as the app does it */
const FIRST = `<script>${read("first.js").replace(/^\/\/.*\n/gm, "")}</script>`;
const MAX_PAGE = 5 * 1024 * 1024;

/** The window around the page: passes messages on, and only between the two it knows */
const wrapper = (room, query, nonce) => `<!doctype html><meta charset="utf-8"><style>html,body,iframe{margin:0;width:100%;height:100%;border:0;display:block;background:#0a0b12}</style>
<iframe id="page" src="/?${query}"></iframe><script nonce="${nonce}">
const page = document.getElementById("page"), room = ${JSON.stringify(room)};
addEventListener("message", (e) => {
  if (e.source === page.contentWindow && e.origin === location.origin) parent.postMessage({ page: JSON.stringify(e.data) }, room);
  else if (e.source === parent && e.origin === room) page.contentWindow.postMessage(e.data, location.origin);
});
</script>`;

/**
 * `target`: address of your server, such as `http://127.0.0.1:4180`.
 * `registered`: the permissions your activity may ask for.
 * `place`: where it seems to run: `voice`, `chat` (a text channel) or `private` (no server).
 */
export async function startHost({ appId, target, port = 4170, registered = ["voice.read"], place = "voice", log = console.log }) {
  if (!["voice", "chat", "private"].includes(place)) throw new TypeError("place is voice, chat or private");
  const to = new URL(target);
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const { x } = publicKey.export({ format: "jwk" });
  const kid = createHash("sha256").update(Buffer.from(x, "base64url")).digest("hex").slice(0, 16);
  const keys = { keys: [{ kty: "OKP", crv: "Ed25519", alg: "EdDSA", use: "sig", kid, x }] };

  /** session -> Set of people's numbers (0 …) */
  const sessions = new Map();
  const tickets = new Map();
  const seats = new Map();
  const codes = new Map();
  const oauth = new Map();
  const lines = new Set();
  /** Open test rooms that want to hear when the page changed */
  const rooms = new Set();
  let news = null;
  let here;

  const idOf = (person) => String(1001 + person);
  const launchToken = (session, person) => {
    const iat = Math.floor(Date.now() / 1000);
    const text = `${b64({ alg: "EdDSA", kid, typ: "zrzur-launch+jwt" })}.${b64({ iss: here.api, aud: appId, sub: idOf(person), name: NAMES[person], session, room: "ROOM", iat, exp: iat + TOKEN_SECONDS, jti: secret() })}`;
    return `${text}.${sign(null, Buffer.from(text), privateKey).toString("base64url")}`;
  };
  const inSession = ({ session, person }) => sessions.get(session)?.has(person);

  /** What the room page asks for */
  const api = {
    session: () => {
      const id = secret();
      sessions.set(id, new Set());
      return { session: id, appId, registered, place };
    },
    join: ({ session, person, custom, referrer }) => {
      if (!sessions.has(session) || !Number.isInteger(person) || !NAMES[person]) return null;
      sessions.get(session).add(person);
      const ticket = secret();
      // what a shared link says; the real server refuses anything else
      const from = { ...(/^[\w.~-]{1,64}$/.test(custom ?? "") && { custom_id: custom }), ...(/^\d{1,18}$/.test(referrer ?? "") && { referrer_id: referrer }) };
      tickets.set(ticket, { session, person, from, until: Date.now() + TICKET_MS });
      return { id: idOf(person), name: NAMES[person], launch: from, open: `${here.page(person)}/.zrzur/start?ticket=${ticket}` };
    },
    token: (who) => (inSession(who) ? { token: launchToken(who.session, who.person) } : null),
    leave: (who) => {
      sessions.get(who.session)?.delete(who.person);
      api.forget(who);
      for (const line of lines) if (line.session === who.session && line.person === who.person) line.end();
      return {};
    },
    code: ({ session, person, scopes, challenge }) => {
      if (!inSession({ session, person })) return null;
      const code = secret();
      codes.set(code, { session, person, scopes, challenge, until: Date.now() + CODE_MS });
      return { code };
    },
    check: ({ session, person, token }) => {
      const found = oauth.get(token);
      return found?.person === person && found.session === session ? { scopes: found.scopes, user: found.scopes.includes("identify") ? ACCOUNTS[person].user : undefined } : null;
    },
    /** Everything taken back, or left: the tokens end */
    forget: ({ session, person }) => {
      for (const all of [codes, oauth]) for (const [key, one] of all) if (one.session === session && one.person === person) all.delete(key);
      return {};
    },
  };

  /** A path, or `null`: `new URL("//")` would throw and end the host */
  const parse = (url, host) => (/^\/(?!\/)/.test(url) && URL.canParse(url, `http://${host}`) ? new URL(url, `http://${host}`) : null);
  const plain = (response, status, text = "", headers = {}) => response.writeHead(status, { "content-type": "text/plain", ...headers }).end(text);
  const json = (response, value) => (value ? response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value)) : plain(response, 404));
  async function body(request, max = 64 * 1024) {
    const parts = [];
    let size = 0;
    for await (const part of request) {
      if ((size += part.length) > max) throw new Error("too large");
      parts.push(part);
    }
    return Buffer.concat(parts);
  }

  /** Who sits behind the cookie of this address */
  function seatOf(request, person) {
    const id = request.headers.cookie?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    const seat = seats.get(id);
    return seat?.person === person && inSession(seat) ? seat : null;
  }
  // as at the real gateway; only the test room, which shows several people at once, may also be around the page
  const rules = (host) =>
    `default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' ws://${host} data: blob:; frame-src 'self' blob:; worker-src 'self' blob:; manifest-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' ${here.room}; webrtc 'block'; ${SANDBOX}`;
  /** `/.proxy/…` is how pages that moved here may call their server */
  const pathOf = (url) => (url.startsWith("/.proxy/") ? url.slice(7) : url);
  const headersFor = (request) => {
    const headers = { host: to.host };
    for (const name of PASS_ON) if (request.headers[name]) headers[name] = request.headers[name];
    const own = request.headers.cookie?.split(/;\s*/).filter((c) => !c.startsWith(`${COOKIE}=`)).join("; ");
    if (own) headers.cookie = own;
    return headers;
  };

  /** The gateway: the activity's own address, one for every test person */
  function gateway(request, response, person) {
    const host = request.headers.host;
    const url = parse(request.url, host);
    if (!url) return plain(response, 400);
    if (url.pathname === "/.zrzur/start") {
      const ticket = tickets.get(url.searchParams.get("ticket"));
      tickets.delete(url.searchParams.get("ticket"));
      if (!ticket || ticket.person !== person || ticket.until < Date.now()) return plain(response, 403, "This ticket is used or too old");
      const id = secret();
      seats.set(id, { session: ticket.session, person, from: ticket.from });
      return plain(response, 303, "", { location: "/.zrzur/frame", "set-cookie": `${COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax`, "cache-control": "no-store" });
    }
    const seat = seatOf(request, person);
    if (!seat) return plain(response, 403, "No seat in this session");
    if (url.pathname === "/.zrzur/frame") {
      const nonce = secret();
      const query = new URLSearchParams({ frame_id: secret(), instance_id: seat.session, platform: "desktop", channel_id: "ROOM", ...(place === "private" ? {} : { guild_id: "SERVER" }), ...seat.from });
      response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "permissions-policy": POLICY, "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors ${here.room}; webrtc 'block'; ${SANDBOX}` });
      return response.end(wrapper(here.room, query, nonce));
    }
    if (url.pathname.startsWith("/.zrzur/")) return plain(response, 404);
    if (request.headers["service-worker"]) return plain(response, 403, "No service workers");
    const ask = askServer({ host: to.hostname, port: to.port, method: request.method, path: pathOf(request.url), headers: headersFor(request) }, (answer) => {
      if (answer.statusCode >= 300 && answer.statusCode < 400 && answer.statusCode !== 304) {
        answer.resume();
        return plain(response, 502, "Redirects are not passed on");
      }
      const headers = { "content-security-policy": rules(host), "permissions-policy": POLICY, "x-content-type-options": "nosniff", "referrer-policy": "origin" };
      for (const name of PASS_BACK) if (answer.headers[name]) headers[name] = answer.headers[name];
      answer.on("error", () => response.destroy());
      if (/^text\/html/i.test(headers["content-type"] ?? "") && /^i?frame$|^document$/.test(request.headers["sec-fetch-dest"] ?? "")) {
        delete headers["content-length"];
        return void body(answer, MAX_PAGE).then(
          (html) => response.writeHead(answer.statusCode, headers).end(html.toString("latin1").replace(/^(\s*<!doctype[^>]*>)?/i, (start) => start + FIRST), "latin1"),
          () => (response.headersSent ? response.destroy() : plain(response, 502, "This page is too large")),
        );
      }
      response.writeHead(answer.statusCode, headers);
      answer.pipe(response);
    });
    ask.setTimeout(30_000, () => ask.destroy(new Error("too slow")));
    response.on("close", () => ask.destroy());
    ask.on("error", () => (response.headersSent ? response.destroy() : plain(response, 502, "Your server does not answer")));
    request.pipe(ask);
  }

  const personAt = (host) => {
    const found = /^p([1-4])\.activity\.localhost:\d+$/.exec(host ?? "");
    return found ? Number(found[1]) - 1 : null;
  };

  const slow = { headersTimeout: 10_000, requestTimeout: 15_000, connectionsCheckingInterval: 2000 };
  const server = createServer(slow, (request, response) =>
    // whatever goes wrong with one request is the end of that request only
    serve(request, response).catch(() => (response.headersSent ? response.destroy() : plain(response, 400))),
  );
  async function serve(request, response) {
    const host = request.headers.host;
    const person = personAt(host);
    if (person !== null) return gateway(request, response, person);
    if (host === `127.0.0.1:${server.address().port}`) {
      if (request.url === "/activities/keys") return json(response, keys);
      if (request.url === "/oauth2/token" && request.method === "POST") {
        const form = new URLSearchParams((await body(request)).toString());
        const code = codes.get(form.get("code"));
        codes.delete(form.get("code"));
        if (!code || code.until < Date.now() || form.get("client_id") !== appId || form.get("grant_type") !== "authorization_code") return plain(response, 400, "invalid_grant");
        // PKCE: only who asked for the code has the word it was made with
        const proof = createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url");
        if (code.challenge ? code.challenge !== proof : !form.get("client_secret")) return plain(response, 400, "invalid_grant");
        const token = secret();
        oauth.set(token, code);
        return json(response, { access_token: token, token_type: "Bearer", expires_in: 3600, scope: code.scopes.join(" ") });
      }
      if (request.url === "/oauth2/@me") {
        const found = oauth.get(/^Bearer (.+)$/.exec(request.headers.authorization)?.[1]);
        if (!found?.scopes.includes("identify")) return plain(response, 401);
        return json(response, ACCOUNTS[found.person].user);
      }
      // where pictures are, and the pictures
      if (request.url === "/") return json(response, { features: { autumn: { enabled: true, url: `${here.api}/files` } } });
      const shown = ACCOUNTS.find(({ user }) => request.url === `/files/avatars/${user.avatar._id}`);
      if (shown) return response.writeHead(200, { "content-type": "image/png" }).end(shown.picture);
      return plain(response, 404);
    }
    if (host !== new URL(here.room).host) return plain(response, 403, "Unknown address");
    const file = FILES[request.url.split("?")[0]];
    if (file) return response.writeHead(200, { "content-type": file[0], "cache-control": "no-cache" }).end(file[1]);
    if (request.url === "/news" && request.method === "GET") {
      response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" }).write(news ?? ":\n\n");
      rooms.add(response);
      return void response.on("close", () => rooms.delete(response));
    }
    const name = /^\/api\/(\w+)$/.exec(request.url)?.[1];
    // an activity's page is another address, and must not ask as the app
    if (!name || !Object.hasOwn(api, name) || request.method !== "POST" || request.headers.origin !== here.room) return plain(response, 404);
    try {
      json(response, api[name](JSON.parse((await body(request)).toString())));
    } catch {
      plain(response, 400);
    }
  }

  server.on("upgrade", (request, io, head) => {
    io.on("error", () => io.destroy());
    const refuse = (status) => {
      io.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      setTimeout(() => io.destroy(), 1000).unref();
    };
    if (!parse(request.url, "x")) return refuse("400 Bad Request");
    const person = personAt(request.headers.host);
    const seat = person === null ? null : seatOf(request, person);
    if (!seat || request.headers.origin !== `http://${request.headers.host}`) return refuse("403 Forbidden");
    const headers = headersFor(request);
    for (const name of ["connection", "upgrade", "sec-websocket-key", "sec-websocket-version", "sec-websocket-protocol"]) if (request.headers[name]) headers[name] = request.headers[name];
    const ask = askServer({ host: to.hostname, port: to.port, path: pathOf(request.url), headers });
    // your server has ten seconds to say yes
    const wait = setTimeout(() => ask.destroy(new Error("too slow")), 10_000);
    ask.on("close", () => clearTimeout(wait));
    ask.on("error", () => refuse("502 Bad Gateway"));
    ask.on("response", () => refuse("502 Bad Gateway"));
    ask.on("upgrade", (answer, up, first) => {
      clearTimeout(wait);
      up.on("error", () => up.destroy());
      if (io.destroyed) return up.destroy();
      const line = { ...seat, end: () => (io.destroy(), up.destroy()) };
      lines.add(line);
      for (const [one, other] of [[io, up], [up, io]]) {
        one.on("error", () => one.destroy());
        one.on("close", () => (lines.delete(line), other.destroy()));
        one.pipe(other);
      }
      io.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer.headers["sec-websocket-accept"]}\r\n\r\n`);
      if (first.length) io.write(first);
      if (head.length) up.write(head);
    });
    ask.end();
  });

  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  const at = server.address().port;
  here = { api: `http://127.0.0.1:${at}`, room: `http://room.activity.localhost:${at}`, page: (person) => `http://p${person + 1}.activity.localhost:${at}` };
  log(`Test room: ${here.room}`);
  return {
    api: here.api,
    room: here.room,
    /** Every page in the test room is loaded again. With a text: it stands above them */
    reload(problem = "") {
      const text = `data: ${JSON.stringify({ problem })}\n\n`;
      news = problem ? text : null;
      for (const room of rooms) room.write(text);
    },
    async stop() {
      for (const line of lines) line.end();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// a server you started yourself: node test-room/index.mjs <bot id> http://127.0.0.1:<port>
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [appId, target] = process.argv.slice(2);
  if (!appId || !target) {
    console.error("node test-room/index.mjs <bot id> <address of your server>");
    process.exit(1);
  }
  const host = await startHost({ appId, target, port: Number(process.env.HOST_PORT || 4170), registered: ["voice.read", "place.read", "presence.write", "friends.read"] });
  console.log(`API address for verifyLaunchToken: ${host.api}`);
}
