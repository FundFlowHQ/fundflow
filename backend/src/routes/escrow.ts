import { Router, Request, Response } from 'express';
import {
  buildMilestoneEscrowPayload,
  buildMultiReleaseEscrowPayload,
  trustlessWorkGet,
  trustlessWorkPost,
  trustlessWorkStatus,
  TrustlessWorkNotConfigured,
  TrustlessWorkUpstreamError,
} from '../services/trustlessWork';
import { actor, requireAuth } from '../services/auth';
import {
  createEscrowRecord,
  getEscrowByContractId,
  getEscrowByEngagement,
  listEscrowsForPool,
  touchEscrow,
  EscrowRecord,
} from '../services/escrowRecords';
import { addNotification } from '../services/inAppNotifications';

const router = Router();

// Trustless Work milestone escrow for approved grants.
//
// New escrows are MULTI-release: each milestone has its own USDC
// amount and is released independently, but only after this exact
// sequence — there is no automatic release on the applicant's word:
//   1. Applicant submits evidence (repo/demo/report link or text)
//      via an on-chain change-milestone-status transaction.
//   2. Pool creator (approver) reviews the evidence in FundFlow and
//      explicitly approves (on-chain approve) or rejects with a
//      reason (recorded here; applicant can resubmit evidence).
//   3. Only then can the creator (release signer) release that
//      milestone's funds.
// Roles: creator = approver + releaseSigner, applicant =
// serviceProvider + receiver, disputeResolver = named third party
// (defaults to creator; a distinct resolver is recommended).
//
// Every write route returns an unsigned XDR for the role wallet to
// sign; POST /escrow/send submits it, then POST /escrow/sync reads
// the real state back from Trustless Work (validateOnChain) so the
// UI never shows a success the chain did not confirm.
// The legacy single-release routes at the bottom are kept for
// escrows created before multi-release; new UI uses multi-release.
// Without TRUSTLESS_WORK_API_KEY / TRUSTLESS_WORK_USDC_ISSUER these
// return 503 and the rest of FundFlow is unaffected.

const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;
const CONTRACT_ID = /^C[A-Z2-7]{55}$/;

function badRequest(res: Response, message: string) {
  return res.status(400).json({ error: message });
}

function upstreamError(res: Response, e: unknown) {
  if (e instanceof TrustlessWorkNotConfigured) {
    return res.status(503).json({ error: e.message, configured: false });
  }
  if (e instanceof TrustlessWorkUpstreamError) {
    return res.status(e.status).json({ error: e.message });
  }
  console.error('Trustless Work proxy error:', e);
  return res.status(502).json({
    error:
      'Trustless Work request failed before anything was sent. ' +
      'Check the escrow state and try again.',
  });
}

async function proxy(
  res: Response,
  path: string,
  payload: Record<string, unknown>
) {
  try {
    const data = await trustlessWorkPost(path, payload);
    return res.json(data);
  } catch (e) {
    return upstreamError(res, e);
  }
}

/** The signing wallet in the payload must be the authenticated actor. */
function requireActor(
  req: Request,
  res: Response,
  address: unknown,
  role: string
): boolean {
  if (address !== actor(req)) {
    res.status(403).json({
      error: `Only the ${role} wallet can do this. Connect that wallet and sign in again.`,
    });
    return false;
  }
  return true;
}

function parseMilestoneIndex(
  res: Response,
  record: EscrowRecord,
  value: unknown
): number | null {
  const index = Number(value);
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= record.milestones.length
  ) {
    badRequest(
      res,
      `milestoneIndex must be between 0 and ${record.milestones.length - 1}`
    );
    return null;
  }
  return index;
}

function loadRecord(
  res: Response,
  contractId: unknown
): EscrowRecord | null {
  if (!CONTRACT_ID.test(String(contractId ?? ''))) {
    badRequest(res, 'contractId must be a Stellar C... address');
    return null;
  }
  const record = getEscrowByContractId(String(contractId));
  if (!record) {
    res.status(404).json({
      error:
        'No FundFlow escrow record for that contract. It may have been ' +
        'created outside FundFlow, or the backend record was lost.',
    });
    return null;
  }
  return record;
}

