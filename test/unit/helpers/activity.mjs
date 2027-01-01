// For the tests of `serveActivity`: a Zrzur that signs launch tokens, a page's
// folder, and somebody who connects.
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { serveActivity } from "../../../lib/activities/server.js";

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
export const until = async (check, what = "it", ms = 5000) => {
  for (const end = Date.now() + ms; ; await wait(5)) {
    const found = await check();
    if (found) return found;
    if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
  }
};

export async function zrzur() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const { x } = publicKey.export({ format: "jwk" });
  const server = createServer((_, response) => response.end(JSON.stringify({ keys: [{ kty: "OKP", crv: "Ed25519", kid: "k", x }] })));
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const api = `http://127.0.0.1:${server.address().port}`;
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return {
    api,
    token(claims = {}) {
      const iat = Math.floor(Date.now() / 1000);
      const text = `${b64({ alg: "EdDSA", kid: "k", typ: "zrzur-launch+jwt" })}.${b64({ iss: api, aud: "APP", sub: "1", name: "Lina", session: "S", room: "R", iat, exp: iat + 120, jti: randomUUID(), ...claims })}`;
      return `${text}.${sign(null, Buffer.from(text), privateKey).toString("base64url")}`;
    },
    stop: () => new Promise((done) => (server.close(done), server.closeAllConnections())),
  };
}

/** A folder with these files, below test-results (not in git) */
export function folder(files) {
  const base = fileURLToPath(new URL("../../../test-results/", import.meta.url));
  mkdirSync(base, { recursive: true });
  const at = mkdtempSync(join(base, "page-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(at, name)), { recursive: true });
    writeFileSync(join(at, name), text);
  }
  return { at, remove: () => rmSync(at, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }) };
}

/** `serveActivity` for tests: a free port, and what it says in `log` */
export async function serve(host, page, options = {}) {
  const log = [];
  const server = await serveActivity({ page, appId: "APP", apiUrl: host.api, port: 0, log: (line) => log.push(line), ...options });
  return Object.assign(server, { log });
}

/** Somebody at the server's door; `token` comes in as the page's library does it */
export async function come(server, token) {
  const socket = new WebSocket(`${server.address.replace("http", "ws")}/live`);
  const got = [];
  const person = {
    socket,
    got,
    of: (kind) => got.filter(([k]) => k === kind).map(([, value]) => value),
    say: (message) => socket.send(JSON.stringify(["message", message])),
    closed: new Promise((done) => (socket.onclose = ({ code, reason }) => done(`${code} ${reason}`.trim()))),
  };
  socket.onmessage = ({ data }) => got.push(JSON.parse(data));
  await new Promise((done, fail) => ((socket.onopen = done), (socket.onerror = () => fail(new Error("not let in")))));
  if (token) {
    socket.send(JSON.stringify(["hello", token]));
    await Promise.race([until(() => got.length, "the welcome"), person.closed]);
  }
  return person;
}
