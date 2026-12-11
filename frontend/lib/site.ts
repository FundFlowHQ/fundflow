/**
 * Shared URL normalization for the site + backend API base URLs.
 * One normalizer, one default each, so client calls and server-side
 * metadata can never disagree (e.g. localhost vs the live backend).
 * Invalid schemes/values fall back to the live defaults instead of
 * producing broken canonical/OG URLs.
 */
function normalizeUrl(value: string | undefined, fallback: string): string {
  const raw = (value ?? '').trim().replace(/\/+$/, '');
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return fallback;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return fallback;
  }
}

/** Canonical site URL for SEO/share metadata. Override per deployment. */
export const SITE_URL = normalizeUrl(
  process.env.NEXT_PUBLIC_SITE_URL,
  'https://fundflow-nrk8.vercel.app'
);

/** Backend API base, shared by client calls and server-side metadata. */
export const API_URL = normalizeUrl(
  process.env.NEXT_PUBLIC_API_URL,
  'https://fundflow-pz71.onrender.com'
);

export interface PoolSummary {
  id: number;
  name: string;
  description: string;
  remaining_amount: number | string;
  /** Token contract address; compare with NATIVE_XLM_TOKEN_ID. */
  token?: string;
  deadline: number;
  is_active: boolean;
}

/**
 * Server-side pool lookup for metadata/OG images. Returns null on any
 * failure (backend asleep, pool missing, malformed payload) so callers
 * can fall back to generic FundFlow metadata instead of breaking.
 * Backend ids/deadlines may arrive as strings from older deployments,
 * so every field is coerced/validated here.
 */
export async function fetchPoolForMetadata(
  id: string
): Promise<PoolSummary | null> {
  if (!/^\d+$/.test(id)) return null;
  const poolId = Number(id);
  if (!Number.isSafeInteger(poolId) || poolId <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${API_URL}/pools/${poolId}`, {
      next: { revalidate: 300 },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    const name = typeof data?.name === 'string' ? data.name.trim() : '';
    const deadline = Number(data?.deadline);
    const remaining = data?.remaining_amount;
    if (!name) return null;
    if (!Number.isFinite(deadline) || deadline <= 0) return null;
    if (
      (typeof remaining !== 'number' && typeof remaining !== 'string') ||
      !Number.isFinite(Number(remaining))
    ) {
      return null;
    }
    return {
      id: poolId,
      name,
      description:
        typeof data.description === 'string' ? data.description : '',
      remaining_amount: remaining,
      token: typeof data.token === 'string' ? data.token : undefined,
      deadline,
      is_active: Boolean(data.is_active),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
