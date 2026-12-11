'use client';
import { useEffect, useState } from 'react';
import { getXlmPrice } from '@/lib/api';
import Tooltip from '@/components/Tooltip';

/**
 * Approximate fiat value of an XLM amount.
 * USD comes from the live Reflector XLM/USD feed via the backend.
 * NGN is shown only when the maintainer sets NEXT_PUBLIC_USD_NGN_RATE
 * (NGN per 1 USD); it is labelled approximate and is never presented
 * as a live rate. Without the env var, NGN is hidden rather than guessed.
 *
 * The price fetch is shared/cached at module level (60s) so a page
 * full of pool cards makes one request, not one per card.
 */
let cachedPrice: { value: number | null; at: number } | null = null;
let inFlight: Promise<number | null> | null = null;

function loadXlmUsd(): Promise<number | null> {
  if (cachedPrice && Date.now() - cachedPrice.at < 60_000) {
    return Promise.resolve(cachedPrice.value);
  }
  if (!inFlight) {
    inFlight = getXlmPrice()
      .then((p) => {
        const price = Number(p?.priceUsd);
        const value = Number.isFinite(price) && price > 0 ? price : null;
        cachedPrice = { value, at: Date.now() };
        return value;
      })
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

export default function CurrencyValue({ xlm, className }: { xlm: number; className?: string }) {
  const [xlmUsd, setXlmUsd] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadXlmUsd().then((price) => {
      if (!cancelled) setXlmUsd(price);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (xlmUsd === null || !Number.isFinite(xlm) || xlm < 0) return null;
  const usd = xlm * xlmUsd;
  if (!Number.isFinite(usd)) return null;
  const rate = Number(process.env.NEXT_PUBLIC_USD_NGN_RATE);
  const ngn = Number.isFinite(rate) && rate > 0 ? usd * rate : null;
  return (
    <Tooltip label={ngn !== null ? 'USD value from the live Reflector XLM/USD oracle; NGN uses a maintainer-configured approximate rate' : 'USD value from the live Reflector XLM/USD price oracle'}>
      <span className={className}>
        {` ≈ $${usd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
        {ngn !== null && ` · ≈ ₦${ngn.toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
      </span>
    </Tooltip>
  );
}
