// A page in a frame without a browser: the window around it is `host`, which
// keeps what the page posts and answers with `say`.
export const ORIGIN = "https://01k.play.example";
const heard = new Set();
export const host = { posted: [], postMessage: (message, to) => host.posted.push({ message, to }), answer: undefined };

const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
set("window", globalThis);
set("parent", host);
set("location", new URL(`${ORIGIN}/?frame_id=f&instance_id=S&platform=desktop&channel_id=ROOM&guild_id=SERVER&lang=ar`));
set("document", { referrer: `${ORIGIN}/`, baseURI: `${ORIGIN}/` });
set("reportError", (error) => host.failed.push(error));
set("addEventListener", (type, listener) => type === "message" && heard.add(listener));
set("removeEventListener", (type, listener) => heard.delete(listener));
host.failed = [];

/** A new page: nobody of the one before listens any more */
export const fresh = () => heard.clear();

/** The window around the page says something (or, with `from`, somebody else) */
export function say(data, from = {}) {
  for (const listener of [...heard]) listener({ source: host, origin: ORIGIN, data: structuredClone(data), ...from });
}

/** Answers each command of the page with what `answer(message)` gives */
export function answering(answer) {
  host.posted.length = 0;
  host.postMessage = (message, to) => {
    host.posted.push({ message, to });
    const [op, said] = message;
    if (op === 1 || op === 0) queueMicrotask(() => [answer(said, op)].flat().filter(Boolean).forEach((m) => say(m)));
  };
}
