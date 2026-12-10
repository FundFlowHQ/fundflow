import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import Providers from '@/components/Providers';
import { SITE_URL } from '@/lib/site';

const inter = Inter({ subsets: ['latin'] });

const SITE_DESCRIPTION =
  'Create grant pools, apply for funding, vote, and distribute grants transparently on-chain via Soroban smart contracts on Stellar (testnet).';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'FundFlow — Decentralized Grant Management on Stellar',
    template: '%s — FundFlow',
  },
  description: SITE_DESCRIPTION,
  applicationName: 'FundFlow',
  keywords: ['Stellar', 'Soroban', 'grants', 'grant pools', 'open source funding'],
  alternates: { canonical: '/' },
  openGraph: {
    title: 'FundFlow — Decentralized Grant Management on Stellar',
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: 'FundFlow',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FundFlow — Decentralized Grant Management on Stellar',
    description: SITE_DESCRIPTION,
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
            __html: `(function(){try{var t=localStorage.getItem('fundflow-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}else{document.documentElement.classList.add('light');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className={inter.className}>
        <Providers>
          <Navbar />
          <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
            {children}
          </main>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}