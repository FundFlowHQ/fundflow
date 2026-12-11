'use client';

import { usePathname } from 'next/navigation';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import ConnectWalletModal from '@/components/ConnectWalletModal';

/**
 * Site chrome wrapper. Embed routes render bare (no navbar/footer,
 * no page-width container) so the pool card fits inside an iframe
 * on another website.
 */
export default function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/embed')) {
    return <main className="p-2">{children}</main>;
  }
  return (
    <>
      <Navbar />
      <ConnectWalletModal />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>
      <Footer />
    </>
  );
}
