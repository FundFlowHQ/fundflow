/**
 * FundFlow-side records for Trustless Work milestone escrows.
 *
 * Why this exists: the escrow contract knows milestone status,
 * evidence text and approval/release flags, but FundFlow also needs
 * to know which pool/application an escrow belongs to, who the
 * parties are, and the review trail (evidence submitted -> approver
 * approved, or rejected with a reason -> applicant resubmits).
 * Rejection in particular has no on-chain equivalent: the approver
 * simply does not approve, so the reason lives here.
 *
 * Trust rule: a milestone is never released on the applicant's
 * say-so. The applicant submits evidence (state
 * `evidence_submitted`); only the approver (pool creator) can move
 * it to `approved` (on-chain approve transaction) or back to
 * `rejected` with a reason. Release requires `approved`.
 *
 * Persisted to Postgres when DATABASE_URL is set (services/storage);
 * otherwise in-memory. On-chain flags from Trustless Work are synced
 * over these records on read, so the chain wins for
 * approved/released/disputed/resolved.
 */
import { persistStore, registerStore } from './storage';

export type MilestoneState =
  | 'pending'
  | 'evidence_submitted'
  | 'approved'
  | 'rejected'
  | 'released'
  | 'disputed'
  | 'resolved';

export interface EscrowMilestoneRecord {
  description: string;
  /** USDC released for this milestone. */
  amount: number;
  state: MilestoneState;
  evidence: string | null;
  evidenceAt: string | null;
  /** Approver's rejection reason / approval note. */
  reviewNote: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  releasedAt: string | null;
  disputedAt: string | null;
  resolvedAt: string | null;
}

export interface EscrowRecord {
  engagementId: string;
  /** Null until the deploy transaction lands and is looked up. */
  contractId: string | null;
  poolId: number;
  applicationId: number | null;
  title: string;
  /** Pool creator: approver + release signer. */
  creator: string;
  /** Applicant: service provider + receiver. */
  receiver: string;
  disputeResolver: string;
  totalAmount: number;
  /** Last balance reported by Trustless Work (USDC), if known. */
  balance: number | null;
  milestones: EscrowMilestoneRecord[];
  createdAt: string;
  updatedAt: string;
}

const records: EscrowRecord[] = [];

registerStore('escrowRecords', (snapshot) => {
  const s = snapshot as { records?: EscrowRecord[] } | null;
  if (!Array.isArray(s?.records)) return;
  const seen = new Set(records.map((r) => r.engagementId));
  for (const r of s.records) {
    if (!r?.engagementId || seen.has(r.engagementId)) continue;
    seen.add(r.engagementId);
    records.push(r);
  }
});

function persist(): void {
  persistStore('escrowRecords', { records: records.slice(-500) });
}

export function createEscrowRecord(
  input: Omit<
    EscrowRecord,
    'contractId' | 'balance' | 'createdAt' | 'updatedAt' | 'milestones'
  > & { milestones: { description: string; amount: number }[] }
): EscrowRecord {
  const now = new Date().toISOString();
  const record: EscrowRecord = {
    ...input,
    contractId: null,
    balance: null,
    milestones: input.milestones.map((m) => ({
      description: m.description,
      amount: m.amount,
      state: 'pending',
      evidence: null,
      evidenceAt: null,
      reviewNote: null,
      reviewedAt: null,
      approvedAt: null,
      releasedAt: null,
      disputedAt: null,
      resolvedAt: null,
    })),
    createdAt: now,
    updatedAt: now,
  };
  records.push(record);
  if (records.length > 1000) records.splice(0, records.length - 1000);
  persist();
  return record;
}

export function getEscrowByEngagement(
  engagementId: string
): EscrowRecord | null {
  return records.find((r) => r.engagementId === engagementId) ?? null;
}

export function getEscrowByContractId(
  contractId: string
): EscrowRecord | null {
  return records.find((r) => r.contractId === contractId) ?? null;
}

export function listEscrowsForPool(poolId: number): EscrowRecord[] {
  return records
    .filter((r) => r.poolId === poolId)
    .slice()
    .reverse();
}

export function touchEscrow(record: EscrowRecord): void {
  record.updatedAt = new Date().toISOString();
  persist();
}
