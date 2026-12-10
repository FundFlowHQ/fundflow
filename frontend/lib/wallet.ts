import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  getAddress,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction as freighterSignTransaction,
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
}

function getXBullSdk(): XBullSdk | null {
  if (typeof window === 'undefined') return null;
  const sdk = (window as unknown as { xBullSDK?: XBullSdk }).xBullSDK;
  return sdk && typeof sdk.getPublicKey === 'function' ? sdk : null;
}

interface WalletStore {
  address: string | null;
  walletType: WalletType;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  /**
   * Address + wallet from the last explicit connect, persisted to
   * localStorage. Kept separate from `address` so the UI starts
   * disconnected on every load (no hydration mismatch, no unverified
   * session) and only shows connected after the wallet confirms.
   */
  persistedAddress: string | null;
  persistedWalletType: WalletType | null;
  // Accepts a wallet name, or a click event from onClick={connect}
  // (treated as the default wallet, Freighter).
  connect: (walletType?: WalletType | object) => Promise<void>;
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
    (set) => ({
      address: null,
      walletType: 'freighter',
      isConnected: false,
      isConnecting: false,
      error: null,
      persistedAddress: null,
      persistedWalletType: null,

      connect: async (requested?: WalletType | object) => {
        // Some callers pass the click event (onClick={connect}); only a
        // known wallet name counts, anything else means the default.
        const walletType: WalletType =
          requested === 'xbull' ? 'xbull' : 'freighter';
        set({ isConnecting: true, error: null });
        try {
          const address =
            walletType === 'xbull'
              ? await connectXBull()
              : await connectFreighter();
          set({
            address,
            walletType,
            persistedAddress: address,
            persistedWalletType: walletType,
            isConnected: true,
            isConnecting: false,
          });
        } catch (e: unknown) {
          set({
            error: e instanceof Error ? e.message : 'Connection failed',
            isConnecting: false,
          });
        }
      },

      disconnect: () => {
        // Clearing persisted state also stops auto-reconnect next load.
        set({
          address: null,
          persistedAddress: null,
          persistedWalletType: null,
          isConnected: false,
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
  if (!savedAddress) return;
  const walletType: WalletType = persistedWalletType ?? 'freighter';

  const clearIfUnchanged = () => {
    // Bail out if the user connected/disconnected while we were checking.
    if (useWallet.getState().persistedAddress !== savedAddress) return;
    useWallet.setState({
      address: null,
      persistedAddress: null,
      persistedWalletType: null,
      isConnected: false,
      error: null,
    });
  };

  try {
    let address: string | null = null;
    if (walletType === 'xbull') {
      const sdk = getXBullSdk();
      if (!sdk) {
        clearIfUnchanged();
        return;
      }
      address = await sdk.getPublicKey();
    } else {
      const connected = await isConnected();
      if (connected.error || !connected.isConnected) {
        clearIfUnchanged();
        return;
      }
      const allowed = await isAllowed();
      if (allowed.error || !allowed.isAllowed) {
        clearIfUnchanged();
        return;
      }
      const result = await getAddress();
      if (result.error || !result.address) {
        clearIfUnchanged();
        return;
      }
      address = result.address;
    }

    if (!address || address !== savedAddress) {
      clearIfUnchanged();
      return;
    }
    if (useWallet.getState().persistedAddress !== savedAddress) return;
    useWallet.setState({
      address,
      walletType,
      isConnected: true,
      error: null,
    });
  } catch {
    clearIfUnchanged();
  }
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
