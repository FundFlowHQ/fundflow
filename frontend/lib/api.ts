import axios from 'axios';
import { GrantPool, Application, LeaderboardEntry } from '@/types';
import { API_URL } from '@/lib/site';

const api = axios.create({ baseURL: API_URL });

// Attach wallet-signature session token when present (issue #74).
api.interceptors.request.use((config) => {
  try {
    const s = JSON.parse(window.localStorage.getItem('fundflow-auth') || 'null');
    if (s?.token && new Date(s.expiresAt).getTime() > Date.now())
      config.headers.Authorization = `Bearer ${s.token}`;
  } catch { /* no session yet */ }
  return config;
});
/** Gate + sign before a protected write; throws if user cancels. */
async function authed(): Promise<void> {
  const { requireWallet } = await import('@/lib/gate');
  if (!(await requireWallet())) throw new Error('Wallet connection required');
}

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

/**
 * POST a transaction-build request and return its unsigned XDR.
 * Throws with the backend's verified reason (unfunded wallet, closed
 * pool, amount too large, ...) instead of swallowing the failure into
 * null, which forced callers to guess at a cause. The 90s timeout
 * covers the backend's ~50s cold start on Render.
 */
async function postTx(
  path: string,
  payload: Record<string, unknown>,
  action: string
): Promise<{ xdr: string }> {
  try {
    const { data } = await api.post(path, payload, { timeout: 90_000 });
    if (!data?.xdr) {
      throw new Error(
        `The server responded without a transaction to sign, so nothing was sent. Try again; if it keeps happening, report this message.`
      );
    }
    return data;
  } catch (e) {
    const err = e as { response?: unknown; request?: unknown; code?: string };
    if (err?.response || err?.request || err?.code) {
      throw new Error(
        apiErrorMessage(e, `Could not ${action}. Try again in a moment.`)
      );
    }
    throw e;
  }
}

export async function createPool(payload: {
  name: string;
  description: string;
  amount: number;
  deadline: number;
  creator: string;
}): Promise<{ xdr: string }> {
  return postTx('/pools', payload, 'prepare the create-pool transaction');
}

export async function withdrawPool(
  poolId: number,
  caller: string
): Promise<{ xdr: string }> {
  return postTx(
    `/pools/${poolId}/withdraw`,
    { caller },
    'prepare the withdraw transaction'
  );
}

export async function submitApplication(payload: {
  pool_id: number;
  applicant: string;
  proposal: string;
  amount_requested: number;
  ipfs_hash?: string;
}): Promise<{ xdr: string }> {
  return postTx('/applications', payload, 'prepare the application transaction');
}

/**
 * Build an unsigned vote transaction XDR for the voter to sign.
 * Throws with the backend's verified reason when the vote is not
 * allowed (already voted in this pool / own application), so the UI
 * can show that exact cause instead of a generic failure.
 */
export async function voteOnApplication(
  appId: number,
  voter: string
): Promise<{ xdr: string }> {
  return postTx(
    `/applications/${appId}/vote`,
    { voter },
    'prepare the vote transaction'
  );
}

/**
 * Has this wallet used its one vote in this pool, and on which
 * application? Null when the check itself could not be completed —
 * the UI then falls back to its local record and the backend still
 * enforces the rule when a vote is attempted.
 */
export async function getPoolVoteStatus(
  poolId: number,
  voter: string
): Promise<{ hasVoted: boolean; votedApplicationId: number | null } | null> {
  try {
    const { data } = await api.get(`/pools/${poolId}/vote-status`, {
      params: { voter },
    });
    return {
      hasVoted: data?.hasVoted === true,
      votedApplicationId:
        typeof data?.votedApplicationId === 'number' ? data.votedApplicationId : null,
    };
  } catch {
    return null;
  }
}

/**
 * Has this wallet already applied to this pool, and with which
 * application? Null when the check itself could not be completed —
 * the UI then leaves Apply enabled and the backend still enforces
 * one application per wallet per pool when a submission is attempted.
 */
