'use client';
import { useEffect, useState } from 'react';
import RequireWallet from '@/components/RequireWallet';
import Link from 'next/link';
import { useWallet } from '@/lib/wallet';
import { getPools, getModeration, moderationAction, ModerationState } from '@/lib/api';
import { GrantPool } from '@/types';

/**
 * Admin / moderation dashboard. UI-level moderation only: hiding a pool
 * or application removes it from FundFlow listings; on-chain data is
 * untouched. Actions are accepted by the backend only from the wallet
 * matching ADMIN_ADDRESS (soft gate — no signature auth yet).
 */
function AdminPageInner() {
  const { address, isConnected, connect } = useWallet();
  const [pools, setPools] = useState<GrantPool[]>([]);
  const [mod, setMod] = useState<ModerationState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState<string | null>(null);
  const expectedAdmin = process.env.NEXT_PUBLIC_ADMIN_ADDRESS;

  const reload = () => { getPools().then(setPools); getModeration().then(setMod); };
  useEffect(reload, []);

  async function act(kind: 'pool' | 'application', targetId: number, action: 'hide' | 'unhide' | 'resolve') {
    if (!address || acting) return; // in-flight guard
    const key = `${kind}-${targetId}-${action}`;
    setActing(key);
    setError(null);
    try {
      const result = await moderationAction({ admin: address, kind, targetId, action });
      if (!result) { setError('Action rejected. Connect the wallet matching ADMIN_ADDRESS on the backend.'); return; }
      setMod(result);
    } finally {
      setActing(null);
    }
  }

  if (!isConnected) {
    return (
      <div className="max-w-xl mx-auto text-center py-16">
        <h1 className="text-2xl font-semibold mb-3">Admin</h1>
        <p className="text-sm text-gray-500 mb-6">Connect the admin wallet to review flags and hide spam from listings.</p>
        <button onClick={connect} className="px-5 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl">Connect Freighter</button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold mb-2">Admin / moderation</h1>
      <p className="text-sm text-gray-500 mb-6">
        Hiding is UI-level only — on-chain pools and applications cannot be deleted here.
        {expectedAdmin && address !== expectedAdmin && ' The connected wallet does not match NEXT_PUBLIC_ADMIN_ADDRESS.'}
        {mod && !mod.adminConfigured && ' ADMIN_ADDRESS is not configured on the backend, so actions will be rejected.'}
      </p>
      {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}

      <h2 className="font-semibold mt-6 mb-3">Flagged items</h2>
      {!mod || mod.flags.length === 0 ? <p className="text-sm text-gray-500">No flags yet.</p> : (
        <ul className="flex flex-col gap-2">
          {mod.flags.map((f) => (
            <li key={f.id} className="p-4 rounded-xl border border-gray-100 dark:border-gray-800 text-sm break-words">
              <span className="font-mono">{f.kind} #{f.targetId}</span> — {f.reason}
              <span className="text-gray-400"> · by {typeof f.reporter === 'string' && f.reporter.length > 8 ? `${f.reporter.slice(0, 4)}…${f.reporter.slice(-4)}` : 'unknown'} · {f.resolved ? 'resolved' : 'open'}</span>
              <span className="flex flex-wrap gap-2 mt-2">
                <button disabled={acting !== null} onClick={() => act(f.kind, f.targetId, 'hide')} className="px-3 py-1.5 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700">Hide</button>
                <button disabled={acting !== null} onClick={() => act(f.kind, f.targetId, 'unhide')} className="px-3 py-1.5 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700">Unhide</button>
                <button disabled={acting !== null} onClick={() => act(f.kind, f.targetId, 'resolve')} className="px-3 py-1.5 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700">Resolve</button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <h2 className="font-semibold mt-8 mb-3">Pools</h2>
      <ul className="flex flex-col gap-2">
        {pools.map((pool) => {
          const hidden = mod?.hiddenPools.includes(pool.id);
          return (
            <li key={pool.id} className="p-4 rounded-xl border border-gray-100 dark:border-gray-800 text-sm flex flex-wrap items-center gap-3 justify-between">
              <span><Link href={`/pools/${pool.id}`} className="font-medium hover:underline">{pool.name}</Link>
                <span className="text-gray-400"> · #{pool.id}{hidden ? ' · hidden' : ''}</span></span>
              <button disabled={acting !== null} onClick={() => act('pool', pool.id, hidden ? 'unhide' : 'hide')}
                className="px-3 py-1.5 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700">
                {hidden ? 'Unhide' : 'Hide'}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function AdminPage() {
  return (<RequireWallet message="Connect the admin wallet to continue"><AdminPageInner /></RequireWallet>);
}
