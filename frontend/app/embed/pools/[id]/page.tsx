'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getPool, getModeration } from '@/lib/api';
import CurrencyValue from '@/components/CurrencyValue';
import { isNativeXlmPool } from '@/lib/stellar';
import { GrantPool } from '@/types';

/** Minimal embeddable pool card for other websites (iframe). */
export default function EmbedPoolPage() {
  const params = useParams();
  const rawId = typeof params.id === 'string' ? params.id : '';
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const [pool, setPool] = useState<GrantPool | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // Reset on id change and ignore stale responses, so navigating
    // between embeds never flashes the previous pool.
    let cancelled = false;
    setPool(null);
    setLoaded(false);
    if (!Number.isSafeInteger(id) || id <= 0) {
      setLoaded(true);
      return;
    }
    Promise.all([getPool(id), getModeration()]).then(([p, mod]) => {
      if (cancelled) return;
      // Moderation-hidden pools do not render in embeds. A failed
      // moderation fetch fails open (pool shown), as in listings.
      const hidden = mod?.hiddenPools.map(Number).includes(id);
      setPool(hidden ? null : p);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!loaded) return <p className="text-sm text-gray-500 p-4">Loading pool…</p>;
  if (!pool) return <p className="text-sm text-gray-500 p-4">Pool not found on FundFlow.</p>;
  const amount = Number(pool.remaining_amount) / 10_000_000;
  const native = isNativeXlmPool(pool);

  return (
    <div className="w-full max-w-sm mx-auto p-4 sm:p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
      <p className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-2">FundFlow grant pool</p>
      <h1 className="font-semibold text-lg mb-1 break-words">{pool.name}</h1>
      <p className="text-sm text-gray-500 line-clamp-3 mb-4">{pool.description}</p>
      <p className="text-sm font-mono mb-4">
        {amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
        {native ? 'XLM' : 'tokens'} left
        {native && <CurrencyValue xlm={amount} />}
      </p>
      <a href={`/pools/${pool.id}`} target="_blank" rel="noopener noreferrer"
        className="inline-flex px-4 py-2 min-h-[44px] items-center bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700">
        View / apply on FundFlow
      </a>
    </div>
  );
}
