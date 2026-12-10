'use client';
import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import * as StellarSdk from '@stellar/stellar-sdk';
import { useWallet, signTransaction } from '@/lib/wallet';
import { submitApplication, notifyGrantEvent } from '@/lib/api';
import { uploadToIPFS } from '@/lib/ipfs';
import MarkdownPreview from '@/components/MarkdownPreview';

const SOROBAN_RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

function ApplyForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const poolId = Number(searchParams.get('poolId'));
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
  const draftRestored = useRef(false);

  // Drafts are kept per pool + wallet in this browser only.
  const draftKey =
    address && Number.isFinite(poolId) && poolId > 0
      ? `fundflow-apply-draft-${poolId}-${address}`
      : null;

  // Restore a saved draft once the wallet is known.
  useEffect(() => {
    if (!draftKey || draftRestored.current) return;
    draftRestored.current = true;
    try {
      const saved = window.localStorage.getItem(draftKey);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          proposal?: string;
          amount_requested?: string;
          savedAt?: string;
        };
        setForm({
          proposal: parsed.proposal ?? '',
          amount_requested: parsed.amount_requested ?? '',
        });
        if (parsed.savedAt) setDraftSavedAt(parsed.savedAt);
      }
    } catch {
      // Corrupt draft: ignore and start fresh.
    }
  }, [draftKey]);

  // Autosave as the applicant types (debounced).
  useEffect(() => {
    if (!draftKey || !draftRestored.current) return;
    if (!form.proposal && !form.amount_requested) return;
    const timer = window.setTimeout(() => {
      try {
        const savedAt = new Date().toISOString();
        window.localStorage.setItem(
          draftKey,
          JSON.stringify({ ...form, savedAt })
        );
        setDraftSavedAt(savedAt);
      } catch {
        // Storage full/blocked: drafting simply will not persist.
      }
    }, 600);
    return () => window.clearTimeout(timer);
  }, [draftKey, form]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    setForm({ ...form, [e.target.name]: e.target.value });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!address) return;
    if (!Number.isFinite(poolId) || poolId <= 0) {
      setError('No pool selected. Open a pool and use its Apply button.');
      return;
    }
    setLoading(true);
    setError(null);
    setIpfsStatus(null);

    try {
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
        amount_requested: Number(form.amount_requested) * 10_000_000,
        ipfs_hash: ipfsHash || undefined,
      });
      if (!result?.xdr) {
        throw new Error('Failed to prepare application transaction. The pool may be closed, past its deadline, or the amount exceeds its balance.');
      }

      const signResult: any = await signTransaction(result.xdr, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address,
      });
      if (!signResult || signResult.error) {
        throw new Error('Transaction signing was cancelled or failed.');
      }
      const signedXdr = signResult.signedTxXdr || signResult.signedXDR;
      const server = new StellarSdk.rpc.Server(SOROBAN_RPC_URL);
      const signedTx = StellarSdk.TransactionBuilder.fromXDR(signedXdr, NETWORK_PASSPHRASE);
      const sendResult = await server.sendTransaction(signedTx);
      if (sendResult.status === 'ERROR') {
        throw new Error('Transaction failed to submit.');
      }
      let getResult = await server.getTransaction(sendResult.hash);
      let attempts = 0;
      while (getResult.status === 'NOT_FOUND' && attempts < 15) {
        await new Promise((r) => setTimeout(r, 1000));
        getResult = await server.getTransaction(sendResult.hash);
        attempts++;
      }
      if (getResult.status !== 'SUCCESS') {
        throw new Error('Transaction did not complete successfully.');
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

  if (!Number.isFinite(poolId) || poolId <= 0) {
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
            min="1"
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

export default function ApplyPage() {
  return (
    <Suspense fallback={<p className="text-sm text-gray-400 font-mono py-20 text-center">Loading…</p>}>
      <ApplyForm />
    </Suspense>
  );
}
