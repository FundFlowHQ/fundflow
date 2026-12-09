import { Router, Request, Response } from 'express';
import { getPool, getPoolApplications, getPoolCount } from '../services/stellar';

const router = Router();

/**
 * GET /leaderboard — top funded builders, derived from FundFlow's own
 * on-chain pools/applications: approved (distributed) applications are
 * summed per applicant. Amounts are returned in whole XLM units.
 *
 * (Previously this summed every payment on Horizon, which ranked
 * unrelated testnet accounts. Applications carry no timestamps, so
 * there is no honest "this month" filter; ?period= is accepted for
 * backwards compatibility and ignored.)
 */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const count = await getPoolCount();
    const byApplicant = new Map<string, { totalReceived: number; grantCount: number }>();

    for (let poolId = 1; poolId <= count; poolId++) {
      const pool: any = await getPool(poolId);
      if (!pool) continue;
      const applications: any[] = await getPoolApplications(poolId);
      for (const app of applications) {
        if (!app?.is_approved || !app?.applicant) continue;
        const amount = Number(app.amount_requested) / 10_000_000;
        const existing = byApplicant.get(app.applicant) ?? {
          totalReceived: 0,
          grantCount: 0,
        };
        byApplicant.set(app.applicant, {
          totalReceived: existing.totalReceived + amount,
          grantCount: existing.grantCount + 1,
        });
      }
    }

    const leaderboard = Array.from(byApplicant.entries())
      .map(([address, entry]) => ({ address, ...entry }))
      .sort((a, b) => b.totalReceived - a.totalReceived || b.grantCount - a.grantCount);

    res.json(leaderboard);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to fetch leaderboard' });
  }
});

export default router;
