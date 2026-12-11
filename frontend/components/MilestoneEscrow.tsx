'use client';

import { useEffect, useState } from 'react';
import {
  createMilestoneEscrow,
  getEscrowStatus,
  sendEscrowTransaction,
} from '@/lib/api';
import { useWallet, signTransaction } from '@/lib/wallet';
import Tooltip from '@/components/Tooltip';

const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';

/**
 * Optional Trustless Work milestone escrow for an approved grant.
 * Additive only: when the backend has no Trustless Work API key
 * configured this shows a short note and the normal pool flow is
 * unchanged. Creating an escrow builds an unsigned deploy XDR via the
 * backend, signs it in Freighter, and submits it through Trustless Work.
 */
export default function MilestoneEscrow({
  poolId,
  poolName,
}: {
  poolId: number;
  poolName: string;
}) {
  const { address, isConnected, connect } = useWallet();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [receiver, setReceiver] = useState('');
  const [amount, setAmount] = useState('');
  const [milestone, setMilestone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    getEscrowStatus().then((s) => setConfigured(s?.configured ?? false));
  }, []);

  async function handleCreate() {
    if (!address) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const built = await createMilestoneEscrow({
        signer: address,
        receiver: receiver.trim(),
        title: `${poolName} milestone grant`,
        description: `Milestone escrow for a grant from FundFlow pool #${poolId} (${poolName}). Funds release to the applicant after the milestone is completed and approved.`,
        amount: Number(amount),
        milestones: [milestone.trim()],
        engagementId: `fundflow-pool-${poolId}-${Date.now()}`,
      });
      if (!built?.unsignedTransaction) {
        throw new Error(built?.error || 'Could not build escrow transaction');
      }
      const signed: any = await signTransaction(built.unsignedTransaction, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address,
      });
      if (!signed || signed.error) {
        throw new Error('Transaction signing was cancelled or failed');
      }
      const sent = await sendEscrowTransaction(
        signed.signedTxXdr || signed.signedXDR
      );
      if (!sent || sent.error) {
        throw new Error(sent?.error || 'Escrow submission failed');
      }
      setSuccess(
        built.contractId
          ? `Milestone escrow created: ${built.contractId}`
          : 'Milestone escrow transaction submitted.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-2">
        <Tooltip label="Funds are locked in a Trustless Work escrow on Stellar and released only when the milestone is completed and approved">
          <span>Milestone escrow (Trustless Work)</span>
        </Tooltip>
      </h2>
      <p className="text-sm text-gray-500 mb-4">
        Pay an approved applicant only when their milestone is delivered:
        funds sit in a Trustless Work escrow on Stellar until you approve
        the completed milestone and release them.
      </p>

      {configured === null ? (
        <p className="text-sm text-gray-400 animate-pulse">
          Checking escrow availability…
        </p>
      ) : !configured ? (
        <p className="text-sm text-gray-400">
          Milestone escrow is not enabled on this deployment yet (backend
          Trustless Work API key not configured). Normal pool payouts are
          unaffected.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            value={receiver}
            onChange={(e) => setReceiver(e.target.value)}
            placeholder="Applicant Stellar address (G...)"
            className="w-full min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-transparent text-sm font-mono"
          />
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (USDC)"
            inputMode="decimal"
            className="w-full min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-transparent text-sm"
          />
          <input
            value={milestone}
            onChange={(e) => setMilestone(e.target.value)}
            placeholder="Milestone the applicant must deliver"
            className="w-full min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-transparent text-sm"
          />
          {error && (
            <div className="px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
              {error}
            </div>
          )}
          {success && (
            <div className="px-4 py-3 rounded-xl bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 text-sm break-all">
              {success}
            </div>
          )}
          {!isConnected ? (
            <button
              onClick={connect}
              className="py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors"
            >
              Connect Freighter to create escrow
            </button>
          ) : (
            <button
              onClick={handleCreate}
              disabled={
                busy || !receiver.trim() || !amount || !milestone.trim()
              }
              className="py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              {busy ? 'Creating escrow…' : 'Create milestone escrow'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
