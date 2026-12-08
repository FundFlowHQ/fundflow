// Trustless Work (escrow-as-a-service on Stellar/Soroban) integration.
//
// FundFlow grant pools release funds in one distribution. For grants that
// should only pay out when work is delivered, a pool creator can instead
// open a Trustless Work single-release milestone escrow for an approved
// applicant: funds are held by the escrow contract, the applicant marks
// the milestone complete, the creator approves it, and only then can the
// release signer release payment.
//
// The Trustless Work API key is a server secret: it is read from the
// backend environment and never sent to the browser. Every write endpoint
// returns an unsigned XDR that the correct role wallet signs in Freighter;
// this service only proxies the request. When the key is not configured
// the feature reports itself as disabled and the rest of FundFlow (pools,
// voting, Reflector pricing) keeps working unchanged.
//
// Docs: https://docs.trustlesswork.com (testnet base URL below;
// mainnet is https://api.trustlesswork.com).

const DEFAULT_API_URL = 'https://dev.api.trustlesswork.com'; // testnet

export interface TrustlessWorkStatus {
  provider: 'Trustless Work';
  configured: boolean;
  apiUrl: string;
  network: 'testnet' | 'mainnet';
}

export function trustlessWorkStatus(): TrustlessWorkStatus {
  const apiUrl = (process.env.TRUSTLESS_WORK_API_URL || DEFAULT_API_URL).replace(/\/$/, '');
  return {
    provider: 'Trustless Work',
    configured: Boolean(
      process.env.TRUSTLESS_WORK_API_KEY &&
        process.env.TRUSTLESS_WORK_USDC_ISSUER
    ),
    apiUrl,
    network: apiUrl.includes('dev.api.') ? 'testnet' : 'mainnet',
  };
}

export class TrustlessWorkNotConfigured extends Error {
  constructor() {
    super(
      'Trustless Work escrow is not configured on this deployment. ' +
        'Set TRUSTLESS_WORK_API_KEY and TRUSTLESS_WORK_USDC_ISSUER on the backend.'
    );
    this.name = 'TrustlessWorkNotConfigured';
  }
}

export class TrustlessWorkUpstreamError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'TrustlessWorkUpstreamError';
    this.status = status;
  }
}

/**
 * POST to the Trustless Work API with the server-side API key.
 * Returns the parsed JSON body (typically `{ unsignedTransaction, ... }`).
 * Throws TrustlessWorkNotConfigured when env vars are missing, and
 * TrustlessWorkUpstreamError with the upstream status/message otherwise.
 */
export async function trustlessWorkPost(
  path: string,
  payload: Record<string, unknown>
): Promise<unknown> {
  const apiKey = process.env.TRUSTLESS_WORK_API_KEY;
  if (!apiKey || !process.env.TRUSTLESS_WORK_USDC_ISSUER) {
    throw new TrustlessWorkNotConfigured();
  }
  const { apiUrl } = trustlessWorkStatus();

  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new TrustlessWorkUpstreamError(502, 'Trustless Work API unreachable');
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'message' in body
        ? String((body as { message: unknown }).message)
        : `Trustless Work API returned ${response.status}`;
    throw new TrustlessWorkUpstreamError(response.status, message);
  }
  return body;
}

export interface MilestoneEscrowInput {
  /** Wallet that signs the deploy transaction (pool creator). */
  signer: string;
  /** Applicant who delivers the work and receives payment. */
  receiver: string;
  /** Optional distinct dispute resolver; defaults to the signer. */
  disputeResolver?: string;
  title: string;
  description: string;
  /** Amount in USDC (whole units, e.g. 25 = 25 USDC). */
  amount: number;
  /** Milestone descriptions the applicant must complete. */
  milestones: string[];
  /** Unique reference tying the escrow back to a FundFlow pool/application. */
  engagementId: string;
}

/**
 * Build the Trustless Work single-release deploy payload for a grant
 * milestone escrow. Roles: the pool creator approves and releases, the
 * applicant is service provider + receiver, and the platform address
 * (env, defaulting to the creator) receives the platform fee.
 */
export function buildMilestoneEscrowPayload(
  input: MilestoneEscrowInput
): Record<string, unknown> {
  const platformAddress =
    process.env.TRUSTLESS_WORK_PLATFORM_ADDRESS || input.signer;
  const platformFee = Number(process.env.TRUSTLESS_WORK_PLATFORM_FEE || '1');

  return {
    signer: input.signer,
    engagementId: input.engagementId,
    title: input.title,
    description: input.description,
    roles: {
      approver: input.signer,
      serviceProvider: input.receiver,
      platformAddress,
      releaseSigner: input.signer,
      disputeResolver: input.disputeResolver || input.signer,
      receiver: input.receiver,
    },
    amount: input.amount,
    platformFee,
    milestones: input.milestones.map((description) => ({ description })),
    trustline: {
      symbol: 'USDC',
      address: process.env.TRUSTLESS_WORK_USDC_ISSUER,
    },
  };
}
