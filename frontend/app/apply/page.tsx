'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import RequireWallet from '@/components/RequireWallet';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import * as StellarSdk from '@stellar/stellar-sdk';
import { useWallet, signTransaction, describeSignError } from '@/lib/wallet';
import { checkWalletFunding } from '@/lib/stellar';
import { submitApplication, notifyGrantEvent, getPoolApplicationStatus } from '@/lib/api';
import { uploadToIPFS } from '@/lib/ipfs';
import MarkdownPreview from '@/components/MarkdownPreview';

const SOROBAN_RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

function ApplyForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawPoolId = searchParams.get('poolId') ?? '';
  const poolId = /^\d+$/.test(rawPoolId) ? Number(rawPoolId) : NaN;
  const validPoolId = Number.isSafeInteger(poolId) && poolId > 0;
  const { address, isConnected, connect } = useWallet();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    proposal: '',
    amount_requested: '',
  });
  const [ipfsStatus, setIpfsStatus] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  // This wallet's existing application in this pool, if the backend's
  // on-chain check finds one. One application per wallet per pool, so
  // the form is replaced with an already-applied state. Null also
  // covers "check not finished / could not complete" — the backend
  // still rejects a duplicate submission with the verified reason.
  const [alreadyAppliedAppId, setAlreadyAppliedAppId] = useState<number | null>(null);
  // Which draftKey has been restored; autosave is blocked until the
  // restore for the CURRENT pool+wallet has run, so switching wallet
  // or pool can never overwrite another draft with this form's state.
  const restoredDraftKey = useRef<string | null>(null);
  const autosaveTimer = useRef<number | null>(null);

  // Drafts are kept per pool + wallet in this browser only.
  const draftKey =
    address && validPoolId
      ? `fundflow-apply-draft-${poolId}-${address}`
      : null;

  // Restore the saved draft for this pool+wallet whenever the key
  // changes (wallet switch, pool switch), resetting the form first.
  useEffect(() => {
    if (!draftKey || restoredDraftKey.current === draftKey) return;
    restoredDraftKey.current = draftKey;
    setForm({ proposal: '', amount_requested: '' });
    setDraftSavedAt(null);
    try {
      const saved = window.localStorage.getItem(draftKey);
      if (!saved) return;
      const parsed = JSON.parse(saved) as Record<string, unknown>;
      const proposal = typeof parsed.proposal === 'string' ? parsed.proposal : '';
      const amount =
        typeof parsed.amount_requested === 'string'
          ? parsed.amount_requested
          : '';
      const savedAt =
        typeof parsed.savedAt === 'string' &&
        !Number.isNaN(new Date(parsed.savedAt).getTime())
          ? parsed.savedAt
          : null;
      setForm({ proposal, amount_requested: amount });
      setDraftSavedAt(savedAt);
    } catch {
      // Corrupt draft: ignore and start fresh.
    }
  }, [draftKey]);

  // Autosave as the applicant types (debounced), only after the
  // restore for this exact draftKey has run.
  useEffect(() => {
    if (!draftKey || restoredDraftKey.current !== draftKey) return;
    const key = draftKey;
    const timer = window.setTimeout(() => {
      try {
        if (!form.proposal && !form.amount_requested) {
          // Emptying the form removes the draft instead of leaving a
          // stale one to resurrect on the next visit.
          window.localStorage.removeItem(key);
          setDraftSavedAt(null);
          return;
        }
        const savedAt = new Date().toISOString();
        window.localStorage.setItem(key, JSON.stringify({ ...form, savedAt }));
        setDraftSavedAt(savedAt);
      } catch {
        // Storage full/blocked: drafting simply will not persist.
      }
    }, 600);
    autosaveTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [draftKey, form]);

  // Ask the backend whether this wallet already applied to this pool
  // (works across browsers/devices). Re-checks on wallet/pool switch.
  useEffect(() => {
    setAlreadyAppliedAppId(null);
    if (!address || !validPoolId) return;
    let cancelled = false;
    getPoolApplicationStatus(poolId, address).then((status) => {
      if (!cancelled && status?.hasApplied) {
        setAlreadyAppliedAppId(status.applicationId ?? -1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [address, poolId, validPoolId]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) return;
    if (!validPoolId) {
      setError('No pool selected. Open a pool and use its Apply button.');
      return;
    }
    if (alreadyAppliedAppId !== null) {
      setError("You've already applied to this pool. One application per wallet per pool — you can still apply to other pools.");
      return;
    }
    // A pending autosave must not recreate the draft after submit.
    if (autosaveTimer.current !== null) {
      window.clearTimeout(autosaveTimer.current);
      autosaveTimer.current = null;
    }
    setLoading(true);
    setError(null);
    setIpfsStatus(null);

    try {
      // Verify the wallet can pay the fee before anything else, so an
      // unfunded wallet is told to fund first instead of getting a
      // guessed pool error after submission.
      const funding = await checkWalletFunding(address);
      if (funding.status === 'unfunded') {
        throw new Error(
          'Your wallet has no testnet XLM yet, so it cannot pay the transaction fee. Fund it for free at friendbot.stellar.org (paste your wallet address), wait a few seconds, then submit again. Your draft is saved.'
        );
      }
      if (funding.status === 'funded' && funding.balanceXlm <= 1.01) {
        throw new Error(
          `Your wallet balance is ${funding.balanceXlm.toLocaleString('en-US', { maximumFractionDigits: 7 })} XLM, which leaves nothing above the 1 XLM account reserve to pay the network fee. Fund your wallet for free at friendbot.stellar.org, then submit again. Your draft is saved.`
        );
      }

      // Upload proposal to IPFS (optional; skipped without Pinata keys)
      setIpfsStatus('Uploading proposal to IPFS...');
      const ipfsHash = await uploadToIPFS(
        form.proposal,
        `grant-proposal-pool${poolId}-${Date.now()}`
      );
      setIpfsStatus(
        ipfsHash
          ? `Stored on IPFS: ${ipfsHash.slice(0, 12)}...`
          : 'IPFS upload skipped (keys not configured). Submitting on-chain only.'
      );

      const result = await submitApplication({
        pool_id: poolId,
        applicant: address,
        proposal: form.proposal,
        amount_requested: Math.round(Number(form.amount_requested) * 10_000_000),
        ipfs_hash: ipfsHash || undefined,
      });
      if (!result?.xdr) {
        throw new Error('The server responded without a transaction to sign, so nothing was sent. Try again; if it keeps happening, report this message.');
      }

      const signResult: any = await signTransaction(result.xdr, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address,
      });
      if (!signResult || signResult.error) {
        throw new Error(describeSignError(signResult?.error));
      }
      const signedXdr = signResult.signedTxXdr || signResult.signedXDR;
      const server = new StellarSdk.rpc.Server(SOROBAN_RPC_URL);
      const signedTx = StellarSdk.TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
      const sendResult = await server.sendTransaction(signedTx);
      if (sendResult.status === 'ERROR') {
        const code = (sendResult as any).errorResult?.result?.()?.code?.();
        throw new Error(
          `The Stellar network rejected the signed transaction${code ? ` (${code})` : ''}. Nothing was recorded; check your wallet is on Testnet with enough XLM for the fee, then try again.`
        );
      }
      let getResult = await server.getTransaction(sendResult.hash);
      let attempts = 0;
      while (getResult.status === 'NOT_FOUND' && attempts < 15) {
        await new Promise((r) => setTimeout(r, 1000));
        getResult = await server.getTransaction(sendResult.hash);
        attempts++;
      }
      if (getResult.status !== 'SUCCESS') {
        throw new Error(
          `The transaction did not complete (network status: ${getResult.status}). Check the pool page before resubmitting, in case it landed late.`
        );
      }

      if (draftKey) window.localStorage.removeItem(draftKey);
      void notifyGrantEvent('application_submitted', { poolId });
      router.push(`/pools/${poolId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setLoading(false);
      setIpfsStatus(null);
    }
  }

  if (!validPoolId) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500 mb-4">No pool selected for this application.</p>
        <Link
          href="/pools"
          className="px-6 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors inline-block"
        >
          Browse grant pools
        </Link>
      </div>
    );
  }

  if (!isConnected) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-500 mb-4">Connect your wallet to apply</p>
        <button
          onClick={connect}
          className="px-6 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors"
        >
          Connect wallet
        </button>
      </div>
    );
  }

  if (alreadyAppliedAppId !== null) {
    return (
      <div className="max-w-xl mx-auto w-full text-center py-20">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2">
          Already applied
        </h1>
        <p className="text-sm text-gray-500 mb-4">
          You've already applied to Pool #{poolId} with this wallet. One
          application per wallet per pool, so you can't apply to this
          grant again — but you can still apply to other pools. Any
          draft saved in this browser is kept, it just can't be
          submitted to this pool.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href={`/pools/${poolId}`}
            className="px-6 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors inline-flex items-center"
          >
            View this pool
          </Link>
          <Link
            href="/pools"
            className="px-6 py-3 min-h-[44px] border border-gray-200 dark:border-gray-700 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors inline-flex items-center"
          >
            Browse other pools
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto w-full">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2">
        Apply for grant
      </h1>
      <p className="text-sm text-gray-500 mb-8">
        Pool #{poolId} — Submit your proposal on-chain. You will sign the
        application transaction in your wallet.
      </p>

      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Proposal
          </label>
          <textarea
            name="proposal"
            value={form.proposal}
            onChange={handleChange}
            required
            rows={6}
            placeholder="Describe what you will build, your timeline, and expected outcomes..."
            className="w-full px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors resize-none"
          />
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <p className="text-xs text-gray-400">
              Markdown supported. Long-form proposals are stored on IPFS for
              permanent, decentralized access.
            </p>
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              aria-expanded={showPreview}
              className="text-xs text-blue-600 hover:underline min-h-[36px]"
            >
              {showPreview ? 'Hide preview' : 'Preview'}
            </button>
            {draftSavedAt && (
              <span className="text-xs text-gray-400" role="status">
                Draft saved in this browser ·{' '}
                {new Date(draftSavedAt).toLocaleTimeString()}
              </span>
            )}
          </div>
          {showPreview && (
            <div className="mt-2 px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900">
              <MarkdownPreview source={form.proposal} />
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Amount requested (XLM)
          </label>
          <input
            name="amount_requested"
            type="number"
            value={form.amount_requested}
            onChange={handleChange}
            required
            min="0.0000001"
            step="0.0000001"
            placeholder="e.g. 500"
            className="w-full px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors"
          />
        </div>

        {ipfsStatus && (
          <div className="px-4 py-3 rounded-xl bg-blue-50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 text-sm font-mono">
            {ipfsStatus}
          </div>
        )}
        {error && (
          <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 min-h-[44px] bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors mt-2"
        >
          {loading ? 'Submitting...' : 'Submit application'}
        </button>
      </form>
    </div>
  );
}

function ApplyPageInner() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-400 font-mono py-20 text-center">Loading…</p>}>
      <ApplyForm />
    </Suspense>
  );
}

export default function ApplyPage() {
  return (<RequireWallet message="Connect your wallet to apply"><ApplyPageInner /></RequireWallet>);
}
