/**
 * `Collection`: a `Map` with the helpers of discord.js (`@discordjs/collection`
 * 1.x, the version discord.js v14 uses): `find`, `filter`, `map`, `first`,
 * `random`, `sort`, … Every cache in the bot library is one, and it is still
 * a `Map`, so `get`, `has`, `size` and `for…of` work as usual.
 */
export class Collection<K, V> extends Map<K, V> {
  /** The value for `key`, created with `make` when missing */
  ensure(key: K, make: (key: K, collection: this) => V): V {
    if (this.has(key)) return this.get(key)!;
    const value = make(key, this);
    this.set(key, value);
    return value;
  }

  hasAll(...keys: K[]) {
    return keys.every((key) => this.has(key));
  }

  hasAny(...keys: K[]) {
    return keys.some((key) => this.has(key));
  }

  /** The first value, or the first `amount` values */
  first(): V | undefined;
  first(amount: number): V[];
  first(amount?: number): V | V[] | undefined {
    if (amount === undefined) return this.values().next().value;
    if (amount < 0) return this.last(-amount);
    return [...this.values()].slice(0, Math.min(amount, this.size));
  }

  firstKey(): K | undefined;
  firstKey(amount: number): K[];
  firstKey(amount?: number): K | K[] | undefined {
    if (amount === undefined) return this.keys().next().value;
    if (amount < 0) return this.lastKey(-amount);
    return [...this.keys()].slice(0, Math.min(amount, this.size));
  }

  last(): V | undefined;
  last(amount: number): V[];
  last(amount?: number): V | V[] | undefined {
    const values = [...this.values()];
    if (amount === undefined) return values[values.length - 1];
    if (amount < 0) return this.first(-amount);
    if (!amount) return [];
    return values.slice(-amount);
  }

  lastKey(): K | undefined;
  lastKey(amount: number): K[];
  lastKey(amount?: number): K | K[] | undefined {
    const keys = [...this.keys()];
    if (amount === undefined) return keys[keys.length - 1];
    if (amount < 0) return this.firstKey(-amount);
    if (!amount) return [];
    return keys.slice(-amount);
  }

  /** The value at a position (negative counts from the end) */
  at(index: number): V | undefined {
    return [...this.values()].at(Math.trunc(index));
  }

  keyAt(index: number): K | undefined {
    return [...this.keys()].at(Math.trunc(index));
  }

  random(): V | undefined;
  random(amount: number): V[];
  random(amount?: number): V | V[] | undefined {
    const values = [...this.values()];
    if (amount === undefined)
      return values[Math.floor(Math.random() * values.length)];
    if (!values.length || !amount) return [];
    return Array.from(
      { length: Math.min(amount, values.length) },
      () => values.splice(Math.floor(Math.random() * values.length), 1)[0],
    );
  }

  randomKey(): K | undefined;
  randomKey(amount: number): K[];
  randomKey(amount?: number): K | K[] | undefined {
    const keys = [...this.keys()];
    if (amount === undefined)
      return keys[Math.floor(Math.random() * keys.length)];
    if (!keys.length || !amount) return [];
    return Array.from(
      { length: Math.min(amount, keys.length) },
      () => keys.splice(Math.floor(Math.random() * keys.length), 1)[0],
    );
  }

  /** Reverses the order in place */
  reverse() {
    const entries = [...this.entries()].reverse();
    this.clear();
    for (const [key, value] of entries) this.set(key, value);
    return this;
  }

  find(fn: (value: V, key: K, collection: this) => unknown): V | undefined {
    for (const [key, value] of this) if (fn(value, key, this)) return value;
    return undefined;
  }

  findKey(fn: (value: V, key: K, collection: this) => unknown): K | undefined {
    for (const [key, value] of this) if (fn(value, key, this)) return key;
    return undefined;
  }

  findLast(fn: (value: V, key: K, collection: this) => unknown): V | undefined {
    const entries = [...this.entries()];
    for (let i = entries.length - 1; i >= 0; i--) {
      const [key, value] = entries[i];
      if (fn(value, key, this)) return value;
    }
    return undefined;
  }

  findLastKey(
    fn: (value: V, key: K, collection: this) => unknown,
  ): K | undefined {
    const entries = [...this.entries()];
    for (let i = entries.length - 1; i >= 0; i--) {
      const [key, value] = entries[i];
      if (fn(value, key, this)) return key;
    }
    return undefined;
  }

  /** Removes the entries `fn` returns true for; returns how many */
  sweep(fn: (value: V, key: K, collection: this) => unknown) {
    const before = this.size;
    for (const [key, value] of this) if (fn(value, key, this)) this.delete(key);
    return before - this.size;
  }

  filter(fn: (value: V, key: K, collection: this) => unknown) {
    const result = new Collection<K, V>();
    for (const [key, value] of this)
      if (fn(value, key, this)) result.set(key, value);
    return result;
  }

