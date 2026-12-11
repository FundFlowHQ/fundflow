import { ImageResponse } from 'next/og';
import { fetchPoolForMetadata } from '@/lib/site';
import { isNativeXlmPool } from '@/lib/stellar';

export const alt = 'FundFlow grant pool';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/**
 * Make arbitrary on-chain text safe for the OG renderer: strip
 * control characters and anything outside Latin-1 (emoji/symbols in
 * pool names made the image generator fail with a 500 for real
 * pools), collapse whitespace, and truncate.
 */
function ogText(value: string, max: number): string {
  const cleaned = value
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'FundFlow grant pool';
  return cleaned.length > max ? `${cleaned.slice(0, max - 1).trimEnd()}...` : cleaned;
}

function card(title: string, subtitle: string | null) {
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
          FundFlow - Stellar testnet
        </div>
        <div style={{ fontSize: 64, fontWeight: 700, lineHeight: 1.1 }}>{title}</div>
        {subtitle && (
          <div style={{ fontSize: 36, color: '#cbd5e1', marginTop: 32 }}>
            {subtitle}
          </div>
        )}
      </div>
    ),
    size
  );
}

/** Share-preview card generated from real pool data (generic fallback). */
export default async function PoolOpengraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  try {
    const { id } = await params;
    const pool = await fetchPoolForMetadata(id);
    if (!pool) return card('FundFlow grant pools', null);

    const remaining = Number(pool.remaining_amount) / 10_000_000;
    const unit = isNativeXlmPool(pool) ? 'XLM' : 'tokens';
    const remainingText = Number.isFinite(remaining)
      ? `${remaining.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${unit} remaining`
      : null;
    const deadlineDate = new Date(pool.deadline * 1000);
    const deadlineText = Number.isNaN(deadlineDate.getTime())
      ? null
      : `deadline ${deadlineDate.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })}`;
    const subtitle =
      [remainingText, deadlineText].filter(Boolean).join(' - ') || null;
    return card(ogText(pool.name, 90), subtitle);
  } catch {
    // Never 500 a share preview: generic card on any bad data.
    return card('FundFlow grant pools', null);
  }
}
