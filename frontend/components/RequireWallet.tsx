"use client";
import { usePathname } from 'next/navigation';
import { useWallet } from '@/lib/wallet';
import { requireWallet } from '@/lib/gate';

/** Gate a page behind wallet connection without a blank/error state.
 *  Waits for session restore so returning users see no gate flash. */
export default function RequireWallet({ children, message }: { children: React.ReactNode; message?: string }) {
  const { isConnected, address, restoreChecked } = useWallet();
  const pathname = usePathname();
  if (isConnected && address) return <>{children}</>;
  if (!restoreChecked) return <div className="py-16 text-center text-gray-500">Checking wallet session…</div>;
  return (
    <div className="py-16 text-center">
      <h1 className="text-xl font-semibold mb-2">{message ?? 'Connect your wallet to continue'}</h1>
      <p className="text-gray-500 mb-6">This part of FundFlow needs a connected wallet. Browsing pools stays open to everyone.</p>
      <button onClick={() => void requireWallet({ message, returnTo: pathname ?? undefined })}
        className="rounded-lg bg-blue-600 text-white px-5 py-3 font-medium">Connect wallet</button>
    </div>
  );
}
