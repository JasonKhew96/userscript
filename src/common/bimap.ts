export class BiMap<K, V> {
  private forward = new Map<K, V>();
  private reverse = new Map<V, K>();

  constructor(entries?: Iterable<readonly [K, V]>) {
    if (entries) {
      for (const [key, value] of entries) {
        this.set(key, value);
      }
    }
  }

  /**
   * Sets a key-value pair, maintaining strict 1-to-1 uniqueness.
   * Overwrites any existing mappings for either the key or the value.
   */
  set(key: K, value: V): this {
    if (this.forward.has(key)) {
      const oldVal = this.forward.get(key)!;
      this.reverse.delete(oldVal);
    }
    if (this.reverse.has(value)) {
      const oldKey = this.reverse.get(value)!;
      this.forward.delete(oldKey);
    }

    this.forward.set(key, value);
    this.reverse.set(value, key);
    return this;
  }

  getByKey(key: K): V | undefined {
    return this.forward.get(key);
  }

  getByValue(value: V): K | undefined {
    return this.reverse.get(value);
  }

  hasKey(key: K): boolean {
    return this.forward.has(key);
  }

  hasValue(value: V): boolean {
    return this.reverse.has(value);
  }

  deleteByKey(key: K): boolean {
    if (!this.forward.has(key)) return false;
    const value = this.forward.get(key)!;
    this.forward.delete(key);
    this.reverse.delete(value);
    return true;
  }

  deleteByValue(value: V): boolean {
    if (!this.reverse.has(value)) return false;
    const key = this.reverse.get(value)!;
    this.reverse.delete(value);
    this.forward.delete(key);
    return true;
  }

  get size(): number {
    return this.forward.size;
  }

  clear(): void {
    this.forward.clear();
    this.reverse.clear();
  }

  entries(): IterableIterator<[K, V]> {
    return this.forward.entries();
  }

  /**
   * Automatically called by JSON.stringify().
   * Serializes as an array of [K, V] pairs to preserve key/value types.
   */
  toJSON(): [K, V][] {
    return Array.from(this.forward.entries());
  }

  /**
   * Reconstructs a BiMap from a JSON string or parsed array of entries.
   */
  static fromJSON<K, V>(json: string | [K, V][]): BiMap<K, V> {
    const entries: [K, V][] = typeof json === 'string' ? JSON.parse(json) : json;
    return new BiMap<K, V>(entries);
  }
}
