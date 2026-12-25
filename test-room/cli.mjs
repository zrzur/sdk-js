#!/usr/bin/env node
// `zrzur-activity dev`: your activity in the test room, two people side by side.
// No bot, no account, nothing leaves this computer. Saving a file shows it.
import { spawn } from "node:child_process";
import { existsSync, watch } from "node:fs";
import { createServer } from "node:http";
import { connect } from "node:net";
import { extname, resolve, sep } from "node:path";
import { parseArgs } from "node:util";

import { startHost } from "./index.mjs";

const HELP = `zrzur-activity dev [server.mjs]    your activity in the test room

  --people en,ar    who is there, by language: en ar de fr es ru zh-Hans, up to 4
  --place voice     where it seems to run: voice, chat or private (no server)
  --port 4170       where the test room is
  --no-open         do not open the browser`;

let input;
try {
  input = parseArgs({
    allowPositionals: true,
    options: { people: { type: "string", default: "en,ar" }, place: { type: "string", default: "voice" }, port: { type: "string", default: "4170" }, "no-open": { type: "boolean", default: false }, help: { type: "boolean", short: "h", default: false } },
  });
} catch (error) {
  console.error(`${error.message}\n\n${HELP}`);
  process.exit(1);
}
const { values, positionals } = input;
const [command, file = "server.mjs"] = positionals;
if (values.help || command !== "dev") {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}
if (!/^[a-z-]+(,[a-z-]+){0,3}$/i.test(values.people)) {
  console.error(`--people is a list of up to 4 languages, such as en,ar`);
  process.exit(1);
}
if (!["voice", "chat", "private"].includes(values.place)) {
  console.error("--place is voice, chat or private");
  process.exit(1);
}
const main = resolve(file);
if (!existsSync(main)) {
  console.error(`There is no ${file} here. Start this in the folder of your activity.`);
  process.exit(1);
}

const freePort = async () => {
  const server = createServer();
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address();
  await new Promise((done) => server.close(done));
  return port;
};
const answers = (port) =>
  new Promise((done) => {
    const io = connect({ port, host: "127.0.0.1" });
    io.once("connect", () => (io.destroy(), done(true)));
    io.once("error", () => done(false));
  });

const appId = "TEST";
const port = await freePort();
const at = { appId, target: `http://127.0.0.1:${port}`, registered: ["voice.read", "place.read", "presence.write", "friends.read"], place: values.place, log: () => {} };
const host = await startHost({ ...at, port: Number(values.port) }).catch((error) => {
  if (error.code !== "EADDRINUSE") throw error;
  return startHost({ ...at, port: 0 }); // another test room is open
});

let child = null;
async function start() {
  const mine = spawn(process.execPath, [...(existsSync(".env") ? ["--env-file=.env"] : []), main], {
    stdio: ["ignore", "inherit", "inherit", "ipc"], // the last one: it ends when this program does
    env: { ...process.env, ZRZUR_BOT_ID: appId, ZRZUR_API_URL: host.api, HOST: "127.0.0.1", PORT: String(port), ZRZUR_DEV: "1" },
  });
  child = mine;
  mine.once("exit", () => {
    if (child !== mine) return;
    child = null;
    host.reload(`${file} stopped with an error. The terminal says why. Save the file to try again.`);
    console.error(`\n${file} stopped. Correct it and save: it starts again by itself.`);
  });
  while (child === mine && !(await answers(port))) await new Promise((r) => setTimeout(r, 50));
  return child === mine;
}
async function stop() {
  const old = child;
  child = null;
  if (!old || old.exitCode !== null || old.signalCode !== null) return;
  const gone = new Promise((done) => old.once("exit", done));
  old.kill();
  await gone;
}

const room = host.room + (values.people === "en,ar" ? "" : `/?people=${values.people}`);
await start();
console.log(`\nTest room: ${room}\nTwo people, side by side. Save a file, and both see it. Ctrl+C ends it.\n(${file} listens on port ${port})\n`);
if (!values["no-open"]) {
  const [program, ...words] = process.platform === "win32" ? ["cmd", "/c", "start", "", room] : [process.platform === "darwin" ? "open" : "xdg-open", room];
  spawn(program, words, { stdio: "ignore", detached: true })
    .on("error", () => {}) // the address stands above
    .unref();
}

let timer;
let restart = false;
let busy = Promise.resolve();
watch(process.cwd(), { recursive: true }, (_, name) => {
  const parts = String(name ?? "").split(sep);
  if (parts.some((part) => part === "node_modules" || part.startsWith(".") || part.endsWith("~"))) return;
  if (parts[0] !== "page") {
    if (![".js", ".mjs", ".cjs", ".ts", ".mts", ".json"].includes(extname(parts.at(-1)))) return;
    restart = true;
  }
  clearTimeout(timer);
  // editors write a file in several steps
  timer = setTimeout(() => {
    const whole = restart || !child;
    restart = false;
    busy = busy.then(async () => {
      if (whole) {
        await stop();
        if (!(await start())) return;
      }
      host.reload();
      console.log(whole ? "Saved: server started again, page loaded again" : "Saved: page loaded again");
    });
  }, 120);
});

for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    await stop();
    process.exit(0);
  });
