'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useWallet, WALLET_LABELS } from '@/lib/wallet';
import Tooltip from '@/components/Tooltip';
import {
  THEMES,
  THEME_EVENT,
  applyTheme,
  getInitialTheme,
  type ThemeId,
} from '@/lib/theme';

/**
 * Settings bar (gear) in the navbar: profile, theme picker and logout.
 * On mobile it renders inline inside the hamburger menu instead of as a
 * floating dropdown (see `inline`).
 */
export default function SettingsMenu({
  inline = false,
  onNavigate,
}: {
  inline?: boolean;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const { address, walletType, isConnected, disconnect } = useWallet();
  const [open, setOpen] = useState(inline);
  const [theme, setTheme] = useState<ThemeId | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setTheme(getInitialTheme());
    const onTheme = (e: Event) => setTheme((e as CustomEvent<ThemeId>).detail);
    window.addEventListener(THEME_EVENT, onTheme);
    return () => window.removeEventListener(THEME_EVENT, onTheme);
  }, []);

  useEffect(() => {
    if (inline || !open) return;
    const onClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [inline, open]);

  function pickTheme(id: ThemeId) {
    setTheme(id);
    applyTheme(id);
  }

  function logout() {
    setOpen(false);
    onNavigate?.();
    // Clears the session token + persisted wallet; the login gate would
    // redirect anyway, but go straight to /login for a clean logout.
    disconnect();
    router.replace('/login');
  }

  const short = address ? `${address.slice(0, 6)}…${address.slice(-6)}` : null;

  const panel = (
    <div
      role="menu"
      aria-label="Settings"
      className={
        inline
          ? 'rounded-xl border border-gray-100 dark:border-gray-800 p-3 flex flex-col gap-4'
          : 'absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 shadow-xl z-50 p-3 flex flex-col gap-4'
      }
    >
      {/* Profile */}
      <section aria-label="Profile">
        <h3 className="text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">
          Profile
        </h3>
        {isConnected && address ? (
          <>
            <div className="flex items-center gap-3 px-1 py-1">
              <span
                aria-hidden="true"
                className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-600 text-white font-mono text-sm shrink-0"
              >
                {address.slice(1, 3).toUpperCase()}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-mono text-gray-900 dark:text-gray-50 truncate">
                  {short}
                </span>
                <span className="block text-xs text-gray-500">
                  {WALLET_LABELS[walletType]} · Stellar testnet
                </span>
              </span>
            </div>
            <Link
              href={`/contributors/${address}`}
              role="menuitem"
              onClick={() => { setOpen(false); onNavigate?.(); }}
              className="block text-sm px-3 py-2.5 min-h-[44px] rounded-lg hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
            >
              View my profile
            </Link>
            <Link
              href="/settings"
              role="menuitem"
              onClick={() => { setOpen(false); onNavigate?.(); }}
              className="block text-sm px-3 py-2.5 min-h-[44px] rounded-lg hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
            >
              Profile &amp; account settings
            </Link>
          </>
        ) : (
          <p className="text-sm text-gray-500 px-1">
            Connect your wallet to see your profile.
          </p>
        )}
      </section>

      {/* Themes */}
      <section aria-label="Theme">
        <h3 className="text-xs font-mono uppercase tracking-widest text-gray-400 mb-2">
          Theme
        </h3>
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2" role="radiogroup" aria-label="Colour theme">
          {THEMES.map((t) => (
            <button
              key={t.id}
              role="radio"
              aria-checked={theme === t.id}
              onClick={() => pickTheme(t.id)}
              className={`flex items-center gap-2 text-left text-sm px-2.5 py-2.5 min-h-[44px] rounded-lg border transition-colors ${
                theme === t.id
                  ? 'border-blue-600 ring-1 ring-blue-600'
                  : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900'
              }`}
            >
              <span className="flex shrink-0" aria-hidden="true">
                {t.swatch.map((c) => (
                  <span
                    key={c}
                    className="w-3.5 h-3.5 rounded-full border border-black/10 -ml-1 first:ml-0"
                    style={{ backgroundColor: c }}
                  />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block font-medium leading-tight">{t.label}</span>
                <span className="block text-[11px] text-gray-500 leading-tight truncate">
                  {t.description}
                </span>
              </span>
              {theme === t.id && <span aria-hidden="true" className="ml-auto">✓</span>}
            </button>
          ))}
        </div>
      </section>

      {/* Logout */}
      {isConnected && (
        <section aria-label="Session" className="border-t border-gray-100 dark:border-gray-800 pt-3">
          <button
            role="menuitem"
            onClick={logout}
            className="w-full text-left text-sm px-3 py-2.5 min-h-[44px] rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
          >
            Log out
          </button>
          <p className="text-[11px] text-gray-400 px-3 mt-1">
            Disconnects your wallet and ends your session.
          </p>
        </section>
      )}
    </div>
  );

  if (inline) {
    return (
      <div>
        <h3 className="text-xs font-mono uppercase tracking-widest text-gray-400 px-3 mb-2">
          Settings
        </h3>
        {panel}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="relative">
      <Tooltip label="Settings: profile, themes and logout" position="bottom">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Settings"
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center justify-center w-11 h-11 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors text-gray-700 dark:text-gray-300"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      </button>
      </Tooltip>
      {open && panel}
    </div>
  );
}
