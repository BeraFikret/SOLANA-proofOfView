// Yeni ürün ekler (zincire kaydeder, config'e ve demo sipariş kaydına yazar).
// Kullanım: node scripts/add-product.mjs SKU-1005 "Patika Kablosuz Kulaklık" [demo sipariş sayısı=8] [--dry-run]
// --dry-run: hiçbir şey yazmaz, yalnızca ne yapacağını ve ürün adresini gösterir.
// Sonrasında sunucuyu yeniden başlat (config başlangıçta okunur). Maliyet: birkaç binde bir SOL (authority öder).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  Connection, Keypair, PublicKey, SystemProgram, Transaction,
  TransactionInstruction, sendAndConfirmTransaction, LAMPORTS_PER_SOL,
} from "@solana/web3.js";

// Beklenmeyen hatalarda uzun Node dökümü yerine tek satır
for (const event of ["uncaughtException", "unhandledRejection"]) process.on(event, (e) => { console.error("HATA:", e?.message ?? e); process.exit(1); });

const ROOT = path.join(import.meta.dirname, "..");
const CONFIG = path.join(ROOT, "config.devnet.json");
const ORDERS = path.join(ROOT, "data", "orders.json");
const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const [sku, name, countArg] = args.filter((a) => !a.startsWith("--"));
const count = Number(countArg ?? 8);

function usage(msg) {
  console.error(`HATA: ${msg}\nKullanım: node scripts/add-product.mjs SKU-1005 "Ürün adı" [demo sipariş sayısı=8] [--dry-run]`);
  process.exit(1);
}
if (!sku || !/^[A-Za-z0-9_-]{3,40}$/.test(sku)) usage("SKU 3-40 karakter olmalı (harf, rakam, - _)");
if (!name || name.length > 60) usage("ürün adı gerekli (en fazla 60 karakter)");
if (!Number.isInteger(count) || count < 1 || count > 40) usage("demo sipariş sayısı 1-40 olmalı");

const cfg = JSON.parse(fs.readFileSync(CONFIG, "utf8"));
if (cfg.products.some((p) => p.sku === sku)) { console.log(`${sku} config'te zaten var, yapılacak bir şey yok.`); process.exit(0); }

const RPC = process.env.SOLANA_RPC ?? cfg.rpc;
const PROGRAM_ID = new PublicKey(cfg.programId);
const MERCHANT = new PublicKey(cfg.merchant);
const sha = (s) => createHash("sha256").update(s).digest();
const disc = (n) => sha(`global:${n}`).subarray(0, 8);
const meta = (pubkey, isSigner, isWritable) => ({ pubkey, isSigner, isWritable });

let keyFile = process.env.AUTHORITY_KEYPAIR ?? path.join(os.homedir(), "proofreview-keys", "authority.json");
if (keyFile.startsWith("~")) keyFile = path.join(os.homedir(), keyFile.slice(1));
const authority = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(keyFile, "utf8"))));
if (authority.publicKey.toBase58() !== cfg.authority) throw new Error(`authority anahtarı config ile eşleşmiyor (dosyada ${authority.publicKey.toBase58()})`);

const idHash = sha(`product:${sku}`);
const productPda = PublicKey.findProgramAddressSync([Buffer.from("product"), MERCHANT.toBuffer(), idHash], PROGRAM_ID)[0];
const conn = new Connection(RPC, "confirmed");

// demo siparişleri: N teslim edilmiş + 1 iptal edilmiş + 1 kargoda
const suffix = sku.replace(/^SKU-/i, "");
const NAMES = ["A. Yılmaz", "M. Demir", "E. Kaya", "S. Çelik", "B. Aydın", "Z. Şahin", "C. Arslan", "D. Koç", "F. Öztürk", "G. Polat", "H. Yıldız", "İ. Güneş"];
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = () => { const b = randomBytes(8); const c = [...b].map((x) => CODE_CHARS[x % CODE_CHARS.length]).join(""); return `${c.slice(0, 4)}-${c.slice(4)}`; };
const newOrders = Array.from({ length: count + 2 }, (_, i) => ({
  orderId: `DEMO-${suffix}-${String(i + 1).padStart(2, "0")}`, sku,
  status: i < count ? "delivered" : i === count ? "cancelled" : "shipped",
  code: code(), customer: NAMES[i % NAMES.length], date: `2026-11-${String(10 + (i % 18)).padStart(2, "0")}`,
}));

console.log(`${dry ? "[DRY-RUN] " : ""}Ürün: ${sku} "${name}"\nÜrün adresi (PDA): ${productPda.toBase58()}\nDemo siparişleri: ${newOrders[0].orderId} ... ${newOrders[count - 1].orderId} (teslim edildi), ${newOrders[count].orderId} (iptal), ${newOrders[count + 1].orderId} (kargoda)`);

const sol = (await conn.getBalance(authority.publicKey)) / LAMPORTS_PER_SOL;
console.log(`authority bakiyesi: ${sol} SOL`);
if (sol < 0.01) throw new Error(`authority bakiyesi yetersiz. Gönder: solana transfer ${authority.publicKey.toBase58()} 0.1 --allow-unfunded-recipient`);
const onChain = (await conn.getAccountInfo(productPda)) !== null;
console.log(onChain ? "ürün zincirde zaten kayıtlı (kayıt işlemi atlanacak)" : "ürün zincirde yok (kaydedilecek)");

if (dry) { console.log("\n[DRY-RUN] hiçbir şey yazılmadı."); process.exit(0); }

if (!onChain) {
  const ix = new TransactionInstruction({ programId: PROGRAM_ID, data: Buffer.concat([disc("register_product"), idHash]),
    keys: [meta(authority.publicKey, true, true), meta(MERCHANT, false, false), meta(productPda, false, true), meta(SystemProgram.programId, false, false)] });
  console.log("zincire kaydedildi:", await sendAndConfirmTransaction(conn, new Transaction().add(ix), [authority], { commitment: "confirmed" }));
}

cfg.products.push({ sku, name, productIdHashHex: idHash.toString("hex"), pda: productPda.toBase58() });
fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2));
const orders = JSON.parse(fs.readFileSync(ORDERS, "utf8"));
const known = new Set(orders.map((o) => o.orderId));
orders.push(...newOrders.filter((o) => !known.has(o.orderId)));
fs.writeFileSync(ORDERS, JSON.stringify(orders, null, 2));

console.log(`\nTamam. config.devnet.json ve data/orders.json güncellendi.\n1) Sunucuyu yeniden başlat: node src/server.mjs\n2) Mağaza: http://localhost:3000/?sku=${sku}   moderatör: http://localhost:3000/?sku=${sku}&mod=1\n3) Fatura listesi sayfada hazır; kodları data/orders.json içinde de görebilirsin.`);
