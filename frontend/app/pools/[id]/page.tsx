'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import * as StellarSdk from '@stellar/stellar-sdk';
import {
  getPool,
  getApplications,
  withdrawPool,
  voteOnApplication,
  getPoolVoteStatus,
  getPoolApplicationStatus,
  distributeFunds,
  notifyGrantEvent,
  getModeration,
  flagItem,
} from '@/lib/api';
import CurrencyValue from '@/components/CurrencyValue';
import ConfirmTransactionModal, {
  TxModalStatus,
} from '@/components/ConfirmTransactionModal';
import { ApplicationStatusBadge, PoolStatusBadge } from '@/components/StatusBadge';
import { useWallet, signTransaction, describeSignError } from '@/lib/wallet';
import { CountdownTimer } from '@/components/CountdownTimer';
import { SkeletonDetail } from '@/components/Skeleton';
import { StellarLink } from '@/components/StellarLink';
import { CONTRACT_ID, isNativeXlmPool } from '@/lib/stellar';
import PoolAnalytics from '@/components/PoolAnalytics';
import MilestoneEscrow from '@/components/MilestoneEscrow';
import SharePool from '@/components/SharePool';
import AddToCalendar from '@/components/AddToCalendar';
import ApplicationComments from '@/components/ApplicationComments';
import PoolFunding from '@/components/PoolFunding';
import ImpactUpdates from '@/components/ImpactUpdates';
import { categoryForPool } from '@/lib/categories';
import { downloadCsv, toCsv } from '@/lib/csv';
import { GrantPool, Application } from '@/types';
import WatchButton from '@/components/WatchButton';
import DeadlineBadge from '@/components/DeadlineBadge';
import CopyAddress from '@/components/CopyAddress';
import { recordRecentlyViewed } from '@/lib/watchlist';
import { getIPFSUrl, fetchFromIPFS } from '@/lib/ipfs';

function ProposalContent({ app }: { app: Application }) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  // The contract has no ipfs_hash field; the CID is embedded in the
  // on-chain proposal text as an [IPFS:<cid>] marker by the backend.
  const marker = app.proposal.match(/\[IPFS:([^\]]+)\]/);
  const ipfsHash = app.ipfs_hash || marker?.[1] || null;
  const proposalText = app.proposal.replace(/\n?\[IPFS:[^\]]+\]/, '');

  const loadProposal = useCallback(async () => {
    if (!ipfsHash) return;
    setLoading(true);
    setLoadError(null);
    const text = await fetchFromIPFS(ipfsHash);
    if (text) setContent(text);
    else setLoadError('Could not load the full proposal from IPFS. Try again or open the IPFS link.');
    setLoading(false);
  }, [ipfsHash]);

  if (!ipfsHash) {
    return (
      <p className="text-sm text-gray-500 line-clamp-2 break-words">{proposalText}</p>
    );
  }

  return (
    <div>
      {content ? (
        <div className="text-sm text-gray-600 dark:text-gray-400 whitespace-pre-wrap break-words leading-relaxed max-h-48 overflow-y-auto">
          {content}
        </div>
      ) : (
        <p className="text-sm text-gray-500 line-clamp-2 break-words">{proposalText}</p>
      )}
      <div className="flex items-center gap-3 mt-2">
        <a
          href={getIPFSUrl(ipfsHash)}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-mono text-blue-500 hover:underline"
        >
          IPFS: {ipfsHash.slice(0, 16)}...
        </a>
        {!content && !loading && (
          <button
            onClick={loadProposal}
            className="text-xs text-blue-500 hover:underline min-h-[44px]"
          >
            Load full proposal
          </button>
        )}
        {loading && (
          <span className="text-xs text-gray-400 animate-pulse">Loading...</span>
        )}
      </div>
      {loadError && <p className="text-xs text-red-500 mt-1">{loadError}</p>}
    </div>
  );
}

