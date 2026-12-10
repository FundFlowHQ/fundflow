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
    for (const n of s.items) if (n?.address) items.push(n);
  }
  if (Number.isInteger(s?.nextId)) nextId = Math.max(nextId, s.nextId);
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
  persist();
  return n;
}

export function listNotifications(address: string): { items: InAppNotification[]; unread: number } {
  const mine = items.filter((n) => n.address === address).slice(-50).reverse();
  return { items: mine, unread: mine.filter((n) => !n.read).length };
}

export function markAllRead(address: string): number {
  let changed = 0;
  for (const n of items) {
    if (n.address === address && !n.read) { n.read = true; changed++; }
  }
  if (changed) persist();
  return changed;
}
