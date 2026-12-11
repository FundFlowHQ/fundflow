'use client';
import { useEffect, useState } from 'react';
import { isWatched, toggleWatchlist, WATCHLIST_EVENT } from '@/lib/watchlist';
import Tooltip from '@/components/Tooltip';

/** Bookmark toggle for a pool, persisted in localStorage. */
export default function WatchButton({ poolId }: { poolId: number }) {
  const [watched, setWatched] = useState(false);

  useEffect(() => {
    const sync = () => setWatched(isWatched(poolId));
    sync();
    window.addEventListener(WATCHLIST_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_EVENT, sync);
  }, [poolId]);

  return (
    <Tooltip label={watched ? 'Watching this pool — click to remove it from your watchlist' : 'Watch this pool to find it quickly later'}>
    <button
      type="button"
      aria-pressed={watched}
      aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setWatched(toggleWatchlist(poolId));
      }}
      className={`inline-flex items-center justify-center w-11 h-11 min-h-[44px] rounded-lg border transition-colors ${
        watched
          ? 'bg-amber-50 border-amber-200 text-amber-600 dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-400'
          : 'border-gray-200 dark:border-gray-700 text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-900'
      }`}
    >
      <svg className="w-[18px] h-[18px]" fill={watched ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
      </svg>
    </button>
    </Tooltip>
  );
}
