/** Canonical site URL for SEO/share metadata. Override per deployment. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || 'https://fundflow-nrk8.vercel.app'
).replace(/\/$/, '');

/** Backend API base, shared by client calls and server-side metadata. */
export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'https://fundflow-pz71.onrender.com';

export interface PoolSummary {
  id: number;
  name: string;
  description: string;
  remaining_amount: number | string;
  deadline: number;
  is_active: boolean;
}

/**
 * Server-side pool lookup for metadata/OG images. Returns null on any
 * failure (backend asleep, pool missing) so callers can fall back to
 * generic FundFlow metadata instead of breaking the page.
 */
export async function fetchPoolForMetadata(
  id: string
): Promise<PoolSummary | null> {
  const poolId = Number(id);
  if (!Number.isFinite(poolId) || poolId <= 0) return null;
  try {
    const res = await fetch(`${API_URL}/pools/${poolId}`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    return (await res.json()) as PoolSummary;
  } catch {
    return null;
  }
}
