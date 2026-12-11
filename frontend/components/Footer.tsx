import Link from 'next/link';

const COLUMNS: { heading: string; links: { href: string; label: string }[] }[] = [
  {
    heading: 'Explore',
    links: [
      { href: '/pools', label: 'Grant pools' },
      { href: '/leaderboard', label: 'Leaderboard' },
      { href: '/activity', label: 'Activity' },
      { href: '/dashboard', label: 'Dashboard' },
      { href: '/retro', label: 'Retro funding' },
    ],
  },
  {
    heading: 'Learn',
    links: [
      { href: '/about', label: 'About' },
      { href: '/how-it-works', label: 'How it works' },
      { href: '/faq', label: 'FAQ' },
      { href: '/help', label: 'Help & support' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { href: '/terms', label: 'Terms' },
      { href: '/privacy', label: 'Privacy' },
      { href: '/settings', label: 'Settings' },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 mt-16">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-4 gap-8">
        <div className="col-span-2 md:col-span-1">
          <p className="font-semibold text-lg tracking-tight text-gray-900 dark:text-gray-50">◈ FundFlow</p>
          <p className="text-sm text-gray-500 mt-2 leading-relaxed">
            Decentralized grant pools on Stellar testnet, powered by Soroban smart contracts.
          </p>
        </div>
        {COLUMNS.map((col) => (
          <nav key={col.heading} aria-label={col.heading}>
            <h2 className="text-xs font-mono uppercase tracking-widest text-gray-400 mb-3">{col.heading}</h2>
            <ul className="flex flex-col gap-2">
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="inline-flex items-center min-h-[40px] text-sm text-gray-500 hover:text-gray-900 dark:hover:text-gray-100 transition-colors">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-gray-100 dark:border-gray-800">
        <p className="max-w-6xl mx-auto px-4 sm:px-6 py-4 text-xs text-gray-400">
          FundFlow runs on Stellar testnet — test funds have no real-world value.
        </p>
      </div>
    </footer>
  );
}
