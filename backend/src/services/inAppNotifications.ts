/**
 * In-app notification feed, keyed by wallet address.
 * Persisted to Postgres when DATABASE_URL is set (services/storage);
 * otherwise in-memory. No wallet-signature auth exists yet, so reads
 * trust the address in the URL (same limitation as profiles/comments).
 */
import { persistStore, registerStore } from './storage';

export interface InAppNotification {
  id: number;
  address: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

const items: InAppNotification[] = [];
let nextId = 1;

registerStore('inAppNotifications', (snapshot) => {
  const s = snapshot as any;
  if (Array.isArray(s?.items)) {
    const seen = new Set(items.map((n) => n.id));
    for (const n of s.items) {
      if (!n?.address || seen.has(n.id)) continue;
      seen.add(n.id);
      items.push(n);
    }
  }
  const maxId = items.reduce((m, n) => Math.max(m, n.id ?? 0), 0);
  nextId = Math.max(nextId, maxId + 1, Number.isInteger(s?.nextId) ? s.nextId : 1);
});

function persist(): void {
  persistStore('inAppNotifications', { items: items.slice(-500), nextId });
}

export function addNotification(input: {
  address?: string | null;
  type: string;
  title: string;
  body: string;
  link?: string | null;
}): InAppNotification | null {
  if (!input.address) return null;
  // Spam mitigation: an identical notification (same recipient, type,
  // title and link) within 60s is a duplicate, not a new event.
  const cutoff = Date.now() - 60_000;
  const duplicate = items.find(
    (n) =>
      n.address === input.address &&
      n.type === input.type &&
      n.title === input.title.slice(0, 120) &&
      n.link === (input.link ?? null) &&
      new Date(n.createdAt).getTime() >= cutoff
  );
  if (duplicate) return duplicate;
  const n: InAppNotification = {
    id: nextId++,
    address: input.address,
    type: input.type,
    title: input.title.slice(0, 120),
    body: input.body.slice(0, 500),
    link: input.link ?? null,
    read: false,
    createdAt: new Date().toISOString(),
  };
  items.push(n);
  if (items.length > 2000) items.splice(0, items.length - 2000);
  persist();
  return n;
}

export function listNotifications(address: string): { items: InAppNotification[]; unread: number } {
  const all = items.filter((n) => n.address === address);
  const mine = all.slice(-50).reverse();
  // Unread counts every stored notification, not just the page shown.
  return { items: mine, unread: all.filter((n) => !n.read).length };
}

export function markAllRead(address: string): number {
  let changed = 0;
  for (const n of items) {
    if (n.address === address && !n.read) { n.read = true; changed++; }
  }
  if (changed) persist();
  return changed;
}
