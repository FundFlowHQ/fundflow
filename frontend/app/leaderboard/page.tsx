'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { getAllApplications, getLeaderboard, getPools, getProfiles, ContributorProfile } from '@/lib/api';
import GlobalAnalytics from '@/components/GlobalAnalytics';
import { categoryForPool } from '@/lib/categories';
import { Skeleton } from '@/components/Skeleton';
import { Application, GrantPool, LeaderboardEntry } from '@/types';

/**
 * Leaderboard: top funded builders (backend, derived from approved
 * on-chain applications) and most active pools (applications + votes),
 * plus platform analytics. All from real pool/application data.
 */
export default function LeaderboardPage() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<Record<string, ContributorProfile>>({});

  useEffect(() => {
    (async () => {
      const [leaderboard, poolData, profileData] = await Promise.all([
        getLeaderboard(),
        getPools(),
        getProfiles(),
      ]);
      setProfiles(Object.fromEntries(profileData.map((pr) => [pr.address, pr])));
      const apps = await getAllApplications(poolData);
      setEntries(leaderboard);
      setPools(poolData);
      setApplications(apps);
      setLoading(false);
    })();
  }, []);

  const activePools = useMemo(() => {
    return pools
      .map((pool) => {
        const apps = applications.filter((a) => a.pool_id === pool.id);
        return {
          pool,
          applications: apps.length,
          votes: apps.reduce((sum, a) => sum + a.votes, 0),
          funded: apps.filter((a) => a.is_approved).length,
        };
      })
      .sort((a, b) => b.applications + b.votes - (a.applications + a.votes))
      .slice(0, 5);
  }, [pools, applications]);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50">
          Contributor leaderboard
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Top builders ranked by XLM received from FundFlow grant pools
        </p>
      </div>

      {loading ? (
        <div className="border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden">
          <div className="hidden sm:grid grid-cols-12 gap-4 px-5 py-3 text-xs font-mono uppercase tracking-widest text-gray-400 bg-gray-50 dark:bg-gray-900">
            <div className="col-span-1">Rank</div>
            <div className="col-span-6">Builder</div>
            <div className="col-span-3 text-right">Total XLM</div>
            <div className="col-span-2 text-right">Grants</div>
          </div>
          {Array(5)
            .fill(0)
            .map((_, i) => (
              <div
                key={i}
                className={`px-5 py-4 ${
                  i !== 4 ? 'border-b border-gray-100 dark:border-gray-800' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <Skeleton className="w-6 h-4" />
                    <Skeleton className="w-6 h-6 rounded-md shrink-0" />
                    <Skeleton className="w-40 h-4" />
                  </div>
                  <div className="flex items-center gap-4">
                    <Skeleton className="w-24 h-4" />
                    <Skeleton className="w-16 h-4" />
                  </div>
                </div>
              </div>
            ))}
        </div>
      ) : entries.length === 0 ? (
        <div className="text-center py-20 text-gray-400 font-mono text-sm border border-dashed border-gray-200 dark:border-gray-700 rounded-2xl">
          No funded grants yet. Approved applications will appear here.
        </div>
      ) : (
        <div className="border border-gray-100 dark:border-gray-800 rounded-2xl overflow-hidden">
          <div className="hidden sm:grid grid-cols-12 gap-4 px-5 py-3 text-xs font-mono uppercase tracking-widest text-gray-400 bg-gray-50 dark:bg-gray-900">
            <div className="col-span-1">Rank</div>
            <div className="col-span-6">Builder</div>
            <div className="col-span-3 text-right">Total XLM</div>
            <div className="col-span-2 text-right">Grants</div>
          </div>
          {entries.map((entry, idx) => (
            <div
              key={entry.address}
              className={`px-5 py-4 ${
                idx !== entries.length - 1
                  ? 'border-b border-gray-100 dark:border-gray-800'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3 sm:gap-4">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <span className="text-sm font-semibold text-gray-500">#{idx + 1}</span>
                  {profiles[entry.address]?.github && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`https://github.com/${profiles[entry.address]?.github}.png?size=48`}
                      alt=""
                      width={24}
                      height={24}
                      className="w-6 h-6 rounded-md shrink-0"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                  )}
                  <span className="flex flex-col min-w-0">
                    <Link
                      href={`/contributors/${entry.address}`}
                      className="font-mono text-sm text-blue-600 hover:underline truncate"
                    >
                      {profiles[entry.address]?.name ||
                        `${entry.address.slice(0, 6)}...${entry.address.slice(-6)}`}
                    </Link>
                    {profiles[entry.address]?.github && (
                      <a
                        href={`https://github.com/${profiles[entry.address]?.github}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-gray-400 hover:underline truncate"
                        title="Self-declared GitHub username, not verified ownership"
                      >
                        @{profiles[entry.address]?.github}
                      </a>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 sm:gap-4 font-mono text-sm shrink-0">
                  <span className="text-gray-900 dark:text-gray-100">
                    {entry.totalReceived.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    XLM
                  </span>
                  <span className="text-gray-500">
                    {entry.grantCount} grant{entry.grantCount !== 1 ? 's' : ''}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && activePools.length > 0 && (
        <div className="mt-8">
          <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-4">
            Most active pools
          </h2>
          <div className="flex flex-col gap-3">
            {activePools.map(({ pool, applications: appCount, votes, funded }) => (
              <Link key={pool.id} href={`/pools/${pool.id}`}>
                <div className="flex items-center justify-between gap-3 sm:gap-4 p-4 sm:p-5 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
                  <div className="min-w-0">
                    <p className="font-medium text-gray-900 dark:text-gray-50 truncate">{pool.name}</p>
                    <p className="text-xs font-mono text-gray-400 mt-0.5">
                      {categoryForPool(pool)} · {appCount} application{appCount !== 1 ? 's' : ''} ·{' '}
                      {votes} vote{votes !== 1 ? 's' : ''} · {funded} funded
                    </p>
                  </div>
                  <span className="font-mono text-sm text-gray-500 shrink-0">
                    {(Number(pool.remaining_amount) / 10_000_000).toLocaleString('en-US', {
                      maximumFractionDigits: 0,
                    })}{' '}
                    XLM left
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {!loading && <GlobalAnalytics pools={pools} applications={applications} />}
    </div>
  );
}
