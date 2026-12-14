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

/**
 * A transaction-build failure whose cause was actually verified
 * (unfunded wallet, closed pool, contract rejection, ...). Routes
 * return its message + code as-is instead of a generic guess, so the
 * UI never blames the pool for an empty wallet or vice versa.
 */
export class TxBuildError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'TxBuildError';
    this.code = code;
    this.status = status;
  }
}

function rawErrorDetail(e: unknown): string {
  const err = e as { message?: unknown } | null;
  const message =
    typeof err?.message === 'string' && err.message
      ? err.message
      : String(e ?? '');
  return message.replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Map a route catch block to an honest response: verified cause if we
 *  have one, otherwise the fallback plus the underlying detail. */
export function txBuildErrorResponse(
  e: unknown,
  fallback: string
): { status: number; body: { error: string; code?: string } } {
  if (e instanceof TxBuildError) {
    return { status: e.status, body: { error: e.message, code: e.code } };
  }
  const detail = rawErrorDetail(e);
  return {
    status: 500,
    body: { error: detail ? `${fallback}: ${detail}` : fallback },
  };
}

const UNFUNDED_WALLET_MESSAGE =
  'Your wallet has no testnet XLM yet, so it cannot pay the transaction fee. Fund it for free at friendbot.stellar.org (paste your wallet address), wait a few seconds, then try again.';

// Panic strings from contract/fundflow-contract/src/lib.rs. A simulation
// error containing one of these is the contract itself stating the cause.
const CONTRACT_ERROR_MESSAGES: Array<[string, string]> = [
  ['Pool not found', 'That pool does not exist on-chain. Open a pool from the pools page and use its Apply button.'],
  ['Pool is not active', 'This pool is closed and is no longer accepting applications.'],
  ['Deadline passed', 'This pool\'s deadline has passed, so it is no longer accepting applications.'],
  ['Amount exceeds pool balance', 'The amount requested is more than this pool has left. Lower the amount and try again.'],
  ['Already voted', 'You have already voted on this application.'],
  ['Already applied to this pool', "You've already applied to this pool. One application per wallet per pool — you can still apply to other pools."],
  ['Application not found', 'That application does not exist on-chain. Refresh the page and try again.'],
  ['Only pool creator can distribute', 'Only the pool creator can distribute funds from this pool.'],
  ['Already distributed', 'Funds for this application have already been distributed.'],
  ['Insufficient funds', 'This pool no longer has enough balance left for that amount.'],
  ['Only pool creator can withdraw', 'Only the pool creator can withdraw the remaining funds.'],
  ['Deadline not reached yet', 'The pool deadline has not passed yet, so unclaimed funds cannot be withdrawn yet.'],
  ['Pool already closed', 'This pool is already closed.'],
  ['Nothing left to withdraw', 'There is nothing left in this pool to withdraw.'],
];

/** Turn a prepare/simulation failure into a verified, readable cause. */
function diagnoseSimulationError(e: unknown): TxBuildError {
  const detail = rawErrorDetail(e);
  if (/account not found/i.test(detail)) {
    return new TxBuildError('UNFUNDED_WALLET', UNFUNDED_WALLET_MESSAGE);
  }
  for (const [needle, message] of CONTRACT_ERROR_MESSAGES) {
    if (detail.includes(needle)) {
      return new TxBuildError('CONTRACT_REJECTED', message);
    }
  }
  if (/insufficient balance|balance is not sufficient/i.test(detail)) {
    return new TxBuildError(
      'INSUFFICIENT_BALANCE',
      'The Stellar network rejected this because a balance involved is too low for the amount. Check your wallet balance (fund it free at friendbot.stellar.org on testnet) and try again.'
    );
  }
  return new TxBuildError(
    'SIMULATION_FAILED',
    `The Stellar network could not prepare this transaction, and the cause could not be pinned down. Nothing was sent. Network detail: ${detail || 'none provided'}`,
    502
  );
}

const STROOPS_PER_XLM = 10_000_000;
// Every Stellar account must keep a 1 XLM minimum reserve; only the
// balance above it can pay fees or fund a pool.
const MIN_RESERVE_STROOPS = 10_000_000;
// Headroom for the Soroban resource + inclusion fee.
const FEE_BUFFER_STROOPS = 100_000;

function formatStroops(stroops: number | bigint): string {
  return (Number(stroops) / STROOPS_PER_XLM).toLocaleString('en-US', {
    maximumFractionDigits: 7,
  });
}

/**
 * Load the caller's account, diagnosing the two wallet states that used
 * to surface as a guessed pool error: account never funded on testnet,
 * and balance too low to pay the fee (plus `requiredNativeStroops` when
 * the transaction itself moves XLM, e.g. creating a pool).
 */
async function loadCallerAccount(
  caller: string,
  requiredNativeStroops = 0
) {
  if (!StellarSdk.StrKey.isValidEd25519PublicKey(caller)) {
    throw new TxBuildError(
      'INVALID_ADDRESS',
      'The connected wallet address is not a valid Stellar public key. Reconnect your wallet and try again.'
    );
  }
  let account;
  try {
    account = await server.getAccount(caller);
  } catch (e) {
    if (/not found/i.test(rawErrorDetail(e))) {
      throw new TxBuildError('UNFUNDED_WALLET', UNFUNDED_WALLET_MESSAGE);
    }
    throw new TxBuildError(
      'RPC_UNREACHABLE',
      `Could not reach the Stellar testnet to check your wallet, so nothing was sent. Try again in a moment. Detail: ${rawErrorDetail(e)}`,
      502
    );
  }
  // Balance check via Horizon. If Horizon cannot be read, that is not
  // proof of a low balance, so proceed and let simulation decide.
  try {
    const horizonAccount = await horizon.loadAccount(caller);
    const native = horizonAccount.balances.find(
      (b) => b.asset_type === 'native'
    ) as { balance: string } | undefined;
    if (native) {
      const balanceStroops = Math.round(
        parseFloat(native.balance) * STROOPS_PER_XLM
      );
      const needed =
        MIN_RESERVE_STROOPS + FEE_BUFFER_STROOPS + requiredNativeStroops;
      if (balanceStroops < needed) {
        throw new TxBuildError(
          'INSUFFICIENT_BALANCE',
          requiredNativeStroops > 0
            ? `Your wallet has ${formatStroops(balanceStroops)} XLM, but this needs ${formatStroops(requiredNativeStroops)} XLM plus the 1 XLM account reserve and network fee. Fund your wallet (free on testnet at friendbot.stellar.org) or lower the amount, then try again.`
            : `Your wallet balance is ${formatStroops(balanceStroops)} XLM, which leaves nothing above the 1 XLM account reserve to pay the network fee. Fund your wallet for free at friendbot.stellar.org, then try again.`
        );
      }
    }
  } catch (e) {
    if (e instanceof TxBuildError) throw e;
  }
  return account;
}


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
  const token = params.token ?? 'XLM';
  const tokenId = getTokenContractId(token);
  return buildContractTransaction({
    caller: params.creator,
    method: 'create_pool',
    // An XLM pool is funded from the creator's own balance; a USDC pool
    // only needs fee headroom here (the token transfer is simulated).
    requiredNativeStroops: token === 'XLM' ? params.amount : 0,
    args: [
      StellarSdk.nativeToScVal(params.creator, { type: 'address' }),
      StellarSdk.nativeToScVal(params.name, { type: 'string' }),
      StellarSdk.nativeToScVal(params.description, { type: 'string' }),
      StellarSdk.nativeToScVal(tokenId, { type: 'address' }),
      StellarSdk.nativeToScVal(params.amount, { type: 'i128' }),
      StellarSdk.nativeToScVal(params.deadline, { type: 'u64' }),
    ],
  });
}

