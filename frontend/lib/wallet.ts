import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  getAddress,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction as freighterSignTransaction,
  signMessage as freighterSignMessage,
} from '@stellar/freighter-api';

/**
 * Wallet support: Freighter (default) and xBull.
 *
 * - Freighter uses @stellar/freighter-api, as before.
 * - xBull uses the SDK the xBull extension injects as
 *   `window.xBullSDK` (connect / getPublicKey / signXDR), so no extra
 *   dependency is needed. If the extension is not installed, connecting
 *   with xBull reports that honestly instead of faking a session.
 * - Albedo is not wired up yet: its official integration is the
 *   `@albedo-link/intent` package, which would need a dependency +
 *   lockfile update. Adding it later only means a third adapter here.
 *
 * Every signing path in the app calls the exported `signTransaction`,
 * which routes to the wallet the user connected with.
 */

export type WalletType = 'freighter' | 'xbull';

export const WALLET_LABELS: Record<WalletType, string> = {
  freighter: 'Freighter',
  xbull: 'xBull',
};

interface XBullSdk {
  connect: (opts: {
    canRequestPublicKey: boolean;
    canRequestSign: boolean;
  }) => Promise<unknown>;
  getPublicKey: () => Promise<string>;
  signXDR: (
    xdr: string,
    opts: { network: string; publicKey: string }
  ) => Promise<string>;
  // Not in xBull's documented injected SDK; feature-detected at runtime.
  signMessage?: (message: string, opts?: { publicKey?: string }) => Promise<unknown>;
}

function getXBullSdk(): XBullSdk | null {
  if (typeof window === 'undefined') return null;
  const sdk = (window as unknown as { xBullSDK?: Partial<XBullSdk> }).xBullSDK;
  // Validate the whole surface we call, not just getPublicKey, so a
  // partial/foreign object fails with the honest "not found" message
  // instead of a TypeError mid-connect/sign.
  return sdk &&
    typeof sdk.connect === 'function' &&
    typeof sdk.getPublicKey === 'function' &&
    typeof sdk.signXDR === 'function'
    ? (sdk as XBullSdk)
    : null;
}

/**
 * Monotonic generation for connect/restore attempts. Disconnect (or a
 * newer connect) bumps it, so a slow earlier attempt that resolves
 * afterwards cannot resurrect a session the user already cancelled.
 */
let walletGeneration = 0;

interface WalletStore {
  address: string | null;
  walletType: WalletType;
  isConnected: boolean;
  isConnecting: boolean;
  /** Which wallet is currently connecting (null when idle), so only
   *  the clicked wallet's button shows a loading state. */
  connectingWallet: WalletType | null;
  error: string | null;
  /**
   * Address + wallet from the last explicit connect, persisted to
   * localStorage. Kept separate from `address` so the UI starts
   * disconnected on every load (no hydration mismatch, no unverified
   * session) and only shows connected after the wallet confirms.
   */
  persistedAddress: string | null;
  persistedWalletType: WalletType | null;
  /** True once silent session restore has settled (gate-flash guard). */
  restoreChecked: boolean;
  // Accepts a wallet name, or a click event from onClick={connect}
  // (treated as the default wallet, Freighter).
  connect: (walletType?: WalletType | object) => Promise<void>;
  // (generation/in-flight guards live in the implementation)
  disconnect: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  if (typeof error === 'string' && error) return error;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message) return message;
  }
  return fallback;
}

/**
 * Turn a wallet signing error into a message a user can act on.
 * Wallets return { error } for everything from the user closing the
 * approval popup to a network/account mismatch; collapsing all of
 * those into "cancelled or failed" makes real failures undebuggable
 * (a tester hit exactly that on create-pool). Classify the common
 * cases and otherwise surface the wallet's own message verbatim.
 */
export function describeSignError(error: unknown): string {
  const raw = errorMessage(error, '');
  const lower = raw.toLowerCase();
  if (
    lower.includes('declin') ||
    lower.includes('reject') ||
    lower.includes('cancel') ||
    lower.includes('denied') ||
    lower.includes('user closed')
  ) {
    return 'Signing was declined in your wallet — no transaction was sent. Click Create pool again and approve the request in Freighter to continue.';
  }
  if (lower.includes('network') || lower.includes('passphrase')) {
    return `Your wallet is on a different network than this app. Switch Freighter to Testnet, then try again.${raw ? ` (Wallet said: ${raw})` : ''}`;
  }
  if (
    lower.includes('account') ||
    lower.includes('address') ||
    lower.includes('signer') ||
    lower.includes('public key')
  ) {
    return `The account selected in your wallet does not match the connected address. Select the connected account in Freighter (or disconnect and reconnect), then try again.${raw ? ` (Wallet said: ${raw})` : ''}`;
  }
  if (raw) {
    return `Transaction signing failed: ${raw}. Check Freighter is unlocked, on Testnet, and showing the connected account, then try again.`;
  }
  return 'Transaction signing failed for an unknown reason. Check Freighter is unlocked, on Testnet, and showing the connected account, then try again.';
}

