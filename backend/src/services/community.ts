/**
 * Contributor profiles and application comments.
 *
 * There is no database in this project yet, so these live in backend
 * memory (same approach as email preferences in services/notifications).
 * They reset when the backend restarts. Moving them to a real database
 * is the follow-up before relying on them in production.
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

const profiles = new Map<string, ContributorProfile>();
const commentsByApp = new Map<number, ApplicationComment[]>();
let nextCommentId = 1;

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
  if (!Number.isFinite(input.appId) || input.appId <= 0) {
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
  return { comment };
}
