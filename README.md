# ProofReview

**Verifiable product reviews on Solana.** The review text stays in a normal database; only the **rating and a fingerprint (SHA-256 hash) of the text** are written to the Solana chain. If anyone, including the store, edits a review afterwards, the fingerprint no longer matches and the page turns red. Moderators never delete silently: a removal is recorded with who, why and a public note, and the number of removed reviews stays visible.

Status: hackathon prototype running on **Solana devnet** (no real money). Program ID: `DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo`

**Tech:** Rust / Anchor (Solana program), Node.js backend, plain HTML/JS frontend, WebCrypto in-browser verification.
**On devnet:** program [`DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo`](https://explorer.solana.com/address/DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo?cluster=devnet) · merchant account [`6UqY7cbC4ivHtbSQvoy72yyKNzXBEHTNrTWScssycAoG`](https://explorer.solana.com/address/6UqY7cbC4ivHtbSQvoy72yyKNzXBEHTNrTWScssycAoG?cluster=devnet)

## 30-second summary for reviewers

- **One-line pitch:** product reviews you can **check instead of trust**: text off-chain, rating + SHA-256 fingerprint on Solana; any later edit is detected by anyone, in their own browser.
- **What is built and working (devnet):** locked Anchor program (4 instructions, 8 tests), backend with order gate + moderation + chain writes, single-use e-mail review links, transparent moderator removals (reason, name, public note), in-browser verification, tamper demo, English storefront with 5 products.
- **What is a demo simplification:** order data is a demo list (not a real e-commerce system), the "e-mail" is a demo inbox page, one shared moderator password. Details in [Known limits](#known-limits).
- **Trying it:** reading and verifying work on any machine; publishing reviews needs role key files held by the team, so the **demo video** shows the complete write flow.

### Check our claims yourself (about 5 minutes)

| Claim | How to check |
|---|---|
| The program is deployed on devnet | Open the program link above. |
| Fingerprint code is correct | `node backend/src/hash.test.mjs` prints V1–V3 OK (Node only, no install). |
| Program rules: one review per order, rating 1–5, only attester/moderator may sign | `anchor test` (8 tests, see `programs/proofreview/tests/`). |
| Profanity / personal data is stopped before the chain | `cd backend && node scripts/moderation-test.mjs` prints `MODERASYON TESTİ OK (39 temiz, 56 kötü)`. |
| Order gate rejects fake, wrong-product, wrong-code, undelivered orders | `cd backend && node scripts/orders-test.mjs`. |
| Reviews are verified without trusting our server | Read `backend/public/verify-browser.js`: it reads the review account from devnet and recomputes the hash with WebCrypto. |

## What it does

| Problem in normal review systems | What ProofReview does |
|---|---|
| Fake or bought reviews | A review can only be written for a **real delivered order**, **one review per order**, and only through a **single-use link e-mailed to the buyer**. |
| The store quietly edits or deletes reviews | The text hash is on-chain. Any edit is detected by anyone: the **"Is this review genuine? Verify"** button recomputes the hash **in your own browser** and compares it with the chain. |
| Abusive or personal-data reviews | Reviews pass a moderation filter **before** they are written. Rejected text never reaches the chain. Misses can be removed later by a moderator. |
| Moderation as hidden censorship | Every removal shows **who removed it, the reason and a public note**. Rating counts and the number of removed reviews remain on-chain. |
| Privacy / right to erasure | Text is not on-chain. Deleting the text and its secret salt makes the on-chain hash impossible to reverse. Authors can delete their own review. |

**Trust model (be honest about it):** the system is **tamper-evident, not trustless.** The chain cannot stop the store from changing its database; it proves that a change happened. See [Known limits](#known-limits).

## How it works

```
Buyer ──e-mail link──> Store page ──> Backend (Node)
                                       1. order check (exists, this product, delivered, not reviewed)
                                       2. moderation filter (English + Turkish)   -> 422, nothing on-chain
                                       3. write rating + hash to Solana devnet    (program, relayer pays the fee)
                                       4. store text + salt in the database
Anyone ──Verify──> browser recomputes SHA-256(text, review address, salt) and reads the hash from devnet directly
```

Hash: `SHA-256("proofreview:v1:" || u32be(len) || NFC text || review PDA address || 32-byte salt)`. Because the review address is inside the hash, the same text cannot be copied onto another review.

On-chain accounts (Anchor program, 4 instructions: `initialize_merchant`, `register_product`, `submit_review`, `redact_review`):

| Account | Seeds |
|---|---|
| MerchantConfig | `["merchant", authority]` |
| ProductStats | `["product", merchant, sha256("product:" + sku)]` |
| ReviewAccount | `["review", product, sha256("order:" + orderId)]` |

A second review for the same order fails on-chain because the account already exists.

## Run it

Requirements: Node 20.20+, pnpm. Writing to the chain needs the role key files (relayer, attester, moderator) in `~/proofreview-keys/` which are **never committed**. Without them the site still reads and verifies, but cannot publish reviews.

```sh
cd backend
pnpm install --frozen-lockfile
node scripts/preflight.mjs      # read-only checklist: RPC, balances, config
node src/server.mjs             # prints the moderator / admin password on start
```

Open `http://localhost:3000/`.

| Page | Purpose |
|---|---|
| `/` or `/shop.html` | Storefront with ratings read from the chain |
| `/?sku=SKU-1011` | Product page with reviews (customer view) |
| `/?sku=SKU-1011&mod=1` | Same page in moderator view (the product page has a "Moderator view / Customer view" switch) |
| `/mailbox.html` | **Demo only:** store panel ("order delivered, send invitation") and the customer's demo inbox with the single-use link. Admin key = the password printed by the server. |
| `/classic.html` | Backup screen |

Useful scripts (`backend/scripts`): `add-product.mjs SKU "Name" [rating-slots]` (use `--dry-run` first; writes to devnet), `add-orders.mjs SKU [count]` (demo orders), `moderation-test.mjs` (expects `MODERASYON TESTİ OK (39 temiz, 56 kötü)`), `merchant-mock.mjs` (optional signed order service, `ORDER_SOURCE=merchant`), `preflight.mjs`.

Environment switches: `SOLANA_RPC` (custom RPC, avoids public-RPC rate limits), `ADMIN_TOKEN`, `LINK_TTL_HOURS` (default 72), `LEGACY_CODES=0` (only e-mail links may write/delete; invoice-code path off), `ORDER_CHECK=off` (tests only), `GUARD=off` (disable rate limits, tests only).

Catalog (names, prices, photos) lives in `backend/public/catalog.json`; photos go in `backend/public/img/<SKU>.jpg`. Product names on-chain are only identifiers; the storefront shows the catalog names.

## Review flow in the UI

1. The store marks an order delivered and sends the buyer an e-mail with a **single-use link** (256-bit token, only its hash is stored, expires in 72 h, in the URL fragment so it is not sent to servers).
2. The buyer opens the link, writes a review, and sees "Review written to Devnet" with Explorer links.
3. Anyone clicks **Is this review genuine? Verify**. The browser reads the chain and recomputes the hash.
4. The buyer can delete their own review through the same (now used) link for 30 days: text and salt are erased, hash and rating stay, and the order can never be reviewed again.
5. A moderator (moderator view) can remove a review only by choosing a **reason**, entering a **name** and a **public note**. They cannot write reviews on anyone's behalf.
6. Demo-only attack: **"Demo: simulate a server-side attack"** edits a stored review text; the card turns red ("Content does not match") because the on-chain hash did not change.

## Known limits

- Tamper-evident, **not trustless**: the store can still change its database; it is detectable, not preventable.
- Order verification is demo-level (`backend/data/orders.json`, or a signed mock store service). A real deployment would use the store's order/e-invoice system.
- The e-mail is a **demo mailbox** (`/mailbox.html`), not real SMTP. The link is a bearer token: whoever opens it acts as the order owner.
- One shared moderator password. The moderator **name and note are self-declared and stored off-chain** (`.local/moderation-log.json`); on-chain only the `Redacted` status and a reason code (1 profanity/insults, 2 personal data, 3 spam/irrelevant) are recorded. Production: multisig moderators.
- Moderation is a word/pattern filter (English + Turkish lists, leetspeak, phone/ID/IBAN/e-mail/URL patterns). It misses things such as elongated spellings or unlisted insults; the second line of defence is the moderator removal.
- Removed reviews still count in the on-chain rating average by design (transparency); both averages are shown.
- Rate limits are in memory (reset on restart). The public devnet RPC can answer `429`; wait a few seconds or set `SOLANA_RPC`.
- `/api/demo/orders` lists demo order codes publicly. Demo only; the app is not meant to be exposed to the internet.
- Program is deployed and locked; changing it means redeploying and losing existing on-chain data.

## Repository layout

```
programs/proofreview/      Anchor program (Rust), locked
idl/                       program interface
backend/
  config.devnet.json       public addresses (program, merchant, products)
  src/                     server.mjs, chain.mjs (only module that talks to Solana), hash.mjs, layout.mjs,
                           links.mjs (single-use links), auth.mjs, guard.mjs (rate limits),
                           orders.mjs (order check), moderation.fallback.mjs
  public/                  storefront, product page, mailbox demo, in-browser verifier (verify-browser.js)
  data/                    demo orders, word lists
  scripts/                 setup / add-product / add-orders / preflight / tests
docs/                      DEMO.md (walkthrough + Q&A), SUNUM.md (Turkish pitch notes), CONTEXT.md (early engineering context)
```

## Rules for contributors

- **Never commit key files, `.env`, `backend/.local/`.** Role keys live outside the repo.
- Work on a branch; the coordinator merges to `main`.
- Do not change `programs/` or `backend/src/hash.mjs` (locked, tested by `node backend/src/hash.test.mjs`).

## Licenses

Word lists (`backend/data/badwords.tr.txt`, `badwords.en.txt`): derived from LDNOOBW / Shutterstock lists, CC BY 4.0. https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words
