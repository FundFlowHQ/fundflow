'use client';

import { useMemo } from 'react';
import { Application, GrantPool } from '@/types';

/**
 * Platform-wide analytics from real pool/application data, drawn as
 * lightweight CSS bars (no chart dependency beyond what already ships).
 */
export default function GlobalAnalytics({
  pools,
  applications,
}: {
  pools: GrantPool[];
  applications: Application[];
}) {
  const byPool = useMemo(() => {
    return pools
      .map((pool) => {
        const apps = applications.filter((a) => a.pool_id === pool.id);
        return {
          id: pool.id,
          name: pool.name,
          applications: apps.length,
          votes: apps.reduce((sum, a) => sum + a.votes, 0),
          distributedXlm:
            (Number(pool.total_amount) - Number(pool.remaining_amount)) / 10_000_000,
          totalXlm: Number(pool.total_amount) / 10_000_000,
        };
      })
      .sort((a, b) => b.applications + b.votes - (a.applications + a.votes));
  }, [pools, applications]);

  const maxApps = Math.max(1, ...byPool.map((p) => p.applications));
  const maxDistributed = Math.max(1, ...byPool.map((p) => p.distributedXlm));

  if (pools.length === 0) return null;

  return (
    <div className="mt-8 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-4">
        Platform analytics
      </h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div>
          <p className="text-xs font-mono text-gray-400 mb-3">Applications per pool</p>
          <div className="flex flex-col gap-2">
            {byPool.map((pool) => (
              <div key={pool.id} className="flex items-center gap-2 text-xs">
                <span className="w-20 sm:w-28 shrink-0 truncate text-gray-500">{pool.name}</span>
                <div className="flex-1 h-4 rounded bg-gray-100 dark:bg-gray-900 overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded"
                    style={{ width: `${(pool.applications / maxApps) * 100}%` }}
                  />
                </div>
                <span className="font-mono text-gray-500 w-8 text-right">{pool.applications}</span>
              </div>
            ))}
          </div>
        </div>
        <div>
          <p className="text-xs font-mono text-gray-400 mb-3">XLM distributed per pool</p>
          <div className="flex flex-col gap-2">
            {byPool.map((pool) => (
              <div key={pool.id} className="flex items-center gap-2 text-xs">
                <span className="w-20 sm:w-28 shrink-0 truncate text-gray-500">{pool.name}</span>
                <div className="flex-1 h-4 rounded bg-gray-100 dark:bg-gray-900 overflow-hidden">
                  <div
                    className="h-full bg-green-500 rounded"
                    style={{ width: `${(pool.distributedXlm / maxDistributed) * 100}%` }}
                  />
                </div>
                <span className="font-mono text-gray-500 w-14 text-right">
                  {pool.distributedXlm.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="text-xs text-gray-400 mt-4">
        {applications.length} application{applications.length !== 1 ? 's' : ''} across{' '}
        {pools.length} pool{pools.length !== 1 ? 's' : ''}, derived from on-chain pool data.
      </p>
    </div>
  );
}
