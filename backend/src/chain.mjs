// Zincir modülü: backend'in geri kalanı sadece bunu çağırır. Config: backend/config.devnet.json
// Anahtarlar ~/proofreview-keys/*.json (ya da RELAYER_KEYPAIR, ATTESTER_KEYPAIR, MODERATOR_KEYPAIR).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, sendAndConfirmTransaction,
} from "@solana/web3.js";
import { commentHash, normalizeComment } from "./hash.mjs";
import { decodeReview, decodeProductStats } from "./layout.mjs";

const cfg = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "config.devnet.json"), "utf8"));
const PROGRAM_ID = new PublicKey(cfg.programId);
const MERCHANT = new PublicKey(cfg.merchant);
const conn = new Connection(process.env.SOLANA_RPC ?? cfg.rpc, "confirmed");
const SYS = SystemProgram.programId;

// Herkese açık devnet RPC bazen hız sınırına takılır: okumalar kısa aralıklarla 3 kez denenir.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) { if (i >= tries) throw e; await sleep(300 * i); }
  }
}

// Kaldırma nedenleri: program sadece 1-3 kabul eder, anlamlar bizim sözleşmemiz.
export const REDACTION = { KUFUR_HAKARET: 1, KISISEL_VERI: 2, SPAM_ALAKASIZ: 3 };

const sha = (s) => createHash("sha256").update(s).digest();
const disc = (name) => sha(`global:${name}`).subarray(0, 8);
const reviewDiscriminator = sha("account:ReviewAccount").subarray(0, 8);
const pda = (seeds) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
const meta = (pubkey, isSigner, isWritable) => ({ pubkey, isSigner, isWritable });
const ix = (name, args, keys) =>
  new TransactionInstruction({ programId: PROGRAM_ID, keys, data: Buffer.concat([disc(name), ...args]) });

const keyCache = {};
function key(role) {
  if (!keyCache[role]) {
    let p = process.env[`${role.toUpperCase()}_KEYPAIR`] ?? path.join(os.homedir(), "proofreview-keys", `${role}.json`);
    if (p.startsWith("~")) p = path.join(os.homedir(), p.slice(1));
    keyCache[role] = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
  }
  return keyCache[role];
}

function product(sku) {
  const p = cfg.products.find((x) => x.sku === sku);
  if (!p) throw new Error("Unknown product: " + sku);
  return { ...p, key: new PublicKey(p.pda) };
}

const orderRefOf = (orderId) => sha(`order:${orderId}`);
export const reviewAddress = (sku, orderId) =>
  pda([Buffer.from("review"), product(sku).key.toBuffer(), orderRefOf(orderId)]);

function wrapError(e) {
  const text = (e.message ?? "") + (e.logs ? e.logs.join("\n") : "");
  if (text.includes("already in use")) {
    const err = new Error("DUPLICATE_ORDER: a review already exists for this order");
    err.code = "DUPLICATE_ORDER";
    return err;
  }
  return e;
}

const send = (tx, signers) => sendAndConfirmTransaction(conn, tx, signers, { commitment: "confirmed" });

// Yorumu zincire yazar. Başarılı olursa DÖNEN text + saltHex veritabanına kaydedilmeli:
// salt kaybolursa yorum sonradan doğrulanamaz.
export async function submitReview({ sku, orderId, rating, text, tags = 0 }) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Rating must be between 1 and 5");
  const p = product(sku);
  const review = reviewAddress(sku, orderId);
  const normalized = normalizeComment(text);
  const salt = randomBytes(32);
  const hash = commentHash(normalized, review.toBase58(), salt);
  const tagBuf = Buffer.alloc(4);
  tagBuf.writeUInt32LE(tags);
  const relayer = key("relayer");
  const attester = key("attester");
  const tx = new Transaction().add(ix("submit_review", [orderRefOf(orderId), Buffer.from([rating]), tagBuf, hash], [
    meta(relayer.publicKey, true, true), meta(attester.publicKey, true, false), meta(MERCHANT, false, false),
    meta(p.key, false, true), meta(review, false, true), meta(SYS, false, false),
  ]));
  let signature;
  try { signature = await send(tx, [relayer, attester]); } catch (e) { throw wrapError(e); }
  return { signature, review: review.toBase58(), text: normalized, saltHex: salt.toString("hex"),
           commentHashHex: hash.toString("hex"), rating, tags };
}

