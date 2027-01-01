// A small remote control for Chrome or Edge, over its own debugging connection.
// Nothing to install; the browser gets a profile of its own and is closed after.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PLACES = [
  process.env.BROWSER_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
export const browserPath = PLACES.find((path) => path && existsSync(path));
const temp = fileURLToPath(new URL("../../../test-results/", import.meta.url));

export const until = async (check, what, ms = 10_000) => {
  const end = Date.now() + ms;
  let last;
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      last = error;
    }
    if (Date.now() > end) throw new Error(`waited in vain for ${what}${last ? `: ${last.message}` : ""}`);
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
};

export async function openBrowser(url, { width = 1500, height = 860 } = {}) {
  mkdirSync(temp, { recursive: true });
  const profile = mkdtempSync(join(temp, "browser-"));
  const child = spawn(browserPath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${width},${height}`, "--no-first-run", "--no-default-browser-check", "--disable-background-networking", "--disable-component-update", "--disable-sync", "about:blank"], { stdio: "ignore" });
  const port = await until(() => readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0], "the browser");
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((resolve, reject) => ((socket.onopen = resolve), (socket.onerror = reject)));

  let next = 1;
  const waiting = new Map();
  const contexts = new Map();
  const problems = [];
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = next++;
      waiting.set(id, { resolve, reject, method });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const begin = (session) =>
    Promise.all([
      send("Runtime.enable", {}, session),
      send("Log.enable", {}, session),
      send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, session),
    ]).catch(() => {});
  socket.onmessage = ({ data }) => {
    const { id, method, params, result, error, sessionId } = JSON.parse(data);
    if (id) {
      const { resolve, reject, method: asked } = waiting.get(id);
      waiting.delete(id);
      return error ? reject(new Error(`${asked}: ${error.message}`)) : resolve(result);
    }
    if (method === "Target.attachedToTarget") begin(params.sessionId);
    if (method === "Runtime.executionContextCreated") contexts.set(`${sessionId} ${params.context.id}`, { session: sessionId, id: params.context.id });
    if (method === "Runtime.executionContextDestroyed") contexts.delete(`${sessionId} ${params.executionContextId}`);
    if (method === "Runtime.executionContextsCleared") for (const [key, c] of contexts) if (c.session === sessionId) contexts.delete(key);
    if (method === "Target.detachedFromTarget") for (const [key, c] of contexts) if (c.session === params.sessionId) contexts.delete(key);
    if (method === "Runtime.exceptionThrown") problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === "Log.entryAdded" && params.entry.level === "error") problems.push(`${params.entry.text} ${params.entry.url ?? ""}`);
  };

  const { targetInfos } = await send("Target.getTargets");
  const { sessionId: main } = await send("Target.attachToTarget", { targetId: targetInfos.find((t) => t.type === "page").targetId, flatten: true });
  await begin(main);
  await send("Page.enable", {}, main);
  await send("Page.navigate", { url }, main);

  const run = async ({ session, id }, expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, contextId: id, awaitPromise: true, returnByValue: true, userGesture: true }, session);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  return {
    problems,
    /** Runs code in the document whose address matches */
    async in(address, code) {
      const expression = typeof code === "function" ? `(${code})()` : code;
      for (const context of [...contexts.values()].reverse()) {
        const href = await run(context, "location.href").catch(() => "");
        if (address.test(href)) return run(context, expression);
      }
      throw new Error(`no document at ${address}`);
    },
    /** Addresses of all documents, to find out what is wrong */
    documents: () => Promise.all([...contexts.values()].map((c) => run(c, "location.href + ' ' + origin").catch((e) => e.message))),
    async mouse(type, x, y) {
      await send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 }, main);
    },
    async picture(name) {
      const { data } = await send("Page.captureScreenshot", { format: "png" }, main);
      mkdirSync(join(temp, "shots"), { recursive: true });
      writeFileSync(join(temp, "shots", `${name}.png`), Buffer.from(data, "base64"));
    },
    async close() {
      const gone = new Promise((resolve) => child.once("exit", resolve));
      send("Browser.close").catch(() => {});
      await Promise.race([gone, new Promise((resolve) => setTimeout(resolve, 5000))]);
      if (child.exitCode === null) child.kill();
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
      } catch {
        // Windows may hold a file a little longer; .tmp is not in git
      }
    },
  };
}