export async function getPoolApplicationStatus(
  poolId: number,
  applicant: string
): Promise<{ hasApplied: boolean; applicationId: number | null } | null> {
  try {
    const { data } = await api.get(`/pools/${poolId}/application-status`, {
      params: { applicant },
    });
    return {
      hasApplied: data?.hasApplied === true,
      applicationId:
        typeof data?.applicationId === 'number' ? data.applicationId : null,
    };
  } catch {
    return null;
  }
}

/** Build an unsigned distribute-funds XDR. Caller must be the pool creator. */
export async function distributeFunds(
  appId: number,
  caller: string
): Promise<{ xdr: string }> {
  return postTx(
    `/applications/${appId}/distribute`,
    { caller },
    'prepare the distribute transaction'
  );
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
  try { await authed();
    await api.post('/notifications/event', { type, ...ids });
  } catch {
    // Notifications are optional and env-gated on the backend.
  }
}

function apiErrorMessage(e: unknown, fallback: string): string {
  const err = e as {
    response?: { data?: { error?: string } };
    request?: unknown;
    code?: string;
    message?: string;
  };
  // The backend's own verified reason wins over any local guess.
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED') {
    return 'The FundFlow server took too long to respond — it may still be waking up (the first request can take about a minute). Nothing was sent; wait a moment and try again.';
  }
  if (err?.request || err?.code === 'ERR_NETWORK') {
    return `Could not reach the FundFlow server — it may be waking up (the first request can take about a minute) or your connection dropped. Nothing was sent; wait a moment and try again.${err?.message ? ` (Detail: ${err.message})` : ''}`;
  }
  if (err?.message && err.message !== 'Wallet connection required')
    return err.message;
  return fallback;
}

/** POST with one stale-session recovery: a 401 (expired token, or the
 *  backend AUTH_SECRET changed) clears the stored session, asks for a
 *  fresh signature, and retries once instead of failing silently. */
async function postPreferences(email: string) {
  try {
    return await api.post(
      '/notifications/preferences',
      { email },
      { timeout: 90_000 }
    );
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status !== 401) throw e;
    const { clearAuth } = await import('@/lib/auth');
    clearAuth();
    await authed();
    return api.post('/notifications/preferences', { email }, { timeout: 90_000 });
  }
}

/** Save an email address for grant-activity notifications for this wallet.
 *  Throws with a user-readable message on failure — callers must show it. */
export async function saveEmailPreference(
  address: string,
  email: string
): Promise<{ saved: boolean; email: string; configured: boolean }> {
  void address; // backend takes the actor from the signed session token
  try {
    await authed();
    const { data } = await postPreferences(email.trim());
    return data;
  } catch (e) {
    throw new Error(
      apiErrorMessage(e, 'Could not save your email. Check the address and try again.')
    );
  }
}

/** Read back the saved notification email for the signed-in wallet.
 *  Returns null when none is saved; throws with a readable message
 *  when the backend cannot be reached, so the UI can say so. */
export async function getEmailPreference(): Promise<{
  email: string | null;
  configured: boolean;
}> {
  try {
    await authed();
    const { data } = await api.get('/notifications/preferences', {
      timeout: 90_000,
    });
    return data;
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status === 401) {
      const { clearAuth } = await import('@/lib/auth');
      clearAuth();
      await authed();
      const { data } = await api.get('/notifications/preferences', {
        timeout: 90_000,
      });
      return data;
    }
    throw new Error(
      apiErrorMessage(e, 'Could not load your saved email from the backend.')
    );
  }
}

/** All-time leaderboard. There is no period filter: applications carry
 *  no timestamps, so the backend ignores ?period= (kept there only for
 *  backwards compatibility) and this client no longer sends it. */
export async function getLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const { data } = await api.get('/leaderboard');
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
    const price = Number(data?.priceUsd);
    return Number.isFinite(price) && price > 0
      ? { ...data, priceUsd: price }
      : null;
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
    const { data } = await api.get('/escrow/status', { timeout: 90_000 });
    return data;
  } catch {
    return null;
  }
}

