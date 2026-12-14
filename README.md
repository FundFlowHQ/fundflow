# FundFlow
🔴 **Live Demo:** https://fundflow-nrk8.vercel.app

Decentralized grant management and distribution platform built on Stellar and Soroban smart contracts.

![Stellar](https://img.shields.io/badge/Stellar-7d3fc?style=flat-square) ![Soroban](https://img.shields.io/badge/Soroban-orange?style=flat-square) ![Next.js](https://img.shields.io/badge/frontend-Next.js-black?style=flat-square) ![License](https://img.shields.io/badge/license-MIT-green?style=flat-square) ![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen?style=flat-square)

---

## What is FundFlow?

FundFlow is an open-source decentralized application that enables organizations, DAOs, and protocols to create on-chain grant pools on the Stellar network and distribute funding to open-source contributors transparently and automatically via Soroban smart contracts.

Grant creators deposit XLM into a smart contract pool. Contributors submit proposals on-chain. The community votes on applications, and funds are distributed automatically to approved contributors — no intermediaries, no trust required.

## The problem

Open-source builders — especially outside major tech hubs — often depend on
small community grants that are decided in chats and paid by hand, with no
public record of who applied, who voted, or where the money went. FundFlow
puts that whole flow on Stellar: a community locks XLM or USDC in a Soroban
grant pool, contributors apply on-chain, votes are recorded on-chain, and
approved applicants are paid directly to their Stellar wallet. Anyone can
audit a pool's balance and payouts.

## Try the demo in 60 seconds

1. Open the [live demo](https://fundflow-nrk8.vercel.app) (Stellar **testnet**).
   The backend sleeps on a free tier, so the first load can take up to
   ~60 seconds — after that it is fast.
2. Open **Grant pools** and look at the seeded active pool,
   "Stellar Open Source Builders Fund". XLM pools also show an approximate
   USD value from the Reflector price oracle.
3. To transact, install [Freighter](https://www.freighter.app), switch it to
   **Testnet**, fund it from the testnet faucet, then connect and apply to a
   pool or create your own.

## Stellar tools used

- **Soroban smart contract** — pools, applications, voting, distribution,
  reclaiming unclaimed funds (`contract/fundflow-contract`).
- **Freighter** — wallet connection and local transaction signing.
- **Reflector** (SEP-40 price oracle) — the backend reads the latest
  XLM/USD price from Reflector's testnet feed
  (`backend/src/services/reflector.ts`, `GET /prices/xlm`) and the pools
  page displays each XLM pool's approximate USD value. If the oracle is
  unreachable, the estimate is hidden rather than guessed.
- **Trustless Work** (escrow-as-a-service) — optional milestone escrow
  for approved grants: instead of paying out immediately, a pool creator
  can lock USDC in a Trustless Work multi-release escrow: each milestone
  has its own amount and releases only after the applicant submits
  evidence (repo/demo/report link) and the creator reviews and approves
  it — never on the applicant's word alone (see `docs/ESCROW.md`)
  (`backend/src/services/trustlessWork.ts`, `/escrow/*` API, milestone
  panel on each pool page). The API key stays server-side; every write
  returns an unsigned XDR signed in Freighter. Disabled gracefully when
  not configured (see below).
- **Stellar Horizon + Soroban RPC** — on-chain reads and transaction
  building (`@stellar/stellar-sdk`).

See [docs/HACKATHON.md](docs/HACKATHON.md) for hackathon submission notes,
including setup and honest status.

## Features

**Grant pool creation**
Organizations deposit XLM or Stellar tokens into a Soroban smart contract pool with a defined deadline and voting rules. The pool is fully on-chain and transparent. Creating a pool builds and signs a real Soroban transaction via a connected Freighter wallet.

**Contributor applications**
Contributors submit grant proposals directly on-chain. Each application includes a proposal description and requested amount. Applications are publicly visible and verifiable.

**On-chain voting**
Community members vote on applications through the smart contract. Votes are recorded on-chain and cannot be tampered with.

**Automatic fund distribution**
Pool creators distribute funds to approved applicants via the Soroban contract. Tokens are transferred directly to the contributor's Stellar wallet with no intermediary.

**Reclaim unclaimed funds**
After a pool's deadline passes, the pool creator can withdraw any remaining balance back to their wallet through the contract.

**Freighter wallet integration**
Connect your Stellar wallet via the Freighter browser extension. All transactions are signed locally and submitted to the Stellar network.

**Sidebar navigation**
Page navigation lives in a Drips-style collapsible left sidebar: on desktop it is a narrow icon rail under the slim top bar (logo, search, notifications, theme, settings, wallet) that expands on hover or keyboard focus to show labels, overlaying the content without shifting the layout, and collapses back when the mouse leaves. On mobile the top-bar hamburger opens the same menu as a drawer. The login page and pool embeds have no sidebar.

**Settings menu & themes**
The top-bar settings (gear) menu shows your profile (wallet, contributor profile and account settings links), a seven-theme picker — Bright, Dark, Ocean, Forest, Sunset, Royal and Rose, persisted in the browser — and Log out, which disconnects the wallet, ends the session and returns to the login page. Themes are also selectable on the Settings page.

## Architecture

```
fundflow/
├── contract/                   # Rust/Soroban smart contract
│   └── fundflow-contract/
│       ├── src/
│       │   └── lib.rs          # Contract logic
│       └── Cargo.toml
├── backend/                    # Node.js/TypeScript REST API
│   └── src/
│       ├── index.ts            # Express server entry point
│       ├── routes/
│       │   ├── pools.ts        # Pool endpoints
│       │   ├── applications.ts # Application endpoints
│       │   ├── leaderboard.ts  # Leaderboard endpoint
│       │   ├── prices.ts       # Reflector XLM/USD price
│       │   ├── escrow.ts       # Trustless Work milestone escrow
│       │   ├── notifications.ts # Email notification preferences/events
│       │   ├── community.ts    # Contributor profiles + comments
│       │   └── funding.ts      # Contributions, pledges, retro, splits
│       └── services/
│           ├── stellar.ts      # Stellar SDK integration
│           ├── reflector.ts    # Reflector price oracle
│           ├── trustlessWork.ts # Trustless Work milestone escrow
│           └── storage.ts      # Postgres persistence (env-gated)
└── frontend/                   # Next.js frontend
    └── app/
        ├── page.tsx            # Homepage
        ├── pools/              # Pool explorer, creation + pool detail (/pools/[id])
        ├── apply/              # Grant application form
        ├── leaderboard/        # Top funded contributors
        ├── contributors/       # Contributor profiles
        ├── retro/              # Retroactive funding nominations
        ├── activity/           # Recent activity
        ├── dashboard/          # Creator dashboard
        └── about/, how-it-works/, faq/, help/, terms/, privacy/, settings/
```

## Tech stack

| Layer | Technology |
|---|---|
| Smart contract | Rust + Soroban SDK |
| Blockchain | Stellar Network (Testnet/Mainnet) |
| Backend | Node.js + TypeScript + Express |
| Frontend | Next.js 16 + React + TypeScript |
| Styling | TailwindCSS |
| Wallet | Freighter (Stellar wallet extension) |
| Stellar SDK | `@stellar/stellar-sdk` ^15.1.0 (frontend `package.json`) |

> **Note:** The frontend currently pins `@stellar/stellar-sdk` `^15.1.0`. Stellar's network protocol upgrades periodically, and much older SDK versions (v13 and below) can fail to parse current RPC responses, causing cryptic `Bad union switch` errors during transaction building.

## Getting started

### Prerequisites
- Node.js 18+
- Rust + Cargo
- Freighter wallet browser extension
- A Stellar testnet account (get one at [Stellar Laboratory](https://laboratory.stellar.org))

### 1. Clone the repository
```bash
git clone https://github.com/FundFlowHQ/fundflow.git
cd fundflow
```

### 2. Set up the smart contract
```bash
cd contract/fundflow-contract
cargo build
```

### 3. Set up the backend
```bash
cd backend
npm install
```

Create a `backend/.env` file with the following variables:

```env
CONTRACT_ID=<your deployed contract ID>
ADMIN_ADDRESS=<a Stellar public address, e.g. your Freighter wallet's public key>
PORT=3001

# Optional — defaults to Stellar testnet if omitted
SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
HORIZON_URL=https://horizon-testnet.stellar.org

# Optional — Trustless Work milestone escrow (omit to disable it;
# pools, voting and Reflector pricing work without it).
# Request a testnet key in the Trustless Work BackOffice dApp:
# https://dapp.trustlesswork.com (Settings -> API Keys).
TRUSTLESS_WORK_API_KEY=<server-side only, never expose to the frontend>
TRUSTLESS_WORK_API_URL=https://dev.api.trustlesswork.com
TRUSTLESS_WORK_USDC_ISSUER=<testnet USDC issuer G... address>
# TRUSTLESS_WORK_PLATFORM_ADDRESS=<G... that receives the platform fee; defaults to escrow signer>
# TRUSTLESS_WORK_PLATFORM_FEE=1

# Optional — Postgres persistence for profiles, comments, email
# preferences, contributions, pledges, impact updates, retro
# nominations and dependency splits. Without it they live in backend
# memory and reset on restart. Never commit the real connection string.
DATABASE_URL=<postgres connection string>

# Optional — email notifications via Resend. Without both variables
# notifications are a no-op. With onboarding@resend.dev as sender,
# Resend only delivers to the account owner's signup email; sending
# to other users requires a verified custom domain.
RESEND_API_KEY=<your Resend API key>
NOTIFICATION_FROM_EMAIL=onboarding@resend.dev
```

`CONTRACT_ID` should match the ID of the deployed contract from step 2. `ADMIN_ADDRESS` is used for read-only contract calls (e.g. fetching pool data) and should be a funded testnet account.

```bash
npm run dev
```

### 4. Set up the frontend
```bash
cd frontend
npm install
```

Create a `frontend/.env.local` file:

```env
NEXT_PUBLIC_CONTRACT_ID=<same contract ID as above>
NEXT_PUBLIC_API_URL=http://localhost:3001
```

```bash
npm run dev
```

Open http://localhost:3000 in your browser.

## Smart contract functions

| Function | Description |
|---|---|
| `create_pool` | Create a new grant pool with XLM deposit |
| `apply` | Submit a grant application to a pool |
| `vote` | Vote on a grant application |
| `distribute` | Distribute funds to an approved applicant |
| `withdraw_unclaimed` | Let the pool creator reclaim remaining funds after the deadline |
| `get_pool` | Fetch a pool by ID |
| `get_application` | Fetch an application by ID |
| `get_pool_applications` | Fetch all applications for a pool |
| `pool_count` | Get total number of pools |

## API endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/pools` | Fetch all grant pools |
| GET | `/pools/:id` | Fetch a single pool |
| POST | `/pools` | Create a new pool (returns unsigned transaction XDR for the frontend to sign) |
| POST | `/pools/:id/withdraw` | Build an unsigned withdraw transaction (the pool creator signs it in the frontend) |
| GET | `/pools/:id/applications` | Fetch applications for a pool |
| GET | `/applications/:id` | Fetch a single application |
| POST | `/applications` | Submit an application |
| POST | `/applications/:id/vote` | Vote on an application |
| POST | `/applications/:id/distribute` | Distribute funds |
| GET | `/prices/xlm` | Latest XLM/USD from the Reflector oracle (`priceUsd: null` if unavailable) |
| GET | `/escrow/status` | Whether Trustless Work milestone escrow is configured |
| GET | `/escrow/pool/:poolId` | Escrows for a pool, synced from chain |
| POST | `/escrow/multi-release` | Build unsigned multi-release escrow deploy XDR (503 if not configured) |
| POST | `/escrow/lookup` | Attach deployed contractId by engagementId |
| POST | `/escrow/multi-release/fund` | Build unsigned escrow funding XDR (creator) |
| POST | `/escrow/multi-release/evidence` | Build unsigned evidence-submission XDR (applicant) |
| POST | `/escrow/multi-release/reject` | Reject evidence with a reason (creator) |
| POST | `/escrow/multi-release/approve` | Build unsigned approval XDR (creator; evidence required) |
| POST | `/escrow/multi-release/release` | Build unsigned milestone-release XDR (creator; approval required) |
| POST | `/escrow/multi-release/dispute` | Build unsigned dispute XDR (creator/applicant) |
| POST | `/escrow/multi-release/resolve` | Build unsigned dispute-resolution XDR (resolver) |
| POST | `/escrow/sync` | Sync escrow record from on-chain state |
| POST | `/escrow/send` | Submit a Freighter-signed escrow XDR |
| GET | `/leaderboard` | Top funded contributors / active pools |
| GET | `/notifications/status` | Whether Resend email notifications are configured |
| POST | `/notifications/preferences` | Save email notification preferences |
| POST | `/notifications/event` | Send a notification event email (if configured) |
| GET | `/community/profiles` | List contributor profiles |
| GET | `/community/profiles/:address` | Fetch a contributor profile |
| POST | `/community/profiles` | Save a contributor profile |
| GET | `/community/comments/:appId` | List comments on an application |
| POST | `/community/comments/:appId` | Add a comment to an application |
| POST | `/funding/pools/:id/contribute` | Build unsigned XLM contribution XDR (paid to pool creator) |
| GET | `/funding/contributions` | List recorded contributions |
| POST | `/funding/contributions` | Record a contribution |
| GET | `/funding/pools/:id/quadratic-estimate` | Quadratic matching estimate for a pool |
| GET | `/funding/pledges` | List recurring support pledges |
| POST | `/funding/pledges` | Create a recurring support pledge (reminder only) |
| GET | `/funding/impact/:appId` | List impact updates for an application |
| POST | `/funding/impact/:appId` | Post an impact update |
| GET | `/funding/retro` | List retroactive funding nominations |
| POST | `/funding/retro` | Nominate completed work for retro funding |
| GET | `/funding/pools/:id/splits` | Fetch dependency splits for a pool |
| POST | `/funding/pools/:id/splits` | Save dependency splits (must total 100%) |
| GET | `/health` | API health check (includes `storage: "postgres" \| "memory"`) |

## Deployed contract (testnet)

| Network | Contract ID |
|---|---|
| Stellar Testnet | `CDH7GQKT6KGZPO7VYHJVTYSEFYM7TCO56ZNS27CSFXQFPS2QSTWJLS2I` |

[View the contract in Stellar Lab](https://lab.stellar.org/r/testnet/contract/CDH7GQKT6KGZPO7VYHJVTYSEFYM7TCO56ZNS27CSFXQFPS2QSTWJLS2I)

## Deployment

**Frontend (Vercel).** The `frontend` folder deploys to Vercel and redeploys automatically on every push to `main`. It needs two environment variables: `NEXT_PUBLIC_CONTRACT_ID` and `NEXT_PUBLIC_API_URL` (the address of the hosted backend, without a trailing slash). `NEXT_PUBLIC_` values are baked in at build time, so redeploy after changing them.

**Backend (Render).** The `backend` folder runs as a Render web service.

| Setting | Value |
|---|---|
| Root directory | `backend` |
| Build command | `npm install --include=dev && npm run build` |
| Start command | `npm start` |
| Environment | `CONTRACT_ID`, `ADMIN_ADDRESS` (Render sets `PORT` itself) |

On Render's free tier the service sleeps when idle, so the first request after a quiet period can take 30 to 60 seconds.

The hosted API is available at https://fundflow-pz71.onrender.com (try `/health` and `/pools`).

**Redeploying the contract.** After running `stellar contract deploy`, copy the new contract ID into the backend's `CONTRACT_ID` and the frontend's `NEXT_PUBLIC_CONTRACT_ID`, then redeploy both.

## Contributing

We welcome contributions of all kinds! Please read `CONTRIBUTING.md` before submitting a pull request.

Looking for something to work on? Check our open issues — issues labeled `good first issue` are great for newcomers.

## Roadmap

- [x] Deploy contract to Stellar Testnet
- [x] Deploy frontend to Vercel
- [x] Mobile responsive improvements
- [x] Add leaderboard for top funded contributors
- [x] Stellar Explorer links for on-chain data
- [x] Loading skeletons for faster perceived load times
- [x] Withdraw unclaimed funds after the pool deadline
- [x] Add USDC support for creating pools (XLM or testnet USDC)
- [ ] Add custom-token support beyond XLM/USDC
- [ ] Add proposal IPFS storage for long-form content
- [ ] Add multi-sig voting support
- [x] Add grant milestone tracking (Trustless Work milestone escrow, env-gated)

## Testing

Contract unit tests (pool creation, applications, voting, distribution,
withdrawals) live alongside the contract:

```bash
cd contract/fundflow-contract
cargo test
```

## Known limitations

- Runs on Stellar **testnet**; the USDC issuer configured in the backend is
  Circle's testnet issuer, so a mainnet deployment must change it.
- The hosted backend is on a free tier that sleeps when idle; the first
  request after a quiet period can take 30–60 seconds.
- Wallet onboarding currently requires the Freighter extension; seedless
  onboarding (e.g. Cavos / Passkey Kit) is planned, not yet integrated.
- Trustless Work milestone escrow is configured on the hosted backend
  (verified 2026-12-10, `GET /escrow/status` -> `configured: true`);
  self-hosted backends still need their own API key and testnet USDC
  issuer (see above), without which the escrow panel reports itself
  disabled. Escrow parties need a USDC trustline and testnet XLM for
  fees. The full multi-release flow (create -> fund -> evidence ->
  approve/reject -> release, plus disputes) is implemented; it still
  needs a live end-to-end testnet verification with real wallets
  (step-by-step script in `docs/ESCROW.md`).
- Email notifications are configured on the hosted backend via Resend
  (verified 2026-12-10), but the onboarding sender only delivers to
  the maintainer's signup email until a custom domain is verified.
- Postgres persistence is configured on the hosted backend (verified
  2026-12-10, `GET /health` -> `"storage":"postgres"`).
- USD pool estimates come from Reflector's testnet feed and are
  approximate; they are display-only and never used to move funds.

## Competitor-inspired funding features

Inspired by Gitcoin, Giveth, Drips and Optimism retro funding:

- **Contribute to a pool** — anyone can support a pool with a real XLM
  payment signed in Freighter. Honest limitation: the Soroban contract
  has no top-up entrypoint yet, so contributions go directly to the
  pool creator and do not raise the on-chain pool balance.
- **Quadratic funding estimate** — pool pages show distinct backers and
  an estimated matching amount, `(Σ√contribution)² − Σcontribution`,
  from recorded contributions. It is an estimate only; no matching
  fund is held or guaranteed.
- **Recurring support pledges** — weekly/monthly pledge intents.
  Reminders only; FundFlow does not charge automatically.
- **Impact updates** — applicants post progress/impact updates on
  their application.
- **Donor badges** — Supporter / Repeat backer / 100+ / 1000+ XLM
  backer, from recorded contributions.
- **Reputation score** — 0–100 from GitHub profile, applications,
  funded grants, pools created and contributions. Not identity
  verification.
- **Retroactive funding** (`/retro`) — nominate completed work;
  no automatic payout.
- **Dependency splits** — pool creators configure percentage splits
  totalling 100%. Configuration only; on-chain enforcement needs
  contract work.

All of the above records (plus contributor profiles, application
comments and email preferences) are persisted to Postgres when
`DATABASE_URL` is set on the backend; without it they live in backend
memory and reset when the backend restarts.

### Enable database persistence

1. Create a free Postgres database (e.g. [Neon](https://neon.tech),
   [Supabase](https://supabase.com), or Render Postgres).
2. Copy its connection string.
3. On Render, open the **fundflow** backend service → **Environment**
   → add `DATABASE_URL` with that connection string (never commit it
   or paste it in chat).
4. Save and redeploy. The backend auto-creates its `fundflow_kv`
   table and loads saved records on startup.
5. Verify: `GET /health` returns `"storage":"postgres"` (it returns
   `"storage":"memory"` until `DATABASE_URL` is set).

## License

MIT

## Acknowledgements

Built on Stellar and Soroban smart contracts.


## Platform features (notifications, moderation, embeds, CI)

- **In-app notification center** — bell in the top bar; backend feed at
  `GET /notifications/feed/:address` (mark read via `POST .../read`),
  fed by application/vote/distribution events, comments, and
  contributions. Address-keyed and protected by wallet-signature
  auth — only the owning wallet can read or mark its feed.
- **Admin / moderation** — `/admin` reviews user flags and hides pools or
  applications from listings. UI-level only (on-chain data is untouched).
  Actions require the wallet matching backend `ADMIN_ADDRESS`; set
  `NEXT_PUBLIC_ADMIN_ADDRESS` on the frontend to the same address.
- **Multi-currency display** — pool values show approximate USD from the
  live Reflector XLM/USD feed, plus approximate NGN when
  `NEXT_PUBLIC_USD_NGN_RATE` (NGN per 1 USD) is set on the frontend.
  The NGN rate is maintainer-configured, not a live FX feed; unset hides it.
- **Pool embed widget** — `/embed/pools/<id>` is a minimal card for
  iframes; pool pages have a "Copy embed code" button.
- **Passkey onboarding (not active)** — homepage panel + backend
  `GET /passkey/status` report real status. Passkey Kit needs
  `@stellar/stellar-sdk` ^16.3 (frontend pins ^15.1.0), a server-side
  `PASSKEY_RELAYER_API_KEY`, and `PASSKEY_WALLET_WASM_HASH` /
  `NEXT_PUBLIC_PASSKEY_WALLET_WASM_HASH`. Until the SDK upgrade lands,
  Freighter remains the working wallet path.
- **CI** — GitHub Actions runs frontend lint + build, backend build,
  and contract `cargo test` on pushes to `main` and pull requests.
  No JS test runner is configured yet, so CI is checks-only on the
  JS side. See `CONTRIBUTING.md` for contributor/Drips guidance. Note: the
  workflow file itself needs one manual maintainer step — see
  `docs/CI.md` (the automation app lacks GitHub `workflows` permission).

## Shareability, drafts, GitHub profiles, wallets, calendar

- **SEO + share previews** — site-wide Open Graph/Twitter metadata
  (`NEXT_PUBLIC_SITE_URL`, defaults to the live demo URL), per-pool
  titles/descriptions and a generated share image from real pool data
  (generic fallback if the backend is asleep), plus `/sitemap.xml`
  (static routes + live pools) and `/robots.txt`.
- **Proposal drafts + markdown preview** — the apply form autosaves a
  draft per pool + wallet in this browser, restores it on return,
  clears it after a successful submission, and offers a safe markdown
  preview (raw HTML is never injected).
- **GitHub on profiles** — contributors can add a GitHub username;
  profile and leaderboard show the GitHub avatar and link. It is
  **self-declared, not verified ownership** (no OAuth).
- **Multi-wallet** — Freighter (default) or xBull (via the extension's
  injected `window.xBullSDK`; no extra dependency). The chosen wallet
  is remembered across refreshes and every signing flow (create pool,
  apply, vote, distribute, withdraw, contribute, escrow) routes
  through it. Albedo is not wired up yet — it needs the
  `@albedo-link/intent` dependency and a lockfile update.
- **Deadline calendar export** — pool pages offer "Add deadline to
  Google Calendar" and a downloadable `.ics`, built from the real
  on-chain deadline.

## Wallet login gate + signature auth

FundFlow is login-first: opening any FundFlow link shows the
`/login` page, where you connect your wallet (Freighter or xBull)
and sign a one-time sign-in message before entering the app. After
login you are returned to the page you originally opened (shared
pool links included) and can navigate the whole app. Returning
users with a persisted wallet and a valid session are restored
silently; an expired session only needs a fresh signature.
Disconnecting returns you to `/login`. Pool embeds (`/embed/*`)
stay wallet-free so they can be iframed on other websites, and
shared links still render server-side previews (OG images,
sitemap, robots) for crawlers.

Connecting is also authentication (issue #74): the backend issues a
single-use, 5-minute challenge, the wallet signs it (Freighter uses
SEP-53 message signing), and the backend verifies the signature and
returns a 24-hour session token signed with `AUTH_SECRET`. Protected
writes (profiles, comments, contributions, pledges, impact updates,
retro nominations, splits, flags, notification feed/preferences,
escrow actions) take the actor address from the verified token, not
from the request body, so one wallet cannot impersonate another.
Moderation actions additionally require the token address to match
backend `ADMIN_ADDRESS`. Transaction-building endpoints still return
unsigned XDRs that only the role wallet can sign. Disconnecting
clears the session token.

Limit: xBull's injected SDK does not document `signMessage`, so xBull
signature auth is feature-detected and not yet live-verified; if the
extension cannot produce a SEP-53-verifiable signature the backend
rejects it and the UI says so. Freighter is the verified auth path.
