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
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const entries: MetadataRoute.Sitemap = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route}`,
    changeFrequency: 'weekly',
    priority: route === '' ? 1 : 0.7,
  }));
  // Include live pool pages when the backend is reachable; the static
  // routes above are always returned.
  try {
    const res = await fetch(`${API_URL}/pools`, { next: { revalidate: 3600 } });
    if (res.ok) {
      const pools = (await res.json()) as { id: number }[];
      for (const pool of pools) {
        if (Number.isFinite(pool.id)) {
          entries.push({
            url: `${SITE_URL}/pools/${pool.id}`,
            changeFrequency: 'daily',
            priority: 0.8,
          });
        }
      }
    }
  } catch {
    // Backend asleep/unreachable: static sitemap only.
  }
  return entries;
}