export type EscrowMilestoneState =
  | 'pending'
  | 'evidence_submitted'
  | 'approved'
  | 'rejected'
  | 'released'
  | 'disputed'
  | 'resolved';

export interface EscrowMilestone {
  description: string;
  amount: number;
  state: EscrowMilestoneState;
  evidence: string | null;
  evidenceAt: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  releasedAt: string | null;
  disputedAt: string | null;
  resolvedAt: string | null;
}

export interface EscrowRecord {
  engagementId: string;
  contractId: string | null;
  poolId: number;
  applicationId: number | null;
  title: string;
  creator: string;
  receiver: string;
  disputeResolver: string;
  totalAmount: number;
  balance: number | null;
  milestones: EscrowMilestone[];
  createdAt: string;
  updatedAt: string;
}

/**
 * Escrow write helpers. All throw with the backend's verified reason
 * (wrong wallet, no evidence yet, not approved, upstream Trustless
 * Work message) instead of returning null for the UI to guess at.
 * The 90s timeout covers the backend's ~50s cold start on Render.
 */
async function escrowPost<T>(
  path: string,
  payload: Record<string, unknown>,
  action: string
): Promise<T> {
  try {
    await authed();
    const { data } = await api.post(path, payload, { timeout: 90_000 });
    return data as T;
  } catch (e) {
    const err = e as { response?: unknown; request?: unknown; code?: string };
    if (err?.response || err?.request || err?.code) {
      throw new Error(
        apiErrorMessage(e, `Could not ${action}. Nothing was sent; try again.`)
      );
    }
    throw e;
  }
}

async function escrowBuildTx(
  path: string,
  payload: Record<string, unknown>,
  action: string
): Promise<{ unsignedTransaction: string }> {
  const data = await escrowPost<{ unsignedTransaction?: string }>(
    path,
    payload,
    action
  );
  if (!data?.unsignedTransaction) {
    throw new Error(
      'The server responded without a transaction to sign, so nothing was sent. Try again; if it keeps happening, report this message.'
    );
  }
  return { unsignedTransaction: data.unsignedTransaction };
}

/** Escrows recorded for a pool (synced from chain by the backend). */
export async function getPoolEscrows(poolId: number): Promise<EscrowRecord[]> {
  try {
    const { data } = await api.get(`/escrow/pool/${poolId}`, {
      timeout: 90_000,
    });
    return Array.isArray(data?.escrows) ? data.escrows : [];
  } catch {
    return [];
  }
}

/** Build unsigned multi-release escrow deploy XDR + create the record. */
export async function createMultiReleaseEscrow(payload: {
  poolId: number;
  applicationId?: number;
  receiver: string;
  disputeResolver?: string;
  title?: string;
  milestones: { description: string; amount: number }[];
}): Promise<{
  unsignedTransaction: string;
  engagementId: string;
  record: EscrowRecord;
}> {
  const data = await escrowPost<{
    unsignedTransaction?: string;
    engagementId: string;
    record: EscrowRecord;
  }>('/escrow/multi-release', payload, 'create the escrow');
  if (!data?.unsignedTransaction) {
    throw new Error(
      'The server responded without a transaction to sign, so no escrow was created. Try again.'
    );
  }
  return { ...data, unsignedTransaction: data.unsignedTransaction };
}

/** Find the deployed contractId for an engagement after deploy lands. */
export async function lookupEscrow(
  engagementId: string
): Promise<EscrowRecord> {
  const data = await escrowPost<{ record: EscrowRecord }>(
    '/escrow/lookup',
    { engagementId },
    'find the deployed escrow'
  );
  return data.record;
}

/** Read real escrow state back from chain; confirms an action landed. */
export async function syncEscrow(contractId: string): Promise<EscrowRecord> {
  const data = await escrowPost<{ record: EscrowRecord }>(
    '/escrow/sync',
    { contractId },
    'refresh the escrow state'
  );
  return data.record;
}

export function buildEscrowFundTx(contractId: string, amount?: number) {
  return escrowBuildTx(
    '/escrow/multi-release/fund',
    amount === undefined ? { contractId } : { contractId, amount },
    'prepare the funding transaction'
  );
}

