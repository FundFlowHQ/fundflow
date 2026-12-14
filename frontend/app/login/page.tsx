'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useWallet, WALLET_LABELS, WalletType } from '@/lib/wallet';
import { ensureAuth, hasValidAuth } from '@/lib/auth';
import { safeReturnTo } from '@/lib/returnTo';

/**
 * Wallet login page — the entry gate to FundFlow.
 *
 * Anyone opening a FundFlow link lands here first, connects their
 * wallet (Freighter or xBull) and signs a one-time sign-in message
 * (no transaction, no fees), then continues to the page they
 * originally opened (returnTo, internal paths only) and can
 * navigate the whole app.
 *
 * Returning users with a persisted wallet + valid session are sent
 * straight through. A connected wallet whose session has expired
 * only needs to sign again.
 */
function LoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = safeReturnTo(searchParams.get('returnTo'));
  const {
    address,
    walletType,
    isConnected,
    isConnecting,
    restoreChecked,
    connect,
    disconnect,
    error: walletError,
  } = useWallet();
  const [step, setStep] = useState<'idle' | 'connecting' | 'signing'>('idle');
  // Only the clicked wallet shows Connecting/Waiting; the other
  // button stays plain (disabled, but no loading label).
  const [chosenWallet, setChosenWallet] = useState<WalletType | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const signedIn = Boolean(
    isConnected && address && hasValidAuth(address, walletType)
  );
  // Wallet restored/connected, but the session token is missing or
  // expired: one signature renews it.
  const needsSignature = Boolean(isConnected && address && !signedIn);

  useEffect(() => {
    if (restoreChecked && signedIn) router.replace(returnTo);
  }, [restoreChecked, signedIn, returnTo, router]);

  const finishSignIn = async () => {
    setStep('signing');
    await ensureAuth();
    router.replace(returnTo);
  };

  const choose = async (type: WalletType) => {
    setLocalError(null);
    setChosenWallet(type);
    try {
      setStep('connecting');
      await connect(type);
      const s = useWallet.getState();
      if (!s.isConnected || !s.address) {
        throw new Error(s.error || 'Connection failed. Please try again.');
      }
      await finishSignIn();
    } catch (e) {
      setLocalError(
        e instanceof Error ? e.message : 'Sign-in failed. Please try again.'
      );
    } finally {
      setStep('idle');
      setChosenWallet(null);
    }
  };

  const signAgain = async () => {
    setLocalError(null);
    try {
      await finishSignIn();
    } catch (e) {
      setLocalError(
        e instanceof Error ? e.message : 'Sign-in failed. Please try again.'
      );
    } finally {
      setStep('idle');
    }
  };

  const busy = step !== 'idle' || isConnecting;
  const error = localError || walletError;
  const walletMissing = Boolean(error && /not found/i.test(error));

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="font-semibold text-3xl tracking-tight mb-2">
            ◈ FundFlow
          </div>
          <p className="text-gray-500">
            Transparent grant funding on Stellar. Communities create
            grant pools, builders apply, people vote, and approved
            contributors get paid on-chain.
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-neutral-900 p-5 sm:p-6 shadow-sm">
          {!restoreChecked ? (
            <p className="text-center text-sm text-gray-500 py-6">
              Checking wallet session…
            </p>
          ) : signedIn ? (
            <p className="text-center text-sm text-gray-500 py-6">
              Signed in — taking you into FundFlow…
            </p>
          ) : needsSignature ? (
            <>
              <h1 className="text-lg font-semibold mb-1">
                Sign in to continue
              </h1>
              <p className="text-sm text-gray-500 mb-4">
                Your {WALLET_LABELS[walletType]} wallet is connected
                {address ? (
                  <>
                    {' '}
                    (
                    <span className="font-mono">
                      {address.slice(0, 4)}…{address.slice(-4)}
                    </span>
                    )
                  </>
                ) : null}
                , but your session has expired. Sign the sign-in message
                to continue — it is not a transaction and costs no fees.
              </p>
              <button
                disabled={busy}
                onClick={() => void signAgain()}
                className="w-full rounded-lg bg-blue-600 text-white px-4 py-3 min-h-[44px] font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
              >
                {step === 'signing'
                  ? 'Waiting for signature…'
                  : `Sign in with ${WALLET_LABELS[walletType]}`}
              </button>
              <button
                disabled={busy}
                onClick={disconnect}
                className="w-full mt-3 min-h-[44px] text-sm text-gray-500 hover:underline disabled:opacity-50"
              >
                Use a different wallet
              </button>
            </>
          ) : (
            <>
              <h1 className="text-lg font-semibold mb-1">
                Connect your wallet to enter
              </h1>
              <p className="text-sm text-gray-500 mb-4">
                Your wallet is your FundFlow account — no email or
                password. After connecting, you will sign a one-time
                sign-in message to prove the wallet is yours. It is not
                a transaction and costs no fees. Make sure your wallet
                is set to <strong>testnet</strong>.
              </p>
              {(['freighter', 'xbull'] as WalletType[]).map((type) => (
                <button
                  key={type}
                  disabled={busy}
                  onClick={() => void choose(type)}
                  aria-busy={chosenWallet === type && busy}
                  className={`w-full mb-2 rounded-lg border border-gray-200 dark:border-gray-700 px-4 py-3 min-h-[44px] text-left font-medium hover:bg-gray-50 dark:hover:bg-neutral-800 transition-colors ${
                    chosenWallet === type ? 'disabled:opacity-50' : ''
                  }`}
                >
                  {chosenWallet === type && step === 'connecting'
                    ? 'Connecting…'
                    : chosenWallet === type && step === 'signing'
                      ? 'Waiting for signature…'
                      : `Connect ${WALLET_LABELS[type]}`}
                </button>
              ))}
              <p className="text-xs text-gray-400 mt-3">
                No wallet yet? Install{' '}
                <a
                  href="https://www.freighter.app/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-gray-600 dark:hover:text-gray-300"
                >
                  Freighter
                </a>{' '}
                or{' '}
                <a
                  href="https://xbull.app/"
                  target="_blank"
                  rel="noreferrer"
                  className="underline hover:text-gray-600 dark:hover:text-gray-300"
                >
                  xBull
                </a>
                , create an account, switch it to testnet, then come back
                and connect.
              </p>
            </>
          )}

          {error && restoreChecked && !signedIn && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-100 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-sm text-red-600 dark:text-red-400"
            >
              {error}
              {walletMissing && (
                <>
                  {' '}
                  Install the wallet extension, set it to testnet, then
                  try again.
                </>
              )}
            </div>
          )}
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          FundFlow runs on Stellar testnet. Testnet XLM has no real-world
          value.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center">
          <div className="font-semibold text-xl tracking-tight">
            ◈ FundFlow
          </div>
          <p className="text-sm text-gray-500">Checking wallet session…</p>
        </div>
      }
    >
      <LoginInner />
    </Suspense>
  );
}
