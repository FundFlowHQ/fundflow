'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Navbar from '@/components/Navbar';
import Sidebar from '@/components/Sidebar';
import Footer from '@/components/Footer';
import ConnectWalletModal from '@/components/ConnectWalletModal';
import { useWallet } from '@/lib/wallet';
import { hasValidAuth } from '@/lib/auth';
import { isGateExemptPath } from '@/lib/returnTo';

/**
 * Site chrome + wallet login gate.
 *
 * FundFlow is login-first: anyone opening a FundFlow link sees the
 * /login page and connects their wallet (connect + sign-in
 * signature) before entering the app. After login they are returned
 * to the page they originally opened and can navigate the whole app.
 *
 * Exempt: /login itself (no loops) and /embed/* (pool iframes on
 * other websites). OG image routes, sitemap.xml, robots.txt and API
 * routes are not pages, so they are unaffected — shared links still
 * render server-side metadata/previews for crawlers, and humans are
 * sent through login with returnTo preserved.
 *
 * Returning users with a persisted wallet + valid session token are
 * restored silently: while restore is still settling we show a
 * neutral checking state (no login flash, no app-content flash).
 * Explicit disconnect clears the session, so the gate sends the
 * user back to /login.
 *
 * Signed-in chrome is Drips-style: a slim top bar (logo, search,
 * bell, theme, settings, wallet) plus a collapsible left sidebar
 * for page navigation — an icon rail on desktop that expands on
 * hover/focus as an overlay, and a hamburger drawer on mobile.
 * Content keeps a permanent lg:pl-16 for the collapsed rail only,
 * so expanding the sidebar never shifts the layout. /login and
 * /embed/* get neither top bar nor sidebar.
 */
export default function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { address, walletType, isConnected, restoreChecked } = useWallet();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Close the mobile drawer whenever the route changes.
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  const exempt = isGateExemptPath(pathname);
  const signedIn = Boolean(
    isConnected && address && hasValidAuth(address, walletType)
  );

  useEffect(() => {
    if (exempt || !restoreChecked || signedIn) return;
    const search =
      typeof window !== 'undefined' ? window.location.search : '';
    const returnTo = `${pathname ?? '/'}${search}`;
    router.replace(`/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, [exempt, restoreChecked, signedIn, pathname, router]);

  if (pathname?.startsWith('/embed')) {
    return <main className="p-2">{children}</main>;
  }
  if (pathname === '/login' || pathname?.startsWith('/login/')) {
    // Bare login page: no navbar/footer until signed in.
    return <main>{children}</main>;
  }
  if (!signedIn) {
    // Checking the persisted session, or redirecting to /login.
    // Never render app content before login.
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-3 px-4 text-center">
        <div className="font-semibold text-xl tracking-tight">◈ FundFlow</div>
        <p className="text-sm text-gray-500">
          {restoreChecked
            ? 'Taking you to sign in…'
            : 'Checking wallet session…'}
        </p>
      </main>
    );
  }
  return (
    <>
      <Navbar onMenuToggle={() => setMobileNavOpen(true)} />
      <Sidebar
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />
      <ConnectWalletModal />
      {/* Permanent offset for the collapsed 64px rail on desktop;
          the expanded sidebar overlays content, so no shift. */}
      <div className="lg:pl-16">
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {children}
        </main>
        <Footer />
      </div>
    </>
  );
}
