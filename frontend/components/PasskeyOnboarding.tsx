'use client';
import { useEffect, useState } from 'react';
import { getPasskeyStatus, PasskeyStatus } from '@/lib/api';

/**
 * Passkey / smart-wallet onboarding (env-gated scaffold).
 * NOT active yet: passkey-kit needs @stellar/stellar-sdk ^16.3 while
 * the frontend pins ^15.1.0, plus a server-side relayer API key and a
 * smart-wallet WASM hash. This panel reports the real status from the
 * backend and keeps Freighter as the working path; it never claims
 * passkey sign-in works before those pieces land.
 */
export default function PasskeyOnboarding() {
  const [status, setStatus] = useState<PasskeyStatus | null>(null);
  useEffect(() => { getPasskeyStatus().then(setStatus); }, []);
  const wasmSet = Boolean(process.env.NEXT_PUBLIC_PASSKEY_WALLET_WASM_HASH);

  return (
    <section className="mt-8 p-6 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950">
      <h2 className="text-lg font-semibold mb-1">Passkey onboarding</h2>
      <p className="text-sm text-gray-500 mb-3">
        Sign in with a passkey instead of a wallet extension — planned, not active yet.
        Freighter remains the working way to connect.
      </p>
      <button disabled className="px-4 py-2 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 text-sm opacity-50 cursor-not-allowed">
        Continue with passkey (coming soon)
      </button>
      <ul className="text-xs text-gray-400 mt-3 list-disc pl-5">
        <li>Relayer key on backend: {status ? (status.relayerConfigured ? 'configured' : 'not configured') : 'checking…'}</li>
        <li>Smart-wallet WASM hash: {wasmSet || status?.wasmConfigured ? 'configured' : 'not configured'}</li>
        <li>Client SDK upgrade to @stellar/stellar-sdk ^16.3 still required before this can activate.</li>
      </ul>
    </section>
  );
}
