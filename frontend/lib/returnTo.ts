/**
 * Validate a post-login destination. Only internal paths are
 * accepted, so a crafted /login?returnTo=https://evil.example link
 * (or a protocol-relative //evil.example) can never turn the login
 * page into an open redirect. Anything invalid falls back to '/'.
 * '/login' itself is rejected to avoid redirect loops.
 */
export function safeReturnTo(value: string | null | undefined): string {
  if (!value) return '/';
  // Must be a single-slash absolute path with no backslashes or
  // control characters (browsers treat /\ and // as external).
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return '/';
  try {
    const url = new URL(value, 'https://fundflow.invalid');
    if (url.origin !== 'https://fundflow.invalid') return '/';
    if (url.pathname === '/login' || url.pathname.startsWith('/login/')) return '/';
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}

/** Routes that render without a wallet session: the login page
 *  itself and pool embeds (iframes on other websites). OG image
 *  routes, sitemap.xml, robots.txt and API routes are route
 *  handlers/metadata, not pages, so the client gate never sees
 *  them and shared-link previews keep working for crawlers. */
export function isGateExemptPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === '/login' ||
    pathname.startsWith('/login/') ||
    pathname === '/embed' ||
    pathname.startsWith('/embed/')
  );
}
