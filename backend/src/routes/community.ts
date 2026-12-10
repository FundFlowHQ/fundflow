import { Router, Request, Response } from 'express';
import {
  addComment,
  getProfile,
  listComments,
  listProfiles,
  saveProfile,
} from '../services/community';
import { getApplication } from '../services/stellar';
import { addNotification } from '../services/inAppNotifications';

const router = Router();

// Profiles and comments are stored in backend memory (no database yet),
// so they reset on backend restart. See services/community.ts.

// GET /community/profiles — all saved contributor profiles
router.get('/profiles', (_req: Request, res: Response) => {
  res.json(listProfiles());
});

// GET /community/profiles/:address — one profile (404 if never saved)
router.get('/profiles/:address', (req: Request, res: Response) => {
  const profile = getProfile(req.params.address);
  if (!profile) return res.status(404).json({ error: 'Profile not found' });
  res.json(profile);
});

// POST /community/profiles — create/update a profile for a wallet address
router.post('/profiles', (req: Request, res: Response) => {
  const result = saveProfile(req.body ?? {});
  if ('error' in result) return res.status(400).json({ error: result.error });
  res.json(result.profile);
});

// GET /community/comments/:appId — comments on an application
router.get('/comments/:appId', (req: Request, res: Response) => {
  res.json(listComments(Number(req.params.appId)));
});

// POST /community/comments/:appId — add a comment { author, body }
router.post('/comments/:appId', async (req: Request, res: Response) => {
  const result = addComment({
    appId: Number(req.params.appId),
    author: req.body?.author,
    body: req.body?.body,
  });
  if ('error' in result) return res.status(400).json({ error: result.error });
  try {
    const app: any = await getApplication(Number(req.params.appId));
    if (app?.applicant && app.applicant !== req.body?.author) {
      addNotification({ address: app.applicant, type: 'comment',
        title: 'New comment on your application',
        body: result.comment.body.slice(0, 200),
        link: app.pool_id ? `/pools/${app.pool_id}` : null });
    }
  } catch { /* notification is best-effort */ }
  res.status(201).json(result.comment);
});

export default router;
