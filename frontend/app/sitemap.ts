import type { MetadataRoute } from 'next';
import { API_URL, SITE_URL } from '@/lib/site';

const STATIC_ROUTES = [
  '',
  '/pools',
  '/leaderboard',
  '/activity',
  '/retro',
  '/about',
  '/how-it-works',
  '/faq',
  '/help',
  '/terms',
  '/privacy',
];

async function fetchJson(path: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      next: { revalidate: 3600 },
      signal: controller.signal,
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route}`,
    changeFrequency: 'weekly',
    priority: route === '' ? 1 : 0.7,
  }));
  // Include live pool pages when the backend is reachable; the static
  // routes above are always returned. Pool ids may arrive as strings
  // from older backends, so coerce before validating. Moderation-
  // hidden pools are excluded when that state is readable; if the
  // moderation fetch fails we fail open (list pools) rather than
  // dropping every pool URL from the sitemap.
  const [poolsData, moderationData] = await Promise.all([
    fetchJson('/pools'),
    fetchJson('/moderation'),
  ]);
  const hidden = new Set<number>(
    Array.isArray((moderationData as { hiddenPools?: unknown })?.hiddenPools)
      ? ((moderationData as { hiddenPools: unknown[] }).hiddenPools
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0))
      : []
  );
  if (Array.isArray(poolsData)) {
    const seen = new Set<number>();
    for (const pool of poolsData as { id: unknown }[]) {
      const id = Number(pool?.id);
      if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      if (hidden.has(id)) continue;
      entries.push({
        url: `${SITE_URL}/pools/${id}`,
        changeFrequency: 'daily',
        priority: 0.8,
      });
    }
  }
  return entries;
}
