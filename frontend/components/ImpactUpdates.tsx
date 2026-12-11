'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getImpactUpdates, postImpactUpdate, ImpactUpdate } from '@/lib/api';
import { useWallet } from '@/lib/wallet';

/** Impact/progress updates on one application. Stored on the
 *  backend and persisted to Postgres when DATABASE_URL is
 *  configured, so they survive backend restarts. */
export default function ImpactUpdates({ appId, applicant }: { appId: number; applicant: string }) {
  const { address, isConnected, connect } = useWallet();
  const [updates, setUpdates] = useState<ImpactUpdate[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { getImpactUpdates(appId).then(setUpdates); }, [appId]);

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    if (!address || !title.trim() || !body.trim()) return;
    const saved = await postImpactUpdate(appId, address, title.trim(), body.trim());
    if (!saved) { setError('Could not post update. Try again.'); return; }
    setUpdates((p) => [...p, saved]); setTitle(''); setBody(''); setError(null);
  }
  const inputCls = 'w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100';
  return (
    <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
      <h3 className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-3">Impact updates ({updates.length})</h3>
      {updates.length === 0 ? <p className="text-sm text-gray-400 mb-3">No impact updates yet.</p> : (
        <ul className="flex flex-col gap-3 mb-3">{updates.map((u) => (
          <li key={u.id} className="text-sm">
            <span className="font-medium text-gray-900 dark:text-gray-50">{u.title}</span>{' '}
            <Link href={`/contributors/${u.author}`} className="font-mono text-blue-600 hover:underline">{u.author.slice(0, 6)}…{u.author.slice(-6)}</Link>{' '}
            <span className="text-xs text-gray-400">{new Date(u.createdAt).toLocaleString()}</span>
            <p className="text-gray-600 dark:text-gray-300 whitespace-pre-wrap break-words">{u.body}</p>
          </li>))}</ul>
      )}
      {isConnected && address === applicant ? (
        <form onSubmit={handlePost} className="flex flex-col gap-2">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Update title" aria-label="Impact update title" maxLength={120} className={inputCls} />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What did you ship / what impact did it have?" aria-label="Impact update" maxLength={2000} rows={3} className={inputCls} />
          <button type="submit" disabled={!title.trim() || !body.trim()} className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 self-start">Post impact update</button>
        </form>
      ) : !isConnected ? (
        <button onClick={connect} className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700">Connect wallet</button>
      ) : <p className="text-xs text-gray-400">Only the applicant can post impact updates here.</p>}
      {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
    </div>
  );
}