type AnyObject = Record<string, unknown>;

function asEscrowList(data: unknown): AnyObject[] {
  if (Array.isArray(data)) return data as AnyObject[];
  if (data && typeof data === 'object') {
    const obj = data as AnyObject;
    for (const key of ['escrows', 'data', 'results']) {
      if (Array.isArray(obj[key])) return obj[key] as AnyObject[];
    }
    if (obj.contractId) return [obj];
  }
  return [];
}

/**
 * Sync a record from Trustless Work's on-chain view. Chain flags win
 * for approved/released/disputed/resolved. A FundFlow rejection is
 * kept while the on-chain evidence is still the rejected evidence;
 * new evidence moves the milestone back to evidence_submitted.
 * Returns true when state changed (and notifies the other party).
 */
async function syncFromChain(record: EscrowRecord): Promise<boolean> {
  if (!record.contractId) return false;
  const data = await trustlessWorkGet('/helper/get-escrow-by-contract-ids', {
    contractIds: record.contractId,
    validateOnChain: 'true',
  });
  const onChain = asEscrowList(data).find(
    (e) => e.contractId === record.contractId
  );
  if (!onChain) return false;

  let changed = false;
  const balance = Number(onChain.balance);
  if (Number.isFinite(balance) && balance !== record.balance) {
    record.balance = balance;
    changed = true;
  }
  const milestones = Array.isArray(onChain.milestones)
    ? (onChain.milestones as AnyObject[])
    : [];
  const now = new Date().toISOString();

  milestones.forEach((m, i) => {
    const local = record.milestones[i];
    if (!local) return;
    const flags = (m.flags ?? {}) as AnyObject;
    const evidence =
      typeof m.evidence === 'string' && m.evidence ? m.evidence : null;
    const status = String(m.status ?? '').toLowerCase();
    const before = local.state;

    if (flags.released) {
      local.state = 'released';
      local.releasedAt = local.releasedAt ?? now;
    } else if (flags.resolved) {
      local.state = 'resolved';
      local.resolvedAt = local.resolvedAt ?? now;
    } else if (flags.disputed) {
      local.state = 'disputed';
      local.disputedAt = local.disputedAt ?? now;
    } else if (flags.approved) {
      local.state = 'approved';
      local.approvedAt = local.approvedAt ?? now;
    } else if (status === 'completed' && evidence) {
      if (local.state === 'rejected' && evidence === local.evidence) {
        // Still the evidence the approver rejected; wait for new proof.
      } else {
        if (evidence !== local.evidence) {
          local.evidence = evidence;
          local.evidenceAt = now;
          local.reviewNote = null;
          local.reviewedAt = null;
        }
        local.state = 'evidence_submitted';
      }
    }

    if (local.state !== before) {
      changed = true;
      const link = `/pools/${record.poolId}`;
      if (local.state === 'evidence_submitted') {
        addNotification({
          address: record.creator,
          type: 'escrow_evidence',
          title: 'Milestone evidence submitted for your review',
          body: `Milestone ${i + 1} of "${record.title}" has evidence waiting. Review it before approving release.`,
          link,
        });
      } else if (local.state === 'approved') {
        addNotification({
          address: record.receiver,
          type: 'escrow_approved',
          title: 'Milestone approved',
          body: `Milestone ${i + 1} of "${record.title}" was approved. The creator can now release ${local.amount} USDC.`,
          link,
        });
      } else if (local.state === 'released') {
        addNotification({
          address: record.receiver,
          type: 'escrow_released',
          title: 'Milestone funds released',
          body: `${local.amount} USDC for milestone ${i + 1} of "${record.title}" was released to your wallet (minus any platform fee).`,
          link,
        });
      } else if (local.state === 'disputed') {
        for (const address of [record.creator, record.receiver]) {
          addNotification({
            address,
            type: 'escrow_disputed',
            title: 'Milestone dispute opened',
            body: `Milestone ${i + 1} of "${record.title}" is in dispute. The dispute resolver decides the split.`,
            link,
          });
        }
      } else if (local.state === 'resolved') {
        for (const address of [record.creator, record.receiver]) {
          addNotification({
            address,
            type: 'escrow_resolved',
            title: 'Milestone dispute resolved',
            body: `The dispute on milestone ${i + 1} of "${record.title}" was resolved by the dispute resolver.`,
            link,
          });
        }
      }
    }
  });

  if (changed) touchEscrow(record);
  return changed;
}