async function connectFreighter(): Promise<string> {
  const connected = await isConnected();
  if (connected.error || !connected.isConnected) {
    throw new Error('Freighter wallet not found. Please install it.');
  }
  const result = await requestAccess();
  if (result.error || !result.address) {
    throw new Error(errorMessage(result.error, 'Connection failed'));
  }
  return result.address;
}

async function connectXBull(): Promise<string> {
  const sdk = getXBullSdk();
  if (!sdk) {
    throw new Error(
      'xBull wallet not found. Install the xBull extension, then try again.'
    );
  }
  await sdk.connect({ canRequestPublicKey: true, canRequestSign: true });
  const publicKey = await sdk.getPublicKey();
  if (!publicKey) throw new Error('xBull did not return a public key.');
  return publicKey;
}

export const useWallet = create<WalletStore>()(
  persist(
    (set, get) => ({
      address: null,
      walletType: 'freighter',
      isConnected: false,
      isConnecting: false,
      connectingWallet: null,
      error: null,
      persistedAddress: null,
      persistedWalletType: null,
      restoreChecked: false,

      connect: async (requested?: WalletType | object) => {
        if (get().isConnecting) return; // in-flight guard
        // Some callers pass the click event (onClick={connect}); only a
        // known wallet name counts. A generic connect defaults to the
        // last-used wallet (so xBull users are not silently switched
        // to Freighter), falling back to Freighter.
        const walletType: WalletType =
          requested === 'xbull' || requested === 'freighter'
            ? requested
            : get().persistedWalletType ?? 'freighter';
        const generation = ++walletGeneration;
        set({ isConnecting: true, connectingWallet: walletType, error: null });
        try {
          const address =
            walletType === 'xbull'
              ? await connectXBull()
              : await connectFreighter();
          if (generation !== walletGeneration) return; // superseded
          set({
            address,
            walletType,
            persistedAddress: address,
            persistedWalletType: walletType,
            isConnected: true,
            isConnecting: false,
            connectingWallet: null,
            restoreChecked: true,
          });
        } catch (e: unknown) {
          if (generation !== walletGeneration) return;
          set({
            error: e instanceof Error ? e.message : 'Connection failed',
            isConnecting: false,
            connectingWallet: null,
          });
        }
      },

      disconnect: () => {
        if (typeof window !== 'undefined') window.localStorage.removeItem('fundflow-auth');
        // Cancel any pending connect/restore, and clear persisted
        // state so auto-reconnect does not run next load.
        walletGeneration++;
        set({
          address: null,
          walletType: 'freighter',
          persistedAddress: null,
          persistedWalletType: null,
          isConnected: false,
          isConnecting: false,
          connectingWallet: null,
          error: null,
        });
      },
    }),
    {
      name: 'fundflow-wallet',
      version: 2,
      // v1 stored only persistedAddress (always Freighter).
      migrate: (persisted: unknown) => {
        const state = (persisted ?? {}) as Partial<WalletStore>;
        return {
          persistedAddress: state.persistedAddress ?? null,
          persistedWalletType:
            state.persistedWalletType ??
            (state.persistedAddress ? 'freighter' : null),
        } as WalletStore;
      },
      // SSR-safe: no localStorage on the server.
      storage: createJSONStorage(() =>
        typeof window !== 'undefined'
          ? window.localStorage
          : {
              getItem: () => null,
              setItem: () => undefined,
              removeItem: () => undefined,
            }
      ),
      partialize: (state) => ({
        persistedAddress: state.persistedAddress,
        persistedWalletType: state.persistedWalletType,
      }),
      onRehydrateStorage: () => () => {
        // Defer until the store is fully created.
        queueMicrotask(() => {
          void restorePersistedWallet();
        });
      },
    }
  )
);

let restoreAttempted = false;

/**
 * Silently restore a previous connection after a refresh/reopen.
 * Only runs when an address was persisted by an explicit connect, and
 * only restores it if that wallet still reports the same address.
 * Otherwise the persisted state is cleared. Freighter checks never
 * prompt; xBull's getPublicKey only succeeds for already-permitted
 * sites and otherwise rejects, which clears the saved session.
 */
