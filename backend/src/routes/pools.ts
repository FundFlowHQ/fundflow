import { Router, Request, Response } from 'express';
import {
  getPool,
  getPoolCount,
  buildCreatePoolTransaction,
  buildWithdrawTransaction,
  getPoolApplications,
  findVotedApplicationInPool,
  findOwnApplicationInPool,
  isSupportedToken,
  SUPPORTED_TOKENS,
  txBuildErrorResponse,
} from '../services/stellar';
import { serializeBigInts, positiveIntId } from '../services/serialize';

const router = Router();

// GET /pools — fetch all pools
router.get('/', async (req: Request, res: Response) => {
  try {
    const count = await getPoolCount();
    const pools = [];

    for (let i = 1; i <= count; i++) {
      const pool = await getPool(i);
      if (pool) pools.push(pool);
    }

    res.json(serializeBigInts(pools));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch pools' });
  }
});

// GET /pools/:id — fetch single pool
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const poolId = positiveIntId(req.params.id);
    if (!poolId) return res.status(400).json({ error: 'Valid pool id required' });
    const pool = await getPool(poolId);
    if (!pool) return res.status(404).json({ error: 'Pool not found' });
    res.json(serializeBigInts(pool));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch pool' });
  }
});

// GET /pools/:id/applications — fetch applications for a pool
router.get('/:id/applications', async (req: Request, res: Response) => {
  try {
    const poolId = positiveIntId(req.params.id);
    if (!poolId) return res.status(400).json({ error: 'Valid pool id required' });
    const applications = await getPoolApplications(poolId);
    res.json(serializeBigInts(applications));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch applications' });
  }
});

// GET /pools/:id/vote-status?voter=<address> — has this wallet used
// its one vote in this pool, and on which application? Lets the UI
// show the voted state across the whole pool (and on any browser),
// instead of only remembering votes in localStorage.
router.get('/:id/vote-status', async (req: Request, res: Response) => {
  try {
    const poolId = positiveIntId(req.params.id);
    if (!poolId) return res.status(400).json({ error: 'Valid pool id required' });
    const voter = typeof req.query.voter === 'string' ? req.query.voter : '';
    if (!voter) return res.status(400).json({ error: 'Voter address required' });
    const votedApplicationId = await findVotedApplicationInPool(poolId, voter);
    res.json({ hasVoted: votedApplicationId !== null, votedApplicationId });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to check vote status' });
  }
});

// GET /pools/:id/application-status?applicant=<address> — has this
// wallet already applied to this pool, and with which application?
// Lets the UI block the Apply button across browsers/devices, instead
// of only remembering applications in localStorage.
router.get('/:id/application-status', async (req: Request, res: Response) => {
  try {
    const poolId = positiveIntId(req.params.id);
    if (!poolId) return res.status(400).json({ error: 'Valid pool id required' });
    const applicant = typeof req.query.applicant === 'string' ? req.query.applicant : '';
    if (!applicant) return res.status(400).json({ error: 'Applicant address required' });
    const applicationId = await findOwnApplicationInPool(poolId, applicant);
    res.json({ hasApplied: applicationId !== null, applicationId });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to check application status' });
  }
});

// POST /pools — create pool (returns unsigned tx XDR for frontend to sign)
// Optional body field "token": "XLM" (default) or "USDC"
router.post('/', async (req: Request, res: Response) => {
  try {
    const { name, description, amount, deadline, creator, token } = req.body ?? {};

    const trimmedName = typeof name === 'string' ? name.trim() : '';
    const trimmedDescription =
      typeof description === 'string' ? description.trim() : '';
    if (!trimmedName || !trimmedDescription || !creator) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return res
        .status(400)
        .json({ error: 'Amount must be a positive integer (stroops)' });
    }
    if (
      !Number.isSafeInteger(deadline) ||
      deadline <= Math.floor(Date.now() / 1000)
    ) {
      return res
        .status(400)
        .json({ error: 'Deadline must be a future unix timestamp (seconds)' });
    }

    const selectedToken = token ?? 'XLM';
    if (!isSupportedToken(selectedToken)) {
      return res.status(400).json({
        error: `Unsupported token. Supported tokens: ${SUPPORTED_TOKENS.join(', ')}`,
      });
    }

    const xdr = await buildCreatePoolTransaction({
      name: trimmedName,
      description: trimmedDescription,
      amount,
      deadline,
      creator,
      token: selectedToken,
    });

    res.json({ xdr });
  } catch (e) {
    console.error('createPool error:', e);
    const { status, body } = txBuildErrorResponse(e, 'Failed to build create pool transaction');
    res.status(status).json(body);
  }
});

// POST /pools/:id/withdraw — withdraw unclaimed funds after deadline (returns unsigned tx XDR for frontend to sign)
router.post('/:id/withdraw', async (req: Request, res: Response) => {
  try {
    const { caller } = req.body ?? {};
    const poolId = positiveIntId(req.params.id);
    if (!poolId) return res.status(400).json({ error: 'Valid pool id required' });

    if (!caller) {
      return res.status(400).json({ error: 'Missing required field: caller' });
    }

    const xdr = await buildWithdrawTransaction({ poolId, caller });

    res.json({ xdr });
  } catch (e) {
    console.error('withdrawPool error:', e);
    const { status, body } = txBuildErrorResponse(e, 'Failed to build withdraw transaction');
    res.status(status).json(body);
  }
});

export default router;