export async function buildWithdrawTransaction(params: {
  poolId: number;
  caller: string;
}) {
  return buildContractTransaction({
    caller: params.caller,
    method: 'withdraw_unclaimed',
    args: [
      StellarSdk.nativeToScVal(params.caller, { type: 'address' }),
      StellarSdk.nativeToScVal(params.poolId, { type: 'u64' }),
    ],
  });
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

/** True only when an error is the contract's duplicate-application
 *  rejection ("Already applied to this pool" in current source; the
 *  deployed contract does not have this check yet). */
export function isAlreadyAppliedError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e ?? '');
  return message.includes('Already applied to this pool');
}

/**
 * Find this wallet's existing application in `poolId`, or null if it
 * has not applied to the pool. Applications live on-chain and each
 * records its applicant, so this reads the pool's applications and
 * matches the wallet — reliable across browsers/devices, unlike a
 * localStorage record. Limit: getPoolApplications returns [] when the
 * on-chain read itself fails, so null then means "none found in the
 * state we could read", not proof none exists; callers must not claim
 * a duplicate from a failed read, and the contract check (once
 * redeployed) remains the final guard.
 */
export async function findOwnApplicationInPool(
  poolId: number,
  applicant: string
): Promise<number | null> {
  const applications = await getPoolApplications(poolId);
  for (const app of applications) {
    if ((app as any).applicant === applicant) {
      const appId = Number((app as any).id);
      return Number.isSafeInteger(appId) && appId > 0 ? appId : null;
    }
  }
  return null;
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
  requiredNativeStroops?: number;
}) {
  const contract = new StellarSdk.Contract(getContractId());
  const account = await loadCallerAccount(
    params.caller,
    params.requiredNativeStroops ?? 0
  );
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(contract.call(params.method, ...params.args))
    .setTimeout(SIGNING_TIMEOUT_SECONDS)
    .build();
  try {
    const prepared = await server.prepareTransaction(tx);
    return prepared.toXDR();
  } catch (e) {
    throw diagnoseSimulationError(e);
  }
}

