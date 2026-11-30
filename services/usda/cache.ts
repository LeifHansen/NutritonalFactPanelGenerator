/**
 * Minimal TTL cache. The default is in-process memory, which is enough for a single
 * self-hosted instance. A shared implementation (for example a Postgres table) can be swapped in
 * behind the same interface before running more than one instance.
 */
export interface TtlCache {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T, ttlMs: number): void;
}

export class MemoryCache implements TtlCache {
  private store = new Map<string, { value: unknown; expires: number }>();
  constructor(private maxEntries = 1000, private now: () => number = Date.now) {}
  get<T>(key: string): T | undefined {
    const e = this.store.get(key);
    if (!e) return undefined;
    if (e.expires <= this.now()) {
      this.store.delete(key);
      return undefined;
    }
    // refresh LRU order
    this.store.delete(key);
    this.store.set(key, e);
    return e.value as T;
  }
  set<T>(key: string, value: T, ttlMs: number): void {
    this.store.delete(key);
    this.store.set(key, { value, expires: this.now() + ttlMs });
    while (this.store.size > this.maxEntries) {
      const oldest = this.store.keys().next().value as string;
      this.store.delete(oldest);
    }
  }
}
