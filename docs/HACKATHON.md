# Build Your Bridge — submission notes

FundFlow is entered as a grant-pool platform for open-source builders:
communities lock XLM/USDC in a Soroban contract, contributors apply
on-chain, the community votes, and approved applicants are paid directly
to their Stellar wallet. Best-fit tracks: **Open / Builder Tools** and
**DeFi & Savings** (community funds held transparently until released).

## Stellar ecosystem tools used

- **Soroban smart contract** (`contract/fundflow-contract`) — pools,
  applications, voting, distribution, reclaiming unclaimed funds.
- **Freighter** — wallet connection and transaction signing.
- **Reflector** (SEP-40 price oracle) — `GET /prices/xlm` reads the
  latest XLM/USD price from Reflector's testnet feed
  (`backend/src/services/reflector.ts`) and the pools page shows each
  XLM pool's approximate USD value. If the oracle is unreachable the
  endpoint returns `priceUsd: null` and the UI hides the estimate.
- **Stellar Horizon + Soroban RPC** — pool/application reads and
  transaction building in the backend.

## Not yet integrated (honest status)

A second bonus-listed tool (Cavos / Passkey Kit seedless onboarding, or
Trustless Work escrow) is **not** integrated yet. Seedless onboarding is
the planned next step so non-crypto grant applicants can apply without a
seed phrase; it needs its own wallet-flow testing before it can be
claimed. No Fystack/Gaian integration is claimed.

## Demo notes for judges

- Live demo: https://fundflow-nrk8.vercel.app (Stellar **testnet**)
- An active demo pool, "Stellar Open Source Builders Fund", is seeded.
- The backend runs on a free tier that sleeps when idle; the first
  request after a quiet period can take up to ~60 seconds.
