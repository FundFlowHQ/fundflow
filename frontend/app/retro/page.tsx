'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getRetroNominations, addRetroNomination, getPools, getAllApplications, RetroNomination } from '@/lib/api';
import { useWallet } from '@/lib/wallet';
import { Application } from '@/types';

/**
 * Retroactive funding round (Optimism-style): nominate work that is
 * already done and had impact. Nominations are stored on the
 * backend (Postgres when DATABASE_URL is configured); there is no
 * automatic payout — a pool creator
 * would still fund/distribute through the normal pool flow.
 */
export default function RetroPage() {
  const { address, isConnected, connect } = useWallet();
  const [nominations, setNominations] = useState<RetroNomination[]>([]);
  const [funded, setFunded] = useState<Application[]>([]);
  const [title, setTitle] = useState(''); const [description, setDescription] = useState('');
  const [link, setLink] = useState(''); const [beneficiary, setBeneficiary] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    getRetroNominations().then(setNominations);
    getPools().then(async (pools) => {
      const apps = await getAllApplications(pools);
      setFunded(apps.filter((a) => a.is_approved));
    });
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) return;
    const saved = await addRetroNomination({ nominator: address, title: title.trim(), description: description.trim(), link: link.trim() || undefined, beneficiary: beneficiary.trim() || address });
    if (saved) { setNominations((p) => [saved, ...p]); setTitle(''); setDescription(''); setLink(''); setBeneficiary(''); setStatus('Nomination added.'); }
    else setStatus('Could not add nomination. Check the beneficiary address and link.');
  }
  const inputCls = 'w-full px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100';
  return (
    <div>
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2">Retroactive funding</h1>
      <p className="text-sm text-gray-500 mb-6">Nominate completed work that already created impact. Nominations are stored on the backend and persisted to Postgres when configured (they survive backend restarts) and do not pay out automatically — funding still happens through grant pools.</p>
      {isConnected ? (
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950 flex flex-col gap-3 mb-6">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Project / work title" aria-label="Title" maxLength={120} className={inputCls} />
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What was built and what impact did it have?" aria-label="Description" maxLength={1000} rows={3} className={inputCls} />
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Link to work (https://…)" aria-label="Link" className={inputCls} />
          <input value={beneficiary} onChange={(e) => setBeneficiary(e.target.value)} placeholder="Beneficiary Stellar address (blank = you)" aria-label="Beneficiary address" className={inputCls} />
          <button type="submit" disabled={!title.trim() || !description.trim()} className="px-4 py-2.5 min-h-[44px] bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 disabled:opacity-50 self-start">Nominate</button>
          {status && <p className="text-sm text-gray-500">{status}</p>}
        </form>
      ) : (
        <button onClick={connect} className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 mb-6">Connect wallet to nominate</button>
      )}
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-3">Nominations ({nominations.length})</h2>
      {nominations.length === 0 ? <p className="text-sm text-gray-400 mb-6">No nominations yet.</p> : (
        <div className="flex flex-col gap-3 mb-8">{nominations.map((n) => (
          <div key={n.id} className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900">
            <p className="font-medium text-gray-900 dark:text-gray-50 break-words">{n.title}</p>
            <p className="text-sm text-gray-500 whitespace-pre-wrap break-words">{n.description}</p>
            <p className="text-xs font-mono text-gray-400 mt-2">
              Beneficiary <Link href={`/contributors/${n.beneficiary}`} className="text-blue-600 hover:underline">{n.beneficiary.slice(0, 6)}…{n.beneficiary.slice(-6)}</Link>
              {n.link && <> · <a href={n.link} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">View work</a></>}
            </p>
          </div>))}</div>
      )}
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-3">Already funded on FundFlow ({funded.length})</h2>
      {funded.length === 0 ? <p className="text-sm text-gray-400">No approved applications yet.</p> : (
        <ul className="flex flex-col gap-2 text-sm">{funded.map((a) => (
          <li key={a.id}><Link href={`/pools/${a.pool_id}`} className="text-blue-600 hover:underline">Pool #{a.pool_id}</Link> — {a.proposal.slice(0, 100)} ({(Number(a.amount_requested) / 10_000_000).toLocaleString()} XLM)</li>
        ))}</ul>
      )}
    </div>
  );
}
