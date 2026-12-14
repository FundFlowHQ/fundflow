import * as StellarSdk from '@stellar/stellar-sdk';

const SOROBAN_RPC_URL = process.env.SOROBAN_RPC_URL || 'https://soroban-testnet.stellar.org';
const HORIZON_URL = process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org';

export function getContractId() {
  return process.env.CONTRACT_ID || '';
}

export const NETWORK_PASSPHRASE = StellarSdk.Networks.TESTNET;

// User-signed transactions must stay valid long enough for a human to
// read and approve the wallet popup. 30s expired while testers were
// still deciding in Freighter; 5 minutes is ample without leaving a
// stale sequence number valid for long.
const SIGNING_TIMEOUT_SECONDS = 300;

// Tokens a pool can be funded with (Stellar testnet).
export const SUPPORTED_TOKENS = ['XLM', 'USDC'] as const;
export type SupportedToken = (typeof SUPPORTED_TOKENS)[number];

// Circle's testnet USDC issuer. A mainnet deployment would use a different issuer.
const USDC_TESTNET_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

export function isSupportedToken(value: unknown): value is SupportedToken {
  return typeof value === 'string' && (SUPPORTED_TOKENS as readonly string[]).includes(value);
}

export function getTokenContractId(token: SupportedToken): string {
  const asset =
    token === 'USDC'
      ? new StellarSdk.Asset('USDC', USDC_TESTNET_ISSUER)
      : StellarSdk.Asset.native();
  return asset.contractId(NETWORK_PASSPHRASE);
}

export const server = new StellarSdk.rpc.Server(SOROBAN_RPC_URL);
export const horizon = new StellarSdk.Horizon.Server(HORIZON_URL);

export async function getPoolCount(): Promise<number> {
  try {
    const contract = new StellarSdk.Contract(getContractId());
    const account = await server.getAccount(process.env.ADMIN_ADDRESS || '');
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call('pool_count'))
      .setTimeout(30)
      .build();

    const result = await server.simulateTransaction(tx);
    if (StellarSdk.rpc.Api.isSimulationSuccess(result)) {
      return StellarSdk.scValToNative((result as any).result.retval) as number;
    }
    return 0;
  } catch (e) {
    console.error('getPoolCount error:', e);
    return 0;
  }
}

export async function getPool(poolId: number) {
  try {
    const contract = new StellarSdk.Contract(getContractId());
    const account = await server.getAccount(process.env.ADMIN_ADDRESS || '');
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        contract.call(
          'get_pool',
          StellarSdk.nativeToScVal(poolId, { type: 'u64' })
        )
      )
      .setTimeout(30)
      .build();

    const result = await server.simulateTransaction(tx);
    return StellarSdk.scValToNative((result as any).result.retval);
    return null;
  } catch (e) {
    console.error('getPool error:', e);
    return null;
  }
}

export async function buildCreatePoolTransaction(params: {
  name: string;
  description: string;
  amount: number;
  deadline: number;
  creator: string;
  token?: SupportedToken;
}) {
  const cid = getContractId();
  const contract = new StellarSdk.Contract(cid);
  const account = await server.getAccount(params.creator);

  const tokenId = getTokenContractId(params.token ?? 'XLM');

  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        'create_pool',
        StellarSdk.nativeToScVal(params.creator, { type: 'address' }),
        StellarSdk.nativeToScVal(params.name, { type: 'string' }),
        StellarSdk.nativeToScVal(params.description, { type: 'string' }),
        StellarSdk.nativeToScVal(tokenId, { type: 'address' }),
        StellarSdk.nativeToScVal(params.amount, { type: 'i128' }),
        StellarSdk.nativeToScVal(params.deadline, { type: 'u64' })
      )
    )
    .setTimeout(SIGNING_TIMEOUT_SECONDS)
    .build();

  const prepared = await server.prepareTransaction(tx);
  return prepared.toXDR();
}

