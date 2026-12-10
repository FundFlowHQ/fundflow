import { Router, Request, Response } from 'express';

const router = Router();

/**
 * Passkey / smart-wallet onboarding status.
 * Real Passkey Kit integration is NOT active yet: passkey-kit requires
 * @stellar/stellar-sdk ^16.3 as a peer dependency while the frontend
 * pins ^15.1.0, plus a relayer API key (server-side) and a smart-wallet
 * WASM hash. This endpoint only reports whether the server-side pieces
 * are configured; it never exposes key values and never claims the
 * client flow works before the SDK upgrade lands.
 */
router.get('/status', (_req: Request, res: Response) => {
  const relayerConfigured = Boolean(process.env.PASSKEY_RELAYER_API_KEY);
  const wasmConfigured = Boolean(process.env.PASSKEY_WALLET_WASM_HASH);
  res.json({
    provider: 'Passkey Kit',
    active: false,
    relayerConfigured,
    wasmConfigured,
    blockers: [
      'Frontend @stellar/stellar-sdk must be upgraded from ^15.1.0 to ^16.3.0 (passkey-kit peer dependency)',
      'PASSKEY_RELAYER_API_KEY must be set on the backend (relayer key stays server-side)',
      'PASSKEY_WALLET_WASM_HASH / NEXT_PUBLIC_PASSKEY_WALLET_WASM_HASH must be set',
    ],
  });
});

export default router;
