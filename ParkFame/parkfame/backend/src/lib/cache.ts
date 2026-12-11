/** Tiny in-memory cache. Lists/stats are remembered until something is written (clearCache) or the TTL runs out. */
const store = new Map<string, { until: number; value: unknown }>();

export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.until > Date.now()) return hit.value as T;
  const value = await fn();
  if (store.size > 500) store.clear();
  store.set(key, { until: Date.now() + ttlMs, value });
  return value;
}

export const clearCache = () => store.clear();
