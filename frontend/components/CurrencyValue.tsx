'use client';
import { useEffect, useState } from 'react';
import { getXlmPrice } from '@/lib/api';

/**
 * Approximate fiat value of an XLM amount.
 * USD comes from the live Reflector XLM/USD feed via the backend.
 * NGN is shown only when the maintainer sets NEXT_PUBLIC_USD_NGN_RATE
 * (NGN per 1 USD); it is labelled approximate and is never presented
 * as a live rate. Without the env var, NGN is hidden rather than guessed.
 */
export default function CurrencyValue({ xlm, className }: { xlm: number; className?: string }) {
  const [xlmUsd, setXlmUsd] = useState<number | null>(null);
  useEffect(() => { getXlmPrice().then((p) => setXlmUsd(p?.priceUsd ?? null)); }, []);
  if (xlmUsd === null) return null;
  const usd = xlm * xlmUsd;
  const rate = Number(process.env.NEXT_PUBLIC_USD_NGN_RATE);
  const ngn = Number.isFinite(rate) && rate > 0 ? usd * rate : null;
  return (
    <span className={className} title={ngn !== null ? 'NGN uses a maintainer-configured approximate USD/NGN rate' : undefined}>
      {` ≈ $${usd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
      {ngn !== null && ` · ≈ ₦${ngn.toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
    </span>
  );
}