/** Unsigned XDR for contract apply(pool_id, applicant, proposal, amount_requested). */
export async function buildApplyTransaction(params: {
  poolId: number; applicant: string; proposal: string; amountRequested: number;
}) {
  // Verify the pool-side causes up front so the message can name the
  // actual one (with numbers) instead of listing guesses. If the pool
  // read itself fails, do not claim a cause: fall through and let the
  // simulation result speak.
  const pool = await getPool(params.poolId);
  if (pool) {
    if (pool.is_active === false) {
      throw new TxBuildError(
        'POOL_CLOSED',
        'This pool is closed and is no longer accepting applications.'
      );
    }
    const deadline = Number(pool.deadline);
    if (Number.isFinite(deadline) && deadline > 0 && deadline <= Math.floor(Date.now() / 1000)) {
      throw new TxBuildError(
        'POOL_DEADLINE_PASSED',
        `This pool's deadline passed on ${new Date(deadline * 1000).toISOString().slice(0, 10)}, so it is no longer accepting applications.`
      );
    }
    const remaining = pool.remaining_amount;
    if (
      (typeof remaining === 'bigint' || typeof remaining === 'number') &&
      BigInt(params.amountRequested) > BigInt(remaining)
    ) {
      const unit =
        pool.token === getTokenContractId('XLM') ? 'XLM' : 'tokens';
      throw new TxBuildError(
        'AMOUNT_EXCEEDS_POOL',
        `You requested ${formatStroops(params.amountRequested)} ${unit}, but this pool only has ${formatStroops(remaining)} ${unit} left. Lower the amount and try again.`
      );
    }
  }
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
  const account = await loadCallerAccount(
    params.donor,
    Math.round(params.amountXlm * STROOPS_PER_XLM)
  );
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
