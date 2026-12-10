import { ImageResponse } from 'next/og';
import { fetchPoolForMetadata } from '@/lib/site';

export const alt = 'FundFlow grant pool';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Share-preview card generated from real pool data (generic fallback). */
export default async function PoolOpengraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const pool = await fetchPoolForMetadata(id);
  const title = pool?.name ?? 'FundFlow grant pools';
  const remainingXlm = pool
    ? (Number(pool.remaining_amount) / 10_000_000).toLocaleString('en-US', {
        maximumFractionDigits: 0,
      })
    : null;
  const deadline = pool
    ? new Date(pool.deadline * 1000).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '72px',
          backgroundColor: '#0b1220',
          color: '#f8fafc',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ fontSize: 34, color: '#93c5fd', marginBottom: 24 }}>
          ◈ FundFlow · Stellar testnet
        </div>
        <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
        {pool && (
          <div style={{ fontSize: 36, color: '#cbd5e1', marginTop: 32 }}>
            {remainingXlm} XLM remaining · deadline {deadline}
          </div>
        )}
      </div>
    ),
    size
  );
}
