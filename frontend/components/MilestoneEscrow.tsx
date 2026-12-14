'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  buildEscrowApproveTx,
  buildEscrowDisputeTx,
  buildEscrowEvidenceTx,
  buildEscrowFundTx,
  buildEscrowReleaseTx,
  buildEscrowResolveTx,
  createMultiReleaseEscrow,
  EscrowMilestoneState,
  EscrowRecord,
  getEscrowStatus,
  getPoolEscrows,
  lookupEscrow,
  rejectEscrowEvidence,
  sendEscrowTransaction,
  syncEscrow,
} from '@/lib/api';
import { useWallet, signTransaction, describeSignError } from '@/lib/wallet';
import { Application } from '@/types';
import Tooltip from '@/components/Tooltip';

const NETWORK_PASSPHRASE = 'Test SDF Network ; September 2015';
const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;

const STATE_LABEL: Record<EscrowMilestoneState, string> = {
  pending: 'Pending — waiting for evidence',
  evidence_submitted: 'Evidence submitted — awaiting creator review',
  approved: 'Approved — ready to release',
  rejected: 'Needs changes — evidence rejected',
  released: 'Released',
  disputed: 'In dispute',
  resolved: 'Dispute resolved',
};

function short(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function when(iso: string | null): string | null {
  return iso ? new Date(iso).toLocaleString() : null;
}

/**
 * Trustless Work multi-release milestone escrow for a grant.
 *
 * How FundFlow knows the work is done: it doesn't take the
 * applicant's word. The applicant submits evidence (repo/demo/
 * report link + note) in an on-chain transaction; the pool creator
 * reviews that evidence here and explicitly approves or rejects it
 * with a reason; only an approved milestone can be released. Every
 * step is signed by the role wallet and confirmed by reading the
 * state back from chain — no step shows success on trust.
 */
export default function MilestoneEscrow({
  poolId,
  poolName,
  creator,
  applications,
}: {
  poolId: number;
  poolName: string;
  creator: string;
  applications: Application[];
}) {
  const { address, isConnected, connect } = useWallet();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [network, setNetwork] = useState<string>('testnet');
  const [escrows, setEscrows] = useState<EscrowRecord[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Create form
  const [receiver, setReceiver] = useState('');
  const [disputeResolver, setDisputeResolver] = useState('');
  const [milestones, setMilestones] = useState([
    { description: '', amount: '' },
  ]);

  // Per-milestone inputs, keyed `${contractId}:${index}`
  const [evidence, setEvidence] = useState<Record<string, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [resolveSplit, setResolveSplit] = useState<Record<string, string>>({});

  const isCreator = !!address && address === creator;

  const refresh = useCallback(async () => {
    const [status, list] = await Promise.all([
      getEscrowStatus(),
      getPoolEscrows(poolId),
    ]);
    setConfigured(status?.configured ?? false);
    if (status?.network) setNetwork(status.network);
    setEscrows(list);
  }, [poolId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  function replaceRecord(record: EscrowRecord) {
    setEscrows((prev) => {
      const i = prev.findIndex((e) => e.engagementId === record.engagementId);
      if (i === -1) return [record, ...prev];
      const next = [...prev];
      next[i] = record;
      return next;
    });
  }

  /** Build -> sign in wallet -> submit -> read state back from chain. */
  async function runTx(
    key: string,
    build: () => Promise<{ unsignedTransaction: string }>,
    contractId: string | null,
    doneMessage: string
  ): Promise<boolean> {
    if (!address) return false;
    setBusy(key);
    setError(null);
    setSuccess(null);
    try {
      const built = await build();
      const signed = await signTransaction(built.unsignedTransaction, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address,
      });
      if (!signed.signedTxXdr) {
        throw new Error(describeSignError(signed.error));
      }
      await sendEscrowTransaction(signed.signedTxXdr);
      if (contractId) {
        // Confirm from chain; retry briefly while it indexes.
        let record: EscrowRecord | null = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          record = await syncEscrow(contractId);
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 2500));
          }
        }
        if (record) replaceRecord(record);
      }
      setSuccess(doneMessage);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function handleCreate() {
    if (!address) return;
    const parsed = milestones.map((m) => ({
      description: m.description.trim(),
      amount: Number(m.amount),
    }));
    if (!STELLAR_ADDRESS.test(receiver.trim())) {
      setError('Enter the applicant Stellar address (G...), or pick an applicant below.');
      return;
    }
    if (disputeResolver.trim() && !STELLAR_ADDRESS.test(disputeResolver.trim())) {
      setError('Dispute resolver must be a Stellar G... address, or leave it blank.');
      return;
    }
    if (parsed.some((m) => !m.description || !(m.amount > 0))) {
      setError('Every milestone needs a description of the deliverable and a positive USDC amount.');
      return;
    }
    setBusy('create');
    setError(null);
    setSuccess(null);
    try {
      const chosen = applications.find((a) => a.applicant === receiver.trim());
      const built = await createMultiReleaseEscrow({
        poolId,
        applicationId: chosen?.id,
        receiver: receiver.trim(),
        disputeResolver: disputeResolver.trim() || undefined,
        title: `${poolName} milestone grant`,
        milestones: parsed,
      });
      replaceRecord(built.record);
      const signed = await signTransaction(built.unsignedTransaction, {
        networkPassphrase: NETWORK_PASSPHRASE,
        address,
      });
      if (!signed.signedTxXdr) {
        throw new Error(describeSignError(signed.error));
      }
      await sendEscrowTransaction(signed.signedTxXdr);
      // The deploy response has no contractId; look it up by
      // engagementId, retrying while Trustless Work indexes it.
      let record: EscrowRecord | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 5 && !record?.contractId; attempt++) {
        try {
          record = await lookupEscrow(built.engagementId);
        } catch (e) {
          lastError = e;
          await new Promise((r) => setTimeout(r, 4000));
        }
      }
      if (record) replaceRecord(record);
      if (!record?.contractId) {
        throw new Error(
          lastError instanceof Error
            ? `${lastError.message} The escrow record is saved below — use Refresh in a moment to attach the contract.`
            : 'Escrow deployed but its contract ID is not indexed yet. Use Refresh in a moment.'
        );
      }
      setSuccess(
        `Escrow created (${short(record.contractId)}). Next: fund it with ${record.totalAmount} USDC so the applicant can see the money is locked.`
      );
      setReceiver('');
      setMilestones([{ description: '', amount: '' }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  }

  async function handleReject(record: EscrowRecord, index: number) {
    if (!record.contractId) return;
    const key = `${record.contractId}:${index}`;
    const reason = (rejectReason[key] || '').trim();
    if (reason.length < 5) {
      setError('Give a rejection reason (at least 5 characters) so the applicant knows what to fix.');
      return;
    }
    setBusy(`reject-${key}`);
    setError(null);
    setSuccess(null);
    try {
      const updated = await rejectEscrowEvidence(record.contractId, index, reason);
      replaceRecord(updated);
      setSuccess(`Milestone ${index + 1} sent back for changes. The applicant was notified with your reason.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(null);
    }
  }

  const inputClass =
    'w-full min-w-0 px-3 py-2.5 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-transparent text-sm';
  const buttonClass =
    'px-4 py-2.5 min-h-[44px] bg-blue-600 text-white rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors';
  const ghostButtonClass =
    'px-4 py-2.5 min-h-[44px] rounded-xl text-sm font-medium border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50 transition-colors';

  return (
    <div className="mt-6 p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
      <h2 className="text-sm font-mono text-gray-400 uppercase tracking-widest mb-2">
        <Tooltip label="Funds are locked in a Trustless Work escrow on Stellar and released milestone by milestone, only after evidence is reviewed and approved">
          <span>Milestone escrow (Trustless Work)</span>
        </Tooltip>
      </h2>
      <p className="text-sm text-gray-500 mb-2">
        Pay an applicant in stages, only for work that is actually done.
        FundFlow never releases on the applicant&apos;s word alone:
      </p>
      <ol className="text-sm text-gray-500 list-decimal ml-5 mb-4 space-y-1">
        <li>Creator creates the escrow and funds it with USDC — the money is locked on-chain.</li>
        <li>Applicant submits evidence for a milestone (repo, demo, or report link + note).</li>
        <li>
          Creator reviews the evidence here and <strong>approves</strong> or{' '}
          <strong>rejects with a reason</strong> (applicant can fix and resubmit).
        </li>
        <li>Only an approved milestone can be released to the applicant.</li>
      </ol>
      <p className="text-xs text-gray-400 mb-4">
        Roles: pool creator = approver + release signer · applicant = service
        provider + receiver · dispute resolver = named third party (defaults
        to the creator — a distinct resolver is fairer). Running on Stellar{' '}
        {network}; escrow parties need a USDC trustline and a little XLM for
        fees.
      </p>

      {error && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-green-50 dark:bg-green-900/20 text-green-600 dark:text-green-400 text-sm break-words">
          {success}
        </div>
      )}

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
        <>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium">
              Escrows for this pool ({escrows.length})
            </h3>
            <button
              onClick={refresh}
              disabled={busy !== null}
              className={ghostButtonClass}
            >
              Refresh from chain
            </button>
          </div>

          {escrows.length === 0 && (
            <p className="text-sm text-gray-400 mb-4">
              No escrow yet for this pool.
              {isCreator
                ? ' Create one below for an approved applicant.'
                : ' The pool creator can create one for an approved applicant.'}
            </p>
          )}

          <div className="flex flex-col gap-4 mb-6">
            {escrows.map((record) => {
              const funded =
                record.balance !== null &&
                record.balance >= record.totalAmount;
              const mine = !!address && address === record.receiver;
              const approver = !!address && address === record.creator;
              const resolver = !!address && address === record.disputeResolver;
              return (
                <div
                  key={record.engagementId}
                  className="p-4 rounded-xl border border-gray-100 dark:border-gray-800"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-1">
                    <span className="font-medium text-sm">{record.title}</span>
                    <span className="text-sm text-gray-500">
                      {record.totalAmount} USDC total
                      {record.balance !== null &&
                        ` · ${record.balance} USDC in escrow`}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 break-all mb-3">
                    Applicant {short(record.receiver)} · Creator/approver{' '}
                    {short(record.creator)} · Dispute resolver{' '}
                    {short(record.disputeResolver)}
                    {record.contractId
                      ? ` · Contract ${record.contractId}`
                      : ' · Contract ID not attached yet — Refresh after deploying'}
                  </p>

                  {record.contractId && approver && !funded && (
                    <button
                      className={`${buttonClass} mb-3`}
                      disabled={busy !== null}
                      onClick={() =>
                        runTx(
                          `fund-${record.contractId}`,
                          () => buildEscrowFundTx(record.contractId as string),
                          record.contractId,
                          'Escrow funded. The applicant can now see the USDC is locked and start milestone 1.'
                        )
                      }
                    >
                      {busy === `fund-${record.contractId}`
                        ? 'Funding…'
                        : `Fund escrow (${record.totalAmount - (record.balance ?? 0)} USDC)`}
                    </button>
                  )}
                  {record.contractId && !funded && !approver && (
                    <p className="text-xs text-amber-600 dark:text-amber-400 mb-3">
                      Not fully funded yet — the pool creator still needs to
                      lock the USDC before milestones can pay out.
                    </p>
                  )}

                  <div className="flex flex-col gap-3">
                    {record.milestones.map((m, index) => {
                      const key = `${record.contractId}:${index}`;
                      const canSubmit =
                        mine &&
                        !!record.contractId &&
                        (m.state === 'pending' || m.state === 'rejected');
                      const canReview =
                        approver &&
                        !!record.contractId &&
                        m.state === 'evidence_submitted';
                      return (
                        <div
                          key={key}
                          className="p-3 rounded-lg bg-gray-50 dark:bg-gray-900"
                        >
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <span className="text-sm font-medium">
                              Milestone {index + 1}: {m.description}
                            </span>
                            <span className="text-sm text-gray-500">
                              {m.amount} USDC
                            </span>
                            <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">
                              {STATE_LABEL[m.state]}
                            </span>
                          </div>
                          {m.evidence && (
                            <p className="text-sm text-gray-600 dark:text-gray-300 mt-2 break-words">
                              <span className="font-medium">Evidence:</span>{' '}
                              {m.evidence}
                              {when(m.evidenceAt) &&
                                ` (submitted ${when(m.evidenceAt)})`}
                            </p>
                          )}
                          {m.state === 'rejected' && m.reviewNote && (
                            <p className="text-sm text-red-600 dark:text-red-400 mt-1 break-words">
                              Creator asked for changes: {m.reviewNote}
                              {when(m.reviewedAt) &&
                                ` (${when(m.reviewedAt)})`}
                            </p>
                          )}
                          {m.approvedAt && (
                            <p className="text-xs text-gray-400 mt-1">
                              Approved {when(m.approvedAt)}
                              {m.releasedAt &&
                                ` · Released ${when(m.releasedAt)}`}
                            </p>
                          )}

                          {canSubmit && (
                            <div className="mt-3 flex flex-col gap-2">
                              <textarea
                                value={evidence[key] || ''}
                                onChange={(e) =>
                                  setEvidence({ ...evidence, [key]: e.target.value })
                                }
                                placeholder="Proof of work: link to repo / demo / report + what you delivered"
                                rows={3}
                                className={inputClass}
                              />
                              <button
                                className={buttonClass}
                                disabled={busy !== null || (evidence[key] || '').trim().length < 10}
                                onClick={() =>
                                  runTx(
                                    `evidence-${key}`,
                                    () =>
                                      buildEscrowEvidenceTx(
                                        record.contractId as string,
                                        index,
                                        (evidence[key] || '').trim()
                                      ),
                                    record.contractId,
                                    `Evidence for milestone ${index + 1} submitted on-chain. The pool creator reviews it before any release.`
                                  )
                                }
                              >
                                {busy === `evidence-${key}`
                                  ? 'Submitting evidence…'
                                  : 'Submit evidence for review'}
                              </button>
                            </div>
                          )}

                          {canReview && (
                            <div className="mt-3 flex flex-col gap-2">
                              <p className="text-xs text-gray-500">
                                Check the evidence above actually shows the
                                deliverable. Approving does not pay yet —
                                release is a separate step.
                              </p>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  className={buttonClass}
                                  disabled={busy !== null}
                                  onClick={() =>
                                    runTx(
                                      `approve-${key}`,
                                      () =>
                                        buildEscrowApproveTx(
                                          record.contractId as string,
                                          index
                                        ),
                                      record.contractId,
                                      `Milestone ${index + 1} approved. You can now release its ${m.amount} USDC.`
                                    )
                                  }
                                >
                                  {busy === `approve-${key}`
                                    ? 'Approving…'
                                    : 'Approve milestone'}
                                </button>
                              </div>
                              <input
                                value={rejectReason[key] || ''}
                                onChange={(e) =>
                                  setRejectReason({
                                    ...rejectReason,
                                    [key]: e.target.value,
                                  })
                                }
                                placeholder="Or reject: what must the applicant fix?"
                                className={inputClass}
                              />
                              <button
                                className={ghostButtonClass}
                                disabled={busy !== null}
                                onClick={() => handleReject(record, index)}
                              >
                                {busy === `reject-${key}`
                                  ? 'Sending back…'
                                  : 'Reject — needs changes'}
                              </button>
                            </div>
                          )}

                          {approver &&
                            record.contractId &&
                            m.state === 'approved' && (
                              <button
                                className={`${buttonClass} mt-3`}
                                disabled={busy !== null}
                                onClick={() =>
                                  runTx(
                                    `release-${key}`,
                                    () =>
                                      buildEscrowReleaseTx(
                                        record.contractId as string,
                                        index
                                      ),
                                    record.contractId,
                                    `${m.amount} USDC released to the applicant for milestone ${index + 1} (minus any platform fee).`
                                  )
                                }
                              >
                                {busy === `release-${key}`
                                  ? 'Releasing…'
                                  : `Release ${m.amount} USDC to applicant`}
                              </button>
                            )}

                          {record.contractId &&
                            (mine || approver) &&
                            !resolver &&
                            m.state !== 'released' &&
                            m.state !== 'resolved' &&
                            m.state !== 'disputed' && (
                              <button
                                className={`${ghostButtonClass} mt-3 ml-2`}
                                disabled={busy !== null}
                                onClick={() =>
                                  runTx(
                                    `dispute-${key}`,
                                    () =>
                                      buildEscrowDisputeTx(
                                        record.contractId as string,
                                        index
                                      ),
                                    record.contractId,
                                    `Dispute opened on milestone ${index + 1}. The dispute resolver (${short(record.disputeResolver)}) decides the split.`
                                  )
                                }
                              >
                                {busy === `dispute-${key}`
                                  ? 'Opening dispute…'
                                  : 'Open dispute'}
                              </button>
                            )}

                          {resolver &&
                            record.contractId &&
                            m.state === 'disputed' && (
                              <div className="mt-3 flex flex-col gap-2">
                                <p className="text-xs text-gray-500">
                                  You are the dispute resolver. Enter how many
                                  of this milestone&apos;s {m.amount} USDC go
                                  to the applicant; the rest can go back to
                                  the creator.
                                </p>
                                <input
                                  value={resolveSplit[key] || ''}
                                  onChange={(e) =>
                                    setResolveSplit({
                                      ...resolveSplit,
                                      [key]: e.target.value,
                                    })
                                  }
                                  placeholder={`USDC to applicant (0–${m.amount})`}
                                  inputMode="decimal"
                                  className={inputClass}
                                />
                                <button
                                  className={buttonClass}
                                  disabled={busy !== null}
                                  onClick={() => {
                                    const toReceiver = Number(resolveSplit[key]);
                                    if (
                                      !Number.isFinite(toReceiver) ||
                                      toReceiver < 0 ||
                                      toReceiver > m.amount
                                    ) {
                                      setError(
                                        `Enter an amount between 0 and ${m.amount} USDC for the applicant.`
                                      );
                                      return;
                                    }
                                    const distributions = [
                                      ...(toReceiver > 0
                                        ? [{ address: record.receiver, amount: toReceiver }]
                                        : []),
                                      ...(m.amount - toReceiver > 0
                                        ? [
                                            {
                                              address: record.creator,
                                              amount: m.amount - toReceiver,
                                            },
                                          ]
                                        : []),
                                    ];
                                    runTx(
                                      `resolve-${key}`,
                                      () =>
                                        buildEscrowResolveTx(
                                          record.contractId as string,
                                          index,
                                          distributions
                                        ),
                                      record.contractId,
                                      `Dispute on milestone ${index + 1} resolved.`
                                    );
                                  }}
                                >
                                  {busy === `resolve-${key}`
                                    ? 'Resolving…'
                                    : 'Resolve dispute'}
                                </button>
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {isCreator ? (
            <div className="pt-4 border-t border-gray-100 dark:border-gray-800">
              <h3 className="text-sm font-medium mb-3">
                Create escrow for an applicant
              </h3>
              <div className="flex flex-col gap-3">
                {applications.length > 0 && (
                  <select
                    value={receiver}
                    onChange={(e) => setReceiver(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Pick an applicant…</option>
                    {applications.map((a) => (
                      <option key={a.id} value={a.applicant}>
                        Application #{a.id} — {short(a.applicant)}
                        {a.is_approved ? ' (approved)' : ''} · {a.votes} votes
                      </option>
                    ))}
                  </select>
                )}
                <input
                  value={receiver}
                  onChange={(e) => setReceiver(e.target.value)}
                  placeholder="Applicant Stellar address (G...)"
                  className={`${inputClass} font-mono`}
                />
                <input
                  value={disputeResolver}
                  onChange={(e) => setDisputeResolver(e.target.value)}
                  placeholder="Dispute resolver address (optional, G... — a neutral third wallet is fairest)"
                  className={`${inputClass} font-mono`}
                />
                {milestones.map((m, i) => (
                  <div key={i} className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={m.description}
                      onChange={(e) => {
                        const next = [...milestones];
                        next[i] = { ...next[i], description: e.target.value };
                        setMilestones(next);
                      }}
                      placeholder={`Milestone ${i + 1} deliverable (what counts as done?)`}
                      className={inputClass}
                    />
                    <input
                      value={m.amount}
                      onChange={(e) => {
                        const next = [...milestones];
                        next[i] = { ...next[i], amount: e.target.value };
                        setMilestones(next);
                      }}
                      placeholder="USDC"
                      inputMode="decimal"
                      className={`${inputClass} sm:max-w-[140px]`}
                    />
                    {milestones.length > 1 && (
                      <button
                        className={ghostButtonClass}
                        onClick={() =>
                          setMilestones(milestones.filter((_, j) => j !== i))
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                {milestones.length < 10 && (
                  <button
                    className={ghostButtonClass}
                    onClick={() =>
                      setMilestones([...milestones, { description: '', amount: '' }])
                    }
                  >
                    + Add milestone
                  </button>
                )}
                <p className="text-xs text-gray-400">
                  Total:{' '}
                  {milestones.reduce(
                    (sum, m) => sum + (Number(m.amount) || 0),
                    0
                  )}{' '}
                  USDC. You fund the full total up front; each milestone
                  releases only after evidence + your approval. The applicant
                  needs a USDC trustline to receive releases.
                </p>
                <button
                  onClick={handleCreate}
                  disabled={busy !== null}
                  className={buttonClass}
                >
                  {busy === 'create'
                    ? 'Creating escrow…'
                    : 'Create milestone escrow'}
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-gray-400">
              {!isConnected
                ? 'Connect your wallet to act on an escrow (submit evidence as the applicant, or review as the creator).'
                : 'Only the pool creator can create and fund an escrow here. If you are the applicant, your evidence button appears on your escrow above.'}
              {!isConnected && (
                <button onClick={connect} className={`${buttonClass} ml-3`}>
                  Connect wallet
                </button>
              )}
            </p>
          )}
        </>
      )}
    </div>
  );
}
