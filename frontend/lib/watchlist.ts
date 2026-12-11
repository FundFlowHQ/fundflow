const WATCHLIST_KEY = 'fundflow-watchlist';
const RECENT_KEY = 'fundflow-recently-viewed';
export const WATCHLIST_EVENT = 'fundflow-watchlist-changed';

function readIds(key: string): number[] {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    // Coerce: older builds could persist string ids, which then
    // never matched numeric pool ids with includes().
    return [
      ...new Set(
        parsed
          .map((n) => Number(n))
          .filter((n) => Number.isSafeInteger(n) && n > 0)
      ),
    ];
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: number[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(ids));
    window.dispatchEvent(new Event(WATCHLIST_EVENT));
  } catch {
    // localStorage unavailable (private mode etc.) — feature just no-ops.
  }
}

export function getWatchlist(): number[] {
  return readIds(WATCHLIST_KEY);
}

export function isWatched(poolId: number): boolean {
  return getWatchlist().includes(poolId);
}

/** Toggle a pool in the watchlist; returns the new watched state. */
export function toggleWatchlist(poolId: number): boolean {
  const ids = getWatchlist();
  const next = ids.includes(poolId) ? ids.filter((id) => id !== poolId) : [poolId, ...ids];
  writeIds(WATCHLIST_KEY, next);
  return next.includes(poolId);
}

export function clearWatchlist() {
  writeIds(WATCHLIST_KEY, []);
}

export function getRecentlyViewed(): number[] {
  return readIds(RECENT_KEY);
}

export function recordRecentlyViewed(poolId: number) {
  const ids = [poolId, ...getRecentlyViewed().filter((id) => id !== poolId)].slice(0, 8);
  writeIds(RECENT_KEY, ids);
}

export function clearRecentlyViewed() {
  writeIds(RECENT_KEY, []);
}