async function syncBestEffort(record: EscrowRecord): Promise<void> {
  try {
    await syncFromChain(record);
  } catch (e) {
    // Reads must not fail because the upstream lookup did; the
    // record is returned as-is and the UI can refresh again.
    console.error('Escrow sync failed:', e);
  }
}

// GET /escrow/status — whether milestone escrow is enabled here.
router.get('/status', (_req: Request, res: Response) => {
  res.json(trustlessWorkStatus());
});

// GET /escrow/pool/:poolId — escrows recorded for a pool, synced
// from chain where possible. Public: escrow state is on-chain data.
router.get('/pool/:poolId', async (req: Request, res: Response) => {
  const poolId = Number(req.params.poolId);
  if (!Number.isInteger(poolId) || poolId <= 0) {
    return badRequest(res, 'Valid pool id required');
  }
  const records = listEscrowsForPool(poolId);
  for (const record of records) {
    if (record.contractId) await syncBestEffort(record);
  }
  return res.json({ escrows: records });
});

// POST /escrow/multi-release — build unsigned deploy XDR for a
// multi-release escrow and record it against the pool/application.
// The deploy response carries no contractId, so after signing and
// sending, the client calls POST /escrow/lookup with engagementId.
router.post('/multi-release', requireAuth, async (req: Request, res: Response) => {
  const {
    poolId,
    applicationId,
    receiver,
    disputeResolver,
    title,
    milestones,
  } = req.body ?? {};
  const creator = actor(req);

  if (!Number.isInteger(poolId) || poolId <= 0) {
    return badRequest(res, 'poolId must be a positive integer');
  }
  if (!STELLAR_ADDRESS.test(receiver ?? '')) {
    return badRequest(res, 'receiver must be the applicant Stellar G... address');
  }
  if (disputeResolver && !STELLAR_ADDRESS.test(disputeResolver)) {
    return badRequest(res, 'disputeResolver must be a Stellar G... address');
  }
  if (
    !Array.isArray(milestones) ||
    milestones.length === 0 ||
    milestones.length > 10 ||
    milestones.some(
      (m) =>
        !m ||
        typeof m.description !== 'string' ||
        !m.description.trim() ||
        typeof m.amount !== 'number' ||
        !(m.amount > 0)
    )
  ) {
    return badRequest(
      res,
      'milestones must be 1-10 items, each with a description and a positive USDC amount'
    );
  }

  const totalAmount = milestones.reduce(
    (sum: number, m: { amount: number }) => sum + m.amount,
    0
  );
  const engagementId = `fundflow-pool-${poolId}-${
    Number.isInteger(applicationId) ? `app-${applicationId}-` : ''
  }${Date.now().toString(36)}`;
  const escrowTitle =
    typeof title === 'string' && title.trim()
      ? title.trim().slice(0, 120)
      : `FundFlow pool #${poolId} milestone grant`;

  try {
    const data = (await trustlessWorkPost(
      '/deployer/multi-release',
      buildMultiReleaseEscrowPayload({
        signer: creator,
        receiver,
        disputeResolver: disputeResolver || undefined,
        title: escrowTitle,
        description:
          `Milestone escrow for a grant from FundFlow pool #${poolId}. ` +
          'Each milestone releases only after the applicant submits ' +
          'evidence and the pool creator reviews and approves it.',
        milestones: milestones.map(
          (m: { description: string; amount: number }) => ({
            description: m.description.trim(),
            amount: m.amount,
          })
        ),
        engagementId,
      })
    )) as AnyObject;
    if (!data?.unsignedTransaction) {
      return res.status(502).json({
        error:
          'Trustless Work responded without a transaction to sign, so no escrow was created. Try again.',
      });
    }
    const record = createEscrowRecord({
      engagementId,
      poolId,
      applicationId: Number.isInteger(applicationId) ? applicationId : null,
      title: escrowTitle,
      creator,
      receiver,
      disputeResolver: disputeResolver || creator,
      totalAmount,
      milestones: milestones.map(
        (m: { description: string; amount: number }) => ({
          description: m.description.trim(),
          amount: m.amount,
        })
      ),
    });
    return res.json({ ...data, engagementId, record });
  } catch (e) {
    return upstreamError(res, e);
  }
});

