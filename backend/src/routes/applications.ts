import { Router, Request, Response } from 'express';
import {
  getApplication,
  buildApplyTransaction,
  buildVoteTransaction,
  buildDistributeTransaction,
} from '../services/stellar';

const router = Router();

// GET /applications/:id — fetch single application
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const app = await getApplication(Number(req.params.id));
    if (!app) return res.status(404).json({ error: 'Application not found' });
    res.json(app);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch application' });
  }
});

// POST /applications — submit application
router.post('/', async (req: Request, res: Response) => {
  try {
    const { pool_id, applicant, proposal, amount_requested, ipfs_hash } = req.body;

    if (!pool_id || !applicant || !proposal || !amount_requested) {
      return res.status(400).json({ error: 'Missing required fields' });
    }

    // The contract Application struct has no ipfs_hash field, so embed the
    // CID as a marker in the on-chain proposal text; the frontend parses
    // it back out for the IPFS link / load-full-proposal button.
    const proposalText = ipfs_hash ? `${proposal}\n[IPFS:${ipfs_hash}]` : proposal;
    const xdr = await buildApplyTransaction({
      poolId: Number(pool_id),
      applicant,
      proposal: proposalText,
      amountRequested: Number(amount_requested),
    });
    res.json({ xdr });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to submit application' });
  }
});

// POST /applications/:id/vote — build unsigned vote tx XDR for Freighter
router.post('/:id/vote', async (req: Request, res: Response) => {
  try {
    const { voter } = req.body;
    const appId = Number(req.params.id);
    if (!voter) {
      return res.status(400).json({ error: 'Voter address required' });
    }
    const xdr = await buildVoteTransaction({ appId, voter });
    res.json({ xdr });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to build vote transaction' });
  }
});

// POST /applications/:id/distribute — build unsigned distribute tx XDR.
// The contract enforces that only the pool creator can distribute.
router.post('/:id/distribute', async (req: Request, res: Response) => {
  try {
    const { caller } = req.body;
    const appId = Number(req.params.id);
    if (!caller) {
      return res.status(400).json({ error: 'Caller address required' });
    }
    const xdr = await buildDistributeTransaction({ appId, caller });
    res.json({ xdr });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to build distribute transaction' });
  }
});

export default router;