import * as StellarSdk from '@stellar/stellar-sdk';
import { server, NETWORK_PASSPHRASE } from './stellar';

// Reflector is a SEP-40 price oracle on Stellar.
// Default: Reflector external CEX/DEX feed on testnet (XLM/USD, 14 decimals).
// Override with REFLECTOR_ORACLE_ID for another network/feed.
const DEFAULT_TESTNET_ORACLE =
  'CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63';

export interface XlmPrice {
  asset: 'XLM';
  /** USD price of 1 XLM, e.g. 0.1234 */
  priceUsd: number;
  /** Oracle timestamp (unix seconds) the price was recorded at. */
  timestamp: number;
  decimals: number;
  source: 'Reflector';
  oracle: string;
}

let cache: { value: XlmPrice; fetchedAt: number } | null = null;
const CACHE_MS = 60_000;

/**
 * Read the latest XLM/USD price from the Reflector SEP-40 oracle via a
 * read-only Soroban simulation (`lastprice(Asset::Other("XLM"))`).
 * Returns null if the oracle is unavailable so callers can degrade
 * gracefully instead of failing the request.
 */
export async function getXlmPriceUsd(): Promise<XlmPrice | null> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache.value;

  const oracle = process.env.REFLECTOR_ORACLE_ID || DEFAULT_TESTNET_ORACLE;
  const admin = process.env.ADMIN_ADDRESS;
  if (!admin) return null;

  try {
    const account = await server.getAccount(admin);
    const contract = new StellarSdk.Contract(oracle);
    // SEP-40 Asset enum: Other(Symbol) encodes as vec[symbol, symbol].
    const asset = StellarSdk.xdr.ScVal.scvVec([
      StellarSdk.xdr.ScVal.scvSymbol('Other'),
      StellarSdk.xdr.ScVal.scvSymbol('XLM'),
    ]);
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: NETWORK_PASSPHRASE,
    })
      .addOperation(contract.call('lastprice', asset))
      .setTimeout(30)
      .build();

    const result = await server.simulateTransaction(tx);
    if (!StellarSdk.rpc.Api.isSimulationSuccess(result) || !result.result) {
      return null;
    }
    const native = StellarSdk.scValToNative(result.result.retval) as
      | { price: bigint; timestamp: bigint }
      | null;
    if (!native) return null;

    const decimals = 14; // Reflector feeds report 14 decimals.
    const value: XlmPrice = {
      asset: 'XLM',
      priceUsd: Number(native.price) / 10 ** decimals,
      timestamp: Number(native.timestamp),
      decimals,
      source: 'Reflector',
      oracle,
    };
    cache = { value, fetchedAt: Date.now() };
    return value;
  } catch (e) {
    console.error('getXlmPriceUsd (Reflector) error:', e);
    return null;
  }
}