// POST /escrow/lookup — after the deploy transaction is sent, find
// the deployed contractId by engagementId and attach it to the record.
router.post('/lookup', requireAuth, async (req: Request, res: Response) => {
  const { engagementId } = req.body ?? {};
  const record =
    typeof engagementId === 'string'
      ? getEscrowByEngagement(engagementId)
      : null;
  if (!record) {
    return res.status(404).json({ error: 'No escrow record for that engagementId' });
  }
  if (record.contractId) {
    await syncBestEffort(record);
    return res.json({ record });
  }
  try {
    const data = await trustlessWorkGet('/helper/get-escrows-by-signer', {
      signer: record.creator,
      engagementId: record.engagementId,
      validateOnChain: 'true',
    });
    const found = asEscrowList(data).find(
      (e) => e.engagementId === record.engagementId && e.contractId
    );
    if (!found) {
      return res.status(404).json({
        error:
          'Escrow not found on Trustless Work yet. If you just signed the deploy transaction, wait a few seconds and refresh — it may still be indexing.',
        record,
      });
    }
    record.contractId = String(found.contractId);
    touchEscrow(record);
    await syncBestEffort(record);
    return res.json({ record });
  } catch (e) {
    return upstreamError(res, e);
  }
});

// POST /escrow/sync — read real state back from chain after an
// action transaction lands. This is what confirms success.
router.post('/sync', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  try {
    await syncFromChain(record);
    return res.json({ record });
  } catch (e) {
    return upstreamError(res, e);
  }
});

// POST /escrow/multi-release/fund — unsigned XDR to fund the escrow
// with USDC. Creator signs. Amount defaults to the unfunded remainder.
router.post('/multi-release/fund', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  if (!requireActor(req, res, record.creator, 'pool creator')) return;
  await syncBestEffort(record);
  const remaining =
    record.totalAmount - (record.balance ?? 0);
  const amount =
    typeof req.body?.amount === 'number' ? req.body.amount : remaining;
  if (!(amount > 0)) {
    return badRequest(
      res,
      record.balance !== null && remaining <= 0
        ? 'This escrow is already fully funded.'
        : 'amount must be a positive number (USDC)'
    );
  }
  if (amount > record.totalAmount) {
    return badRequest(
      res,
      `amount exceeds the escrow total of ${record.totalAmount} USDC`
    );
  }
  return proxy(res, '/escrow/multi-release/fund-escrow', {
    contractId: record.contractId,
    signer: record.creator,
    amount,
  });
});

// POST /escrow/multi-release/evidence — applicant submits proof of
// work (link/text). Builds the on-chain change-milestone-status XDR;
// the milestone only counts as submitted once that transaction lands
// and /escrow/sync reads the evidence back from chain.
router.post('/multi-release/evidence', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  if (!requireActor(req, res, record.receiver, 'applicant')) return;
  const index = parseMilestoneIndex(res, record, req.body?.milestoneIndex);
  if (index === null) return;
  const evidence =
    typeof req.body?.evidence === 'string' ? req.body.evidence.trim() : '';
  if (evidence.length < 10 || evidence.length > 2000) {
    return badRequest(
      res,
      'evidence must be 10-2000 characters: paste a link to the work (repo, demo, report) plus a short note on what was delivered'
    );
  }
  await syncBestEffort(record);
  const milestone = record.milestones[index];
  if (milestone.state !== 'pending' && milestone.state !== 'rejected') {
    return res.status(409).json({
      error: `Milestone ${index + 1} is ${milestone.state.replace('_', ' ')}; evidence can only be submitted for a pending or rejected milestone.`,
    });
  }
  return proxy(res, '/escrow/multi-release/change-milestone-status', {
    contractId: record.contractId,
    milestoneIndex: String(index),
    newEvidence: evidence,
    newStatus: 'Completed',
    serviceProvider: record.receiver,
  });
});

