/**
 * Contributor profiles and application comments.
 *
 * Persisted to Postgres when DATABASE_URL is set (services/storage);
 * otherwise in-memory and reset when the backend restarts.
 *
 * Note: there is also no wallet-signature auth yet, so the API trusts
 * the address the client sends. The UI only offers editing/posting for
 * the connected wallet, but the endpoints themselves are unauthenticated.
 */

export interface ContributorProfile {
  address: string;
  name: string;
  github: string;
  bio: string;
  updatedAt: string;
}

export interface ApplicationComment {
  id: number;
  appId: number;
  author: string;
  body: string;
  createdAt: string;
}

import { persistStore, registerStore } from './storage';

const profiles = new Map<string, ContributorProfile>();
const commentsByApp = new Map<number, ApplicationComment[]>();
let nextCommentId = 1;

registerStore('community', (snapshot) => {
  const s = snapshot as any;
  if (Array.isArray(s?.profiles)) {
    for (const p of s.profiles) if (p?.address) profiles.set(p.address, p);
  }
  if (Array.isArray(s?.comments)) {
    // Merge by id: re-hydrating must never duplicate existing comments.
    const seen = new Set(
      Array.from(commentsByApp.values()).flat().map((c) => c.id)
    );
    for (const c of s.comments) {
      if (!c || seen.has(c.id)) continue;
      seen.add(c.id);
      const list = commentsByApp.get(c.appId) ?? [];
      list.push(c);
      commentsByApp.set(c.appId, list);
      if (c.id >= nextCommentId) nextCommentId = c.id + 1;
    }
  }
  if (Number.isInteger(s?.nextCommentId)) nextCommentId = Math.max(nextCommentId, s.nextCommentId);
});

function persistCommunity(): void {
  persistStore('community', {
    profiles: Array.from(profiles.values()),
    comments: Array.from(commentsByApp.values()).flat(),
    nextCommentId,
  });
}

const ADDRESS_RE = /^G[A-Z2-7]{55}$/;
const GITHUB_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;

export function isValidAddress(value: unknown): value is string {
  return typeof value === 'string' && ADDRESS_RE.test(value);
}

export function getProfile(address: string): ContributorProfile | null {
  return profiles.get(address) ?? null;
}

export function listProfiles(): ContributorProfile[] {
  return Array.from(profiles.values());
}

export function saveProfile(input: {
  address: unknown;
  name?: unknown;
  github?: unknown;
  bio?: unknown;
}): { profile: ContributorProfile } | { error: string } {
  if (!isValidAddress(input.address)) {
    return { error: 'Valid Stellar address required' };
  }
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 80) : '';
  const github =
    typeof input.github === 'string'
      ? input.github.trim().replace(/^@/, '').replace(/^https?:\/\/github\.com\//, '')
      : '';
  const bio = typeof input.bio === 'string' ? input.bio.trim().slice(0, 500) : '';
  if (github && !GITHUB_RE.test(github)) {
    return { error: 'Invalid GitHub username' };
  }
  const profile: ContributorProfile = {
    address: input.address,
    name,
    github,
    bio,
    updatedAt: new Date().toISOString(),
  };
  profiles.set(profile.address, profile);
  persistCommunity();
  return { profile };
}

export function listComments(appId: number): ApplicationComment[] {
  return commentsByApp.get(appId) ?? [];
}

export function addComment(input: {
  appId: number;
  author: unknown;
  body: unknown;
}): { comment: ApplicationComment } | { error: string } {
  if (!Number.isInteger(input.appId) || input.appId <= 0) {
    return { error: 'Valid application id required' };
  }
  if (!isValidAddress(input.author)) {
    return { error: 'Valid Stellar address required' };
  }
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (!body) return { error: 'Comment cannot be empty' };
  if (body.length > 1000) return { error: 'Comment is too long (max 1000 characters)' };

  const comment: ApplicationComment = {
    id: nextCommentId++,
    appId: input.appId,
    author: input.author,
    body,
    createdAt: new Date().toISOString(),
  };
  const existing = commentsByApp.get(input.appId) ?? [];
  existing.push(comment);
  commentsByApp.set(input.appId, existing);
  persistCommunity();
  return { comment };
}
