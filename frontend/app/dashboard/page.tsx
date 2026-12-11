'use client';
import { useEffect, useState } from 'react';
import RequireWallet from '@/components/RequireWallet';
import Link from 'next/link';
import { useWallet } from '@/lib/wallet';
import { getPools, saveEmailPreference } from '@/lib/api';
import CopyAddress from '@/components/CopyAddress';
import TransactionHistory from '@/components/TransactionHistory';
import { PoolStatusBadge } from '@/components/StatusBadge';
import { CountdownTimer } from '@/components/CountdownTimer';
import { SkeletonListRow } from '@/components/Skeleton';
import { StellarLink } from '@/components/StellarLink';
import { GrantPool } from '@/types';
import { downloadCsv, toCsv } from '@/lib/csv';
import { categoryForPool } from '@/lib/categories';

function DashboardPageInner() {
  const { address, isConnected, connect } = useWallet();
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!address) return;
    getPools().then((data) => {
      setPools(data.filter((p) => p.creator === address));
      setLoading(false);
    });
  }, [address]);

  const stats = {
    total: pools.length,
    active: pools.filter((p) => p.is_active).length,
    remainingXlm:
      pools.reduce((sum, p) => sum + Number(p.remaining_amount), 0) / 10_000_000,
    distributedXlm:
      pools.reduce(
        (sum, p) => sum + (Number(p.total_amount) - Number(p.remaining_amount)),
        0
      ) / 10_000_000,
  };

  async function handleSaveEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!address || !email) return;
    const result = await saveEmailPreference(address, email);
    setEmailStatus(
      result?.saved
        ? result.configured
          ? 'Saved. You will get email notifications for grant activity.'
          : 'Saved. Email sending is not configured on the backend yet, so notifications will start once it is.'
        : 'Could not save. Check the email address and try again.'
    );
  }

  if (!isConnected) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500 mb-4">Connect your wallet to view your dashboard</p>
        <button
          onClick={connect}
          className="px-6 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
        >
          Connect Freighter
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50">
            My dashboard
          </h1>
          {address && (
            <p className="text-sm font-mono text-gray-400 mt-1 flex items-center gap-2">
              <StellarLink address={address} className="text-gray-400 hover:text-blue-500" />
              <CopyAddress address={address} label="Copy my wallet address" />
            </p>
          )}
        </div>
        <Link
          href="/pools/create"
          className="px-4 py-2.5 min-h-[44px] bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 transition-colors inline-flex items-center justify-center"
        >
          + New pool
        </Link>
      </div>

      {!loading && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
          {[
            { label: 'My pools', value: String(stats.total) },
            { label: 'Active', value: String(stats.active) },
            {
              label: 'XLM remaining',
              value: stats.remainingXlm.toLocaleString('en-US', { maximumFractionDigits: 0 }),
            },
            {
              label: 'XLM distributed',
              value: stats.distributedXlm.toLocaleString('en-US', { maximumFractionDigits: 0 }),
            },
          ].map((s) => (
            <div
              key={s.label}
              className="p-4 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950"
            >
              <p className="text-xs font-mono text-gray-400 mb-1">{s.label}</p>
              <p className="font-semibold text-gray-900 dark:text-gray-50">{s.value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest">
          My grant pools
        </h2>
        <div className="flex gap-2">
          {address && (
            <Link
              href={`/contributors/${address}`}
              className="px-3 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors inline-flex items-center"
            >
              My contributor profile
            </Link>
          )}
          {pools.length > 0 && (
            <button
              onClick={() =>
                downloadCsv(
                  'fundflow-my-pools.csv',
                  toCsv(
                    ['pool_id', 'name', 'category', 'total_xlm', 'remaining_xlm', 'deadline', 'is_active'],
                    pools.map((pool) => [
                      pool.id,
                      pool.name,
                      categoryForPool(pool),
                      Number(pool.total_amount) / 10_000_000,
                      Number(pool.remaining_amount) / 10_000_000,
                      new Date(pool.deadline * 1000).toISOString(),
                      pool.is_active,
                    ])
                  )
                )
              }
              className="px-3 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              Export pools to CSV
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {Array(3)
            .fill(0)
            .map((_, i) => (
              <SkeletonListRow key={i} />
            ))}
        </div>
      ) : pools.length === 0 ? (
        <div className="text-center py-12 text-gray-400 font-mono text-sm border border-dashed border-gray-200 dark:border-gray-700 rounded-2xl">
          No pools yet.{' '}
          <Link href="/pools/create" className="text-blue-500 hover:underline">
            Create your first pool →
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {pools.map((pool) => (
            <Link key={pool.id} href={`/pools/${pool.id}`}>
              <div className="flex items-center justify-between gap-3 p-4 sm:p-5 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 hover:border-blue-200 dark:hover:border-blue-800 transition-colors">
                <div>
                  <p className="font-medium text-gray-900 dark:text-gray-50">{pool.name}</p>
                  <p className="text-sm text-gray-400 font-mono mt-0.5">
                    {(Number(pool.remaining_amount) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} XLM remaining
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <CountdownTimer deadline={pool.deadline} />
                  <PoolStatusBadge isActive={pool.is_active} />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {address && <TransactionHistory address={address} />}

      <section className="mt-10">
        <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-4">
          Email notifications
        </h2>
        <form onSubmit={handleSaveEmail} className="flex flex-col sm:flex-row gap-3">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            aria-label="Email for grant notifications"
            required
            className="flex-1 px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100"
          />
          <button
            type="submit"
            className="px-4 py-2.5 min-h-[44px] bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 transition-colors"
          >
            Save email
          </button>
        </form>
        <p className="text-xs text-gray-400 mt-2">
          Optional. Get notified about new applications, votes, and distributions.
        </p>
        {emailStatus && <p className="text-sm text-gray-500 mt-2">{emailStatus}</p>}
      </section>
    </div>
  );
}
export default function DashboardPage() {
  return (<RequireWallet message="Connect your wallet to view your dashboard"><DashboardPageInner /></RequireWallet>);
}