// POST /escrow/multi-release/reject — approver rejects submitted
// evidence with a reason. No on-chain transaction: not approving is
// what keeps funds locked. Applicant is notified and can resubmit.
router.post('/multi-release/reject', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  if (!requireActor(req, res, record.creator, 'pool creator (approver)')) return;
  const index = parseMilestoneIndex(res, record, req.body?.milestoneIndex);
  if (index === null) return;
  const reason =
    typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
  if (reason.length < 5 || reason.length > 1000) {
    return badRequest(
      res,
      'reason is required (5-1000 characters) so the applicant knows what to fix'
    );
  }
  await syncBestEffort(record);
  const milestone = record.milestones[index];
  if (milestone.state !== 'evidence_submitted') {
    return res.status(409).json({
      error: `Milestone ${index + 1} has no evidence awaiting review (state: ${milestone.state.replace('_', ' ')}).`,
    });
  }
  milestone.state = 'rejected';
  milestone.reviewNote = reason;
  milestone.reviewedAt = new Date().toISOString();
  touchEscrow(record);
  addNotification({
    address: record.receiver,
    type: 'escrow_rejected',
    title: 'Milestone evidence needs changes',
    body: `Milestone ${index + 1} of "${record.title}" was not approved: ${reason}`,
    link: `/pools/${record.poolId}`,
  });
  return res.json({ record });
});

// POST /escrow/multi-release/approve — approver approves reviewed
// evidence. Blocked unless evidence was actually submitted, so
// approval can never happen on the applicant's say-so alone.
router.post('/multi-release/approve', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  if (!requireActor(req, res, record.creator, 'pool creator (approver)')) return;
  const index = parseMilestoneIndex(res, record, req.body?.milestoneIndex);
  if (index === null) return;
  await syncBestEffort(record);
  const milestone = record.milestones[index];
  if (milestone.state !== 'evidence_submitted') {
    return res.status(409).json({
      error:
        milestone.state === 'pending'
          ? `Milestone ${index + 1} cannot be approved yet: the applicant has not submitted evidence.`
          : `Milestone ${index + 1} is ${milestone.state.replace('_', ' ')} and cannot be approved.`,
    });
  }
  return proxy(res, '/escrow/multi-release/approve-milestone', {
    contractId: record.contractId,
    milestoneIndex: String(index),
    approver: record.creator,
  });
});

// POST /escrow/multi-release/release — release one approved
// milestone's funds to the applicant. Creator (release signer) signs.
router.post('/multi-release/release', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  if (!requireActor(req, res, record.creator, 'pool creator (release signer)')) return;
  const index = parseMilestoneIndex(res, record, req.body?.milestoneIndex);
  if (index === null) return;
  await syncBestEffort(record);
  const milestone = record.milestones[index];
  if (milestone.state !== 'approved') {
    return res.status(409).json({
      error: `Milestone ${index + 1} cannot be released: it must be approved first (state: ${milestone.state.replace('_', ' ')}).`,
    });
  }
  return proxy(res, '/escrow/multi-release/release-milestone-funds', {
    contractId: record.contractId,
    releaseSigner: record.creator,
    milestoneIndex: String(index),
  });
});

