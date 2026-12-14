"use client";
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGate } from '@/lib/gate';
import { useWallet, WALLET_LABELS, WalletType } from '@/lib/wallet';
import { ensureAuth } from '@/lib/auth';

/** Uniform re-auth prompt (page access itself is gated by /login): connect (Freighter/xBull), then sign the
 *  auth challenge, then continue to the intended destination. */
export default function ConnectWalletModal() {
  const { open, message, returnTo, close } = useGate();
  const { connect, isConnecting, error } = useWallet();
  const [busy, setBusy] = useState(false);
  const [chosenWallet, setChosenWallet] = useState<WalletType | null>(null);
  const [phase, setPhase] = useState<'connecting' | 'signing'>('connecting');
  const [localError, setLocalError] = useState<string | null>(null);
  const router = useRouter();
  if (!open) return null;
  const choose = async (type: WalletType) => {
    setBusy(true); setLocalError(null); setChosenWallet(type); setPhase('connecting');
    try {
      await connect(type);
      const s = useWallet.getState();
      if (!s.isConnected || !s.address) throw new Error(s.error || 'Connection failed.');
      setPhase('signing');
      await ensureAuth();
      close(true);
      if (returnTo) router.push(returnTo);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : 'Connection failed.');
    } finally { setBusy(false); setChosenWallet(null); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-neutral-900 p-5 sm:p-6 shadow-xl">
        <h2 className="text-lg font-semibold mb-1">{message}</h2>
        <p className="text-sm text-gray-500 mb-4">
          This action needs your wallet, and a one-time signature to
          prove it is yours. No transaction, no fees.
          Make sure your wallet is set to <strong>testnet</strong>.
        </p>
        {(['freighter', 'xbull'] as WalletType[]).map((t) => (
          <button key={t} disabled={busy || isConnecting} onClick={() => void choose(t)}
            aria-busy={chosenWallet === t && busy}
            className={`w-full mb-2 rounded-lg border px-4 py-3 min-h-[44px] text-left font-medium hover:bg-gray-50 dark:hover:bg-neutral-800 ${chosenWallet === t ? 'disabled:opacity-50' : ''}`}>
            {chosenWallet === t && busy
              ? phase === 'signing' ? 'Waiting for signature…' : 'Connecting…'
              : `Connect ${WALLET_LABELS[t]}`}
          </button>
        ))}
        {(localError || error) && <p className="text-sm text-red-500 mt-2">{localError || error}</p>}
        <button disabled={busy} onClick={() => close(false)}
          className="w-full mt-3 min-h-[44px] text-sm text-gray-500 hover:underline">Cancel</button>
      </div>
    </div>
  );
}
