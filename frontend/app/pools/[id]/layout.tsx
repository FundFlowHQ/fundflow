import type { Metadata } from 'next';
import { SITE_URL, fetchPoolForMetadata } from '@/lib/site';

/**
 * Server wrapper around the (client) pool detail page so shared pool
 * links get real per-pool titles/descriptions. Falls back to generic
 * FundFlow metadata when the backend/pool cannot be reached.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const pool = await fetchPoolForMetadata(id);
  if (!pool) {
    return {
      title: 'Grant pool',
      description:
        'View this grant pool, its applications, votes, and payouts on FundFlow (Stellar testnet).',
    };
  }
  const remainingXlm = (Number(pool.remaining_amount) / 10_000_000).toLocaleString(
    'en-US',
    { maximumFractionDigits: 0 }
  );
  const deadline = new Date(pool.deadline * 1000).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const description = `${pool.description} ${remainingXlm} XLM remaining · deadline ${deadline} · Stellar testnet.`;
  const url = `${SITE_URL}/pools/${pool.id}`;
  return {
    title: pool.name,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: `${pool.name} — FundFlow`,
      description,
      url,
      siteName: 'FundFlow',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${pool.name} — FundFlow`,
      description,
    },
  };
}

export default function PoolLayout({ children }: { children: React.ReactNode }) {
  return children;
}
