import { Router, Request, Response } from 'express';
import {
  getApplication,
  buildApplyTransaction,
  buildVoteTransaction,
  buildDistributeTransaction,
  txBuildErrorResponse,
} from '../services/stellar';
import { serializeBigInts, positiveIntId } from '../services/serialize';

const router = Router();

// GET /applications/:id — fetch single application
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const appId = positiveIntId(req.params.id);
    if (!appId) return res.status(400).json({ error: 'Valid application id required' });
    const app = await getApplication(appId);
    if (!app) return res.status(404).json({ error: 'Application not found' });
    // Same serializer as pools: bigint fields must not 500 res.json.
    res.json(serializeBigInts(app));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch application' });
  }
});

// POST /applications — submit application
router.post('/', async (req: Request, res: Response) => {
  try {
    const { pool_id, applicant, proposal, amount_requested, ipfs_hash } = req.body ?? {};

    const poolId = positiveIntId(pool_id);
    if (!poolId) return res.status(400).json({ error: 'Valid pool_id required' });
    if (!applicant || typeof proposal !== 'string' || !proposal.trim()) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    if (!Number.isSafeInteger(amount_requested) || amount_requested <= 0) {
      return res
        .status(400)
        .json({ error: 'amount_requested must be a positive integer (stroops)' });
    }

    // The contract Application struct has no ipfs_hash field, so embed the
    // CID as a marker in the on-chain proposal text; the frontend parses
    // it back out for the IPFS link / load-full-proposal button.
    const proposalText = ipfs_hash ? `${proposal}\n[IPFS:${ipfs_hash}]` : proposal;
    const xdr = await buildApplyTransaction({
      poolId,
      applicant,
      proposal: proposalText,
      amountRequested: amount_requested,
    });
    res.json({ xdr });
  } catch (e) {
    console.error(e);
    const { status, body } = txBuildErrorResponse(e, 'Failed to submit application');
    res.status(status).json(body);
  }
});

// POST /applications/:id/vote — build unsigned vote tx XDR for Freighter
router.post('/:id/vote', async (req: Request, res: Response) => {
  try {
    const { voter } = req.body ?? {};
    const appId = positiveIntId(req.params.id);
    if (!appId) return res.status(400).json({ error: 'Valid application id required' });
    if (!voter) {
      return res.status(400).json({ error: 'Voter address required' });
    }
    const xdr = await buildVoteTransaction({ appId, voter });
    res.json({ xdr });
  } catch (e) {
    console.error(e);
    const { status, body } = txBuildErrorResponse(e, 'Failed to build vote transaction');
    res.status(status).json(body);
  }
});

// POST /applications/:id/distribute — build unsigned distribute tx XDR.
// The contract enforces that only the pool creator can distribute.
router.post('/:id/distribute', async (req: Request, res: Response) => {
  try {
    const { caller } = req.body ?? {};
    const appId = positiveIntId(req.params.id);
    if (!appId) return res.status(400).json({ error: 'Valid application id required' });
    if (!caller) {
      return res.status(400).json({ error: 'Caller address required' });
    }
    const xdr = await buildDistributeTransaction({ appId, caller });
    res.json({ xdr });
  } catch (e) {
    console.error(e);
    const { status, body } = txBuildErrorResponse(e, 'Failed to build distribute transaction');
    res.status(status).json(body);
  }
});

export default router;