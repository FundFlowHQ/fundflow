'use client';
import { useState } from 'react';
import Tooltip from '@/components/Tooltip';

/** Small copy-to-clipboard button for a wallet/contract address. */
export default function CopyAddress({ address, label = 'Copy address' }: { address: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(address);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = address;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Tooltip label={copied ? 'Address copied to clipboard' : `${label} to clipboard`}>
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className="inline-flex items-center gap-1 text-xs font-mono px-2 py-1 min-h-[28px] rounded-lg border border-gray-200 dark:border-gray-700 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
    >
      {copied ? 'Copied ✓' : '⧉ Copy'}
    </button>
    </Tooltip>
  );
}