export function buildEscrowEvidenceTx(
  contractId: string,
  milestoneIndex: number,
  evidence: string
) {
  return escrowBuildTx(
    '/escrow/multi-release/evidence',
    { contractId, milestoneIndex, evidence },
    'prepare the evidence transaction'
  );
}

export function buildEscrowApproveTx(
  contractId: string,
  milestoneIndex: number
) {
  return escrowBuildTx(
    '/escrow/multi-release/approve',
    { contractId, milestoneIndex },
    'prepare the approval transaction'
  );
}

export function buildEscrowReleaseTx(
  contractId: string,
  milestoneIndex: number
) {
  return escrowBuildTx(
    '/escrow/multi-release/release',
    { contractId, milestoneIndex },
    'prepare the release transaction'
  );
}

export function buildEscrowDisputeTx(
  contractId: string,
  milestoneIndex: number
) {
  return escrowBuildTx(
    '/escrow/multi-release/dispute',
    { contractId, milestoneIndex },
    'prepare the dispute transaction'
  );
}

export function buildEscrowResolveTx(
  contractId: string,
  milestoneIndex: number,
  distributions: { address: string; amount: number }[]
) {
  return escrowBuildTx(
    '/escrow/multi-release/resolve',
    { contractId, milestoneIndex, distributions },
    'prepare the dispute resolution transaction'
  );
}

/** Approver rejects evidence with a reason (no transaction needed). */
export async function rejectEscrowEvidence(
  contractId: string,
  milestoneIndex: number,
  reason: string
): Promise<EscrowRecord> {
  const data = await escrowPost<{ record: EscrowRecord }>(
    '/escrow/multi-release/reject',
    { contractId, milestoneIndex, reason },
    'reject the evidence'
  );
  return data.record;
}

