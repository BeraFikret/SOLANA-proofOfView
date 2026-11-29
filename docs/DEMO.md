# ProofReview: demo walkthrough and Q&A

This file is an extended rehearsal walkthrough and reviewer Q&A. For the Dev3pack three-minute public submission video, use the event-specific [submission runbook](DEV3PACK-SUBMISSION.md), which contains the approved flow and exact English narration. For the system overview and limits see the [README](../README.md).

## Extended feature rehearsal (not the submission video)

The server must run on the machine that holds the role key files. The **password** printed in the server terminal at startup ("parola: ...") is both the **moderator password** and the **admin key** of `/mailbox.html`.

**Products:** rehearse on one product and record on a fresh one, because every order can be reviewed only once, forever.

**Setup:**
1. Terminal: `cd ~/proofreview/backend && PORT=3001 node src/server.mjs`. Keep it visible but off-camera. Copy the printed password.
2. Browser tabs: (A) `http://localhost:3001/`, (B) `http://localhost:3001/mailbox.html`. Enter the password in tab B's "Admin key" field and choose the product.
3. Make sure there are at least 3 delivered, unreviewed orders for the product (tab B lists them). If not, add demo orders: `cd backend && node scripts/add-orders.mjs SKU-1011 6` (local file only, no chain transaction).
4. Use a clean browser window, zoom 100–110%, no other tabs visible. Avoid reloading the pages in quick succession.

**Steps (exact on-screen texts)**

| # | Action | What appears | Message |
|---|---|---|---|
| 1 | Storefront `/` | 5 product cards, ratings, prices | "This is a normal online store. Every rating you see here is read from the Solana blockchain, not from the store's database." |
| 2 | Open the speaker. Scroll to reviews | "Want to write a review?" card, no form | "You cannot just type a review. Only a real buyer of a delivered order gets the right to write one." |
| 3 | Tab B `/mailbox.html`. Click **Send invitation e-mail** on one delivered order | "Invitation sent…" and a mail marked **NEW** in the inbox on the right | "When the store marks the order as delivered, the buyer gets an e-mail with a single-use link. In this demo the inbox is on the same page." |
| 4 | Click **Open link as the customer** | Product page with "Your review link is valid" and the review form | "The link is valid for exactly one review of this one order." |
| 5 | Choose 5 stars, type: `The sound is rich and the speaker is easy to carry.` Submit | "Review written to Devnet." and the card with **Verified** | "The text is saved in the store's database. Only the rating and a fingerprint of the text go to the blockchain." |
| 6 | Click **Explorer transaction** | New tab on a public Solana Explorer page (devnet) | "Anyone can look at this record. Nobody, including us, can change it." Close the tab. |
| 7 | Click **Is this review genuine? Verify** | "Verified: this review matches the on-chain record exactly." (open "Technical details" briefly) | "Now my own browser recomputes the fingerprint and compares it with the blockchain. We don't ask you to trust our server." |
| 8 | Reload the link page | "This link has been used" | "The link works only once. The blockchain also refuses a second review for the same order." |
| 9 | Tab B: send an invitation for a **second** order, open its link. Type `Fuck this shit` and submit | Red message: "Review not published: it contains profanity or insults. Edit your review and try again." | "Bad content is stopped **before** it reaches the blockchain. Nothing was written, and the buyer can try again." |
| 10 | Same page: type `This product is trash and so are you`, submit | Review appears (the filter does not catch this one) | "No filter is perfect. Something slipped through. Now watch what a moderator can and cannot do." |
| 11 | Open the product's **Moderator view** (link at the top right of the page, or add `&mod=1` to the address). Enter the moderator password when asked | Moderator controls under each review | — |
| 12 | Click **Demo: simulate a server-side attack** on that review | Card turns **red**: "Content does not match" | "Here we pretend the store itself edits the review in its database. The blockchain still holds the original fingerprint, so the change is caught immediately." |
| 13 | Choose reason **Profanity/insults**, type moderator name (e.g. `Alex`) and note (e.g. `Insulting the customer`), click **Remove review** | Card shows "This review was removed by a moderator." with **Removed by, Reason, Note**; the summary line under the title mentions the removed review and the average without it | "A moderator cannot delete in secret. The reason, the name and a public note are shown to everyone, and the number of removed reviews stays visible." |
| 14 | Back to storefront | Speaker card shows rating and review count | "Ratings on the shop are always read from the chain." |

Closing message: "ProofReview doesn't ask you to trust the store. It lets you check." Mention it runs on Solana devnet and that the next step would be real e-mail, real order data and multi-signature moderation.

Note: step 12 alters the displayed text of that review (intended), so do it only on the review from step 10, never on the clean review from step 5.

## Questions reviewers may ask

- **Why blockchain?** So the store cannot silently change reviews: a third party (the chain) holds the fingerprint.
- **Is the review text public on the chain?** No. Only rating and fingerprint. Text stays off-chain, which also supports privacy law (KVKK/GDPR): erasing text and salt makes the fingerprint unrecoverable.
- **Can the store cheat?** It can still edit its database, but the edit is detected. That is why we call it tamper-evident, not trustless.
- **How do you know the buyer is real?** In the demo, a demo order list stands in for the store's order system; only delivered orders can get the single-use link, and the server signs "order is real" only after the check. In production this is the store's order/e-invoice system.
- **What if the moderator abuses power?** Every removal is public with reason, name and note; the removed count and ratings stay on-chain; production would use multi-signature moderators.
- **Can the same person post many reviews?** One per real order. More orders, more reviews: intended.
- **Cost?** A tiny fee per transaction, paid by the store/platform through a relayer; users need no wallet.
- **What if someone steals the e-mail link?** It is a bearer link (like a password-reset link): single use, expires in 72 hours. A real deployment would bind it to the buyer's account.
- **Why can't a review be re-written after the author deleted it?** One review per order forever; deletion only erases text. This prevents "delete and re-post to farm ratings".
- **Why devnet?** It is a prototype; no real money involved.