export async function buildWithdrawTransaction(params: {
  poolId: number;
  caller: string;
}) {
  const cid = getContractId();
  const contract = new StellarSdk.Contract(cid);
  const account = await server.getAccount(params.caller);

  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        'withdraw_unclaimed',
        StellarSdk.nativeToScVal(params.caller, { type: 'address' }),
        StellarSdk.nativeToScVal(params.poolId, { type: 'u64' })
      )
    )
    .setTimeout(SIGNING_TIMEOUT_SECONDS)
    .build();

  const prepared = await server.prepareTransaction(tx);
  return prepared.toXDR();
}

export async function getLeaderboard(period: 'all' | 'month' = 'all') {
  try {
    const base = `${HORIZON_URL}/payments?limit=100&order=desc`;
    const url = new URL(base);
    if (period === 'month') {
      const oneMonthAgo = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
      url.searchParams.set('min_time', String(oneMonthAgo));
    }

    const allPayments: any[] = [];
    let cursor: string | undefined = undefined;
    let currentUrl = url.toString();

    while (currentUrl) {
      const res = await fetch(currentUrl);
      const json = (await res.json()) as any;
      allPayments.push(...(json._embedded?.records || []));
      const nextLink = json._embedded?.records && json._links?.next?.href;
      if (!nextLink) break;
      currentUrl = nextLink.startsWith('http') ? nextLink : `${HORIZON_URL}${nextLink}`;
    }

    const contributions = new Map<string, { totalReceived: number; count: number }>();
    for (const payment of allPayments) {
      if (!payment.to || payment.type !== 'payment') continue;
      const recipient = payment.to;
      const amount = parseFloat(payment.amount || '0');
      const existing = contributions.get(recipient) || { totalReceived: 0, count: 0 };
      contributions.set(recipient, {
        totalReceived: existing.totalReceived + amount,
        count: existing.count + 1,
      });
    }

    return Array.from(contributions.entries())
      .map(([address, entry]) => ({
        address,
        totalReceived: entry.totalReceived,
        grantCount: entry.count,
      }))
      .sort((a, b) => b.totalReceived - a.totalReceived || b.grantCount - a.grantCount);
  } catch (error) {
    console.error('getLeaderboard error:', error);
    return [];
  }
}

export async function getPoolApplications(poolId: number) {
  try {
    const contract = new StellarSdk.Contract(getContractId());
    const account = await server.getAccount(process.env.ADMIN_ADDRESS || '');
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        contract.call(
          'get_pool_applications',
          StellarSdk.nativeToScVal(poolId, { type: 'u64' })
        )
      )
      .setTimeout(30)
      .build();

    const result = await server.simulateTransaction(tx);
    if (StellarSdk.rpc.Api.isSimulationSuccess(result) && (result as any).result) {
      const appIds: bigint[] = StellarSdk.scValToNative((result as any).result.retval);
      const applications = [];
      for (const id of appIds) {
        const app = await getApplication(Number(id));
        if (app) applications.push(app);
      }
      return applications;
    }
    return [];
  } catch (e) {
    console.error('getPoolApplications error:', e);
    return [];
  }
}

export async function getApplication(appId: number) {
  try {
    const contract = new StellarSdk.Contract(getContractId());
    const account = await server.getAccount(process.env.ADMIN_ADDRESS || '');
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        contract.call(
          'get_application',
          StellarSdk.nativeToScVal(appId, { type: 'u64' })
        )
      )
      .setTimeout(30)
      .build();

    const result = await server.simulateTransaction(tx);
    if (StellarSdk.rpc.Api.isSimulationSuccess(result) && (result as any).result) {
      return StellarSdk.scValToNative((result as any).result.retval);
    }
    return null;
  } catch (e) {
    console.error('getApplication error:', e);
    return null;
  }
}

/**
 * True only when an error is the contract's duplicate-vote rejection
 * ("Already voted" on the deployed contract, "Already voted in this
 * pool" in current source). Simulation/prepare errors carry the panic
 * message, so match on it rather than guessing from a generic failure.
 */
export function isAlreadyVotedError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e ?? '');
  return message.includes('Already voted');
}

