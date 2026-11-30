# ProofReview

**ProofReview helps online shoppers detect changes to product reviews by checking their fingerprints against Solana.** Stores control the review text they display. ProofReview records the rating and a salted SHA-256 fingerprint on-chain so a browser can detect when the displayed text no longer matches the recorded version.

Built for **Dev3pack Solana Hackathon**. This is a **Solana devnet prototype**, using test SOL.

- **Repository:** [BeraFikret/SOLANA-proofOfView](https://github.com/BeraFikret/SOLANA-proofOfView)
- **Program ID:** `DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo`
- **Deployment:** [Program on Solana Explorer - Devnet](https://explorer.solana.com/address/DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo?cluster=devnet)
- **Merchant:** [Merchant account - Devnet](https://explorer.solana.com/address/6UqY7cbC4ivHtbSQvoy72yyKNzXBEHTNrTWScssycAoG?cluster=devnet)
- **Demo video:** [Watch the ProofReview demo]([https://youtu.be/1MIru1zD47g](https://youtu.be/qRIdPLiRQ1c))
- **Demo script:** [Three-minute recording plan and Explorer walkthrough](docs/DEV3PACK-SUBMISSION.md)

## What is implemented

- An Anchor program with four instructions: initialize a merchant, register a product, submit a review, and redact a review.
- One review per order enforced through the review account's deterministic address. A redacted or locally deleted review cannot be submitted again for that order.
- Backend order checks and an English/Turkish word and pattern moderation filter before chain submission.
- Single-use review invitation links and a local demo mailbox. Rejected comments leave the invitation available for another attempt.
- Browser verification using WebCrypto and direct reads from Solana devnet. If direct access fails, the UI reports a server fallback; that fallback is not independent browser verification.
- Moderator removal with an on-chain status and reason code. Moderator names and public notes are stored locally and displayed by the app.
- A moderator-only demo action that changes stored review text so the fingerprint mismatch can be demonstrated.
- An English storefront with five visible products and a persistent pink-theme switch.

The system is **tamper-evident**. Its chain record supplies a reference against which displayed content can be checked. Order authenticity still depends on the merchant/attester, and the merchant can withhold off-chain content.

## Why Solana

Solana provides a public record that shoppers can read independently of the store's server. The program enforces the review account rules and authorized signing roles, while product accounts retain rating and redaction counts. A relayer pays the devnet transaction fees, so the demo customer does not need a wallet.

## Architecture and data

```text
Buyer opens order invitation
          |
          v
HTML/JS storefront -> Node backend
                       |-- Check delivered order and invitation
                       |-- Moderate text; reject before chain submission
                       |-- Relayer + attester sign submit_review
                       v
                 Anchor program on Solana devnet
                       |-- Review rating, salted hash, status
                       |-- Product rating and redaction counts
                       |
Node stores review text and salt locally
          |
          v
Browser reads review account from devnet and recomputes SHA-256
          -> matching record or visible mismatch
```

| Data | Storage |
|---|---|
| Rating, comment hash, review status and redaction reason code | Solana accounts |
| Product rating counts and redaction counts | Solana product account |
| Review text and salt | Backend local storage (`backend/.local/`) |
| Demo orders and catalog | Repository JSON fixtures |
| Moderator display name and public note | Backend local moderation log |
| Invitation state and demo mailbox | Backend local storage |

The hash format is `SHA-256("proofreview:v1:" || u32be(len) || NFC text || review PDA address || 32-byte salt)`. Binding the hash to the review address prevents reusing the same hash for a different review account.

| Account | Seeds |
|---|---|
| MerchantConfig | `["merchant", authority]` |
| ProductStats | `["product", merchant, sha256("product:" + sku)]` |
| ReviewAccount | `["review", product, sha256("order:" + orderId)]` |

## Reviewer entry points

There are two different review paths:

- **Without private keys:** inspect the Anchor source, run the backend tests, start the storefront and read public Devnet statistics. A fresh checkout has no historical review text or salt, so counts may exceed locally displayed reviews. This is not a complete writable demo.
- **Full Devnet demo:** additionally obtain the authorized role key files from the team. Randomly generated keys will not match the existing merchant. Do not publish these keys. The public video will demonstrate the write and removal flows without requiring reviewers to receive secrets.

The application is a local Devnet prototype, not a hosted service. A clean-clone installation audit is planned after recording and has not yet been completed.

## Run locally in Ubuntu / WSL

Requirements: Node **20.20+**, Corepack/pnpm, and access to Solana devnet. Rust, Solana CLI and Anchor are needed to build/test the program, but not to run the already-deployed demo backend.

Check prerequisites in the Ubuntu terminal (not a PowerShell prompt):

```bash
git --version
node --version
corepack --version
```

Use Node 20.20 or newer. If Node is missing, install a supported Node release before continuing. If only Corepack is missing, install it with `npm install --global corepack`. Calling `corepack pnpm` directly avoids requiring a separate `pnpm` command on PATH. The repository pins the package-manager version.

For a new checkout:

```bash
git clone https://github.com/BeraFikret/SOLANA-proofOfView proofreview
cd proofreview/backend
```

For the existing recording checkout, use `cd ~/proofreview/backend`. Then:

```bash
corepack pnpm install --frozen-lockfile
PORT=3001 corepack pnpm start
```

Keep that terminal running. Open **http://127.0.0.1:3001/shop.html** in the Windows browser. Port 3001 avoids a port-3000 conflict on the recording machine; the server's default remains 3000 if `PORT` is omitted.

Writing reviews requires these team-provided files outside the repository:

```text
~/proofreview-keys/relayer.json
~/proofreview-keys/attester.json
~/proofreview-keys/moderator.json
```

Their public keys must match `backend/config.devnet.json`. Override paths with `RELAYER_KEYPAIR`, `ATTESTER_KEYPAIR`, and `MODERATOR_KEYPAIR` environment variables if needed. The server does not automatically load `.env`: export variables in your terminal, or copy `backend/.env.example` to `backend/.env`, edit it, and run `PORT=3001 node --env-file=.env src/server.mjs` from `backend`. Do not commit or share the secret files. Existing local review text can be displayed and verified without signing keys; a fresh clone does not contain another machine's local review database.

The startup password is used for moderator controls and the demo mailbox admin field. Keep the terminal off-camera. Preflight checks whether the password exists without printing its value.

In a **second Ubuntu terminal**:

```bash
cd ~/proofreview/backend
PORT=3001 node scripts/preflight.mjs
```

Run preflight inside Ubuntu so it can read Ubuntu's protected key files. It checks role-key matches, RPC access, deployed accounts, relayer balance, backend tests, and served pages/assets. It does not submit transactions.

| Page | Purpose |
|---|---|
| `/shop.html` | Storefront and chain-derived ratings |
| `/` or `/?sku=SKU-1011` | Product review page; specify the SKU for the intended product |
| `/?sku=SKU-1011&mod=1` | Moderator view |
| `/mailbox.html` | Demo invitation sender and customer inbox |

## Tests and verification status

```bash
cd ~/proofreview/backend
corepack pnpm test
```

This runs three backend suites: hash vectors, moderation cases, and order checks. For the Anchor program, run `anchor test` from the repository root with the Solana/Anchor toolchain installed.

Evidence collected during local preparation on **29 November 2026**:

| Check | Observed result |
|---|---|
| Hash vectors | V1-V3 passed |
| Moderation fixtures | 41 accepted cases and 56 rejected cases passed |
| Order checks | 8 cases passed |
| Previously supplied Anchor test run | 8 passed, 0 failed |
| WSL preflight, Node 20.20.2, port 3001 at 02:53 TRT | 0 errors, 0 warnings; role keys matched and devnet accounts were reachable |

An end-to-end browser rehearsal on 29 November 2026 passed invitation creation, inappropriate-comment rejection, successful submission, direct browser verification, detection of a simulated database edit, and removal with rating preservation. Separate submission and removal Explorer links were checked: both transactions finalized successfully, with `SubmitReview` and `RedactReview` in their logs. This is evidence for the tested flow, not a security audit or a clean-clone installation test. Public RPC conditions and balances can change; rerun preflight before recording.

## Demo flow and Explorer proof

Follow [the event recording script](docs/DEV3PACK-SUBMISSION.md) for exact sample text and timing. [The extended walkthrough and Q&A](docs/DEMO.md) explain additional flows.

1. Send an invitation for a delivered, unreviewed demo order and open its customer link.
2. Submit the tested inappropriate comment and show rejection before chain submission.
3. Replace it with a suitable review and show the successful write.
4. Open **Submission transaction** on the new review. Show **Devnet**, the transaction signature, successful execution, and the ProofReview program invocation. A program address page alone does not demonstrate this review submission.
5. Verify the original review in the browser. In moderator view, use the demo tamper action, then verify again to show the mismatch.
6. Use a second fresh order for the entirely fictional street-address example. Remove it as a moderator with the personal-data reason and a public note; show the retained rating and removal status. Open **Removal transaction** to inspect the separate `RedactReview` transaction in Explorer. Older records without a saved removal signature have no removal link.

Phone/e-mail/ID/IBAN patterns are automatically filtered. The fictional street-address example demonstrates a limitation of that filter and the subsequent manual moderation step. Never use a real person's address. Every successful submission consumes an order permanently, so reserve fresh orders for recording.

The application is currently demonstrated locally. The [demo video](https://youtu.be/1MIru1zD47g) shows the complete flow; localhost links cannot be opened by remote reviewers.

## Configuration and demo boundaries

- `PORT` selects the local server port; `SOLANA_RPC` selects the backend RPC endpoint.
- `ADMIN_TOKEN` overrides the generated moderator/admin password.
- `LINK_TTL_HOURS` controls invitation expiry (default: 72 hours).
- `LEGACY_CODES=0` disables the legacy invoice-code API path. The normal customer UI uses invitations, but the legacy path is enabled by default. For a strictly invitation-only run, start with `PORT=3001 LEGACY_CODES=0 node src/server.mjs`.
- `ORDER_CHECK=off` and `GUARD=off` are test switches; leave them unset for the demo.
- `backend/public/catalog.json` supplies display names, prices and photos. On-chain identifiers can differ from the catalog's display names.

## Known limits and next steps

- Orders are fixtures (`backend/data/orders.json`) or an optional signed mock service. This prototype does not independently prove a real purchase or prevent a dishonest merchant from attesting fake orders.
- E-mail delivery is a local demo inbox, with no SMTP integration. Invitation state stores token hashes, but the demo mailbox retains complete links. Treat the local data directory as sensitive.
- One shared moderator password is used. Names and notes are self-declared and off-chain; the program records the removal status and reason code. Production work would require stronger moderator identity and authorization.
- The filter is a word/pattern filter, not a general detector of all abuse or personal information. It can miss content, including street addresses.
- Removed reviews still count in the on-chain average by design; the app also shows an average excluding redacted reviews.
- Deleting local text and salt does not erase the on-chain rating/hash or copies already held elsewhere. No legal-compliance guarantee is made.
- A fresh checkout has no previous local review text. Chain counts may therefore exceed locally displayed reviews; the UI flags that discrepancy.
- Rate limits are in memory. Public devnet RPC can return `429` or be unavailable. A successful chain write and local persistence are not one atomic database transaction.
- Demo order codes are exposed by `/api/demo/orders`; this local demo is not hardened for public hosting.
- The existing program deployment is locked. Program changes require a new deployment and a data-migration plan.

Planned production work includes real order-system integration, real e-mail delivery, durable storage and recovery, stronger moderation authorization, and deployment hardening. These are future work, not completed features.

## Submission metadata

Team member names/roles and any applicable disclosure of code written before the hackathon still need confirmation before final submission. The technical preparation record above does not imply that the submission package is complete.

## Repository layout

```text
programs/proofreview/      Anchor program and its tests
idl/                      Program interface
backend/src/              Server, chain access, hashing, orders, links, moderation
backend/public/           Storefront, product page, mailbox, browser verification
backend/data/             Demo orders and moderation dictionaries
backend/scripts/          Setup helpers, preflight, backend tests
backend/config.devnet.json Public program, merchant, product and role addresses
docs/DEV3PACK-SUBMISSION.md Event recording script and delivery checklist
docs/DEMO.md              Extended rehearsal and reviewer Q&A
docs/SUNUM.md             Internal Turkish pitch notes
docs/CONTEXT.md           Earlier engineering context
```

## Contributing and licenses

Work on a branch; the coordinator merges submission changes into `main`. Never commit role keys, `.env`, passwords or `backend/.local/`. The deployed program and `backend/src/hash.mjs` are frozen for this demo.

Moderation word lists are derived from the [LDNOOBW / Shutterstock lists](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words), licensed under CC BY 4.0.
