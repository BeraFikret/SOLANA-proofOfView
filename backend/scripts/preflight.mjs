// Sunum öncesi ön kontrol: cd backend && node scripts/preflight.mjs   (sunucu açıksa onu da kontrol eder)
// Ek paket gerektirmez; devnet ile düz JSON-RPC (fetch) konuşur. Yazma işlemi yapmaz, para harcamaz.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.join(import.meta.dirname, "..");
const cfg = JSON.parse(fs.readFileSync(process.env.PROOFREVIEW_CONFIG ?? path.join(ROOT, "config.devnet.json"), "utf8"));
const RPC = process.env.SOLANA_RPC ?? cfg.rpc;
const PORT = process.env.PORT ?? 3000;
const LAMPORTS = 1_000_000_000;
let failures = 0, warnings = 0;
const ok = (t) => console.log(`✓ ${t}`);
const fail = (t) => { failures++; console.log(`✗ ${t}`); };
const warn = (t) => { warnings++; console.log(`⚠ ${t}`); };

const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(buf) {
  let n = BigInt("0x" + buf.toString("hex")), out = "";
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n; }
  for (const b of buf) { if (b === 0) out = "1" + out; else break; }
  return out;
}
async function rpc(method, params = []) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(RPC, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
    const json = await res.json();
    if (json.error) throw new Error(json.error.message);
    return json.result;
  } finally { clearTimeout(timer); }
}
const info = (address) => rpc("getAccountInfo", [address, { encoding: "base64" }]).then((r) => r.value);

console.log(`\nProofReview ön kontrol (${new Date().toLocaleString("tr-TR")})\nRPC: ${RPC}\n`);

// 1) ortam ve dosyalar
Number(process.versions.node.split(".")[0]) >= 20 ? ok(`Node ${process.versions.node}`) : fail(`Node ${process.versions.node}: en az 20 gerekir`);
for (const f of ["config.devnet.json", "data/orders.json", "public/index.html", "public/shop.html", "public/mailbox.html", "public/theme.js", "src/server.mjs", "src/chain.mjs"]) {
  fs.existsSync(path.join(ROOT, f)) ? ok(`dosya var: ${f}`) : fail(`dosya yok: ${f}`);
}
fs.existsSync(path.join(ROOT, "data", "badwords.tr.txt")) ? ok("küfür sözlüğü var (data/badwords.tr.txt)") : warn("küfür sözlüğü yok: yalnızca yerleşik liste çalışır");
fs.existsSync(path.join(ROOT, "node_modules")) ? ok("node_modules kurulu") : fail("node_modules yok: cd backend && pnpm install");

// 2) anahtar dosyaları config'teki adreslerle eşleşiyor mu (para harcayan roller: relayer; imzalayanlar: attester, moderator)
for (const role of ["relayer", "attester", "moderator"]) {
  let file = process.env[`${role.toUpperCase()}_KEYPAIR`] ?? path.join(os.homedir(), "proofreview-keys", `${role}.json`);
  if (file.startsWith("~")) file = path.join(os.homedir(), file.slice(1));
  try {
    const secret = JSON.parse(fs.readFileSync(file, "utf8"));
    const pub = base58(Buffer.from(secret.slice(32)));
    pub === cfg[role] ? ok(`${role} anahtarı config ile eşleşiyor`) : fail(`${role} anahtarı config'teki adresle EŞLEŞMİYOR (dosyada ${pub}, config'te ${cfg[role]})`);
  } catch { fail(`${role} anahtar dosyası okunamadı: ${file}`); }
}

// 3) devnet
let rpcUp = false;
try {
  const t0 = Date.now(), v = await rpc("getVersion"), ms = Date.now() - t0;
  rpcUp = true;
  ms > 2000 ? warn(`RPC yavaş: ${ms} ms (sunumda gecikme olabilir)`) : ok(`RPC erişilebilir (${ms} ms, solana-core ${v["solana-core"]})`);
} catch (e) { fail(`RPC'ye ulaşılamıyor: ${e.message}. İnternet ya da devnet sorunu olabilir; yedek videoyu hazır tut`); }