/**
 * Find the application in `poolId` this wallet has already voted for,
 * or null if it has not voted in the pool.
 *
 * The deployed contract keys its vote record by (application, voter)
 * and exposes no has_voted read, so the only on-chain evidence is
 * simulation: simulating vote(voter, appId) for an application the
 * wallet already voted on fails with the contract's "Already voted"
 * rejection, while a fresh vote simulates cleanly. The simulation is
 * read-only — nothing is submitted. A simulation that fails for any
 * other reason proves nothing about voting, so it is ignored here
 * rather than reported as a duplicate vote.
 */
export async function findVotedApplicationInPool(
  poolId: number,
  voter: string
): Promise<number | null> {
  const applications = await getPoolApplications(poolId);
  if (applications.length === 0) return null;

  const contract = new StellarSdk.Contract(getContractId());
  const account = await server.getAccount(process.env.ADMIN_ADDRESS || '');

  for (const app of applications) {
    const appId = Number((app as any).id);
    if (!Number.isSafeInteger(appId) || appId <= 0) continue;
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(
        contract.call(
          'vote',
          StellarSdk.nativeToScVal(voter, { type: 'address' }),
          StellarSdk.nativeToScVal(appId, { type: 'u64' })
        )
      )
      .setTimeout(30)
      .build();

    const result = await server.simulateTransaction(tx);
    if (
      StellarSdk.rpc.Api.isSimulationError(result) &&
      isAlreadyVotedError((result as any).error)
    ) {
      return appId;
    }
  }
  return null;
}

async function buildContractTransaction(params: {
  caller: string;
  method: string;
  args: StellarSdk.xdr.ScVal[];
}) {
  const contract = new StellarSdk.Contract(getContractId());
  const account = await server.getAccount(params.caller);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(params.method, ...params.args))
    .setTimeout(SIGNING_TIMEOUT_SECONDS)
    .build();
  const prepared = await server.prepareTransaction(tx);
  return prepared.toXDR();
}

/** Unsigned XDR for contract apply(pool_id, applicant, proposal, amount_requested). */
export async function buildApplyTransaction(params: {
  poolId: number; applicant: string; proposal: string; amountRequested: number;
}) {
  return buildContractTransaction({
    caller: params.applicant,
    method: 'apply',
    args: [
      StellarSdk.nativeToScVal(params.poolId, { type: 'u64' }),
      StellarSdk.nativeToScVal(params.applicant, { type: 'address' }),
      StellarSdk.nativeToScVal(params.proposal, { type: 'string' }),
      StellarSdk.nativeToScVal(params.amountRequested, { type: 'i128' }),
    ],
  });
}

/** Unsigned XDR for contract vote(voter, app_id). */
export async function buildVoteTransaction(params: { appId: number; voter: string }) {
  return buildContractTransaction({
    caller: params.voter,
    method: 'vote',
    args: [
      StellarSdk.nativeToScVal(params.voter, { type: 'address' }),
      StellarSdk.nativeToScVal(params.appId, { type: 'u64' }),
    ],
  });
}

/** Unsigned XDR for contract distribute(caller, app_id). Caller must be the pool creator. */
export async function buildDistributeTransaction(params: { appId: number; caller: string }) {
  return buildContractTransaction({
    caller: params.caller,
    method: 'distribute',
    args: [
      StellarSdk.nativeToScVal(params.caller, { type: 'address' }),
      StellarSdk.nativeToScVal(params.appId, { type: 'u64' }),
    ],
  });
}

/**
 * Unsigned XDR for a direct XLM contribution payment to a recipient
 * (the pool creator). The Soroban contract has no contribute/top-up
 * entrypoint yet, so this is a classic Stellar payment, clearly
 * labelled in the UI; it does not increase the contract pool balance.
 */
export async function buildContributeTransaction(params: {
  donor: string; recipient: string; amountXlm: number; poolId: number;
}) {
  const account = await server.getAccount(params.donor);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: params.recipient,
      asset: StellarSdk.Asset.native(),
      amount: params.amountXlm.toFixed(7),
    }))
    .addMemo(StellarSdk.Memo.text(`FundFlow pool #${params.poolId}`.slice(0, 28)))
    .setTimeout(SIGNING_TIMEOUT_SECONDS)
    .build();
  return tx.toXDR();
}