async function restorePersistedWallet(): Promise<void> {
  if (restoreAttempted || typeof window === 'undefined') return;
  restoreAttempted = true;

  const { persistedAddress: savedAddress, persistedWalletType } =
    useWallet.getState();
  if (!savedAddress) { useWallet.setState({ restoreChecked: true }); return; }
  const walletType: WalletType = persistedWalletType ?? 'freighter';
  const generation = walletGeneration;

  const clearIfUnchanged = () => {
    // Bail out if the user connected/disconnected while we were checking.
    if (generation !== walletGeneration) return;
    if (useWallet.getState().persistedAddress !== savedAddress) return;
    useWallet.setState({
      address: null,
      walletType: 'freighter',
      persistedAddress: null,
      persistedWalletType: null,
      isConnected: false,
      error: null,
    });
  };

  // Extensions often inject late: retry briefly before deciding the
  // saved session is dead. Only a definitive answer after retries
  // (different address / not allowed) clears the persisted session;
  // a transient not-ready keeps it for the next load.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 750));
      if (generation !== walletGeneration) return;
      if (useWallet.getState().isConnected) return;
    }
    const lastAttempt = attempt === 3;
    const fail = () => {
      if (lastAttempt) clearIfUnchanged();
    };
    try {
    let address: string | null = null;
    if (walletType === 'xbull') {
      const sdk = getXBullSdk();
      if (!sdk) {
        fail();
        continue;
      }
      address = await sdk.getPublicKey();
    } else {
      const connected = await isConnected();
      if (connected.error || !connected.isConnected) {
        fail();
        continue;
      }
      const allowed = await isAllowed();
      if (allowed.error || !allowed.isAllowed) {
        fail();
        continue;
      }
      const result = await getAddress();
      if (result.error || !result.address) {
        fail();
        continue;
      }
      address = result.address;
    }

    if (!address || address !== savedAddress) {
      fail();
      continue;
    }
    if (generation !== walletGeneration) return;
    if (useWallet.getState().persistedAddress !== savedAddress) return;
    // Do not overwrite a wallet the user connected manually meanwhile.
    if (useWallet.getState().isConnected) return;
    useWallet.setState({
      address,
      walletType,
      isConnected: true,
      error: null,
      restoreChecked: true,
    });
    return;
    } catch {
      fail();
    }
  }
  useWallet.setState({ restoreChecked: true });
}

/**
 * Sign an unsigned transaction XDR with the connected wallet.
 * Returns the same shape callers already expect from Freighter:
 * `{ signedTxXdr }` on success, `{ error }` on failure/cancel.
 */
export async function signTransaction(
  xdr: string,
  opts: { networkPassphrase: string; address: string }
): Promise<{ signedTxXdr?: string; signerAddress?: string; error?: unknown }> {
  const { walletType } = useWallet.getState();
  if (walletType === 'xbull') {
    const sdk = getXBullSdk();
    if (!sdk) {
      return { error: 'xBull wallet not found. Reconnect your wallet.' };
    }
    try {
      const signed = await sdk.signXDR(xdr, {
        network: opts.networkPassphrase,
        publicKey: opts.address,
      });
      const signedTxXdr =
        typeof signed === 'string'
          ? signed
          : (signed as { signedXDR?: string })?.signedXDR;
      if (!signedTxXdr) return { error: 'xBull did not return a signed transaction.' };
      return { signedTxXdr, signerAddress: opts.address };
    } catch (e: unknown) {
      return { error: errorMessage(e, 'xBull signing was cancelled or failed.') };
    }
  }
  return freighterSignTransaction(xdr, opts);
}

/**
 * Sign an auth challenge message. Freighter: SEP-53 via
 * @stellar/freighter-api signMessage (returns base64 string or
 * Buffer depending on version — normalized here).
 * xBull: message signing is not in its documented injected SDK, so
 * this feature-detects signMessage and fails honestly if absent;
 * the backend only accepts SEP-53-verifiable signatures.
 */
export async function signMessage(message: string, address: string): Promise<string> {
  const { walletType } = useWallet.getState();
  if (walletType === 'xbull') {
    const sdk = getXBullSdk();
    if (!sdk || typeof sdk.signMessage !== 'function') {
      throw new Error('xBull message signing is not available in this extension version. Connect with Freighter to sign in, or use xBull for browsing/transactions.');
    }
    const r: any = await sdk.signMessage(message, { publicKey: address });
    const sig = typeof r === 'string' ? r : r?.signedMessage ?? r?.signature;
    if (!sig || typeof sig !== 'string') throw new Error('xBull did not return a signature.');
    return sig;
  }
  const r: any = await freighterSignMessage(message, { address });
  if (r?.error || !r?.signedMessage) throw new Error(errorMessage(r?.error, 'Signature was declined.'));
  if (r.signerAddress && r.signerAddress !== address) throw new Error('Signed with a different account than connected.');
  return typeof r.signedMessage === 'string'
    ? r.signedMessage
    : Buffer.from(r.signedMessage).toString('base64');
}