if (rpcUp) {
  try {
    const prog = await info(cfg.programId);
    prog?.executable ? ok("program devnet'te yayında (çalıştırılabilir)") : fail("program bulunamadı ya da çalıştırılabilir değil");
    const merchant = await info(cfg.merchant);
    merchant && merchant.owner === cfg.programId ? ok("mağaza (merchant) hesabı var") : fail("mağaza hesabı yok ya da yanlış programa ait");
    for (const p of cfg.products) {
      const acc = await info(p.pda);
      acc && acc.owner === cfg.programId ? ok(`ürün hesabı var: ${p.sku}`) : fail(`ürün hesabı yok: ${p.sku}`);
    }
    const { value: lamports } = await rpc("getBalance", [cfg.relayer]);
    const rent = await rpc("getMinimumBalanceForRentExemption", [100]);
    const perReview = rent + 10_000; // yaklaşık: hesap kirası + işlem ücreti (kesin değil, ölçmeden kesin sayı söyleme)
    const sol = (lamports / LAMPORTS).toFixed(3), count = Math.floor(lamports / perReview);
    if (lamports < 0.01 * LAMPORTS) fail(`relayer bakiyesi çok düşük: ${sol} SOL. Yorum yazılamaz; devnet faucet'ten SOL al`);
    else if (count < 30) warn(`relayer bakiyesi ${sol} SOL (yaklaşık ${count} yeni yorum). Sunum öncesi biraz daha SOL al`);
    else ok(`relayer bakiyesi ${sol} SOL (yaklaşık ${count} yeni yorum yetecek şekilde)`);
  } catch (e) { fail(`devnet sorgusu başarısız: ${e.message}`); }
}

// 4) testler
for (const script of ["moderation-test.mjs", "orders-test.mjs"]) {
  const r = spawnSync(process.execPath, [path.join("scripts", script)], { cwd: ROOT, encoding: "utf8" });
  const last = (r.stdout.trim().split("\n").pop() ?? "").trim();
  r.status === 0 ? ok(`${script}: ${last}`) : fail(`${script} BAŞARISIZ: ${last}`);
}

// 5) sunucu (açık değilse yalnızca uyarı)
const base = `http://127.0.0.1:${PORT}`;
try {
  const res = await fetch(`${base}/api/products`, { signal: AbortSignal.timeout(8000) });
  const products = await res.json();
  Array.isArray(products) && products.length === cfg.products.length
    ? ok(`sunucu çalışıyor (${base}), ${products.length} ürün: ` + products.map((p) => `${p.sku}=${p.totalReviews} yorum`).join(", "))
    : fail(`sunucu yanıt verdi ama ürün listesi beklenmedik: HTTP ${res.status}`);
  for (const [p, expectedType] of [["/", "text/html"], ["/shop.html", "text/html"], ["/mailbox.html", "text/html"], ["/theme.js", "javascript"]]) {
    const page = await fetch(base + p, { signal: AbortSignal.timeout(8000) });
    const contentType = page.headers.get("content-type") ?? "";
    page.ok && contentType.includes(expectedType) ? ok(`sayfa/asset doğru sunuluyor: ${p}`) : fail(`${p} doğru sunulmuyor (HTTP ${page.status}, ${contentType})`);
  }
} catch { warn(`sunucu çalışmıyor (${base}): cd backend && node src/server.mjs`); }

// 6) moderatör parolası
if (process.env.ADMIN_TOKEN) ok("moderatör parolası ADMIN_TOKEN ortam değişkeninden geliyor");
else {
  try {
    const token = fs.readFileSync(path.join(ROOT, ".local", "admin-token.txt"), "utf8").trim();
    token ? ok(`moderatör parolası hazır (sayfa: ${base}/?mod=1; değer gizlendi)`) : warn("moderatör parolası henüz oluşmadı: sunucuyu bir kez başlat");
  } catch { warn("moderatör parolası henüz oluşmadı: sunucuyu bir kez başlat"); }
}

console.log(`\n${failures === 0 ? "HAZIR" : "SORUN VAR"}: ${failures} hata, ${warnings} uyarı`);
process.exit(failures ? 1 : 0);