const SOROBAN_RPC_URL = 'https://soroban-testnet.stellar.org';
const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

export default function PoolDetailPage() {
  const params = useParams();
  const rawPoolId = typeof params.id === 'string' ? params.id : '';
  const poolId = /^\d+$/.test(rawPoolId) ? Number(rawPoolId) : NaN;
  const validPoolId = Number.isSafeInteger(poolId) && poolId > 0;
  const { address, isConnected, connect } = useWallet();
  const [pool, setPool] = useState<GrantPool | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [hiddenApplications, setHiddenApplications] = useState<number[]>([]);
  const [poolHidden, setPoolHidden] = useState(false);
  const [flagMessage, setFlagMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawSuccess, setWithdrawSuccess] = useState(false);
  const [votedIds, setVotedIds] = useState<number[]>([]);
  // Application this wallet voted for in THIS pool, per the backend's
  // on-chain check. One vote per wallet per pool, so once set, every
  // vote button in the pool is disabled.
  const [votedInPoolAppId, setVotedInPoolAppId] = useState<number | null>(null);
  // This wallet's application in THIS pool, per the backend's on-chain
  // check. One application per wallet per pool, so once set, the Apply
  // button is blocked out.
  const [appliedInPoolAppId, setAppliedInPoolAppId] = useState<number | null>(null);
  const [pendingTx, setPendingTx] = useState<{
    title: string;
    description: string;
    details: { label: string; value: string }[];
    confirmLabel: string;
    buildXdr: () => Promise<string | null>;
    onSuccess: () => Promise<void> | void;
  } | null>(null);
  const [txStatus, setTxStatus] = useState<TxModalStatus>('idle');
  const [txError, setTxError] = useState<string | null>(null);
  const [txHash, setTxHash] = useState<string | null>(null);

  // Remember votes in this browser so the button can disable after
  // voting, and ask the backend whether this wallet has already used
  // its one vote in this pool (covers other browsers/devices too).
  // The backend and contract also reject a second vote.
  useEffect(() => {
    if (!address) {
      setVotedIds([]);
      setVotedInPoolAppId(null);
      setAppliedInPoolAppId(null);
      return;
    }
    try {
      const saved = window.localStorage.getItem(`fundflow-voted-${address}`);
      setVotedIds(saved ? (JSON.parse(saved) as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n > 0) : []);
    } catch {
      setVotedIds([]);
    }
    if (!validPoolId) return;
    let cancelled = false;
    setAppliedInPoolAppId(null);
    getPoolVoteStatus(poolId, address).then((status) => {
      if (!cancelled && status?.hasVoted) {
        setVotedInPoolAppId(status.votedApplicationId);
      }
    });
    getPoolApplicationStatus(poolId, address).then((status) => {
      if (!cancelled && status?.hasApplied) {
        setAppliedInPoolAppId(status.applicationId ?? -1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [address, poolId, validPoolId]);

  function markVoted(appId: number) {
    setVotedInPoolAppId(appId);
    setVotedIds((prev) => {
      const next = prev.includes(appId) ? prev : [...prev, appId];
      if (address) {
        window.localStorage.setItem(`fundflow-voted-${address}`, JSON.stringify(next));
      }
      return next;
    });
  }

  async function refresh() {
    const [poolData, appsData] = await Promise.all([
      getPool(poolId),
      getApplications(poolId),
    ]);
    setPool(poolData);
    setApplications(appsData);
    const mod = await getModeration();
    if (mod) {
      setHiddenApplications(mod.hiddenApplications.map(Number));
      setPoolHidden(mod.hiddenPools.map(Number).includes(poolId));
    }
  }

  async function handleFlag(kind: 'pool' | 'application', targetId: number) {
    if (!address) { setFlagMessage('Connect your wallet to flag this for review.'); return; }
    const reason = window.prompt('Why are you flagging this for moderator review?');
    if (!reason) return;
    const ok = await flagItem({ kind, targetId, reporter: address, reason });
    setFlagMessage(ok ? 'Thanks — flagged for moderator review.' : 'Could not submit flag. Try again later.');
  }

  /** Sign an unsigned XDR in the connected wallet, submit it, and wait for confirmation. */
  async function signAndSubmit(xdr: string): Promise<string> {
    if (!address) throw new Error('Connect your wallet first.');
    const signResult = await signTransaction(xdr, {
      networkPassphrase: NETWORK_PASSPHRASE,
      address,
    });
    if (!signResult || (signResult as any).error) {
      throw new Error(describeSignError((signResult as any)?.error));
    }
    const signedXdr = (signResult as any).signedTxXdr || (signResult as any).signedXDR;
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
        `The transaction did not complete (network status: ${getResult.status}). Refresh this page before retrying, in case it landed late.`
      );
    }
    return sendResult.hash;
  }

  async function confirmPendingTx() {
    if (!pendingTx) return;
    setTxStatus('signing');
    setTxError(null);
    setTxHash(null);
    try {
      const xdr = await pendingTx.buildXdr();
      if (!xdr) throw new Error('The server responded without a transaction to sign, so nothing was sent. Try again; if it keeps happening, report this message.');
      const hash = await signAndSubmit(xdr);
      setTxHash(hash);
      setTxStatus('success');
      await pendingTx.onSuccess();
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Something went wrong.');
      setTxStatus('error');
    }
  }

  function openTxModal(tx: NonNullable<typeof pendingTx>) {
    setPendingTx(tx);
    setTxStatus('idle');
    setTxError(null);
    setTxHash(null);
  }

  useEffect(() => {
    if (!validPoolId) {
      // Invalid id (e.g. /pools/abc or /pools/1.5): show not-found
      // instead of an infinite skeleton.
      setPool(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    recordRecentlyViewed(poolId);
    Promise.all([getPool(poolId), getApplications(poolId), getModeration()])
      .then(([poolData, appsData, mod]) => {
        if (cancelled) return;
        setPool(poolData);
        setApplications(appsData);
        if (mod) {
          setHiddenApplications(mod.hiddenApplications.map(Number));
          setPoolHidden(mod.hiddenPools.map(Number).includes(poolId));
        }
        // Moderation fetch failure fails open (pool still shown),
        // matching the listings behaviour.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [poolId, validPoolId]);

  function handleWithdraw() {
    if (!address || !pool) return;
    openTxModal({
      title: 'Withdraw unclaimed funds',
      description:
        'Withdraw the remaining pool balance back to your wallet. This signs a Soroban transaction in your wallet.',
      details: [
        { label: 'Pool', value: pool.name },
        {
          label: 'Amount',
          value: `${(Number(pool.remaining_amount) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${isNativeXlmPool(pool) ? 'XLM' : 'tokens'}`,
        },
      ],
      confirmLabel: 'Withdraw',
      buildXdr: async () => (await withdrawPool(poolId, address))?.xdr ?? null,
      onSuccess: async () => {
        setWithdrawSuccess(true);
        setWithdrawing(false);
        await refresh();
      },
    });
  }

  function handleVote(app: Application) {
    if (!address) return;
    openTxModal({
      title: 'Vote for this application',
      description:
        'One vote per wallet in this pool: this uses your vote for this pool and cannot be changed or moved to another application. You can still vote in other pools. This signs a Soroban transaction in your wallet.',
      details: [
        { label: 'Applicant', value: `${app.applicant.slice(0, 6)}...${app.applicant.slice(-6)}` },
        { label: 'Requested', value: `${(Number(app.amount_requested) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} XLM` },
        { label: 'Current votes', value: String(app.votes) },
      ],
      confirmLabel: 'Vote',
      buildXdr: async () => (await voteOnApplication(app.id, address))?.xdr ?? null,
      onSuccess: async () => {
        markVoted(app.id);
        await refresh();
        void notifyGrantEvent('application_voted', { appId: app.id });
      },
    });
  }

  function handleDistribute(app: Application) {
    if (!address || !pool) return;
    openTxModal({
      title: 'Distribute grant funds',
      description:
        'Send the requested amount from this pool to the applicant. This cannot be undone and signs a Soroban transaction in Freighter.',
      details: [
        { label: 'Pool', value: pool.name },
        { label: 'Applicant', value: `${app.applicant.slice(0, 6)}...${app.applicant.slice(-6)}` },
        { label: 'Amount', value: `${(Number(app.amount_requested) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} XLM` },
      ],
      confirmLabel: 'Distribute funds',
      buildXdr: async () => (await distributeFunds(app.id, address))?.xdr ?? null,
      onSuccess: async () => {
        await refresh();
        void notifyGrantEvent('funds_distributed', { appId: app.id });
      },
    });
  }

  if (loading) {
    return <SkeletonDetail />;
  }

  if (!pool || poolHidden) {
    return (
      <div className="text-center py-20">
        <p className="text-gray-400 font-mono text-sm">
          {validPoolId ? `Pool #${poolId} not found.` : 'Pool not found.'}
        </p>
        <Link href="/pools" className="mt-4 inline-block text-blue-500 hover:underline min-h-[44px]">
          ← Back to grant pools
        </Link>
      </div>
    );
  }

  const deadlinePassed = Date.now() / 1000 >= pool.deadline;
  const isCreator = address && pool.creator === address;
  // One vote per wallet per pool: voted if the backend's on-chain
  // check found a vote in this pool, or this browser recorded a vote
  // for one of this pool's applications.
  const localVotedApp = applications.find((a) => votedIds.includes(a.id));
  const votedAppIdInPool = votedInPoolAppId ?? localVotedApp?.id ?? null;
  const hasVotedInPool = votedAppIdInPool !== null;
  // One application per wallet per pool: applied if the backend's
  // on-chain check found this wallet's application in this pool, or
  // the pool's application list (also on-chain) already shows it.
  const ownApplication = address
    ? applications.find((a) => a.applicant === address)
    : undefined;
  const hasAppliedToPool = appliedInPoolAppId !== null || Boolean(ownApplication);

  return (
    <div>
      <Link href="/pools" className="text-sm text-blue-500 hover:underline">
        ← Back to pools
      </Link>

      <div className="mt-8 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
        <div className="flex items-center justify-between mb-4">
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-blue-50 dark:bg-blue-950 border border-blue-100 dark:border-blue-900 flex items-center justify-center text-blue-500 font-semibold text-lg">
            {(pool.name?.trim()?.[0] ?? '?').toUpperCase()}
          </div>
          <div className="flex items-center gap-2">
            <DeadlineBadge deadline={pool.deadline} />
            <PoolStatusBadge isActive={pool.is_active} />
            <WatchButton poolId={pool.id} />
          </div>
        </div>

        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-2 break-words">
          {pool.name}
        </h1>
        <p className="text-sm text-gray-500 mb-3 break-words">{pool.description}</p>
        <span className="inline-block text-xs px-2 py-0.5 mb-4 rounded-full border font-mono bg-blue-50 text-blue-700 border-blue-100 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-900">
          {categoryForPool(pool)}
        </span>
        <SharePool poolId={pool.id} poolName={pool.name} />
        {!deadlinePassed && (
          <div className="mt-2">
            <AddToCalendar poolId={pool.id} poolName={pool.name} deadline={pool.deadline} />
          </div>
        )}
        <button onClick={() => handleFlag('pool', pool.id)}
          className="mt-2 inline-flex items-center min-h-[40px] text-xs text-gray-400 hover:text-red-500 underline">
          Flag this pool for review
        </button>
        {flagMessage && <p className="text-xs text-gray-500 mt-1">{flagMessage}</p>}
        <div className="mt-4">
          {pool.is_active && !deadlinePassed ? (
            hasAppliedToPool ? (
              <div>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  title="You've already applied to this pool"
                  className="px-5 py-3 min-h-[44px] bg-gray-200 dark:bg-gray-800 text-gray-400 dark:text-gray-500 rounded-xl font-medium cursor-not-allowed inline-flex items-center"
                >
                  Already applied
                </button>
                <p className="text-sm text-gray-400 mt-2">
                  You've already applied to this pool. One application per
                  wallet per pool — you can still apply to other pools.
                </p>
              </div>
            ) : (
              <Link
                href={`/apply?poolId=${pool.id}`}
                className="px-5 py-3 min-h-[44px] bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors inline-flex items-center"
              >
                Apply for this grant
              </Link>
            )
          ) : (
            <p className="text-sm text-gray-400">
              Applications are closed for this pool{deadlinePassed ? ' (deadline passed)' : ''}.
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-4 text-sm font-mono text-gray-500">
          <span>Creator:</span>
          <StellarLink address={pool.creator} />
          <CopyAddress address={pool.creator} label="Copy creator address" />
          {CONTRACT_ID && (
            <>
              <span className="text-gray-300 dark:text-gray-700">·</span>
              <StellarLink address={CONTRACT_ID} type="contract">
                View contract
              </StellarLink>
            </>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900">
            <p className="text-xs font-mono text-gray-400 mb-1">Remaining amount</p>
            <p className="font-semibold text-gray-900 dark:text-gray-50">
              {(Number(pool.remaining_amount) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
              {isNativeXlmPool(pool) ? 'XLM' : 'tokens'}
              {isNativeXlmPool(pool) && (
                <CurrencyValue xlm={Number(pool.remaining_amount) / 10_000_000} className="text-sm text-gray-500" />
              )}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900">
            <p className="text-xs font-mono text-gray-400 mb-1">Deadline</p>
            <p className="font-semibold text-gray-900 dark:text-gray-50">
              {new Date(pool.deadline * 1000).toLocaleDateString()}
            </p>
          </div>
          <div className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900">
            <p className="text-xs font-mono text-gray-400 mb-1">Time remaining</p>
            <CountdownTimer deadline={pool.deadline} />
          </div>
        </div>

        {deadlinePassed && Number(pool.remaining_amount) > 0 && pool.is_active && (
          <div className="mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
            {withdrawError && (
              <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
                {withdrawError}
              </div>
            )}

            {withdrawSuccess && (
              <div className="mb-4 px-4 py-3 rounded-xl bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 text-sm">
                Funds withdrawn successfully.
              </div>
            )}

            {!isConnected ? (
              <button
                onClick={connect}
                className="w-full py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 transition-colors"
              >
                Connect wallet to withdraw
              </button>
            ) : address === pool.creator ? (
              <button
                onClick={handleWithdraw}
                disabled={withdrawing || withdrawSuccess}
                className="w-full py-3 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {withdrawing ? 'Withdrawing...' : 'Withdraw unclaimed funds'}
              </button>
            ) : (
              <p className="text-sm text-gray-400 text-center">
                Only the pool creator can withdraw unclaimed funds after the deadline.
              </p>
            )}
          </div>
        )}
      </div>

      <MilestoneEscrow poolId={poolId} poolName={pool.name} creator={pool.creator} applications={applications} />
      <PoolFunding poolId={poolId} creator={pool.creator} />

      {applications.length > 0 && (
        <PoolAnalytics pool={pool} applications={applications} />
      )}

      {isCreator && applications.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            onClick={() =>
              downloadCsv(
                `fundflow-pool-${pool.id}-applications.csv`,
                toCsv(
                  ['application_id', 'pool_id', 'pool_name', 'applicant', 'amount_requested_xlm', 'votes', 'is_approved', 'proposal'],
                  applications.map((app) => [
                    app.id,
                    pool.id,
                    pool.name,
                    app.applicant,
                    Number(app.amount_requested) / 10_000_000,
                    app.votes,
                    app.is_approved,
                    app.proposal,
                  ])
                )
              )
            }
            className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          >
            Export applications to CSV
          </button>
        </div>
      )}

      {applications.length > 0 && (
        <div className="mt-6 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
          <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-4">
            Applications ({applications.length})
          </h2>
          <div className="flex flex-col gap-4">
            {applications.filter((app) => !hiddenApplications.includes(app.id)).map((app) => (
              <div
                key={app.id}
                className="p-4 rounded-xl bg-gray-50 dark:bg-gray-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/contributors/${app.applicant}`}
                      className="font-mono text-sm text-blue-600 hover:underline"
                    >
                      {app.applicant.slice(0, 6)}...{app.applicant.slice(-6)}
                    </Link>
                    <CopyAddress address={app.applicant} label="Copy applicant address" />
                    <ApplicationStatusBadge
                      isApproved={app.is_approved}
                      poolClosed={deadlinePassed || !pool.is_active}
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm text-gray-900 dark:text-gray-100">
                      {(Number(app.amount_requested) / 10_000_000).toLocaleString('en-US', { maximumFractionDigits: 2 })} XLM
                    </span>
                    <span className="font-mono text-xs text-gray-400">
                      {app.votes} vote{app.votes !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>
                <ProposalContent app={app} />
                <button onClick={() => handleFlag('application', app.id)}
                  className="mt-1 inline-flex items-center min-h-[40px] text-xs text-gray-400 hover:text-red-500 underline">
                  Flag application for review
                </button>
                <div className="flex flex-wrap items-center gap-3 mt-4">
                  {!isConnected ? (
                    <button
                      onClick={connect}
                      className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                    >
                      Connect wallet to vote
                    </button>
                  ) : app.applicant === address ? (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <button
                        disabled
                        title="You can't vote for your own application"
                        className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-blue-600 text-white opacity-50 cursor-not-allowed"
                      >
                        Your application
                      </button>
                      <span className="text-xs text-gray-400">
                        You can&apos;t vote for your own application
                      </span>
                    </span>
                  ) : (
                    <button
                      onClick={() => handleVote(app)}
                      disabled={hasVotedInPool}
                      title={
                        hasVotedInPool
                          ? "You've already voted in this pool"
                          : undefined
                      }
                      className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      {votedAppIdInPool === app.id
                        ? 'Voted'
                        : hasVotedInPool
                          ? 'Already voted in this pool'
                          : 'Vote'}
                    </button>
                  )}
                  {isCreator && !app.is_approved && (
                    <button
                      onClick={() => handleDistribute(app)}
                      disabled={Number(app.amount_requested) > Number(pool.remaining_amount)}
                      title={
                        Number(app.amount_requested) > Number(pool.remaining_amount)
                          ? 'Requested amount exceeds the remaining pool balance'
                          : undefined
                      }
                      className="px-4 py-2 min-h-[44px] text-sm rounded-xl bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      Distribute funds
                    </button>
                  )}
                </div>
                <ImpactUpdates appId={app.id} applicant={app.applicant} />
                <ApplicationComments appId={app.id} />
              </div>
            ))}
          </div>
        </div>
      )}

      {applications.length === 0 && (
        <div className="mt-6 p-6 rounded-2xl border border-dashed border-gray-200 dark:border-gray-700 text-center">
          <p className="text-sm text-gray-400">No applications yet.</p>
        </div>
      )}
      <ConfirmTransactionModal
        open={pendingTx !== null}
        title={pendingTx?.title ?? ''}
        description={pendingTx?.description ?? ''}
        details={pendingTx?.details}
        confirmLabel={pendingTx?.confirmLabel}
        status={txStatus}
        error={txError}
        txHash={txHash}
        onCancel={() => setPendingTx(null)}
        onConfirm={confirmPendingTx}
      />
    </div>
  );
}