/** Submit a signed escrow XDR via the backend. Throws on failure. */
export async function sendEscrowTransaction(
  signedXdr: string
): Promise<Record<string, unknown>> {
  return escrowPost<Record<string, unknown>>(
    '/escrow/send',
    { signedXdr },
    'submit the signed escrow transaction'
  );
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
 *  Persisted in Postgres when the backend has DATABASE_URL set.
 *  The GitHub username is self-declared, not verified ownership. */
export async function getProfile(address: string): Promise<ContributorProfile | null> {
  try {
    const { data } = await api.get(`/community/profiles/${address}`);
    return data;
  } catch {
    return null;
  }
}

export async function getProfiles(): Promise<ContributorProfile[]> {
  try {
    const { data } = await api.get('/community/profiles');
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function saveProfile(payload: {
  address: string;
  name: string;
  github: string;
  bio: string;
}): Promise<ContributorProfile | null> {
  try { await authed();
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
  try { await authed();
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

// --- Competitor-inspired funding features (persisted to Postgres when the backend has DATABASE_URL; in-memory otherwise) ---
export interface Contribution { id:number; poolId:number; donor:string; amountXlm:number; txHash:string|null; createdAt:string }
export interface Pledge { id:number; poolId:number; supporter:string; amountXlm:number; cadence:string; note:string; createdAt:string }
export interface ImpactUpdate { id:number; appId:number; author:string; title:string; body:string; createdAt:string }
export interface RetroNomination { id:number; nominator:string; title:string; description:string; link:string; beneficiary:string; createdAt:string }
export interface SplitConfig { poolId:number; owner:string; entries:{address:string;label:string;percent:number}[]; updatedAt:string }

export async function buildContribution(poolId:number, donor:string, amountXlm:number): Promise<{xdr:string;recipient:string;note:string}> {
  return postTx(`/funding/pools/${poolId}/contribute`, {donor, amountXlm}, 'prepare the contribution transaction') as Promise<{xdr:string;recipient:string;note:string}>;
}
export async function recordContribution(payload:{poolId:number;donor:string;amountXlm:number;txHash?:string}): Promise<Contribution|null> {
  try { await authed(); const {data}=await api.post('/funding/contributions',payload); return data; } catch { return null; }
}
export async function getContributions(poolId?:number): Promise<Contribution[]> {
  try { const {data}=await api.get('/funding/contributions',{params:poolId?{poolId}:undefined}); return Array.isArray(data)?data:[]; } catch { return []; }
}
export async function getPledges(poolId:number): Promise<Pledge[]> {
  try { const {data}=await api.get('/funding/pledges',{params:{poolId}}); return Array.isArray(data)?data:[]; } catch { return []; }
}
export async function addPledge(payload:{poolId:number;supporter:string;amountXlm:number;cadence:string;note?:string}): Promise<Pledge|null> {
  try { await authed(); const {data}=await api.post('/funding/pledges',payload); return data; } catch { return null; }
}
export async function getImpactUpdates(appId:number): Promise<ImpactUpdate[]> {
  try { const {data}=await api.get(`/funding/impact/${appId}`); return Array.isArray(data)?data:[]; } catch { return []; }
}
export async function postImpactUpdate(appId:number, author:string, title:string, body:string): Promise<ImpactUpdate|null> {
  try { await authed(); const {data}=await api.post(`/funding/impact/${appId}`,{author,title,body}); return data; } catch { return null; }
}
export async function getRetroNominations(): Promise<RetroNomination[]> {
  try { const {data}=await api.get('/funding/retro'); return Array.isArray(data)?data:[]; } catch { return []; }
}
export async function addRetroNomination(payload:{nominator:string;title:string;description:string;link?:string;beneficiary:string}): Promise<RetroNomination|null> {
  try { await authed(); const {data}=await api.post('/funding/retro',payload); return data; } catch { return null; }
}
export async function getSplits(poolId:number): Promise<SplitConfig|null> {
  try { const {data}=await api.get(`/funding/pools/${poolId}/splits`); return data; } catch { return null; }
}
export async function saveSplits(poolId:number, owner:string, entries:{address:string;label:string;percent:number}[]): Promise<SplitConfig|null> {
  try { await authed(); const {data}=await api.post(`/funding/pools/${poolId}/splits`,{owner,entries}); return data; } catch { return null; }
}

// --- In-app notifications, moderation, passkey status ---
export interface InAppNotification { id:number; address:string; type:string; title:string; body:string; link:string|null; read:boolean; createdAt:string }
export async function getInAppNotifications(address:string): Promise<{items:InAppNotification[];unread:number}|null> {
  try { await authed(); const {data}=await api.get(`/notifications/feed/${address}`); return data; } catch { return null; }
}
/** Returns true only when the backend confirmed the read, so the UI
 *  does not clear the unread badge on a failed request. */
export async function markNotificationsRead(address:string): Promise<boolean> {
  try { await authed(); await api.post(`/notifications/feed/${address}/read`); return true; } catch { return false; }
}
export interface ModerationFlag { id:number; kind:'pool'|'application'; targetId:number; reporter:string; reason:string; resolved:boolean; createdAt:string }
export interface ModerationState { hiddenPools:number[]; hiddenApplications:number[]; flags:ModerationFlag[]; adminConfigured:boolean }
export async function getModeration(): Promise<ModerationState|null> {
  try { const {data}=await api.get('/moderation'); return data; } catch { return null; }
}
export async function flagItem(payload:{kind:'pool'|'application';targetId:number;reporter:string;reason:string}): Promise<boolean> {
  try { await authed(); await api.post('/moderation/flag',payload); return true; } catch { return false; }
}
export async function moderationAction(payload:{admin:string;kind:'pool'|'application';targetId:number;action:'hide'|'unhide'|'resolve'}): Promise<ModerationState|null> {
  try { await authed(); const {data}=await api.post('/moderation/action',payload); return data; } catch { return null; }
}
export interface PasskeyStatus { provider:string; active:boolean; relayerConfigured:boolean; wasmConfigured:boolean; blockers:string[] }
export async function getPasskeyStatus(): Promise<PasskeyStatus|null> {
  try { const {data}=await api.get('/passkey/status'); return data; } catch { return null; }
}
