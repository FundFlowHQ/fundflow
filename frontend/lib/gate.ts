import { create } from 'zustand';
import { useWallet } from '@/lib/wallet';
import { ensureAuth } from '@/lib/auth';

/** In-app re-auth: page access is hard-gated by the /login page
 *  (see AppChrome); gated actions call requireWallet() which opens
 *  the connect modal and resolves true only after connect +
 *  signature auth, so callers continue in place. */
interface GateState {
  open: boolean; message: string; returnTo: string | null;
  resolve: ((ok: boolean) => void) | null;
  show: (message: string, returnTo: string | null, resolve: (ok: boolean) => void) => void;
  close: (ok: boolean) => void;
}
export const useGate = create<GateState>((set, get) => ({
  open: false, message: 'Connect your wallet to continue', returnTo: null, resolve: null,
  show: (message, returnTo, resolve) => set({ open: true, message, returnTo, resolve }),
  close: (ok) => { get().resolve?.(ok); set({ open: false, resolve: null, returnTo: null }); },
}));
export async function requireWallet(opts?: { message?: string; returnTo?: string }): Promise<boolean> {
  const { isConnected, address } = useWallet.getState();
  if (isConnected && address) {
    try { await ensureAuth(); return true; } catch { /* fall through to modal */ }
  }
  return new Promise<boolean>((resolve) => {
    useGate.getState().show(opts?.message ?? 'Connect your wallet to continue', opts?.returnTo ?? null, resolve);
  });
}