// Moderatör yorumu "kaldırıldı" yapar. Puan zincirde kalır, kaldırma sayacı artar.
export async function redactReview({ sku, orderId, reason }) {
  const p = product(sku);
  const review = reviewAddress(sku, orderId);
  const relayer = key("relayer");
  const moderator = key("moderator");
  const tx = new Transaction().add(ix("redact_review", [Buffer.from([reason])], [
    meta(moderator.publicKey, true, false), meta(MERCHANT, false, false),
    meta(p.key, false, true), meta(review, false, true),
  ]));
  return send(tx, [relayer, moderator]);
}

export async function readReview({ sku, orderId }) {
  const address = reviewAddress(sku, orderId);
  const info = await retry(() => conn.getAccountInfo(address));
  if (!info) return null;
  if (!info.owner.equals(PROGRAM_ID) || !info.data.subarray(0, 8).equals(reviewDiscriminator) ||
      !info.data.subarray(8, 40).equals(product(sku).key.toBuffer()) || info.data.length < 96) {
    throw Object.assign(new Error("ReviewAccount does not belong to the expected program or product."), {
      code: "INVALID_REVIEW_ACCOUNT",
    });
  }
  return { address: address.toBase58(), ...decodeReview(info.data) };
}

const avg = (c) => {
  const n = c.reduce((a, b) => a + b, 0);
  return n === 0 ? null : Math.round((c.reduce((a, v, i) => a + v * (i + 1), 0) / n) * 100) / 100;
};

export async function readProduct(sku) {
  const p = product(sku);
  const info = await retry(() => conn.getAccountInfo(p.key));
  if (!info) return null;
  const s = decodeProductStats(info.data);
  const publicCounts = s.ratingCounts.map((c, i) => c - s.redactedCounts[i]);
  return { sku, name: p.name, address: p.pda, ...s, average: avg(s.ratingCounts), averageWithoutRedacted: avg(publicCounts) };
}

// Veritabanındaki metin zincirdeki hash ile tutuyor mu? Kurcalama demosunun kalbi.
export async function verifyReview({ sku, orderId, text, saltHex }) {
  const onChain = await readReview({ sku, orderId });
  if (!onChain) return { ok: false, reason: "ZINCIRDE_YOK" };
  const computed = commentHash(normalizeComment(text), reviewAddress(sku, orderId).toBase58(), Buffer.from(saltHex, "hex")).toString("hex");
  return { ok: computed === onChain.commentHashHex, status: onChain.status, rating: onChain.rating,
           onChainHashHex: onChain.commentHashHex, computedHashHex: computed };
}

// Birçok yorumu tek RPC çağrısıyla (100'lük gruplar) okuyup doğrular: sayfa açılışında N çağrı yerine 1 çağrı.
// Dönüş: orderId -> verifyReview ile aynı biçimde sonuç ({ok,status,rating,...} ya da {ok:false,reason}).
export async function verifyReviews(sku, items) {
  const out = new Map();
  const productKey = product(sku).key.toBuffer();
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    const addrs = chunk.map((it) => reviewAddress(sku, it.orderId));
    const infos = await retry(() => conn.getMultipleAccountsInfo(addrs));
    chunk.forEach((it, j) => {
      const info = infos[j];
      if (!info) return out.set(it.orderId, { ok: false, reason: "ZINCIRDE_YOK" });
      if (!info.owner.equals(PROGRAM_ID) || !info.data.subarray(0, 8).equals(reviewDiscriminator) ||
          !info.data.subarray(8, 40).equals(productKey) || info.data.length < 96) {
        return out.set(it.orderId, { ok: false, reason: "INVALID_REVIEW_ACCOUNT" });
      }
      const onChain = decodeReview(info.data);
      const computed = commentHash(normalizeComment(it.text), addrs[j].toBase58(), Buffer.from(it.saltHex, "hex")).toString("hex");
      out.set(it.orderId, { ok: computed === onChain.commentHashHex, status: onChain.status, rating: onChain.rating,
                            onChainHashHex: onChain.commentHashHex, computedHashHex: computed });
    });
  }
  return out;
}

// Ücret cüzdanının (relayer) bakiyesi; sunucu her yorumda RPC'yi yormasın diye 30 sn önbellekli.
let relayerCache = { t: 0, lamports: null };
export async function relayerLamports() {
  if (Date.now() - relayerCache.t < 30_000) return relayerCache.lamports;
  const lamports = await retry(() => conn.getBalance(key("relayer").publicKey));
  relayerCache = { t: Date.now(), lamports };
  return lamports;
}
