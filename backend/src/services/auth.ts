import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import * as StellarSdk from '@stellar/stellar-sdk';
import { isValidAddress } from './community';

/**
 * Wallet-signature auth (issue #74).
 * Challenge: server-issued, single-use, 5-minute nonce bound to an
 * address; the exact challenge text is stored server-side.
 * Freighter signs per SEP-53: ed25519(sha256("Stellar Signed
 * Message:\n" + challenge)). xBull message-signing byte semantics
 * are undocumented, so xBull signatures are verified against the
 * same SEP-53 digest and rejected if they do not match — we do not
 * guess alternate encodings.
 * Session: HMAC-SHA256 signed token (address + expiry), 24h.
 * Set AUTH_SECRET on Render in production; without it a per-process
 * random secret is used (tokens die on restart, never a known value).
 */
const SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');
const CHALLENGE_TTL_MS = 5 * 60_000;
const TOKEN_TTL_MS = 24 * 60 * 60_000;
const challenges = new Map<string, { address: string; message: string; expiresAt: number }>();

export function issueChallenge(address: unknown) {
  if (!isValidAddress(address)) return { error: 'Valid Stellar address required' as const };
  const now = Date.now();
  for (const [k, v] of challenges) if (v.expiresAt < now) challenges.delete(k);
  const nonce = crypto.randomBytes(32).toString('hex');
  const message = [
    'FundFlow wants you to sign in with your Stellar account:',
    address, '',
    'Network: Test SDF Network ; September 2015',
    `Nonce: ${nonce}`,
    `Issued At: ${new Date(now).toISOString()}`,
    `Expires At: ${new Date(now + CHALLENGE_TTL_MS).toISOString()}`,
    '',
    'Signing this message does not submit a transaction or cost any fees.',
  ].join('\n');
  challenges.set(nonce, { address, message, expiresAt: now + CHALLENGE_TTL_MS });
  return { nonce, message, expiresAt: new Date(now + CHALLENGE_TTL_MS).toISOString() };
}

function signToken(address: string): { token: string; expiresAt: string } {
  const exp = Date.now() + TOKEN_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ sub: address, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp).toISOString() };
}

export function verifyChallenge(address: unknown, nonce: unknown, signatureB64: unknown) {
  if (!isValidAddress(address) || typeof nonce !== 'string' || typeof signatureB64 !== 'string')
    return { error: 'address, nonce and signature required' as const };
  const entry = challenges.get(nonce);
  challenges.delete(nonce); // single-use, even on failure
  if (!entry || entry.address !== address || entry.expiresAt < Date.now())
    return { error: 'Challenge expired or unknown; request a new one' as const };
  let ok = false;
  try {
    const sig = Buffer.from(signatureB64, 'base64');
    if (sig.length === 64) {
      const digest = crypto.createHash('sha256')
        .update('Stellar Signed Message:\n', 'utf8').update(entry.message, 'utf8').digest();
      ok = StellarSdk.Keypair.fromPublicKey(address).verify(digest, sig);
    }
  } catch { ok = false; }
  if (!ok) return { error: 'Signature verification failed' as const };
  return signToken(address);
}

export function actorFromToken(req: Request): string | null {
  const header = req.header('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!isValidAddress(data.sub) || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return data.sub;
  } catch { return null; }
}

/** Attach verified actor; 401 if missing/invalid/expired. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const actor = actorFromToken(req);
  if (!actor) return res.status(401).json({ error: 'Wallet signature authentication required' });
  (req as Request & { actor: string }).actor = actor;
  next();
}
export function actor(req: Request): string {
  return (req as Request & { actor: string }).actor;
}
/** Admin = verified token whose address is ADMIN_ADDRESS. */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const a = actorFromToken(req);
  if (!a) return res.status(401).json({ error: 'Wallet signature authentication required' });
  if (!process.env.ADMIN_ADDRESS) return res.status(503).json({ error: 'ADMIN_ADDRESS is not configured on the backend' });
  if (a !== process.env.ADMIN_ADDRESS) return res.status(403).json({ error: 'Caller is not the configured admin' });
  (req as Request & { actor: string }).actor = a;
  next();
}
