/**
 * Shared pieces of the discord.js-style structures.
 *
 * Every structure keeps the object the API sent (`toJSON()` returns it) and
 * reads its fields through discord.js's names. Structures are built by the
 * `Client` and know it (`structure.client`).
 */
import type { Client } from "../client.js";

/** Milliseconds since 1970 in a ULID (Zrzur's ids; its first 10 characters) */
export function ulidTimestamp(id: string): number {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  let time = 0;
  for (const char of id.slice(0, 10).toUpperCase())
    time = time * 32 + Math.max(0, alphabet.indexOf(char));
  return time;
}

/** Defines a property that JSON, `Object.keys` and spreads don't see */
export function hidden(target: object, key: string, value: unknown) {
  Object.defineProperty(target, key, {
    value,
    enumerable: false,
    writable: true,
    configurable: true,
  });
}

/** A hidden property made on first use (managers of a structure) */
export function lazy<T>(target: object, key: string, make: () => T): T {
  const record = target as Record<string, T>;
  if (record[key] === undefined) hidden(target, key, make());
  return record[key];
}

/**
 * A structure built from an API object. Structures keep their state in
 * hidden properties (not `#private` ones), so a copy made for an update
 * event (`oldMessage`) works like the original.
 */
export abstract class Base<Data extends object = object> {
  declare protected _client: Client;
  declare protected _data: Data;

  constructor(client: Client, data: Data) {
    hidden(this, "_client", client);
    hidden(this, "_data", data);
  }

  /** The client that made this structure */
  get client(): Client {
    return this._client;
  }

  /** The object as the API sent it (kept up to date by gateway events) */
  get raw(): Data {
    return this._data;
  }

  /** Apply a partial update from a gateway event (`clear` names fields to remove) */
  _patch(data: Partial<Data>, clear: string[] = []) {
    this._data = { ...this._data, ...data };
    for (const field of clear) clearField(this._data, field);
    return this;
  }

  /** Replace the API object (when the update is the whole object) */
  _replace(data: Data) {
    this._data = data;
    return this;
  }

  /** A copy that keeps the current values (for `oldX` in update events) */
  _clone(): this {
    const copy = Object.create(Object.getPrototypeOf(this)) as this;
    for (const key of Object.getOwnPropertyNames(this)) {
      const descriptor = Object.getOwnPropertyDescriptor(this, key)!;
      Object.defineProperty(copy, key, descriptor);
    }
    hidden(copy, "_data", structuredCloneSafe(this._data));
    return copy;
  }

  /**
   * The API object (what `JSON.stringify` writes); for an object a 2.1.0
   * method returned, its fields as they were
   */
  toJSON(): Data {
    return (Object.keys(this).length ? { ...this } : this._data) as Data;
  }
}

/**
 * Remove a field named the way the API names it in `clear` lists
 * (`"Nickname"`, `"Avatar"`, `"StatusText"`, `"Description"`, …)
 */
function clearField(data: object, field: string) {
  const record = data as Record<string, unknown>;
  const snake = field.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase();
  if (snake in record) {
    delete record[snake];
    return;
  }
  // nested: StatusText → status.text, StatusPresence → status.presence
  const [head, ...rest] = snake.split("_");
  const inner = record[head];
  if (inner && typeof inner === "object" && rest.length) {
    record[head] = { ...(inner as object) };
    delete (record[head] as Record<string, unknown>)[rest.join("_")];
  }
}

function structuredCloneSafe<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return { ...value };
  }
}

/**
 * The object a 2.1.0 method returned, with the discord.js-style structure
 * behind it: the API's fields stay where they were (and are what JSON
 * shows), and the structure's getters and methods are added. Where a name
 * is both, the API's field wins, so code written for 2.1.0 reads the same
 * values as before.
 */
export function hybrid<S extends object, W extends object>(
  structure: S,
  wire: W,
): W & Omit<S, keyof W> {
  for (const [key, value] of Object.entries(wire))
    Object.defineProperty(structure, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  return structure as unknown as W & Omit<S, keyof W>;
}

/** A thing that is either an id or an object with one */
export type Resolvable = string | { id: string };
export const idOf = (thing: Resolvable) =>
  typeof thing === "string" ? thing : thing.id;
