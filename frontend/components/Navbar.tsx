'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useWallet, WALLET_LABELS, WalletType } from '@/lib/wallet';
import { getXLMBalance } from '@/lib/stellar';
import { StellarLink } from '@/components/StellarLink';
import ThemeToggle from '@/components/ThemeToggle';
import GlobalSearch from '@/components/GlobalSearch';
import NotificationBell from '@/components/NotificationBell';
import SettingsMenu from '@/components/SettingsMenu';

/**
 * Slim top bar (Drips-style): logo on the left; search, notification
 * bell, theme toggle, settings gear and wallet controls on the right.
 * Page navigation lives in the collapsible left Sidebar; on mobile
 * the hamburger here opens that sidebar as a drawer.
 */
export default function Navbar({
  onMenuToggle,
}: {
  onMenuToggle: () => void;
}) {
  const { address, walletType, isConnected, isConnecting, connectingWallet, connect, disconnect, error: walletError } = useWallet();
  const [walletMenuOpen, setWalletMenuOpen] = useState(false);

  const { data: balance, isLoading: balanceLoading, refetch: refetchBalance } = useQuery({
    queryKey: ['xlm-balance', address],
    queryFn: () => (address ? getXLMBalance(address) : null),
    enabled: !!address,
    refetchInterval: 10000,
  });

  useEffect(() => {
    if (address) refetchBalance();
  }, [address, refetchBalance]);

  const short = address ? `${address.slice(0, 4)}...${address.slice(-4)}` : null;

  return (
    <nav className="sticky top-0 z-50 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950">
      <div className="px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3 xl:gap-6">
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onMenuToggle}
            className="lg:hidden flex items-center justify-center w-11 h-11 min-h-[44px] rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label="Open menu"
          >
            <svg className="w-6 h-6 text-gray-700 dark:text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <Link href="/" className="font-semibold text-base sm:text-lg tracking-tight whitespace-nowrap shrink-0">
            ◈ FundFlow
          </Link>
          <span className="hidden sm:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-full border border-gray-200 dark:border-gray-700 text-gray-400 whitespace-nowrap">
            Stellar testnet
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-3 xl:gap-4 shrink-0">
          <div className="hidden lg:block">
            <GlobalSearch widthClass="w-40 xl:w-56" />
          </div>
          <NotificationBell />
          <ThemeToggle />
          <div className="hidden lg:block">
            <SettingsMenu />
          </div>
          {/* Wallet connection status indicator */}
          <div className="relative group hidden min-[400px]:flex items-center justify-center w-3 h-3">
            {isConnecting && (
              <span className="absolute inline-block w-3 h-3 rounded-full bg-yellow-400 animate-ping opacity-75" />
            )}
            <span
              className={`inline-block w-2.5 h-2.5 rounded-full transition-colors ${
                isConnecting ? 'bg-yellow-400' : isConnected ? 'bg-green-500' : 'bg-gray-400'
              }`}
            />
            {isConnected && address && (
              <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 px-2 py-1 rounded bg-gray-900 text-white text-xs font-mono whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50">
                <StellarLink address={address} className="text-white hover:text-blue-300" />
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 border-4 border-transparent border-b-gray-900" />
              </div>
            )}
          </div>

          {/* Wallet controls (desktop; mobile uses the drawer) */}
          <div className="hidden lg:flex items-center gap-3 whitespace-nowrap">
            {isConnected ? (
              <>
                {address && (
                  <span className="flex items-center gap-1.5">
                    <StellarLink address={address} className="text-sm font-mono text-gray-500 whitespace-nowrap">
                      {short}
                    </StellarLink>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full border border-gray-200 dark:border-gray-700 text-gray-400">
                      {WALLET_LABELS[walletType]}
                    </span>
                  </span>
                )}
                {balanceLoading ? (
                  <span className="text-sm font-mono text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded animate-pulse">···</span>
                ) : (
                  <span className="text-sm font-mono text-blue-600 whitespace-nowrap">
                    {balance ? `${balance} XLM` : '0 XLM'}
                  </span>
                )}
                <button
                  onClick={disconnect}
                  className="text-sm px-3 py-1.5 min-h-[44px] whitespace-nowrap rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <div className="relative">
                <button
                  onClick={() => setWalletMenuOpen((v) => !v)}
                  disabled={isConnecting}
                  aria-expanded={walletMenuOpen}
                  aria-haspopup="menu"
                  className="text-sm px-4 py-2 min-h-[44px] whitespace-nowrap rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 transition-colors"
                >
                  {isConnecting && connectingWallet
                    ? `Connecting ${WALLET_LABELS[connectingWallet]}...`
                    : 'Connect wallet'}
                </button>
                {walletMenuOpen && (
                  <div role="menu" className="absolute right-0 mt-2 w-48 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 shadow-lg z-50 p-1">
                    {(Object.keys(WALLET_LABELS) as WalletType[]).map((type) => (
                      <button
                        key={type}
                        role="menuitem"
                        onClick={() => {
                          setWalletMenuOpen(false);
                          void connect(type);
                        }}
                        disabled={isConnecting}
                        aria-busy={connectingWallet === type}
                        className="w-full text-left text-sm px-3 py-2.5 min-h-[44px] rounded-lg hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
                      >
                        {connectingWallet === type
                          ? 'Connecting...'
                          : `Connect ${WALLET_LABELS[type]}`}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {walletError && !isConnected && (
        <div role="alert" className="border-t border-red-100 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-2 text-center text-sm text-red-600 dark:text-red-400">
          {walletError} Make sure your wallet is installed and set to testnet, then try Connect again.
        </div>
      )}
    </nav>
  );
}
