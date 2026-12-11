'use client';
import { useCallback, useEffect, useState } from 'react';
import { HORIZON_URL } from '@/lib/stellar';

interface HorizonOperation {
  id: string;
  type: string;
  created_at: string;
  transaction_hash: string;
  from?: string;
  to?: string;
  amount?: string;
  asset_code?: string;
  asset_type?: string;
  starting_balance?: string;
  funder?: string;
  account?: string;
}

const PAGE_SIZE = 10;

function humanizeType(type: string): string {
  return type
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

export default function TransactionHistory({ address }: { address: string }) {
  const [ops, setOps] = useState<HorizonOperation[]>([]);
  const [nextUrl, setNextUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (url: string, append: boolean) => {
      try {
        const res = await fetch(url);
        if (res.status === 404) {
          setError('No Stellar account found for this wallet on testnet yet.');
          setOps([]);
          setNextUrl(null);
          return;
        }
        if (!res.ok) throw new Error(`Horizon returned ${res.status}`);
        const json = await res.json();
        const records: HorizonOperation[] = json._embedded?.records ?? [];
        setOps((prev) => (append ? [...prev, ...records] : records));
        setNextUrl(records.length === PAGE_SIZE ? json._links?.next?.href ?? null : null);
        setError(null);
      } catch {
        setError('Could not load transaction history from Horizon.');
      }
    },
    []
  );

  useEffect(() => {
    setLoading(true);
    load(
      `${HORIZON_URL}/accounts/${address}/operations?limit=${PAGE_SIZE}&order=desc`,
      false
    ).finally(() => setLoading(false));
  }, [address, load]);

  async function loadMore() {
    if (!nextUrl) return;
    setLoadingMore(true);
    await load(nextUrl, true);
    setLoadingMore(false);
  }

  return (
    <section className="mt-10">
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-4">
        Transaction history
      </h2>
      {loading ? (
        <p className="text-sm text-gray-400 animate-pulse">Loading transactions…</p>
      ) : error ? (
        <p className="text-sm text-gray-400">{error}</p>
      ) : ops.length === 0 ? (
        <p className="text-sm text-gray-400">No transactions yet for this wallet.</p>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {ops.map((op) => {
              const incoming = op.to === address || op.account === address;
              const amount = op.amount ?? op.starting_balance;
              const asset = op.asset_type === 'native' || !op.asset_code ? 'XLM' : op.asset_code;
              return (
                <a
                  key={op.id}
                  href={`https://stellar.expert/explorer/testnet/tx/${op.transaction_hash}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-3 sm:gap-4 p-4 rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 hover:border-blue-200 dark:hover:border-blue-800 transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-gray-50">
                      {humanizeType(op.type)}
                    </p>
                    <p className="text-xs font-mono text-gray-400 mt-0.5">
                      {new Date(op.created_at).toLocaleString()} ·{' '}
                      {op.transaction_hash.slice(0, 8)}…{op.transaction_hash.slice(-6)}
                    </p>
                  </div>
                  {amount && (
                    <span
                      className={`text-sm font-mono ${
                        incoming ? 'text-green-600 dark:text-green-400' : 'text-gray-900 dark:text-gray-100'
                      }`}
                    >
                      {incoming ? '+' : ''}
                      {Number(amount).toLocaleString('en-US', { maximumFractionDigits: 7 })} {asset}
                    </span>
                  )}
                </a>
              );
            })}
          </div>
          {nextUrl && (
            <button
              onClick={loadMore}
              disabled={loadingMore}
              className="mt-4 px-4 py-2.5 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 transition-colors"
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