// POST /escrow/multi-release/dispute — either party opens a dispute
// on a milestone (the dispute resolver cannot raise one).
router.post('/multi-release/dispute', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  const me = actor(req);
  if (me !== record.creator && me !== record.receiver) {
    return res.status(403).json({
      error: 'Only the pool creator or the applicant can open a dispute.',
    });
  }
  if (me === record.disputeResolver) {
    return res.status(403).json({
      error:
        'The dispute resolver cannot raise a dispute on this escrow. The other party must open it.',
    });
  }
  const index = parseMilestoneIndex(res, record, req.body?.milestoneIndex);
  if (index === null) return;
  await syncBestEffort(record);
  const milestone = record.milestones[index];
  if (
    milestone.state === 'released' ||
    milestone.state === 'resolved' ||
    milestone.state === 'disputed'
  ) {
    return res.status(409).json({
      error: `Milestone ${index + 1} is already ${milestone.state}.`,
    });
  }
  return proxy(res, '/escrow/multi-release/dispute-milestone', {
    contractId: record.contractId,
    milestoneIndex: String(index),
    signer: me,
  });
});

// POST /escrow/multi-release/resolve — dispute resolver splits a
// disputed milestone between applicant and creator.
router.post('/multi-release/resolve', requireAuth, async (req: Request, res: Response) => {
  const record = loadRecord(res, req.body?.contractId);
  if (!record) return;
  if (!requireActor(req, res, record.disputeResolver, 'dispute resolver')) return;
  const index = parseMilestoneIndex(res, record, req.body?.milestoneIndex);
  if (index === null) return;
  const distributions = req.body?.distributions;
  if (
    !Array.isArray(distributions) ||
    distributions.length === 0 ||
    distributions.some(
      (d) =>
        !d ||
        (d.address !== record.creator && d.address !== record.receiver) ||
        typeof d.amount !== 'number' ||
        !(d.amount > 0)
    )
  ) {
    return badRequest(
      res,
      'distributions must pay positive USDC amounts to the applicant and/or the pool creator only'
    );
  }
  const total = distributions.reduce(
    (sum: number, d: { amount: number }) => sum + d.amount,
    0
  );
  const milestone = record.milestones[index];
  if (total > milestone.amount) {
    return badRequest(
      res,
      `distributions total ${total} USDC, more than this milestone's ${milestone.amount} USDC`
    );
  }
  await syncBestEffort(record);
  if (milestone.state !== 'disputed') {
    return res.status(409).json({
      error: `Milestone ${index + 1} is not in dispute (state: ${milestone.state.replace('_', ' ')}).`,
    });
  }
  return proxy(res, '/escrow/multi-release/resolve-milestone-dispute', {
    contractId: record.contractId,
    disputeResolver: record.disputeResolver,
    milestoneIndex: String(index),
    distributions,
  });
});

// POST /escrow/send — submit a signed escrow XDR via Trustless Work.
router.post('/send', requireAuth, async (req: Request, res: Response) => {
  const { signedXdr } = req.body ?? {};
  if (!signedXdr || typeof signedXdr !== 'string') {
    return badRequest(res, 'signedXdr is required');
  }
  return proxy(res, '/helper/send-transaction', { signedXdr });
});

// ---- Legacy single-release routes (pre-multi-release escrows) ----

// POST /escrow/milestone — build unsigned deploy XDR for a
// single-release milestone escrow paying `receiver` on approval.
router.post('/milestone', requireAuth, async (req: Request, res: Response) => {
  const {
    signer,
    receiver,
    disputeResolver,
    title,
    description,
    amount,
    milestones,
    engagementId,
  } = req.body ?? {};

  if (!STELLAR_ADDRESS.test(signer ?? '')) {
    return badRequest(res, 'signer must be a Stellar G... address');
  }
  if (!requireActor(req, res, signer, 'escrow signer')) return;
  if (!STELLAR_ADDRESS.test(receiver ?? '')) {
    return badRequest(res, 'receiver must be a Stellar G... address');
  }
  if (disputeResolver && !STELLAR_ADDRESS.test(disputeResolver)) {
    return badRequest(res, 'disputeResolver must be a Stellar G... address');
  }
  if (!title || !description || !engagementId) {
    return badRequest(res, 'title, description and engagementId are required');
  }
  if (typeof amount !== 'number' || !(amount > 0)) {
    return badRequest(res, 'amount must be a positive number (USDC)');
  }
  if (
    !Array.isArray(milestones) ||
    milestones.length === 0 ||
    milestones.length > 10 ||
    milestones.some((m) => typeof m !== 'string' || !m.trim())
  ) {
    return badRequest(res, 'milestones must be 1-10 non-empty descriptions');
  }

  return proxy(
    res,
    '/deployer/single-release',
    buildMilestoneEscrowPayload({
      signer,
      receiver,
      disputeResolver,
      title,
      description,
      amount,
      milestones,
      engagementId,
    })
  );
});

