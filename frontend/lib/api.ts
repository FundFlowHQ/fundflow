import axios from 'axios';
import { GrantPool, Application, LeaderboardEntry } from '@/types';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

const api = axios.create({ baseURL: API_URL });

export async function getPools(): Promise<GrantPool[]> {
  try {
    const { data } = await api.get('/pools');
    return data;
  } catch {
    return [];
  }
}

export async function getPool(id: number): Promise<GrantPool | null> {
  try {
    const { data } = await api.get(`/pools/${id}`);
    return data;
  } catch {
    return null;
  }
}

export async function getApplications(poolId: number): Promise<Application[]> {
  try {
    const { data } = await api.get(`/pools/${poolId}/applications`);
    return data;
  } catch {
    return [];
  }
}

export async function createPool(payload: {
  name: string;
  description: string;
  amount: number;
  deadline: number;
  creator: string;
}): Promise<{ id: number } | null> {
  try {
    const { data } = await api.post('/pools', payload);
    return data;
  } catch {
    return null;
  }
}

export async function withdrawPool(
  poolId: number,
  caller: string
): Promise<{ xdr: string } | null> {
  try {
    const { data } = await api.post(`/pools/${poolId}/withdraw`, { caller });
    return data;
  } catch {
    return null;
  }
}

export async function submitApplication(payload: {
  pool_id: number;
  applicant: string;
  proposal: string;
  amount_requested: number;
  ipfs_hash?: string;
}): Promise<{ id: number } | null> {
  try {
    const { data } = await api.post('/applications', payload);
    return data;
  } catch {
    return null;
  }
}

/** Build an unsigned vote transaction XDR for the voter to sign in Freighter. */
export async function voteOnApplication(
  appId: number,
  voter: string
): Promise<{ xdr: string } | null> {
  try {
    const { data } = await api.post(`/applications/${appId}/vote`, { voter });
    return data?.xdr ? data : null;
  } catch {
    return null;
  }
}

/** Build an unsigned distribute-funds XDR. Caller must be the pool creator. */
export async function distributeFunds(
  appId: number,
  caller: string
): Promise<{ xdr: string } | null> {
  try {
    const { data } = await api.post(`/applications/${appId}/distribute`, { caller });
    return data?.xdr ? data : null;
  } catch {
    return null;
  }
}

export type GrantEventType =
  | 'application_submitted'
  | 'application_voted'
  | 'funds_distributed';

/** Best-effort email notification after a grant event; never blocks the UI. */
export async function notifyGrantEvent(
  type: GrantEventType,
  ids: { poolId?: number; appId?: number }
): Promise<void> {
  try {
    await api.post('/notifications/event', { type, ...ids });
  } catch {
    // Notifications are optional and env-gated on the backend.
  }
}

/** Save an email address for grant-activity notifications for this wallet. */
export async function saveEmailPreference(
  address: string,
  email: string
): Promise<{ saved: boolean; configured: boolean } | null> {
  try {
    const { data } = await api.post('/notifications/preferences', { address, email });
    return data;
  } catch {
    return null;
  }
}

export async function getLeaderboard(period: 'all' | 'month' = 'all'): Promise<LeaderboardEntry[]> {
  try {
    const { data } = await api.get('/leaderboard', { params: { period } });
    return data;
  } catch {
    return [];
  }
}
export interface XlmPrice {
  asset: 'XLM';
  priceUsd: number | null;
  timestamp?: number;
  source: string;
}

/** Latest XLM/USD from the Reflector oracle (via the backend).
 *  Returns null when unavailable so the UI can hide USD estimates. */
export async function getXlmPrice(): Promise<XlmPrice | null> {
  try {
    const { data } = await api.get('/prices/xlm');
    return data?.priceUsd ? data : null;
  } catch {
    return null;
  }
}

export interface EscrowStatus {
  provider: string;
  configured: boolean;
  apiUrl: string;
  network: string;
}

/** Whether Trustless Work milestone escrow is enabled on the backend. */
export async function getEscrowStatus(): Promise<EscrowStatus | null> {
  try {
    const { data } = await api.get('/escrow/status');
    return data;
  } catch {
    return null;
  }
}

export interface MilestoneEscrowResult {
  unsignedTransaction?: string;
  contractId?: string;
  error?: string;
  [key: string]: unknown;
}

/** Build an unsigned Trustless Work milestone-escrow deploy XDR. */
export async function createMilestoneEscrow(payload: {
  signer: string;
  receiver: string;
  title: string;
  description: string;
  amount: number;
  milestones: string[];
  engagementId: string;
}): Promise<MilestoneEscrowResult | null> {
  try {
    const { data } = await api.post('/escrow/milestone', payload);
    return data;
  } catch (e: any) {
    return { error: e?.response?.data?.error || 'Escrow request failed' };
  }
}

/** Submit a Freighter-signed escrow XDR via the backend. */
export async function sendEscrowTransaction(
  signedXdr: string
): Promise<MilestoneEscrowResult | null> {
  try {
    const { data } = await api.post('/escrow/send', { signedXdr });
    return data;
  } catch (e: any) {
    return { error: e?.response?.data?.error || 'Escrow submission failed' };
  }
}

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

/** Saved contributor profile for a wallet, or null if none saved yet.
 *  Profiles are stored in backend memory (no database yet). */
export async function getProfile(address: string): Promise<ContributorProfile | null> {
  try {
    const { data } = await api.get(`/community/profiles/${address}`);
    return data;
  } catch {
    return null;
  }
}

export async function saveProfile(payload: {
  address: string;
  name: string;
  github: string;
  bio: string;
}): Promise<ContributorProfile | null> {
  try {
    const { data } = await api.post('/community/profiles', payload);
    return data;
  } catch {
    return null;
  }
}

export async function getComments(appId: number): Promise<ApplicationComment[]> {
  try {
    const { data } = await api.get(`/community/comments/${appId}`);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function postComment(
  appId: number,
  author: string,
  body: string
): Promise<ApplicationComment | null> {
  try {
    const { data } = await api.post(`/community/comments/${appId}`, { author, body });
    return data;
  } catch {
    return null;
  }
}

/** Every application across all pools (for profiles/leaderboard/analytics).
 *  Derived from the same on-chain pool/application endpoints; pool counts
 *  are small, so this fans out one request per pool. */
export async function getAllApplications(
  pools: GrantPool[]
): Promise<Application[]> {
  const perPool = await Promise.all(pools.map((pool) => getApplications(pool.id)));
  return perPool.flat();
}
