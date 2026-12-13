'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { getPools, getAllApplications } from '@/lib/api';
import { GrantPool } from '@/types';
import Tooltip from '@/components/Tooltip';

interface ContributorHit {
  address: string;
  applications: number;
}

/**
 * Navbar search across pools (name/description) and contributors
 * (wallet address, derived from real pool creators + applicants).
 * Data is fetched lazily on first focus, once.
 */
export default function GlobalSearch({ onNavigate, widthClass = 'w-full sm:w-56' }: { onNavigate?: () => void; widthClass?: string }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [contributors, setContributors] = useState<ContributorHit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const loadingRef = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);

  async function ensureLoaded() {
    if (loaded || loadingRef.current) return;
    loadingRef.current = true;
    const poolData = await getPools();
    setPools(poolData);
    const apps = await getAllApplications(poolData);
    const counts = new Map<string, number>();
    for (const pool of poolData) counts.set(pool.creator, counts.get(pool.creator) ?? 0);
    for (const app of apps) counts.set(app.applicant, (counts.get(app.applicant) ?? 0) + 1);
    setContributors(
      [...counts.entries()].map(([address, applications]) => ({ address, applications }))
    );
    // Only cache a non-empty result: an empty response usually means
    // the backend was asleep, so allow the next focus to retry.
    if (poolData.length > 0) setLoaded(true);
    loadingRef.current = false;
  }

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const q = query.trim().toLowerCase();
  const poolHits = q
    ? pools.filter((p) => `${p.name} ${p.description}`.toLowerCase().includes(q)).slice(0, 5)
    : [];
  const contributorHits = q
    ? contributors.filter((c) => c.address.toLowerCase().includes(q)).slice(0, 5)
    : [];
  const showResults = open && q.length > 0;

  function close() {
    setOpen(false);
    setQuery('');
    onNavigate?.();
  }

  return (
    <div ref={boxRef} className={`relative ${widthClass}`}>
      <Tooltip label="Search grant pools and contributors" position="bottom" className="w-full">
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          ensureLoaded();
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          // First Escape closes the dropdown and keeps the query; a second
          // one clears it. preventDefault stops the browser's own clearing
          // of a search input on Escape.
          if (showResults) {
            e.preventDefault();
            setOpen(false);
          } else if (query) {
            e.preventDefault();
            setQuery('');
          }
        }}
        placeholder="Search pools, contributors…"
        aria-label="Search pools and contributors"
        className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100 outline-none focus:border-blue-400 transition-colors"
      />
      </Tooltip>
      {showResults && (
        <div className="absolute left-0 right-0 sm:right-auto sm:w-80 top-full mt-2 z-50 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 shadow-lg overflow-hidden">
          {!loaded ? (
            <p className="px-4 py-3 text-sm text-gray-400">Searching…</p>
          ) : poolHits.length === 0 && contributorHits.length === 0 ? (
            <p className="px-4 py-3 text-sm text-gray-400">No matches for “{query.trim()}”.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto py-2">
              {poolHits.length > 0 && (
                <>
                  <p className="px-4 pt-2 pb-1 text-xs font-mono uppercase tracking-widest text-gray-400">Pools</p>
                  {poolHits.map((pool) => (
                    <Link
                      key={pool.id}
                      href={`/pools/${pool.id}`}
                      onClick={close}
                      className="flex items-center min-h-[44px] px-4 py-2 hover:bg-gray-50 dark:hover:bg-gray-900"
                    >
                      <span className="block text-sm font-medium text-gray-900 dark:text-gray-50">{pool.name}</span>
                      <span className="block text-xs text-gray-400 truncate">{pool.description}</span>
                    </Link>
                  ))}
                </>
              )}
              {contributorHits.length > 0 && (
                <>
                  <p className="px-4 pt-2 pb-1 text-xs font-mono uppercase tracking-widest text-gray-400">Contributors</p>
                  {contributorHits.map((c) => (
                    <Link
                      key={c.address}
                      href={`/contributors/${c.address}`}
                      onClick={close}
                      className="flex items-center min-h-[44px] px-4 py-2 hover:bg-gray-50 dark:hover:bg-gray-900"
                    >
                      <span className="block text-sm font-mono text-gray-900 dark:text-gray-50">
                        {c.address.slice(0, 8)}…{c.address.slice(-6)}
                      </span>
                      <span className="block text-xs text-gray-400">
                        {c.applications} application{c.applications !== 1 ? 's' : ''}
                      </span>
                    </Link>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
