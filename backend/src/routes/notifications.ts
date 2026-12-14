import { Router, Request, Response } from 'express';
import { getApplication, getPool } from '../services/stellar';
import {
  notificationsConfigured,
  notifyAddress,
  setEmailPreference,
  getEmailPreference,
} from '../services/notifications';
import { addNotification, listNotifications, markAllRead } from '../services/inAppNotifications';
import { isValidAddress } from '../services/community';
import { positiveIntId } from '../services/serialize';
import { requireAuth, actor } from '../services/auth';

const router = Router();

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

// GET /notifications/status — whether email sending is configured
router.get('/status', (_req: Request, res: Response) => {
  res.json({ provider: 'Resend', configured: notificationsConfigured() });
});

// GET /notifications/feed/:address — in-app notification center feed
router.get('/feed/:address', requireAuth, (req: Request, res: Response) => {
  if (actor(req) !== req.params.address) return res.status(403).json({ error: 'Cannot read another wallet\'s notifications' });
  res.json(listNotifications(req.params.address));
});

// POST /notifications/feed/:address/read — mark all read
router.post('/feed/:address/read', requireAuth, (req: Request, res: Response) => {
  if (actor(req) !== req.params.address) return res.status(403).json({ error: 'Cannot modify another wallet\'s notifications' });
  res.json({ marked: markAllRead(req.params.address) });
});

// GET /notifications/preferences — read back the saved email for the
// signed-in wallet, so Settings can show what is actually stored
// instead of an empty field that looks like the save never happened.
router.get('/preferences', requireAuth, (req: Request, res: Response) => {
  res.json({
    email: getEmailPreference(actor(req)) ?? null,
    configured: notificationsConfigured(),
  });
});

// POST /notifications/preferences — save an email for a wallet address
router.post('/preferences', requireAuth, (req: Request, res: Response) => {
  const { email } = req.body ?? {}; const address = actor(req);
  if (!isValidAddress(address)) {
    return res.status(400).json({ error: 'Valid wallet address required' });
  }
  const trimmedEmail = typeof email === 'string' ? email.trim() : '';
  if (trimmedEmail.length > 254 || !EMAIL_RE.test(trimmedEmail)) {
    return res.status(400).json({ error: 'Valid email required' });
  }
  setEmailPreference(address, trimmedEmail);
  res.json({ saved: true, email: trimmedEmail, configured: notificationsConfigured() });
});

const recentEvents = new Map<string, number>();

type GrantEvent = 'application_submitted' | 'application_voted' | 'funds_distributed';

// POST /notifications/event — notify the relevant party about a grant event.
// Called by the frontend after the on-chain transaction succeeds. Sending
// is a no-op unless Resend is configured and the recipient saved an email.
router.post('/event', requireAuth, async (req: Request, res: Response) => {
  try {
    const { type, poolId, appId } = (req.body ?? {}) as {
      type?: GrantEvent;
      poolId?: number;
      appId?: number;
    };

    const validEvent =
      (type === 'application_submitted' && positiveIntId(poolId)) ||
      ((type === 'application_voted' || type === 'funds_distributed') &&
        positiveIntId(appId));
    if (!validEvent) {
      return res.status(400).json({ error: 'Unknown event type or missing id' });
    }
    // Spam mitigation (full wallet-signature auth is issue #74): the
    // same event for the same pool/application is only notified once
    // per 30s window, however many times the endpoint is called.
    const eventKey = `${type}:${poolId ?? ''}:${appId ?? ''}`;
    const now = Date.now();
    for (const [key, at] of recentEvents) {
      if (now - at > 30_000) recentEvents.delete(key);
    }
    if (recentEvents.has(eventKey)) {
      return res.json({ sent: false, deduped: true, configured: notificationsConfigured() });
    }
    recentEvents.set(eventKey, now);

    let sent = false;
    if (type === 'application_submitted' && positiveIntId(poolId)) {
      const pool: any = await getPool(Number(poolId));
      addNotification({ address: pool?.creator, type, title: 'New application on your pool',
        body: `A new application was submitted to "${pool?.name ?? poolId}".`, link: `/pools/${poolId}` });
      sent = await notifyAddress(
        pool?.creator,
        'New application on your FundFlow pool',
        `A new application was submitted to your grant pool "${pool?.name ?? poolId}". Open FundFlow to review it.`
      );
    } else if ((type === 'application_voted' || type === 'funds_distributed') && positiveIntId(appId)) {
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