  /** Two collections: the entries that pass, and the ones that don't */
  partition(fn: (value: V, key: K, collection: this) => unknown) {
    const pass = new Collection<K, V>();
    const fail = new Collection<K, V>();
    for (const [key, value] of this)
      (fn(value, key, this) ? pass : fail).set(key, value);
    return [pass, fail] as [Collection<K, V>, Collection<K, V>];
  }

  flatMap<T>(fn: (value: V, key: K, collection: this) => Collection<K, T>) {
    const result = new Collection<K, T>();
    for (const [key, value] of this)
      for (const [k, v] of fn(value, key, this)) result.set(k, v);
    return result;
  }

  /** An array of what `fn` returns for every entry */
  map<T>(fn: (value: V, key: K, collection: this) => T): T[] {
    const result: T[] = [];
    for (const [key, value] of this) result.push(fn(value, key, this));
    return result;
  }

  /** A collection with the same keys and what `fn` returns as values */
  mapValues<T>(fn: (value: V, key: K, collection: this) => T) {
    const result = new Collection<K, T>();
    for (const [key, value] of this) result.set(key, fn(value, key, this));
    return result;
  }

  some(fn: (value: V, key: K, collection: this) => unknown) {
    for (const [key, value] of this) if (fn(value, key, this)) return true;
    return false;
  }

  every(fn: (value: V, key: K, collection: this) => unknown) {
    for (const [key, value] of this) if (!fn(value, key, this)) return false;
    return true;
  }

  reduce<T = V>(
    fn: (accumulator: T, value: V, key: K, collection: this) => T,
    initial?: T,
  ): T {
    const entries = [...this.entries()];
    let accumulator: T;
    let start = 0;
    if (arguments.length > 1) accumulator = initial as T;
    else {
      if (!entries.length)
        throw new TypeError("Reduce of empty collection with no initial value");
      accumulator = entries[0][1] as unknown as T;
      start = 1;
    }
    for (let i = start; i < entries.length; i++) {
      const [key, value] = entries[i];
      accumulator = fn(accumulator, value, key, this);
    }
    return accumulator;
  }

  /** Runs `fn` for every entry and returns the collection */
  each(fn: (value: V, key: K, collection: this) => void) {
    for (const [key, value] of this) fn(value, key, this);
    return this;
  }

  /** Runs `fn` with the collection and returns it */
  tap(fn: (collection: this) => void) {
    fn(this);
    return this;
  }

  clone() {
    return new Collection<K, V>(this);
  }

  /** A new collection with the entries of this one and of `others` */
  concat(...others: ReadonlyMap<K, V>[]) {
    const result = this.clone();
    for (const other of others)
      for (const [key, value] of other) result.set(key, value);
    return result;
  }

  equals(other: ReadonlyMap<K, V>) {
    if (this === other) return true;
    if (this.size !== other.size) return false;
    for (const [key, value] of this)
      if (!other.has(key) || other.get(key) !== value) return false;
    return true;
  }

  /** Sorts in place (by value, like `Array#sort`) */
  sort(compare: (a: V, b: V, aKey: K, bKey: K) => number = defaultCompare) {
    const entries = [...this.entries()].sort((a, b) =>
      compare(a[1], b[1], a[0], b[0]),
    );
    this.clear();
    for (const [key, value] of entries) this.set(key, value);
    return this;
  }

  /** A sorted copy */
  sorted(compare: (a: V, b: V, aKey: K, bKey: K) => number = defaultCompare) {
    return this.clone().sort(compare);
  }

  /** Entries whose key is in both */
  intersect<T>(other: ReadonlyMap<K, T>) {
    const result = new Collection<K, T>();
    for (const [key, value] of other) if (this.has(key)) result.set(key, value);
    return result;
  }

  /** Entries whose key is in only one of the two */
  difference<T>(other: ReadonlyMap<K, T>) {
    const result = new Collection<K, V | T>();
    for (const [key, value] of other)
      if (!this.has(key)) result.set(key, value);
    for (const [key, value] of this)
      if (!other.has(key)) result.set(key, value);
    return result;
  }

  toJSON() {
    return [...this.values()];
  }

  static combineEntries<K, V>(
    entries: Iterable<[K, V]>,
    combine: (first: V, second: V, key: K) => V,
  ) {
    const result = new Collection<K, V>();
    for (const [key, value] of entries)
      result.set(
        key,
        result.has(key) ? combine(result.get(key)!, value, key) : value,
      );
    return result;
  }
}

function defaultCompare<V>(a: V, b: V) {
  return Number(a > b) || Number(a === b) - 1;
}

export type ReadonlyCollection<K, V> = ReadonlyMap<K, V> &
  Omit<Collection<K, V>, "set" | "delete" | "clear" | "sweep" | "ensure">;
