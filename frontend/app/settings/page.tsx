'use client';
import { useEffect, useState } from 'react';
import RequireWallet from '@/components/RequireWallet';
import Link from 'next/link';
import { useWallet, WALLET_LABELS } from '@/lib/wallet';
import { saveEmailPreference } from '@/lib/api';
import {
  getWatchlist,
  getRecentlyViewed,
  clearWatchlist,
  clearRecentlyViewed,
  WATCHLIST_EVENT,
} from '@/lib/watchlist';
import CopyAddress from '@/components/CopyAddress';

import {
  THEMES,
  THEME_EVENT,
  applyTheme,
  getInitialTheme,
  type ThemeId,
} from '@/lib/theme';

const cardClasses = 'p-5 rounded-2xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-950';
const headingClasses = 'text-sm font-mono text-gray-400 uppercase tracking-widest mb-3';

function SettingsPageInner() {
  const { address, walletType, isConnected, connect } = useWallet();
  const [theme, setTheme] = useState<ThemeId | null>(null);
  const [email, setEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState<string | null>(null);
  const [watchCount, setWatchCount] = useState(0);
  const [recentCount, setRecentCount] = useState(0);

  useEffect(() => {
    setTheme(getInitialTheme());
    const onTheme = (e: Event) => setTheme((e as CustomEvent<ThemeId>).detail);
    window.addEventListener(THEME_EVENT, onTheme);
    const syncCounts = () => {
      setWatchCount(getWatchlist().length);
      setRecentCount(getRecentlyViewed().length);
    };
    syncCounts();
    window.addEventListener(WATCHLIST_EVENT, syncCounts);
    return () => {
      window.removeEventListener(WATCHLIST_EVENT, syncCounts);
      window.removeEventListener(THEME_EVENT, onTheme);
    };
  }, []);

  async function handleSaveEmail() {
    if (!address || !email) return;
    const result = await saveEmailPreference(address, email);
    setEmailStatus(
      result?.saved
        ? result.configured
          ? 'Saved. You will get email notifications for grant activity.'
          : 'Saved, but email sending is not configured on the backend yet.'
        : 'Could not save. Check the email address and try again.'
    );
  }

  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-2xl font-semibold tracking-tight text-gray-900 dark:text-gray-50 mb-8">Settings</h1>
      <div className="flex flex-col gap-4">
        <section className={cardClasses}>
          <h2 className={headingClasses}>Appearance</h2>
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Colour theme">
            {THEMES.map((t) => (
              <button
                key={t.id}
                role="radio"
                aria-checked={theme === t.id}
                onClick={() => {
                  setTheme(t.id);
                  applyTheme(t.id);
                }}
                className={`flex items-center gap-2 px-3 py-2.5 min-h-[44px] rounded-xl border text-sm text-left transition-colors ${
                  theme === t.id
                    ? 'border-blue-600 ring-1 ring-blue-600'
                    : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900'
                }`}
              >
                <span className="flex shrink-0" aria-hidden="true">
                  {t.swatch.map((c) => (
                    <span key={c} className="w-3.5 h-3.5 rounded-full border border-black/10 -ml-1 first:ml-0" style={{ backgroundColor: c }} />
                  ))}
                </span>
                <span>
                  <span className="block font-medium leading-tight">{t.label}</span>
                  <span className="block text-[11px] text-gray-500 leading-tight">{t.description}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-3">Saved in this browser only.</p>
        </section>

        <section className={cardClasses}>
          <h2 className={headingClasses}>Network & wallet</h2>
          <dl className="text-sm flex flex-col gap-2">
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Network</dt>
              <dd className="font-mono text-gray-900 dark:text-gray-50">Stellar testnet</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-gray-500">Wallet</dt>
              <dd className="font-mono text-gray-900 dark:text-gray-50">{isConnected ? WALLET_LABELS[walletType] : 'Freighter or xBull'}</dd>
            </div>
            <div className="flex flex-wrap justify-between items-center gap-x-4 gap-y-2">
              <dt className="text-gray-500">Connected address</dt>
              <dd className="flex items-center gap-2">
                {isConnected && address ? (
                  <>
                    <span className="font-mono text-sm text-gray-900 dark:text-gray-50">
                      {address.slice(0, 6)}…{address.slice(-6)}
                    </span>
                    <CopyAddress address={address} />
                  </>
                ) : (
                  <button onClick={connect} className="text-sm px-3 py-2 min-h-[44px] rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors">
                    Connect wallet
                  </button>
                )}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-gray-400 mt-3">
            Make sure your wallet is set to testnet. Test funds have no real-world value.
          </p>
        </section>

        <section className={cardClasses}>
          <h2 className={headingClasses}>Email notifications</h2>
          {isConnected && address ? (
            <>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  aria-label="Email for grant notifications"
                  className="flex-1 px-4 py-3 min-h-[44px] rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm outline-none focus:border-blue-400 transition-colors"
                />
                <button
                  onClick={handleSaveEmail}
                  disabled={!email}
                  className="px-4 py-3 min-h-[44px] bg-blue-600 text-white text-sm rounded-xl hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  Save email
                </button>
              </div>
              {emailStatus && <p className="text-sm text-gray-500 mt-2">{emailStatus}</p>}
              <p className="text-xs text-gray-400 mt-3">
                Used for grant-activity notifications when email sending is configured on the backend.
                Preferences are stored in backend memory and may reset when it restarts.
              </p>
            </>
          ) : (
            <p className="text-sm text-gray-500">Connect your wallet to set an email for grant notifications.</p>
          )}
        </section>

        <section className={cardClasses}>
          <h2 className={headingClasses}>Saved in this browser</h2>
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <span className="text-gray-500">
                Watchlist — {watchCount} pool{watchCount !== 1 ? 's' : ''}{' '}
                <Link href="/pools" className="text-blue-600 hover:underline">view</Link>
              </span>
              <button
                onClick={clearWatchlist}
                disabled={watchCount === 0}
                className="px-3 py-2 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 transition-colors"
              >
                Clear watchlist
              </button>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-gray-500">Recently viewed — {recentCount} pool{recentCount !== 1 ? 's' : ''}</span>
              <button
                onClick={clearRecentlyViewed}
                disabled={recentCount === 0}
                className="px-3 py-2 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 disabled:opacity-50 transition-colors"
              >
                Clear history
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  return (<RequireWallet message="Connect your wallet to view settings"><SettingsPageInner /></RequireWallet>);
}
