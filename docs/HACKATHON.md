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
- **Trustless Work** (escrow-as-a-service) — optional milestone escrow
  for approved grants (`backend/src/services/trustlessWork.ts`,
  `backend/src/routes/escrow.ts`, milestone panel on pool pages).
  A creator locks USDC in a multi-release escrow (per-milestone
  amounts); the applicant submits evidence, the creator reviews and
  approves or rejects with a reason, and only then releases that
  milestone. Disputes go to a named resolver. See `docs/ESCROW.md`.
  The API key is server-side only; writes return unsigned XDRs signed
  in Freighter.
- **Stellar Horizon + Soroban RPC** — pool/application reads and
  transaction building in the backend.

That is two bonus-listed ecosystem tools: **Reflector + Trustless Work**.

## Honest status

Verified live on 2026-12-10:

- **Trustless Work escrow is configured** on the hosted backend
  (`GET /escrow/status` -> `configured: true`, testnet API
  `https://dev.api.trustlesswork.com`). It remains env-gated in code:
  without `TRUSTLESS_WORK_API_KEY` and `TRUSTLESS_WORK_USDC_ISSUER`
  the escrow routes return 503 and the UI panel says escrow is not
  enabled. The full flow (create -> fund -> evidence -> approve/reject
  -> release, plus dispute/resolve) is implemented and documented in
  `docs/ESCROW.md`, but one live end-to-end testnet run with real
  wallets has **not** been done yet; parties need testnet USDC
  trustlines and XLM for fees.
- **Postgres persistence is configured** (`GET /health` ->
  `"storage":"postgres"`), so contributor profiles, comments, email
  preferences, contributions, pledges, impact updates, retro
  nominations and dependency splits survive backend restarts. Without
  `DATABASE_URL` they fall back to backend memory.
- **Email notifications are configured** (`GET /notifications/status`
  -> `configured: true` via Resend). The sender is Resend's onboarding
  address (`onboarding@resend.dev`), which only delivers to the
  maintainer's signup email; sending to other users needs a verified
  custom domain, which the maintainer does not own yet.
- **Reflector pricing is live** (`GET /prices/xlm` returns a real
  XLM/USD price from Reflector's testnet feed).
- Seedless onboarding (Passkey Kit) is **not active**: an env-gated
  status panel/endpoint ships in this PR, but passkey-kit needs
  `@stellar/stellar-sdk` ^16.3 (frontend pins ^15.1.0) plus a
  server-side relayer key and wallet WASM hash. Freighter is still required. No Fystack/Gaian integration is claimed.

## Demo notes for judges

- Live demo: https://fundflow-nrk8.vercel.app (Stellar **testnet**)
- An active demo pool, "Stellar Open Source Builders Fund", is seeded.
- The backend runs on a free tier that sleeps when idle; the first
  request after a quiet period can take up to ~60 seconds.

## Competitor-inspired features (added after initial submission prep)

Contribute-to-pool (direct XLM payment to pool creator — contract has
no top-up entrypoint yet), quadratic matching **estimate** from
recorded contributions (no matching fund held), recurring pledges
(reminders only), impact updates, donor badges, reputation score
(not identity verification), retro funding nominations (`/retro`,
no automatic payout), and dependency splits (configuration only,
must total 100%, no on-chain enforcement yet). Records persist in Postgres on the hosted backend
(`DATABASE_URL` is set; verified 2026-12-10). See README for setup steps.


## Platform additions

In-app notification center (bell + `/notifications/feed/*`), admin
moderation at `/admin` (UI-level hide/flag review gated by
`ADMIN_ADDRESS`; on-chain data untouched), approximate NGN display
when `NEXT_PUBLIC_USD_NGN_RATE` is set (maintainer-configured rate,
not live FX; USD itself is live from Reflector), pool embed widget at
`/embed/pools/<id>` with copy-embed-code, GitHub Actions CI
(frontend lint/build, backend build, contract `cargo test`; no JS
test runner yet), and contributor templates + `CONTRIBUTING.md`.

## Shareability / usability additions

Per-pool SEO/share previews with generated OG image (real pool data,
generic fallback), sitemap + robots, apply-form draft autosave with
safe markdown preview, self-declared GitHub username + avatar on
contributor profiles and leaderboard (not verified ownership),
Freighter-or-xBull wallet choice remembered across refreshes with all
signing routed through the connected wallet (Albedo pending its
`@albedo-link/intent` dependency), and pool-deadline calendar export
(Google Calendar link + .ics).

## Wallet login gate + signature auth

Login-first: opening any FundFlow link shows `/login`; connect a
wallet (Freighter or xBull), sign the one-time sign-in message,
and you are returned to the page you opened (shared pool links
included) and can navigate the whole app. Persisted wallet + valid
session restores silently; expired sessions re-sign on `/login`;
disconnect returns to `/login`. Embeds (`/embed/*`) stay
wallet-free for iframing, and OG/sitemap/robots previews still
render server-side for shared links.
On connect, the backend issues a single-use 5-minute challenge; the
wallet signs it (Freighter: SEP-53), the backend verifies and issues
a 24-hour session token (`AUTH_SECRET` on the backend; random
per-process fallback resets sessions on restart). Protected writes
derive the actor from the verified token, closing address
impersonation for profiles/comments/pledges/notifications/escrow;
moderation actions require the admin wallet. xBull message signing
is undocumented in its injected SDK — feature-detected, not yet
live-verified; Freighter is the verified auth path.
