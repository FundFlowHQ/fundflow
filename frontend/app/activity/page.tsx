'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { getPools, getAllApplications } from '@/lib/api';
import { GrantPool, Application } from '@/types';
import DeadlineBadge from '@/components/DeadlineBadge';

type ActivityItem =
  | { kind: 'pool'; id: string; sortKey: number; pool: GrantPool }
  | { kind: 'application'; id: string; sortKey: number; pool: GrantPool; app: Application };

/**
 * Platform-wide activity derived from real pool/application data.
 * Pools and applications have no on-chain timestamps in the API, so items
 * are ordered newest-first by id and no times are shown.
 */
export default function ActivityPage() {
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getPools().then(async (poolData) => {
      setPools(poolData);
      setApplications(await getAllApplications(poolData));
      setLoading(false);
    });
  }, []);

  const items = useMemo<ActivityItem[]>(() => {
    const poolById = new Map(pools.map((p) => [p.id, p]));
    const poolItems: ActivityItem[] = pools.map((pool) => ({
      kind: 'pool',
      id: `pool-${pool.id}`,
      // Interleave roughly by id: applications reference pools, so offset pools
      // slightly below applications with the same numeric id.
      sortKey: Number(pool.id) * 1000,
      pool,
    }));
    const appItems: ActivityItem[] = applications
      .filter((app) => poolById.has(app.pool_id))
      .map((app) => ({
        kind: 'application',
        id: `app-${app.id}`,
        sortKey: Number(app.pool_id) * 1000 + Number(app.id),
        pool: poolById.get(app.pool_id) as GrantPool,
        app,
      }));
    return [...poolItems, ...appItems].sort((a, b) => b.sortKey - a.sortKey);
  }, [pools, applications]);

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2">Activity</h1>
      <p className="text-sm text-gray-500 mb-8">
        Latest grant pools and applications across FundFlow, newest first.
      </p>

      {loading ? (
        <div className="flex flex-col gap-3">
          {Array(5).fill(0).map((_, i) => (
            <div key={i} className="h-20 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-20 text-gray-400 font-mono text-sm">
          No activity yet. <Link href="/pools/create" className="text-blue-500 hover:underline">Create the first pool →</Link>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {items.map((item) =>
            item.kind === 'pool' ? (
              <li key={item.id} className="p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 mb-1">
                  <p className="text-sm text-gray-500">
                    <span className="text-blue-500 font-mono text-xs uppercase tracking-widest mr-2">Pool</span>
                    <Link href={`/pools/${item.pool.id}`} className="font-semibold text-gray-900 dark:text-gray-50 hover:underline">
                      {item.pool.name}
                    </Link>{' '}
                    {item.pool.is_active ? 'is accepting applications' : 'is closed'}
                  </p>
                  <DeadlineBadge deadline={item.pool.deadline} />
                </div>
                <p className="text-sm text-gray-500 line-clamp-2">{item.pool.description}</p>
                <p className="text-xs font-mono text-gray-400 mt-2">
                  {(Number(item.pool.remaining_amount) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 0 })} XLM remaining · deadline{' '}
                  {new Date(item.pool.deadline * 1000).toLocaleDateString()}
                </p>
              </li>
            ) : (
              <li key={item.id} className="p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
                <p className="text-sm text-gray-500 mb-1">
                  <span className="text-blue-500 font-mono text-xs uppercase tracking-widest mr-2">Application</span>
                  <Link href={`/contributors/${item.app.applicant}`} className="font-mono text-blue-600 hover:underline">
                    {item.app.applicant.slice(0, 6)}…{item.app.applicant.slice(-6)}
                  </Link>{' '}
                  applied to{' '}
                  <Link href={`/pools/${item.pool.id}`} className="font-semibold text-gray-900 dark:text-gray-50 hover:underline">
                    {item.pool.name}
                  </Link>
                </p>
                <p className="text-sm text-gray-500 line-clamp-2">{item.app.proposal}</p>
                <p className="text-xs font-mono text-gray-400 mt-2">
                  {(Number(item.app.amount_requested) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 0 })} XLM requested · {item.app.votes} vote{item.app.votes !== 1 ? 's' : ''}
                  {item.app.is_approved ? ' · approved' : ''}
                </p>
              </li>
            )
          )}
        </ul>
      )}
    </div>
  );
}
