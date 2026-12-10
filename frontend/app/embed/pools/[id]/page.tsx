'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getPool } from '@/lib/api';
import CurrencyValue from '@/components/CurrencyValue';
import { GrantPool } from '@/types';

/** Minimal embeddable pool card for other websites (iframe). */
export default function EmbedPoolPage() {
  const params = useParams();
  const id = Number(params.id);
  const [pool, setPool] = useState<GrantPool | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (Number.isInteger(id) && id > 0) getPool(id).then((p) => { setPool(p); setLoaded(true); });
    else setLoaded(true);
  }, [id]);

  if (!loaded) return <p className="text-sm text-gray-500 p-4">Loading pool…</p>;
  if (!pool) return <p className="text-sm text-gray-500 p-4">Pool not found on FundFlow.</p>;
  const xlm = Number(pool.remaining_amount) / 10_000_000;

  return (
    <div className="max-w-sm mx-auto p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
      <p className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-2">FundFlow grant pool</p>
      <h1 className="font-semibold text-lg mb-1">{pool.name}</h1>
      <p className="text-sm text-gray-500 line-clamp-3 mb-4">{pool.description}</p>
      <p className="text-sm font-mono mb-4">
        {xlm.toFixed(0)} XLM left<CurrencyValue xlm={xlm} />
      </p>
      <a href={`/pools/${pool.id}`} target="_blank" rel="noopener noreferrer"
        className="inline-flex px-4 py-2 min-h-[44px] items-center bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700">
        View / apply on FundFlow
      </a>
    </div>
  );
}
