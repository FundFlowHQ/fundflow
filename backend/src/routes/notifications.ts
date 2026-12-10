import { Router, Request, Response } from 'express';
import { getApplication, getPool } from '../services/stellar';
import {
  notificationsConfigured,
  notifyAddress,
  setEmailPreference,
} from '../services/notifications';
import { addNotification, listNotifications, markAllRead } from '../services/inAppNotifications';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// GET /notifications/status — whether email sending is configured
router.get('/status', (_req: Request, res: Response) => {
  res.json({ provider: 'Resend', configured: notificationsConfigured() });
});

// GET /notifications/feed/:address — in-app notification center feed
router.get('/feed/:address', (req: Request, res: Response) => {
  res.json(listNotifications(req.params.address));
});

// POST /notifications/feed/:address/read — mark all read
router.post('/feed/:address/read', (req: Request, res: Response) => {
  res.json({ marked: markAllRead(req.params.address) });
});

// POST /notifications/preferences — save an email for a wallet address
router.post('/preferences', (req: Request, res: Response) => {
  const { address, email } = req.body ?? {};
  if (typeof address !== 'string' || address.length < 10) {
    return res.status(400).json({ error: 'Valid wallet address required' });
  }
  if (typeof email !== 'string' || !EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Valid email required' });
  }
  setEmailPreference(address, email);
  res.json({ saved: true, configured: notificationsConfigured() });
});

type GrantEvent = 'application_submitted' | 'application_voted' | 'funds_distributed';

// POST /notifications/event — notify the relevant party about a grant event.
// Called by the frontend after the on-chain transaction succeeds. Sending
// is a no-op unless Resend is configured and the recipient saved an email.
router.post('/event', async (req: Request, res: Response) => {
  try {
    const { type, poolId, appId } = (req.body ?? {}) as {
      type?: GrantEvent;
      poolId?: number;
      appId?: number;
    };

    let sent = false;
    if (type === 'application_submitted' && poolId) {
      const pool: any = await getPool(Number(poolId));
      addNotification({ address: pool?.creator, type, title: 'New application on your pool',
        body: `A new application was submitted to "${pool?.name ?? poolId}".`, link: `/pools/${poolId}` });
      sent = await notifyAddress(
        pool?.creator,
        'New application on your FundFlow pool',
        `A new application was submitted to your grant pool "${pool?.name ?? poolId}". Open FundFlow to review it.`
      );
    } else if ((type === 'application_voted' || type === 'funds_distributed') && appId) {
      const app: any = await getApplication(Number(appId));
      addNotification({ address: app?.applicant, type,
        title: type === 'funds_distributed' ? 'Your grant was distributed' : 'Your application received a vote',
        body: type === 'funds_distributed'
          ? 'Funds for your approved grant application have been distributed to your Stellar wallet.'
          : 'Your grant application received a new vote on FundFlow.',
        link: app?.pool_id ? `/pools/${app.pool_id}` : null });
      sent = await notifyAddress(
        app?.applicant,
        type === 'funds_distributed'
          ? 'Your FundFlow grant was distributed'
          : 'Your FundFlow application received a vote',
        type === 'funds_distributed'
          ? 'Funds for your approved grant application have been distributed to your Stellar wallet.'
          : 'Your grant application received a new vote on FundFlow.'
      );
    } else {
      return res.status(400).json({ error: 'Unknown event type or missing id' });
    }

    res.json({ sent, configured: notificationsConfigured() });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Failed to process notification event' });
  }
});

export default router;
