import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  getAddress,
  isAllowed,
  isConnected,
  requestAccess,
  signTransaction,
} from '@stellar/freighter-api';

interface WalletStore {
  address: string | null;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  /**
   * Address from the last explicit connect, persisted to localStorage.
   * Kept separate from `address` so the UI starts disconnected on every
   * load (no hydration mismatch, no unverified session) and only shows
   * connected after Freighter confirms the app is still allowed.
   */
  persistedAddress: string | null;
  connect: () => Promise<void>;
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

export const useWallet = create<WalletStore>()(
  persist(
    (set) => ({
      address: null,
      isConnected: false,
      isConnecting: false,
      error: null,
      persistedAddress: null,

      connect: async () => {
        set({ isConnecting: true, error: null });
        try {
          const connected = await isConnected();
          if (connected.error || !connected.isConnected) {
            set({
              error: 'Freighter wallet not found. Please install it.',
              isConnecting: false,
            });
            return;
          }
          const result = await requestAccess();
          if (result.error || !result.address) {
            set({
              error: errorMessage(result.error, 'Connection failed'),
              isConnecting: false,
            });
            return;
          }
          set({
            address: result.address,
            persistedAddress: result.address,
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
        // Clearing persistedAddress also stops auto-reconnect on next load.
        set({
          address: null,
          persistedAddress: null,
          isConnected: false,
          error: null,
        });
      },
    }),
    {
      name: 'fundflow-wallet',
      version: 1,
      // SSR-safe: no localStorage on the server.
      storage: createJSONStorage(() =>
        typeof window !== 'undefined'
          ? window.localStorage
          : {
              getItem: () => null,
              setItem: () => undefined,
              removeItem: () => undefined,
            },
      ),
      partialize: (state) => ({ persistedAddress: state.persistedAddress }),
      onRehydrateStorage: () => () => {
        // Defer until the store is fully created.
        queueMicrotask(() => {
          void restorePersistedWallet();
        });
      },
    },
  ),
);

let restoreAttempted = false;

/**
 * Silently restore a previous connection after a refresh/reopen.
 * Only runs when an address was persisted by an explicit connect, and
 * only restores it if Freighter is installed, this app is still on
 * Freighter's allow list, and the active address still matches.
 * Otherwise the persisted address is cleared. Never prompts the user:
 * isAllowed/getAddress do not open a Freighter popup.
 */
async function restorePersistedWallet(): Promise<void> {
  if (restoreAttempted || typeof window === 'undefined') return;
  restoreAttempted = true;

  const savedAddress = useWallet.getState().persistedAddress;
  if (!savedAddress) return;

  const clearIfUnchanged = () => {
    // Bail out if the user connected/disconnected while we were checking.
    if (useWallet.getState().persistedAddress !== savedAddress) return;
    useWallet.setState({
      address: null,
      persistedAddress: null,
      isConnected: false,
      error: null,
    });
  };

  try {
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
    if (result.error || !result.address || result.address !== savedAddress) {
      clearIfUnchanged();
      return;
    }

    if (useWallet.getState().persistedAddress !== savedAddress) return;
    useWallet.setState({
      address: result.address,
      isConnected: true,
      error: null,
    });
  } catch {
    clearIfUnchanged();
  }
}

export { signTransaction };
