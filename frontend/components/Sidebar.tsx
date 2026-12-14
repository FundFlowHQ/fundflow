'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useWallet, WALLET_LABELS, WalletType } from '@/lib/wallet';
import GlobalSearch from '@/components/GlobalSearch';
import SettingsMenu from '@/components/SettingsMenu';
import Tooltip from '@/components/Tooltip';

/**
 * Drips-style collapsible left sidebar navigation.
 *
 * Desktop (lg+): a narrow icon rail (~64px) fixed under the slim top
 * bar. Hovering it — or tabbing into it (focus-within) — expands it
 * to ~240px as an overlay above the page content, so the layout
 * never shifts; labels fade in and the active route is highlighted.
 * Moving the mouse away (or tabbing out) collapses it back to icons.
 * Collapsed items carry tooltips; once the rail expands the visible
 * labels take over, so the tooltips are suppressed while expanded.
 *
 * Mobile (<lg): no hover dependency — the top-bar hamburger opens a
 * drawer with the same links (labels always visible), plus search,
 * the inline settings panel (profile / themes / logout) and wallet
 * controls.
 *
 * Rendered only inside the signed-in app chrome: /login and /embed/*
 * never get a sidebar (see AppChrome).
 */

type NavItem = { href: string; label: string; icon: string };
type NavSection = { heading: string; items: NavItem[] };

const SECTIONS: NavSection[] = [
  {
    heading: 'Menu',
    items: [
      {
        href: '/',
        label: 'Home',
        icon: 'M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10',
      },
      {
        href: '/pools',
        label: 'Grant pools',
        icon: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5',
      },
      {
        href: '/pools/create',
        label: 'Create pool',
        icon: 'M5 5h14v14H5zM12 8.5v7M8.5 12h7',
      },
      {
        href: '/dashboard',
        label: 'Dashboard',
        icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
      },
      {
        href: '/leaderboard',
        label: 'Leaderboard',
        icon: 'M8 21h8M12 17v4M7 4h10v6a5 5 0 01-10 0V4zM7 6H4a2 2 0 002 4h1M17 6h3a2 2 0 01-2 4h-1',
      },
      {
        href: '/activity',
        label: 'Activity',
        icon: 'M3 12h4l3-8 4 16 3-8h4',
      },
      {
        href: '/retro',
        label: 'Retro funding',
        icon: 'M21 12a9 9 0 11-2.64-6.36M21 4v5h-5M12 7v5l3 3',
      },
    ],
  },
  {
    heading: 'Learn',
    items: [
      {
        href: '/how-it-works',
        label: 'How it works',
        icon: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2V5zM4 19a2 2 0 012-2h13',
      },
      {
        href: '/about',
        label: 'About',
        icon: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0zM12 11v6M12 7.5h.01',
      },
      {
        href: '/faq',
        label: 'FAQ',
        icon: 'M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z',
      },
      {
        href: '/help',
        label: 'Help & support',
        icon: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0zM15 12a3 3 0 11-6 0 3 3 0 016 0zM12 3v3M12 18v3M3 12h3M18 12h3',
      },
    ],
  },
  {
    heading: 'Account',
    items: [
      {
        href: '/settings',
        label: 'Settings',
        icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
      },
      {
        href: '/terms',
        label: 'Terms',
        icon: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h5M10 17h5',
      },
      {
        href: '/privacy',
        label: 'Privacy',
        icon: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z',
      },
    ],
  },
];

const ALL_ITEMS = SECTIONS.flatMap((s) => s.items);

/** Longest matching href wins, so /pools/create highlights Create
 *  pool rather than Grant pools. */
function activeHref(pathname: string | null): string | null {
  if (!pathname) return null;
  let best: string | null = null;
  for (const item of ALL_ITEMS) {
    const matches =
      item.href === '/'
        ? pathname === '/'
        : pathname === item.href || pathname.startsWith(`${item.href}/`);
    if (matches && (!best || item.href.length > best.length)) {
      best = item.href;
    }
  }
  return best;
}

function NavIcon({ path }: { path: string }) {
  return (
    <svg
      className="w-5 h-5 shrink-0"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        d={path}
      />
    </svg>
  );
}

function itemClasses(active: boolean) {
  return `flex items-center gap-3 min-h-[44px] rounded-xl px-3 py-2.5 text-sm transition-colors ${
    active
      ? 'bg-blue-600 text-white font-medium'
      : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-50'
  }`;
}

