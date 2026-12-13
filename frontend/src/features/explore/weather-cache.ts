/**
 * Last good payload kept in localStorage so a returning visitor paints the
 * weather tile immediately instead of waiting for the network.
 */
const CACHE_MAX_AGE = 6 * 60 * 60 * 1000;

export interface CachedValue<T> {
  data: T;
  savedAt: number;
}

/** Returns the cached value only when it is well-formed and not older than 6h. */
export function readCache<T>(
  key: string,
  valid: (data: unknown) => data is T,
): CachedValue<T> | null {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(key) ?? "null",
    ) as CachedValue<T> | null;
    if (!parsed || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > CACHE_MAX_AGE) return null;
    return valid(parsed.data) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() }));
  } catch {
    // Private mode or a full quota: the tile simply fetches every time.
  }
}
