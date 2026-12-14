'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import * as StellarSdk from '@stellar/stellar-sdk';
import { buildContribution, recordContribution, getContributions, getPledges, addPledge, getSplits, saveSplits, Contribution, Pledge, SplitConfig } from '@/lib/api';
import { quadraticEstimate, donorBadges } from '@/lib/funding';
import { useWallet, signTransaction, describeSignError } from '@/lib/wallet';

const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;
const inputCls = 'px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 text-sm text-gray-900 dark:text-gray-100';

/**
 * Contribute + quadratic-matching estimate + recurring pledge +
 * dependency splits + donor badges for one pool.
 * Honest scope: the contract has no top-up entrypoint, so a
 * contribution is a real direct XLM payment to the pool creator
 * (signed in Freighter) — it does not raise the contract balance.
 * Matching is an estimate from recorded contributions; no matching
 * fund is held. Pledges are reminders, not automatic payments.
 * Splits are configuration only (no on-chain enforcement yet).
 * Records are stored on the backend (Postgres when DATABASE_URL
 * is configured) and survive backend restarts.
 */
export default function PoolFunding({ poolId, creator }: { poolId: number; creator: string }) {
  const { address, isConnected, connect } = useWallet();
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [pledges, setPledges] = useState<Pledge[]>([]);
  const [splits, setSplits] = useState<SplitConfig | null>(null);
  const [amount, setAmount] = useState('');
  const [cadence, setCadence] = useState('monthly');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [splitRows, setSplitRows] = useState<{ address: string; label: string; percent: string }[]>([
    { address: '', label: '', percent: '' },
  ]);

  useEffect(() => {
    getContributions(poolId).then(setContributions);
    getPledges(poolId).then(setPledges);
    getSplits(poolId).then(setSplits);
  }, [poolId]);

  const qf = quadraticEstimate(contributions);
  const donors = [...new Set(contributions.map((c) => c.donor))];

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount);
    if (!address || !(amt > 0)) return;
    setBusy(true); setStatus(null);
    try {
      const built = await buildContribution(poolId, address, amt);
      if (!built?.xdr) throw new Error('The server responded without a transaction to sign, so nothing was sent. Try again; if it keeps happening, report this message.');
      const signResult: any = await signTransaction(built.xdr, { networkPassphrase: NETWORK_PASSPHRASE, address });
      if (!signResult || signResult.error) throw new Error(describeSignError(signResult?.error));
      const signedXdr = signResult.signedTxXdr || signResult.signedXDR;
      const server = new StellarSdk.rpc.Server('https://soroban-testnet.stellar.org');
      const tx = StellarSdk.TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
      const sent = await server.sendTransaction(tx);
      if (sent.status === 'ERROR') {
        const code = (sent as any).errorResult?.result?.()?.code?.();
        throw new Error(`The Stellar network rejected the signed contribution${code ? ` (${code})` : ''}. Nothing was sent; check your wallet is on Testnet with enough XLM, then try again.`);
      }
      // Wait for on-chain SUCCESS before recording/showing success,
      // like the other transaction flows: a submitted-but-failed
      // payment must not be recorded as a contribution.
      let result = await server.getTransaction(sent.hash);
      let attempts = 0;
      while (result.status === 'NOT_FOUND' && attempts < 15) {
        await new Promise((r) => setTimeout(r, 1000));
        result = await server.getTransaction(sent.hash);
        attempts++;
      }
      if (result.status !== 'SUCCESS') {
        throw new Error(`The contribution did not complete on-chain (network status: ${result.status}). Refresh before retrying, in case it landed late.`);
      }
      const recorded = await recordContribution({ poolId, donor: address, amountXlm: amt, txHash: sent.hash });
      if (recorded) setContributions((p) => [...p, recorded]);
      setStatus(`Contribution sent to pool creator. Tx: ${sent.hash.slice(0, 12)}…`);
      setAmount('');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Contribution failed.');
    } finally { setBusy(false); }
  }

  async function handlePledge(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(amount);
    if (!address || !(amt > 0)) return;
    const saved = await addPledge({ poolId, supporter: address, amountXlm: amt, cadence });
    if (saved) { setPledges((p) => [...p, saved]); setStatus('Recurring pledge saved (reminder only — no automatic payment).'); }
    else setStatus('Could not save pledge.');
  }

  async function handleSplits(e: React.FormEvent) {
    e.preventDefault();
    if (!address) return;
    const entries = splitRows.filter((r) => r.address.trim()).map((r) => ({ address: r.address.trim(), label: r.label.trim(), percent: Number(r.percent) }));
    const total = entries.reduce((a, x) => a + (x.percent || 0), 0);
    if (Math.abs(total - 100) > 0.001) { setStatus(`Split percentages must total 100% (currently ${total}%).`); return; }
    const saved = await saveSplits(poolId, address, entries);
    if (saved) { setSplits(saved); setStatus('Splits saved (configuration only — not enforced on-chain yet).'); }
    else setStatus('Could not save splits. Check addresses and percentages.');
  }

  return (
    <div className="mt-6 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-2">Support this pool</h2>
      <p className="text-xs text-gray-400 mb-4">
        Contributions are real XLM payments to the pool creator ({creator.slice(0, 6)}…{creator.slice(-6)}),
        signed in Freighter. The contract has no top-up entrypoint yet, so they do not raise the on-chain pool balance.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900"><p className="text-xs font-mono text-gray-400 mb-1">Recorded contributions</p><p className="font-semibold">{qf.totalContributedXlm.toLocaleString()} XLM</p></div>
        <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900"><p className="text-xs font-mono text-gray-400 mb-1">Distinct backers</p><p className="font-semibold">{qf.distinctBackers}</p></div>
        <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900"><p className="text-xs font-mono text-gray-400 mb-1">Quadratic matching estimate</p><p className="font-semibold">≈ {qf.estimatedMatchingXlm.toLocaleString(undefined, { maximumFractionDigits: 2 })} XLM</p></div>
      </div>
      <p className="text-xs text-gray-400 mb-4">Matching is an estimate from recorded contributions only — no matching fund is held or guaranteed.</p>

      {isConnected ? (
        <form onSubmit={handleContribute} className="flex flex-wrap gap-2 mb-3">
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (XLM)" inputMode="decimal" aria-label="Amount in XLM" className={inputCls} />
          <button type="submit" disabled={busy || !(Number(amount) > 0)} className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">Contribute</button>
          <select value={cadence} onChange={(e) => setCadence(e.target.value)} aria-label="Pledge cadence" className={inputCls}>
            <option value="weekly">Weekly</option><option value="monthly">Monthly</option>
          </select>
          <button type="button" onClick={handlePledge} disabled={!(Number(amount) > 0)} className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 disabled:opacity-50">Pledge recurring</button>
        </form>
      ) : (
        <button onClick={connect} className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 mb-3">Connect wallet to contribute</button>
      )}
      <p className="text-xs text-gray-400 mb-4">Recurring pledges are reminders only — FundFlow does not charge automatically. Pledges so far: {pledges.length}. Records are persisted on the backend (Postgres when configured) and survive restarts.</p>
      {status && <p className="text-sm text-gray-500 mb-4">{status}</p>}

      {donors.length > 0 && (
        <div className="mb-4">
          <h3 className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-2">Backers</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {donors.map((d) => (
              <li key={d} className="flex flex-wrap gap-2 items-center">
                <Link href={`/contributors/${d}`} className="font-mono text-blue-600 hover:underline">{d.slice(0, 6)}…{d.slice(-6)}</Link>
                {donorBadges(contributions, d).map((b) => (
                  <span key={b} className="text-xs px-2 py-0.5 rounded-full border bg-amber-50 text-amber-700 border-amber-100 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-900">{b}</span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      <h3 className="text-xs font-mono text-gray-400 uppercase tracking-widest mb-2">Dependency splits</h3>
      {splits ? (
        <ul className="text-sm mb-3">{splits.entries.map((e, i) => (
          <li key={i} className="font-mono text-gray-600 dark:text-gray-300">{e.percent}% → {e.label || `${e.address.slice(0, 6)}…${e.address.slice(-6)}`}</li>
        ))}</ul>
      ) : <p className="text-sm text-gray-400 mb-3">No splits configured. Splits are configuration only — on-chain enforcement needs contract work.</p>}
      {isConnected && address === creator && (
        <form onSubmit={handleSplits} className="flex flex-col gap-2">
          {splitRows.map((row, i) => (
            <div key={i} className="flex flex-wrap gap-2">
              <input value={row.address} onChange={(e) => setSplitRows((p) => p.map((r, j) => j === i ? { ...r, address: e.target.value } : r))} placeholder="Recipient address (G…)" aria-label="Split recipient address" className={`${inputCls} flex-1 min-w-0 w-full sm:w-auto sm:min-w-[200px]`} />
              <input value={row.label} onChange={(e) => setSplitRows((p) => p.map((r, j) => j === i ? { ...r, label: e.target.value } : r))} placeholder="Label" aria-label="Split label" className={`${inputCls} flex-1 min-w-0`} />
              <input value={row.percent} onChange={(e) => setSplitRows((p) => p.map((r, j) => j === i ? { ...r, percent: e.target.value } : r))} placeholder="%" inputMode="decimal" aria-label="Split percent" className={`${inputCls} w-20`} />
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setSplitRows((p) => [...p, { address: '', label: '', percent: '' }])} className="px-3 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700">Add recipient</button>
            <button type="submit" className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-blue-600 text-white hover:bg-blue-700">Save splits (must total 100%)</button>
          </div>
        </form>
      )}
    </div>
  );
}
