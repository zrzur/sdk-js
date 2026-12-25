/**
 * The files of an activity's page. Which ones there are is read from the folder
 * once, at the start: a request can only name one of them, so no path that
 * somebody makes up ever reaches the disk.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { open } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join } from "node:path";
import { pipeline } from "node:stream";

const MAX_FILES = 20_000;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".wasm": "application/wasm",
};

/** Name in the address -> place on the disk */
function filesIn(folder: string) {
  const files = new Map<string, string>();
  const walk = (at: string, name: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      // `.env`, `.git` and the like are nobody's business. Zrzur's proof that
      // the address is yours is the one exception.
      if (entry.name.startsWith(".") && entry.name !== ".well-known") continue;
      if (entry.name === "node_modules") continue;
      const path = join(at, entry.name);
      if (entry.isDirectory()) walk(path, `${name}${entry.name}/`);
      else if (entry.isFile()) {
        // not links: they can lead out of the folder
        files.set(name + entry.name, path);
        if (entry.name === "index.html") files.set(name, path);
        if (files.size > MAX_FILES)
          throw new Error(`More than ${MAX_FILES} files in ${folder}`);
      }
    }
  };
  walk(folder, "/");
  return files;
}

/** The path that was asked for, or `null` when it is none */
export function pathOf(url: string | undefined): string | null {
  // `new URL("//")` would throw, and that would end the server
  const path = /^\/(?!\/)[^?#]*/.exec(url ?? "")?.[0];
  if (path === undefined) return null;
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

export class PageFiles {
  #folder: string;
  #files: Map<string, string>;
  #library: Buffer;
  #libraryTag: string;
  #again: boolean;

  /** `again`: look for new files at every request, while developing */
  constructor(folder: string, appId: string, again: boolean) {
    if (!existsSync(join(folder, "index.html")))
      throw new Error(`There is no index.html in ${folder}`);
    if (existsSync(join(folder, "package.json")))
      throw new Error(
        `${folder} is a whole project. Everybody can read what is in the page's folder: give the page one of its own.`,
      );
    this.#folder = folder;
    this.#files = filesIn(folder);
    this.#again = again;
    // the page's library is one file; with the bot's id the page needs no more
    const source = readFileSync(new URL("./index.js", import.meta.url), "utf8");
    this.#library = Buffer.from(
      `${source}\n/** Your bot's id */\nexport const APP_ID = ${JSON.stringify(appId)};\n`,
    );
    this.#libraryTag = `"${createHash("sha256").update(this.#library).digest("hex").slice(0, 16)}"`;
  }

  async answer(request: IncomingMessage, response: ServerResponse) {
    const plain = (status: number, text: string) =>
      void response
        .writeHead(status, { "content-type": "text/plain; charset=utf-8" })
        .end(text);
    const path = pathOf(request.url);
    if (path === null) return plain(400, "Bad request");
    if (this.#again) this.#files = filesIn(this.#folder);
    const library = path === "/zrzur.js";
    const file = this.#files.get(path);
    if (!library && !file) return plain(404, "Not found");
    if (request.method !== "GET" && request.method !== "HEAD")
      return plain(405, "Only GET");

    const headers = (type: string, tag: string, size: number) => ({
      "content-type": type,
      "content-length": size,
      etag: tag,
      // asked again every time, and sent again only when it changed
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
    });
    const known = (tag: string) => {
      if (request.headers["if-none-match"] !== tag) return false;
      response.writeHead(304, { etag: tag, "cache-control": "no-cache" }).end();
      return true;
    };

    if (library) {
      if (known(this.#libraryTag)) return;
      const { length } = this.#library;
      response.writeHead(200, headers(TYPES[".js"], this.#libraryTag, length));
      return void response.end(
        request.method === "HEAD" ? undefined : this.#library,
      );
    }

    const handle = await open(file!).catch(() => null);
    if (!handle) return plain(404, "Not found"); // deleted meanwhile
    try {
      const { size, mtimeMs } = await handle.stat();
      const tag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
      if (known(tag)) return void (await handle.close());
      const type =
        TYPES[extname(file!).toLowerCase()] ?? "application/octet-stream";
      response.writeHead(200, headers(type, tag, size));
      if (request.method === "HEAD" || size === 0) {
        response.end();
        return void (await handle.close());
      }
      // never more than was promised, also when the file grows meanwhile
      const stream = handle.createReadStream({ start: 0, end: size - 1 });
      pipeline(stream, response, () => {}); // closes the file, whatever happens
    } catch (error) {
      await handle.close().catch(() => {});
      throw error;
    }
  }
}
