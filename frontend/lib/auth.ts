import { API_URL } from '@/lib/site';
import { signMessage, useWallet, WalletType } from '@/lib/wallet';

/** Wallet-signature session (issue #74). Token is tied to the
 *  address + wallet type that signed; cleared on disconnect/switch. */
const KEY = 'fundflow-auth';
interface Stored { address: string; walletType: WalletType; token: string; expiresAt: string }
export function storedAuth(): Stored | null {
  if (typeof window === 'undefined') return null;
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) || 'null') as Stored | null;
    if (!s?.token || new Date(s.expiresAt).getTime() < Date.now()) return null;
    return s;
  } catch { return null; }
}
export function clearAuth() {
  if (typeof window !== 'undefined') window.localStorage.removeItem(KEY);
}
export function authTokenFor(address: string | null): string | null {
  const s = storedAuth();
  return s && address && s.address === address ? s.token : null;
}
/** True when a non-expired session token exists for exactly this
 *  address + wallet type. Used by the login gate: a connected
 *  wallet without a valid session is sent to /login to re-sign. */
export function hasValidAuth(
  address: string | null,
  walletType: WalletType
): boolean {
  const s = storedAuth();
  return Boolean(
    s && address && s.address === address && s.walletType === walletType
  );
}
/** Ensure a valid session for the connected wallet, prompting a
 *  signature only when needed. Throws with a user-readable message. */
export async function ensureAuth(): Promise<string> {
  const { address, walletType, isConnected } = useWallet.getState();
  if (!isConnected || !address) throw new Error('Connect your wallet to continue.');
  const existing = storedAuth();
  if (existing && existing.address === address && existing.walletType === walletType)
    return existing.token;
  const chRes = await fetch(`${API_URL}/auth/challenge`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address }),
  });
  if (!chRes.ok) throw new Error('Could not start wallet sign-in. Try again.');
  const { nonce, message } = await chRes.json();
  const signature = await signMessage(message, address);
  const vRes = await fetch(`${API_URL}/auth/verify`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, nonce, signature }),
  });
  if (!vRes.ok) {
    const e = await vRes.json().catch(() => ({}));
    throw new Error(e?.error || 'Wallet signature verification failed.');
  }
  const { token, expiresAt } = await vRes.json();
  window.localStorage.setItem(KEY, JSON.stringify({ address, walletType, token, expiresAt }));
  return token;
}