// POST /escrow/fund — unsigned XDR to fund a deployed escrow.
router.post('/fund', requireAuth, async (req: Request, res: Response) => {
  const { contractId, signer, amount } = req.body ?? {};
  if (!CONTRACT_ID.test(contractId ?? '')) {
    return badRequest(res, 'contractId must be a Stellar C... address');
  }
  if (!STELLAR_ADDRESS.test(signer ?? '')) {
    return badRequest(res, 'signer must be a Stellar G... address');
  }
  if (!requireActor(req, res, signer, 'escrow signer')) return;
  if (typeof amount !== 'number' || !(amount > 0)) {
    return badRequest(res, 'amount must be a positive number (USDC)');
  }
  return proxy(res, '/escrow/single-release/fund-escrow', {
    contractId,
    signer,
    amount,
  });
});

// POST /escrow/milestone-status — applicant marks a milestone complete
// with evidence (unsigned XDR, signed by the service provider).
router.post('/milestone-status', requireAuth, async (req: Request, res: Response) => {
  const { contractId, milestoneIndex, newEvidence, serviceProvider } =
    req.body ?? {};
  if (!CONTRACT_ID.test(contractId ?? '')) {
    return badRequest(res, 'contractId must be a Stellar C... address');
  }
  if (!STELLAR_ADDRESS.test(serviceProvider ?? '')) {
    return badRequest(res, 'serviceProvider must be a Stellar G... address');
  }
  if (!requireActor(req, res, serviceProvider, 'applicant')) return;
  if (!newEvidence) return badRequest(res, 'newEvidence is required');
  return proxy(res, '/escrow/single-release/change-milestone-status', {
    contractId,
    milestoneIndex: String(milestoneIndex ?? '0'),
    newEvidence,
    newStatus: 'Completed',
    serviceProvider,
  });
});

// POST /escrow/approve — creator approves a completed milestone
// (unsigned XDR, signed by the approver).
router.post('/approve', requireAuth, async (req: Request, res: Response) => {
  const { contractId, milestoneIndex, approver } = req.body ?? {};
  if (!CONTRACT_ID.test(contractId ?? '')) {
    return badRequest(res, 'contractId must be a Stellar C... address');
  }
  if (!STELLAR_ADDRESS.test(approver ?? '')) {
    return badRequest(res, 'approver must be a Stellar G... address');
  }
  if (!requireActor(req, res, approver, 'approver')) return;
  return proxy(res, '/escrow/single-release/approve-milestone', {
    contractId,
    milestoneIndex: String(milestoneIndex ?? '0'),
    approver,
  });
});

// POST /escrow/release — release escrow funds to the receiver after
// approval (unsigned XDR, signed by the release signer).
router.post('/release', requireAuth, async (req: Request, res: Response) => {
  const { contractId, releaseSigner } = req.body ?? {};
  if (!CONTRACT_ID.test(contractId ?? '')) {
    return badRequest(res, 'contractId must be a Stellar C... address');
  }
  if (!STELLAR_ADDRESS.test(releaseSigner ?? '')) {
    return badRequest(res, 'releaseSigner must be a Stellar G... address');
  }
  if (!requireActor(req, res, releaseSigner, 'release signer')) return;
  return proxy(res, '/escrow/single-release/release-funds', {
    contractId,
    releaseSigner,
  });
});

export default router;
