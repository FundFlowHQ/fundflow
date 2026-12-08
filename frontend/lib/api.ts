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

export async function voteOnApplication(
  appId: number,
  voter: string
): Promise<boolean> {
  try {
    await api.post(`/applications/${appId}/vote`, { voter });
    return true;
  } catch {
    return false;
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
