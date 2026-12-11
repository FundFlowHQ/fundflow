'use client';

import { useEffect, useState } from 'react';
import Tooltip from '@/components/Tooltip';

/**
 * Share button + QR code for a pool.
 * The QR image is rendered by the public api.qrserver.com service
 * (no new dependency); the copy-link / native-share paths work even
 * if that image fails to load.
 */
export default function SharePool({ poolId, poolName }: { poolId: number; poolName: string }) {
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [embedCopied, setEmbedCopied] = useState(false);

  useEffect(() => {
    setUrl(`${window.location.origin}/pools/${poolId}`);
  }, [poolId]);

  async function handleShare() {
    if (!url) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: poolName, text: `Grant pool on FundFlow: ${poolName}`, url });
        return;
      } catch {
        // User dismissed the share sheet; fall through to copy.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 3000);
    }
  }

  async function handleCopyEmbed() {
    // Pool name is deliberately NOT interpolated into the snippet:
    // an on-chain name containing quotes/markup would break out of
    // the title attribute in whatever page pastes this HTML.
    const code = `<iframe src="${window.location.origin}/embed/pools/${poolId}" width="400" height="320" style="border:0" loading="lazy" title="FundFlow grant pool"></iframe>`;
    try {
      await navigator.clipboard.writeText(code);
      setEmbedCopied(true);
      setTimeout(() => setEmbedCopied(false), 2000);
    } catch {
      setCopyFailed(true);
      setTimeout(() => setCopyFailed(false), 3000);
    }
  }

  const qrSrc = url
    ? `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${encodeURIComponent(url)}`
    : '';

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <Tooltip label="Share this pool link with others">
      <button
        onClick={handleShare}
        className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      >
        {copied ? 'Link copied' : copyFailed ? 'Copy failed — copy the link below' : 'Share pool'}
      </button>
      </Tooltip>
      <Tooltip label="Show a QR code others can scan to open this pool">
      <button
        onClick={() => setShowQr((v) => !v)}
        aria-expanded={showQr}
        className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      >
        {showQr ? 'Hide QR code' : 'Show QR code'}
      </button>
      </Tooltip>
      <Tooltip label="Copy HTML to embed this pool card on another website">
      <button
        onClick={handleCopyEmbed}
        className="px-4 py-2 min-h-[44px] text-sm rounded-xl border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
      >
        {embedCopied ? 'Embed code copied' : 'Copy embed code'}
      </button>
      </Tooltip>
      {url && <span className="text-xs font-mono text-gray-400 break-all">{url}</span>}
      {showQr && qrSrc && (
        <div className="w-full">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={qrSrc}
            alt={`QR code linking to pool ${poolName}`}
            width={180}
            height={180}
            className="rounded-xl border border-gray-100 dark:border-gray-800 bg-white max-w-full h-auto"
          />
          <p className="text-xs text-gray-400 mt-2">Scan to open this pool.</p>
        </div>
      )}
    </div>
  );
}