export default function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
  const active = activeHref(pathname);
  const { address, isConnected, isConnecting, connectingWallet, connect, disconnect } =
    useWallet();
  // Tracks hover/focus expansion so collapsed-state tooltips can be
  // suppressed once the labels themselves are visible.
  const [expanded, setExpanded] = useState(false);

  // Mobile drawer: Escape closes, page scroll locks while open.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen, onCloseMobile]);

  const short = address
    ? `${address.slice(0, 4)}...${address.slice(-4)}`
    : null;

  return (
    <>
      {/* Desktop icon rail: expands on hover / focus-within as an
          overlay (fixed, so content never shifts). Content keeps a
          permanent lg:pl-16 for the collapsed rail (AppChrome). */}
      <aside
        aria-label="Primary"
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
        onFocus={() => setExpanded(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setExpanded(false);
          }
        }}
        className="group/sidebar fixed left-0 top-16 bottom-0 z-40 hidden lg:flex w-16 hover:w-60 focus-within:w-60 flex-col overflow-y-auto overflow-x-hidden border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 shadow-none hover:shadow-xl focus-within:shadow-xl transition-[width] duration-300 ease-in-out"
      >
        <nav className="flex flex-col gap-5 px-2.5 py-4">
          {SECTIONS.map((section) => (
            <div key={section.heading}>
              <h2 className="px-3 pb-1.5 text-[11px] font-mono uppercase tracking-widest text-gray-400 whitespace-nowrap opacity-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:opacity-100 transition-opacity duration-200">
                {section.heading}
              </h2>
              <ul className="flex flex-col gap-1">
                {section.items.map((item) => (
                  <li key={item.href}>
                    <Tooltip
                      label={item.label}
                      position="right"
                      disabled={expanded}
                      className="w-full"
                    >
                      <Link
                        href={item.href}
                        aria-label={item.label}
                        aria-current={active === item.href ? 'page' : undefined}
                        className={`${itemClasses(active === item.href)} w-full`}
                      >
                        <NavIcon path={item.icon} />
                        <span className="whitespace-nowrap opacity-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:opacity-100 transition-opacity duration-200">
                          {item.label}
                        </span>
                      </Link>
                    </Tooltip>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <p className="mt-auto px-5 pb-4 text-[11px] leading-relaxed text-gray-400 whitespace-nowrap opacity-0 group-hover/sidebar:opacity-100 group-focus-within/sidebar:opacity-100 transition-opacity duration-200">
          Stellar testnet
        </p>
      </aside>

      {/* Mobile drawer (hamburger in the top bar). */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-[70]">
          <button
            type="button"
            aria-label="Close menu"
            onClick={onCloseMobile}
            className="absolute inset-0 bg-black/50"
          />
          <aside
            aria-label="Primary"
            className="absolute left-0 top-0 bottom-0 w-72 max-w-[85vw] overflow-y-auto bg-white dark:bg-gray-950 border-r border-gray-200 dark:border-gray-800 shadow-xl"
          >
            <div className="flex items-center justify-between px-4 h-16 border-b border-gray-100 dark:border-gray-800">
              <span className="font-semibold text-lg tracking-tight">
                ◈ FundFlow
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close menu"
                className="flex items-center justify-center w-11 h-11 min-h-[44px] rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <svg
                  className="w-6 h-6 text-gray-700 dark:text-gray-300"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>
            <div className="px-3 py-4 flex flex-col gap-5">
              <GlobalSearch onNavigate={onCloseMobile} />
              {SECTIONS.map((section) => (
                <div key={section.heading}>
                  <h2 className="px-3 pb-1.5 text-[11px] font-mono uppercase tracking-widest text-gray-400">
                    {section.heading}
                  </h2>
                  <ul className="flex flex-col gap-1">
                    {section.items.map((item) => (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={onCloseMobile}
                          aria-current={
                            active === item.href ? 'page' : undefined
                          }
                          className={itemClasses(active === item.href)}
                        >
                          <NavIcon path={item.icon} />
                          <span className="whitespace-nowrap">
                            {item.label}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <SettingsMenu inline onNavigate={onCloseMobile} />
              <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
                {isConnected ? (
                  <div className="flex items-center justify-between gap-2 px-3">
                    <span className="text-sm font-mono text-gray-500">
                      {short}
                    </span>
                    <button
                      onClick={() => {
                        onCloseMobile();
                        disconnect();
                      }}
                      className="text-sm px-3 py-1.5 min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    {(Object.keys(WALLET_LABELS) as WalletType[]).map(
                      (type) => (
                        <button
                          key={type}
                          onClick={async () => {
                            await connect(type);
                            if (useWallet.getState().isConnected) {
                              onCloseMobile();
                            }
                          }}
                          disabled={isConnecting}
                          aria-busy={connectingWallet === type}
                          className={`w-full text-sm px-4 py-2.5 min-h-[44px] rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors ${
                            connectingWallet === type
                              ? 'disabled:opacity-50'
                              : ''
                          }`}
                        >
                          {connectingWallet === type
                            ? 'Connecting...'
                            : `Connect ${WALLET_LABELS[type]}`}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
