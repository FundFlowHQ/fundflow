import { Router, Request, Response } from 'express';
import { issueChallenge, verifyChallenge, requireAuth, actor } from '../services/auth';
const router = Router();
// Simple per-IP rate limit for challenge issuance.
const hits = new Map<string, number[]>();
router.post('/challenge', (req: Request, res: Response) => {
  const ip = req.ip || 'unknown'; const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 20) return res.status(429).json({ error: 'Too many challenge requests' });
  recent.push(now); hits.set(ip, recent);
  const r = issueChallenge(req.body?.address);
  if ('error' in r) return res.status(400).json({ error: r.error });
  res.json(r);
});
router.post('/verify', (req: Request, res: Response) => {
  const r = verifyChallenge(req.body?.address, req.body?.nonce, req.body?.signature);
  if ('error' in r) return res.status(401).json({ error: r.error });
  res.json(r);
});
router.get('/me', requireAuth, (req: Request, res: Response) => res.json({ address: actor(req) }));
export default router;
