import { Router, Request, Response } from 'express';
import { addFlag, moderationAction, moderationState } from '../services/moderation';
import { requireAuth, requireAdmin, actor } from '../services/auth';

const router = Router();

// GET /moderation — hidden ids + flags (frontend filters hidden items)
router.get('/', (_req: Request, res: Response) => res.json(moderationState()));

// POST /moderation/flag { kind, targetId, reporter, reason }
router.post('/flag', requireAuth, (req: Request, res: Response) => {
  const result = addFlag({ ...(req.body ?? {}), reporter: actor(req) });
  if ('error' in result) return res.status(400).json({ error: result.error });
  res.status(201).json(result.flag);
});

// POST /moderation/action { admin, kind, targetId, action: hide|unhide|resolve }
router.post('/action', requireAdmin, (req: Request, res: Response) => {
  const result = moderationAction({ ...(req.body ?? {}), admin: actor(req) });
  if ('error' in result) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true, ...moderationState() });
});

export default router;
