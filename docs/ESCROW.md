# Milestone escrow (Trustless Work)

FundFlow pools normally distribute in one payout. For grants that
should pay only as work is delivered, the pool creator can open a
**Trustless Work multi-release milestone escrow** for an applicant
from the pool page. Each milestone has its own USDC amount and is
released independently — but never automatically, and never on the
applicant's word alone.

## How FundFlow knows the work is done

It doesn't guess, and the applicant marking a milestone "complete"
does not release anything. The sequence is:

1. **Create + fund.** The creator defines milestones (deliverable +
   USDC amount each) and funds the full total. The USDC is locked in
   the escrow contract; the applicant can see it is committed.
2. **Evidence.** When a milestone is done, the applicant submits
   proof in FundFlow — a link to the repo, demo, or report plus a
   short note. This is an on-chain transaction
   (`change-milestone-status` with the evidence text), signed by the
   applicant. State: `evidence_submitted`.
3. **Review.** The pool creator (the approver) opens the evidence
   and explicitly **approves** it (on-chain approve transaction) or
   **rejects it with a reason**. Rejection needs no transaction —
   not approving is what keeps the funds locked. The applicant is
   notified with the reason, fixes the work, and resubmits new
   evidence. State: `approved` or `rejected` (needs changes).
4. **Release.** Only an approved milestone can be released. The
   creator signs the release transaction and that milestone's USDC
   (minus any platform fee) goes to the applicant. State:
   `released`.

Milestone states: `pending → evidence_submitted → approved →
released`, with `rejected` looping back to evidence submission, and
`disputed → resolved` for conflicts. Every transition is
timestamped, both parties get in-app notifications, and the UI
confirms each step by reading the state back from chain
(`validateOnChain`) — a step only shows as done when the chain says
so.

## Roles

| Role | Who | Can do |
| --- | --- | --- |
| Approver | Pool creator | Review evidence, approve or reject |
| Release signer | Pool creator | Release an approved milestone |
| Service provider | Applicant | Submit evidence |
| Receiver | Applicant (per milestone) | Receive released USDC |
| Dispute resolver | Named third wallet (defaults to creator) | Split a disputed milestone between applicant and creator |
| Platform address | `TRUSTLESS_WORK_PLATFORM_ADDRESS` or creator | Receives the platform fee (`TRUSTLESS_WORK_PLATFORM_FEE`, default 1%) |

Use a **distinct dispute resolver** where possible: if the creator
is also the resolver, they judge their own dispute, and Trustless
Work also forbids the resolver from opening a dispute. For a fair
test, use three wallets: creator, applicant, resolver.

## Disputes

Either the creator or the applicant can open a dispute on a
milestone that is not yet released. The milestone freezes
(`disputed`) and the dispute resolver decides the split: how much of
that milestone's USDC goes to the applicant and how much returns to
the creator (total must not exceed the milestone amount). The
resolver signs the resolution; both parties are notified.

## Configuration

Backend environment (see README):

- `TRUSTLESS_WORK_API_KEY` — server secret, never sent to browsers
- `TRUSTLESS_WORK_USDC_ISSUER` — testnet issuer
  `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`
- `TRUSTLESS_WORK_API_URL` — `https://dev.api.trustlesswork.com`
  (testnet) or `https://api.trustlesswork.com` (mainnet)
- Optional: `TRUSTLESS_WORK_PLATFORM_ADDRESS`,
  `TRUSTLESS_WORK_PLATFORM_FEE`

Without the key/issuer, escrow routes return 503 and the pool page
panel says escrow is not enabled; the rest of FundFlow is unaffected.
Escrow parties need a **USDC trustline** (to receive releases) and a
little testnet XLM for fees. Get testnet USDC from the Trustless
Work faucet/demo flow.

## API

All write routes require wallet-signature auth and the signing
wallet must match the authenticated actor. Write routes return an
unsigned XDR; sign it in Freighter, submit via `POST /escrow/send`,
then `POST /escrow/sync` to read the confirmed state back.

| Method | Route | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/escrow/status` | anyone | Escrow configured? network? |
| GET | `/escrow/pool/:poolId` | anyone | Escrows for a pool, synced from chain |
| POST | `/escrow/multi-release` | creator | Build deploy XDR + record escrow |
| POST | `/escrow/lookup` | creator | Attach deployed contractId by engagementId |
| POST | `/escrow/multi-release/fund` | creator | Build funding XDR |
| POST | `/escrow/multi-release/evidence` | applicant | Build evidence-submission XDR |
| POST | `/escrow/multi-release/reject` | creator | Reject evidence with a reason |
| POST | `/escrow/multi-release/approve` | creator | Build approval XDR (evidence required) |
| POST | `/escrow/multi-release/release` | creator | Build release XDR (approval required) |
| POST | `/escrow/multi-release/dispute` | creator/applicant | Build dispute XDR |
| POST | `/escrow/multi-release/resolve` | dispute resolver | Build dispute-resolution XDR |
| POST | `/escrow/sync` | signed-in | Sync record from on-chain state |
| POST | `/escrow/send` | signed-in | Submit a signed XDR |

Legacy single-release routes (`/escrow/milestone`, `/escrow/fund`,
`/escrow/milestone-status`, `/escrow/approve`, `/escrow/release`)
remain for escrows created before multi-release.

## Test it end-to-end (testnet, ~10 minutes)

You need two funded testnet wallets (creator + applicant), both with
a USDC trustline; a third wallet as dispute resolver is optional but
recommended. Creator wallet also needs testnet USDC to fund.

1. As creator, open your pool page → **Milestone escrow**. Pick the
   applicant, add two milestones (e.g. "MVP demo link" 5 USDC,
   "Final report" 5 USDC), create the escrow, sign in Freighter.
2. Click **Fund escrow (10 USDC)**, sign. Balance in the panel
   should read 10 USDC after refresh.
3. Switch to the applicant wallet, open the same pool page. On
   milestone 1, paste evidence (a real link + note), submit, sign.
   State becomes "Evidence submitted — awaiting creator review".
   Confirm there is **no release button** yet.
4. Switch back to creator. Reject milestone 1 with a reason (e.g.
   "demo link is private"). Applicant gets a notification.
5. As applicant, resubmit better evidence. As creator, **Approve**,
   sign; then **Release 5 USDC**, sign. Applicant balance increases
   (minus platform fee); milestone 2 is untouched.
6. Optional dispute test: open a dispute on milestone 2 as either
   party, then resolve it as the dispute resolver with a split.

## Honest limits

- Testnet only as configured; mainnet needs the mainnet API URL/key,
  a mainnet USDC issuer, and a contract/security review before real
  money.
- Rejection reasons and the pool/application linkage live in
  FundFlow's backend record (Postgres when `DATABASE_URL` is set);
  approval/release/dispute flags and evidence live on-chain and win
  on sync.
- If the backend record is lost (no `DATABASE_URL` and a restart),
  the escrow still exists on-chain but FundFlow cannot map it to a
  pool. Keep `DATABASE_URL` set in production.
- Evidence quality is judged by the human approver. FundFlow
  enforces that evidence exists and a human approved it; it cannot
  verify the work itself.
