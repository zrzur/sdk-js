/**
 * The server's end of a WebSocket, on Node's own HTTP server: text messages
 * only, from anybody on the internet. Whoever connects here is a stranger until
 * their launch token is checked, so everything has a limit from the first byte.
 */
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";

const ACCEPT = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const TEXT = 1;
const CLOSE = 8;
const PING = 9;
const PONG = 10;
/** Who reads this slowly is let go instead of filling the memory */
const MAX_UNSENT = 1024 * 1024;
const ALIVE_MS = 30_000;
/** Pieces of one message. Empty ones have no size, so the size alone is no limit */
const MAX_PIECES = 32;
/** Frames of every kind, pings and pieces too: so many at once, so many a second */
const FRAME_BURST = 300;
const FRAMES_PER_SECOND = 100;
/** A connection that was refused or closed gets this long to go */
const GO_MS = 1000;

/** Ends a connection for good, also when the other side never answers */
function letGo(io: Duplex, last?: string) {
  if (last === undefined) io.end();
  else io.end(last);
  const timer = setTimeout(() => io.destroy(), GO_MS);
  io.once("close", () => clearTimeout(timer));
}

/** Refuses an `upgrade` request */
export function refuse(io: Duplex, status: string) {
  letGo(
    io,
    `HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
  );
}

export class Socket {
  onmessage: (text: string) => void = () => {};
  onclose: () => void = () => {};
  #io: Duplex;
  #unread: Buffer;
  #parts: Buffer[] = [];
  #size = 0;
  #max: number;
  #open = true;
  #heard = true;
  #timer: NodeJS.Timeout;
  #frames = FRAME_BURST;
  #since = Date.now();

  constructor(io: Duplex, head: Buffer, maxMessage: number) {
    this.#io = io;
    this.#unread = head;
    this.#max = maxMessage;
    if ("setNoDelay" in io) {
      const line = io as Duplex & {
        setNoDelay(on: boolean): void;
        setTimeout(ms: number): void;
      };
      line.setNoDelay(true);
      line.setTimeout(0);
    }
    io.on("data", (data: Buffer) => {
      if (!this.#open) return; // on its way out: nothing more is kept
      this.#unread = this.#unread.length
        ? Buffer.concat([this.#unread, data])
        : data;
      this.#read();
    });
    io.on("error", () => io.destroy());
    // the other side hung up: don't stay half open
    io.on("end", () => io.destroy());
    io.on("close", () => this.#gone());
    this.#timer = setInterval(() => {
      if (!this.#heard) return void io.destroy();
      this.#heard = false;
      this.#write(PING, Buffer.alloc(0));
    }, ALIVE_MS);
    if (head.length) queueMicrotask(() => this.#read());
  }

  send(text: string) {
    if (this.#open) this.#write(TEXT, Buffer.from(text));
  }

  close(code = 1000, reason = "") {
    if (!this.#open) return;
    this.#open = false;
    const body = Buffer.alloc(2 + Buffer.byteLength(reason));
    body.writeUInt16BE(code);
    body.write(reason, 2);
    this.#write(CLOSE, body);
    this.#unread = Buffer.alloc(0);
    this.#parts = [];
    letGo(this.#io);
  }

  #gone() {
    clearInterval(this.#timer);
    this.#open = false;
    const tell = this.onclose;
    this.onclose = () => {};
    tell();
  }

  #write(op: number, body: Buffer) {
    if (this.#io.destroyed || !this.#io.writable) return;
    if (this.#io.writableLength > MAX_UNSENT) return void this.#io.destroy();
    let head: Buffer;
    if (body.length < 126) head = Buffer.from([0x80 | op, body.length]);
    else if (body.length < 65536) {
      head = Buffer.from([0x80 | op, 126, 0, 0]);
      head.writeUInt16BE(body.length, 2);
    } else {
      head = Buffer.alloc(10);
      head[0] = 0x80 | op;
      head[1] = 127;
      head.writeBigUInt64BE(BigInt(body.length), 2);
    }
    this.#io.write(Buffer.concat([head, body]));
  }

  /** Everything that has arrived whole */
  #read() {
    while (this.#open) {
      const data = this.#unread;
      if (data.length < 2) return;
      const last = (data[0] & 0x80) !== 0;
      const op = data[0] & 15;
      // a browser always masks, and nothing here agreed on extensions
      if (data[0] & 0x70 || !(data[1] & 0x80)) return this.close(1002);
      let size = data[1] & 127;
      let at = 2;
      if (size === 126) {
        if (data.length < 4) return;
        size = data.readUInt16BE(2);
        at = 4;
      } else if (size === 127) return this.close(1009);
      if (size > this.#max) return this.close(1009);
      if (data.length < at + 4 + size) return;
      const mask = data.subarray(at, at + 4);
      const body = Buffer.from(data.subarray(at + 4, at + 4 + size));
      for (let i = 0; i < size; i++) body[i] ^= mask[i & 3];
      this.#unread = data.subarray(at + 4 + size);
      this.#heard = true;
      this.#frame(op, last, body);
    }
  }

  #frame(op: number, last: boolean, body: Buffer) {
    const now = Date.now();
    const earned = ((now - this.#since) / 1000) * FRAMES_PER_SECOND;
    this.#frames = Math.min(FRAME_BURST, this.#frames + earned) - 1;
    this.#since = now;
    if (this.#frames < 0) return this.close(1008, "too fast");
    if (op >= 8) {
      if (!last || body.length > 125) return this.close(1002);
      if (op === PING) return this.#write(PONG, body);
      if (op === CLOSE) return this.close(1000);
      return;
    }
    // 0 goes on with the message before it
    if (op !== (this.#parts.length ? 0 : TEXT))
      return this.close(op === 2 ? 1003 : 1002);
    this.#size += body.length;
    if (this.#size > this.#max || this.#parts.length >= MAX_PIECES)
      return this.close(1009);
    this.#parts.push(body);
    if (!last) return;
    const whole = Buffer.concat(this.#parts);
    this.#parts = [];
    this.#size = 0;
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(whole);
    } catch {
      return this.close(1007);
    }
    this.onmessage(text);
  }
}

/** Answers an `upgrade` request; `null` when it is no WebSocket request */
export function acceptSocket(
  request: IncomingMessage,
  io: Duplex,
  head: Buffer,
  maxMessage: number,
): Socket | null {
  const key = request.headers["sec-websocket-key"] ?? "";
  if (
    request.method !== "GET" ||
    request.headers["sec-websocket-version"] !== "13" ||
    !/^[A-Za-z0-9+/]{22}==$/.test(key)
  ) {
    refuse(io, "400 Bad Request");
    return null;
  }
  const accept = createHash("sha1")
    .update(key + ACCEPT)
    .digest("base64");
  io.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  return new Socket(io, head, maxMessage);
}
