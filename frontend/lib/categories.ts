import { GrantPool } from '@/types';

/**
 * Pool categories/tags.
 *
 * The Soroban contract has no category field, so categories are derived
 * in the frontend from the pool name + description keywords. This is
 * honest derivation, not stored metadata: a pool whose text mentions
 * none of the keywords falls back to "Community". Adding a real
 * category field would need a contract change.
 */
export const POOL_CATEGORIES = [
  'DeFi',
  'Open Source',
  'Education',
  'Payments',
  'Gaming',
  'Community',
] as const;

export type PoolCategory = (typeof POOL_CATEGORIES)[number];

const KEYWORDS: Record<Exclude<PoolCategory, 'Community'>, string[]> = {
  DeFi: ['defi', 'lending', 'yield', 'liquidity', 'dex', 'swap', 'savings', 'escrow'],
  'Open Source': ['open source', 'open-source', 'oss', 'github', 'developer', 'builder', 'hackathon'],
  Education: ['education', 'learn', 'student', 'school', 'course', 'training', 'workshop'],
  Payments: ['payment', 'remittance', 'payroll', 'transfer', 'wallet', 'merchant'],
  Gaming: ['game', 'gaming', 'esports', 'tournament', 'nft'],
};

export function categoryForPool(pool: Pick<GrantPool, 'name' | 'description'>): PoolCategory {
  const text = `${pool.name} ${pool.description}`.toLowerCase();
  for (const category of POOL_CATEGORIES) {
    if (category === 'Community') continue;
    if (KEYWORDS[category].some((word) => text.includes(word))) return category;
  }
  return 'Community';
}

/** Short tag list for a pool card: its category plus token/status hints. */
export function tagsForPool(pool: GrantPool): string[] {
  return [categoryForPool(pool), pool.is_active ? 'Active' : 'Closed'];
}
