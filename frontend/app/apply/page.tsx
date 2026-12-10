'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import * as StellarSdk from '@stellar/stellar-sdk';
import { useWallet, signTransaction } from '@/lib/wallet';
import { submitApplication, notifyGrantEvent } from '@/lib/api';
import { uploadToIPFS } from '@/lib/ipfs';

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
        <p className="text-gray-500 mb-4">Connect your Freighter wallet to apply</p>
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
    <div className="max-w-xl mx-auto w-full">
      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2">
        Apply for grant
      </h1>
      <p className="text-sm text-gray-500 mb-8">
        Pool #{poolId} — Submit your proposal on-chain. You will sign the
        application transaction in Freighter.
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
          <p className="text-xs text-gray-400 mt-1">
            Long-form proposals are stored on IPFS for permanent, decentralized access.
          </p>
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
