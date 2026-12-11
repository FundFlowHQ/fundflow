import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import AppChrome from '@/components/AppChrome';
import Providers from '@/components/Providers';
import { SITE_URL } from '@/lib/site';

const inter = Inter({ subsets: ['latin'] });

const SITE_DESCRIPTION =
  'Create grant pools, apply for funding, vote, and distribute grants transparently on-chain via Soroban smart contracts on Stellar (testnet).';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'FundFlow — Decentralized Grant Management on Stellar',
    template: '%s — FundFlow',
  },
  description: SITE_DESCRIPTION,
  applicationName: 'FundFlow',
  keywords: ['Stellar', 'Soroban', 'grants', 'grant pools', 'open source funding'],
  // No root canonical/og:url here: child routes would inherit '/'
  // and the homepage URL. Pages that need a canonical set their own.
  openGraph: {
    title: 'FundFlow — Decentralized Grant Management on Stellar',
    description: SITE_DESCRIPTION,
    siteName: 'FundFlow',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FundFlow — Decentralized Grant Management on Stellar',
    description: SITE_DESCRIPTION,
    images: ['/opengraph-image'],
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var darkThemes=['dark','ocean','forest','royal'];var lightThemes=['light','sunset','rose'];var t=localStorage.getItem('fundflow-theme');if(darkThemes.indexOf(t)===-1&&lightThemes.indexOf(t)===-1){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;document.documentElement.classList.add(darkThemes.indexOf(t)>-1?'dark':'light');}catch(e){}})();`,
          }}
        />
      </head>
      <body className={inter.className}>
        <Providers>
          <AppChrome>{children}</AppChrome>
        </Providers>
      </body>
    </html>
  );
}