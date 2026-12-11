import { Router, Request, Response } from 'express';
import {
  buildMilestoneEscrowPayload,
  trustlessWorkPost,
  trustlessWorkStatus,
  TrustlessWorkNotConfigured,
  TrustlessWorkUpstreamError,
} from '../services/trustlessWork';
import { requireAuth } from '../services/auth';

const router = Router();

// Optional Trustless Work milestone escrow for approved grants.
// All write routes return an unsigned XDR for the role wallet to sign
// in Freighter; POST /escrow/send submits the signed XDR.
// Without TRUSTLESS_WORK_API_KEY / TRUSTLESS_WORK_USDC_ISSUER configured
// these return 503 and the rest of FundFlow is unaffected.

const STELLAR_ADDRESS = /^G[A-Z2-7]{55}$/;
const CONTRACT_ID = /^C[A-Z2-7]{55}$/;

function badRequest(res: Response, message: string) {
  return res.status(400).json({ error: message });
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
    if (e instanceof TrustlessWorkNotConfigured) {
      return res.status(503).json({ error: e.message, configured: false });
    }
    if (e instanceof TrustlessWorkUpstreamError) {
      return res.status(e.status).json({ error: e.message });
    }
    console.error('Trustless Work proxy error:', e);
    return res.status(502).json({ error: 'Trustless Work request failed' });
  }
}

// GET /escrow/status — whether milestone escrow is enabled here.
router.get('/status', (_req: Request, res: Response) => {
  res.json(trustlessWorkStatus());
});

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
  return proxy(res, '/escrow/single-release/release-funds', {
    contractId,
    releaseSigner,
  });
});

// POST /escrow/send — submit a Freighter-signed XDR via Trustless Work.
router.post('/send', requireAuth, async (req: Request, res: Response) => {
  const { signedXdr } = req.body ?? {};
  if (!signedXdr || typeof signedXdr !== 'string') {
    return badRequest(res, 'signedXdr is required');
  }
  return proxy(res, '/helper/send-transaction', { signedXdr });
});

export default router;
