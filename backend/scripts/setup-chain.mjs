// Zincir kurulumu (devnet): mağaza + 3 ürün + ilk yorum. Tekrar çalıştırmak güvenli, olanı atlar.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, sendAndConfirmTransaction, LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import { commentHash, normalizeComment } from "../src/hash.mjs";

const RPC = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey(process.env.PROGRAM_ID ?? "DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo");

function loadKey(envName, file) {
  let p = process.env[envName] ?? path.join(os.homedir(), "proofreview-keys", `${file}.json`);
  if (p.startsWith("~")) p = path.join(os.homedir(), p.slice(1));
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, "utf8"))));
}

const sha = (s) => createHash("sha256").update(s).digest();
const disc = (name) => sha(`global:${name}`).subarray(0, 8);
const pda = (seeds) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
const meta = (pubkey, isSigner, isWritable) => ({ pubkey, isSigner, isWritable });
const SYS = SystemProgram.programId;
const ix = (name, args, keys) =>
  new TransactionInstruction({ programId: PROGRAM_ID, keys, data: Buffer.concat([disc(name), ...args]) });

const PRODUCTS = [
  { sku: "SKU-1001", name: "Kablosuz Kulaklık" },
  { sku: "SKU-1002", name: "Akıllı Saat" },
  { sku: "SKU-1003", name: "Mekanik Klavye" },
];

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const authority = loadKey("AUTHORITY_KEYPAIR", "authority");
  const relayer = loadKey("RELAYER_KEYPAIR", "relayer");
  const attester = loadKey("ATTESTER_KEYPAIR", "attester");
  const moderator = loadKey("MODERATOR_KEYPAIR", "moderator");
  const exists = async (pk) => (await conn.getAccountInfo(pk)) !== null;
  const run = (tx, signers) => sendAndConfirmTransaction(conn, tx, signers, { commitment: "confirmed" });

  if (!(await exists(PROGRAM_ID))) throw new Error("Program devnet'te bulunamadı: " + PROGRAM_ID.toBase58());

  for (const [label, kp] of [["authority", authority], ["relayer", relayer]]) {
    const sol = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
    console.log(`${label}: ${kp.publicKey.toBase58()}  ${sol} SOL`);
    if (sol < 0.02) throw new Error(`${label} bakiyesi yetersiz. Gönder: solana transfer ${kp.publicKey.toBase58()} 0.1 --allow-unfunded-recipient`);
  }

  // 1) Mağaza
  const merchant = pda([Buffer.from("merchant"), authority.publicKey.toBuffer()]);
  if (await exists(merchant)) console.log("merchant var, atlandı:", merchant.toBase58());
  else {
    const tx = new Transaction().add(ix("initialize_merchant",
      [moderator.publicKey.toBuffer(), attester.publicKey.toBuffer()],
      [meta(authority.publicKey, true, true), meta(merchant, false, true), meta(SYS, false, false)]));
    console.log("merchant oluşturuldu:", await run(tx, [authority]));
  }

  // 2) Ürünler
  const products = [];
  for (const p of PRODUCTS) {
    const idHash = sha(`product:${p.sku}`);
    const productPda = pda([Buffer.from("product"), merchant.toBuffer(), idHash]);
    products.push({ ...p, productIdHashHex: idHash.toString("hex"), pda: productPda.toBase58() });
    if (await exists(productPda)) { console.log(`${p.sku} var, atlandı`); continue; }
    const tx = new Transaction().add(ix("register_product", [idHash],
      [meta(authority.publicKey, true, true), meta(merchant, false, false), meta(productPda, false, true), meta(SYS, false, false)]));
    console.log(`${p.sku} eklendi:`, await run(tx, [authority]));
  }

  // 3) İlk yorum (relayer öder, attester onaylar)
  const productPda = new PublicKey(products[0].pda);
  const orderRef = sha("order:demo-0001");
  const review = pda([Buffer.from("review"), productPda.toBuffer(), orderRef]);
  if (await exists(review)) console.log("ilk yorum var, atlandı:", review.toBase58());
  else {
    const text = normalizeComment("Ürün çok kaliteli, kargo hızlıydı.");
    const salt = randomBytes(32);
    const hash = commentHash(text, review.toBase58(), salt);
    const tags = Buffer.alloc(4);
    const tx = new Transaction().add(ix("submit_review", [orderRef, Buffer.from([5]), tags, hash], [
      meta(relayer.publicKey, true, true), meta(attester.publicKey, true, false), meta(merchant, false, false),
      meta(productPda, false, true), meta(review, false, true), meta(SYS, false, false)]));
    const sig = await run(tx, [relayer, attester]);
    console.log("ilk yorum zincire yazıldı:", sig);
    fs.mkdirSync(path.join(import.meta.dirname, "..", ".local"), { recursive: true });
    fs.writeFileSync(path.join(import.meta.dirname, "..", ".local", "first-review.json"),
      JSON.stringify({ text, saltHex: salt.toString("hex"), commentHashHex: hash.toString("hex"), review: review.toBase58(), signature: sig }, null, 2));
  }

  // Herkese açık adresler (gizli bir şey yok), takım bunu kullanacak
  fs.writeFileSync(path.join(import.meta.dirname, "..", "config.devnet.json"), JSON.stringify({
    rpc: RPC, programId: PROGRAM_ID.toBase58(), merchant: merchant.toBase58(),
    authority: authority.publicKey.toBase58(), moderator: moderator.publicKey.toBase58(),
    attester: attester.publicKey.toBase58(), relayer: relayer.publicKey.toBase58(), products,
  }, null, 2));
  console.log("\nTamam. Solscan: https://solscan.io/account/" + review.toBase58() + "?cluster=devnet");
}

main().catch((e) => { console.error("HATA:", e.message ?? e); if (e.logs) console.error(e.logs.join("\n")); process.exit(1); });
