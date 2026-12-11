import { ImageResponse } from 'next/og';

export const alt = 'FundFlow — Decentralized Grant Management on Stellar';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

/** Default share-preview card for the homepage and generic pages. */
export default function OpengraphImage() {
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
        <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1 }}>
          Decentralized grant management on Stellar
        </div>
        <div style={{ fontSize: 36, color: '#cbd5e1', marginTop: 32 }}>
          Create grant pools, apply, vote, and distribute on-chain.
        </div>
      </div>
    ),
    size
  );
}
