'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { getPools, getXlmPrice, getModeration } from '@/lib/api';
import CurrencyValue from '@/components/CurrencyValue';
import { CountdownTimer } from '@/components/CountdownTimer';
import { SkeletonCard } from '@/components/Skeleton';
import { PoolStatusBadge } from '@/components/StatusBadge';
import { GrantPool } from '@/types';
import { POOL_CATEGORIES, PoolCategory, categoryForPool } from '@/lib/categories';
import WatchButton from '@/components/WatchButton';
import DeadlineBadge from '@/components/DeadlineBadge';
import Tooltip from '@/components/Tooltip';
import { getWatchlist, getRecentlyViewed, WATCHLIST_EVENT } from '@/lib/watchlist';
import { NATIVE_XLM_TOKEN_ID as NATIVE_XLM_TOKEN } from '@/lib/stellar';


type StatusFilter = 'all' | 'active' | 'closed';
type SortBy = 'newest' | 'most-funded' | 'deadline';

export default function PoolsPage() {
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [xlmUsd, setXlmUsd] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [minXlm, setMinXlm] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [category, setCategory] = useState<'all' | PoolCategory>('all');
  const [watchOnly, setWatchOnly] = useState(false);
  const [watchlist, setWatchlist] = useState<number[]>([]);
  const [recentIds, setRecentIds] = useState<number[]>([]);
  const [hiddenPools, setHiddenPools] = useState<number[]>([]);

  useEffect(() => {
    const sync = () => {
      setWatchlist(getWatchlist());
      setRecentIds(getRecentlyViewed());
    };
    sync();
    window.addEventListener(WATCHLIST_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_EVENT, sync);
  }, []);

  useEffect(() => {
    getPools().then((data) => {
      setPools(data);
      setLoading(false);
    });
    // Reflector XLM/USD via backend; null simply hides USD estimates.
    getXlmPrice().then((price) => setXlmUsd(price?.priceUsd ?? null));
    getModeration().then((m) => { if (m) setHiddenPools(m.hiddenPools); });
  }, []);

  const stats = useMemo(() => {
    const active = pools.filter((p) => p.is_active).length;
    const remainingXlm = pools
      .filter((p) => p.token === NATIVE_XLM_TOKEN)
      .reduce((sum, p) => sum + Number(p.remaining_amount) / 10_000_000, 0);
    return { total: pools.length, active, remainingXlm };
  }, [pools]);

  const visiblePools = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = Number(minXlm) || 0;
    const filtered = pools.filter((pool) => {
      if (hiddenPools.includes(pool.id)) return false;
      if (q && !`${pool.name} ${pool.description}`.toLowerCase().includes(q)) return false;
      if (status === 'active' && !pool.is_active) return false;
      if (status === 'closed' && pool.is_active) return false;
      if (category !== 'all' && categoryForPool(pool) !== category) return false;
      if (watchOnly && !watchlist.includes(pool.id)) return false;
      if (Number(pool.remaining_amount) / 10_000_000 < min) return false;
      return true;
    });
    return [...filtered].sort((a, b) => {
      if (sortBy === 'most-funded') return Number(b.remaining_amount) - Number(a.remaining_amount);
      if (sortBy === 'deadline') return a.deadline - b.deadline;
      return b.id - a.id; // newest
    });
  }, [pools, search, status, minXlm, sortBy, category, watchOnly, watchlist, hiddenPools]);

  const hasFilters = search !== '' || status !== 'all' || minXlm !== '' || category !== 'all' || watchOnly;
  const recentPools = recentIds
    .map((id) => pools.find((p) => p.id === id))
    .filter((p): p is GrantPool => Boolean(p))
    .slice(0, 4);
  const inputClasses =
    'px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100';

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50">
            Grant pools
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Active funding pools on Stellar
          </p>
        </div>
        <Link
          href="/pools/create"
          className="px-4 py-2.5 min-h-[44px] bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 transition-colors inline-flex items-center justify-center"
        >
          + Create pool
        </Link>
      </div>

      {!loading && pools.length > 0 && (
        <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3 sm:gap-4 mb-6">
          {[
            { label: 'Total pools', value: String(stats.total) },
            { label: 'Active pools', value: String(stats.active) },
            {
              label: 'XLM remaining',
              value: `${stats.remainingXlm.toLocaleString('en-US', { maximumFractionDigits: 0 })}${
                xlmUsd !== null
                  ? ` ≈ $${(stats.remainingXlm * xlmUsd).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                  : ''
              }`,
            },
          ].map((s) => (
            <div key={s.label} className="p-4 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
              <p className="text-xs font-mono text-gray-400 mb-1">{s.label}</p>
              <p className="font-semibold text-gray-900 dark:text-gray-50">{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {!loading && recentPools.length > 0 && (
        <div className="mb-6">
          <h2 className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-2">Recently viewed</h2>
          <div className="flex flex-wrap gap-2">
            {recentPools.map((pool) => (
              <Link
                key={pool.id}
                href={`/pools/${pool.id}`}
                className="inline-flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 text-sm hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
              >
                {pool.name}
                <DeadlineBadge deadline={pool.deadline} />
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search pools by name or description…"
          aria-label="Search pools"
          className={`${inputClasses} flex-1 min-w-0 w-full sm:w-auto`}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          aria-label="Filter by status"
          className={inputClasses}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="closed">Closed</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as 'all' | PoolCategory)}
          aria-label="Filter by category"
          className={inputClasses}
        >
          <option value="all">All categories</option>
          {POOL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          min="0"
          value={minXlm}
          onChange={(e) => setMinXlm(e.target.value)}
          placeholder="Min XLM left"
          aria-label="Minimum XLM remaining"
          className={`${inputClasses} sm:w-36`}
        />
        <button
          type="button"
          aria-pressed={watchOnly}
          onClick={() => setWatchOnly((v) => !v)}
          className={`${inputClasses} ${watchOnly ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800' : ''}`}
        >
          ★ Watchlist{watchlist.length > 0 ? ` (${watchlist.length})` : ''}
        </button>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
          aria-label="Sort pools"
          className={inputClasses}
        >
          <option value="newest">Newest first</option>
          <option value="most-funded">Most funded</option>
          <option value="deadline">Deadline soonest</option>
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array(6)
            .fill(0)
            .map((_, i) => (
              <SkeletonCard key={i} />
            ))}
        </div>
      ) : pools.length === 0 ? (
        <div className="text-center py-20 text-gray-400 font-mono text-sm">
          No pools found. Be the first to create one!
        </div>
      ) : visiblePools.length === 0 ? (
        <div className="text-center py-20 text-gray-400 font-mono text-sm">
          <p>No pools match your filters.</p>
          {hasFilters && (
            <button
              onClick={() => {
                setSearch('');
                setStatus('all');
                setMinXlm('');
                setCategory('all');
                setWatchOnly(false);
              }}
              className="mt-3 text-blue-500 hover:underline min-h-[44px]"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visiblePools.map((pool) => (
            <Link key={pool.id} href={`/pools/${pool.id}`}>
              <div className="p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 hover:border-blue-200 dark:hover:border-blue-800 transition-colors cursor-pointer h-full">
                <div className="flex items-center justify-between mb-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950 border border-blue-100 dark:border-blue-900 flex items-center justify-center text-blue-500 font-semibold">
                    {(pool.name?.trim()?.[0] ?? '?').toUpperCase()}
                  </div>
                  <div className="flex items-center gap-2">
                    <DeadlineBadge deadline={pool.deadline} />
                    <PoolStatusBadge isActive={pool.is_active} />
                    <WatchButton poolId={pool.id} />
                  </div>
                </div>
                <h3 className="font-semibold text-gray-900 dark:text-gray-50 mb-1 break-words">{pool.name}</h3>
                <Tooltip label={`Category: ${categoryForPool(pool)} — derived from the pool name and description`} className="mb-2">
                  <span className="inline-block text-xs px-2 py-0.5 rounded-full border font-mono bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-900">
                    {categoryForPool(pool)}
                  </span>
                </Tooltip>
                <p className="text-sm text-gray-500 line-clamp-2 mb-4">{pool.description}</p>
                <div className="flex flex-wrap justify-between items-center text-xs font-mono text-gray-400 gap-x-4 gap-y-1">
                  <span>
                    {(Number(pool.remaining_amount) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} XLM left
                    {pool.token === NATIVE_XLM_TOKEN && (
                      <CurrencyValue xlm={Number(pool.remaining_amount) / 10_000_000} />
                    )}
                  </span>
                  <CountdownTimer deadline={pool.deadline} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
