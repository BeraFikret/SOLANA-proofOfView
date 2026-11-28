// ProofReview backend sunucusu. Çalıştır: cd backend && node src/server.mjs  (PORT, HOST ile değişir)
// Akış: moderasyon -> zincir (chain.mjs) -> veritabanı. Moderasyon ve DB için önce arkadaşların dosyaları
// (moderation.mjs, db.mjs) aranır, yoksa *.fallback.mjs kullanılır.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { checkOrder, listOrders } from "./orders.mjs";
import { readProduct, readReview, submitReview, redactReview, verifyReview, verifyReviews } from "./chain.mjs";

const ROOT = path.join(import.meta.dirname, "..");
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.devnet.json"), "utf8"));
const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? "127.0.0.1";

// Moderatör parolası: ADMIN_TOKEN ortam değişkeni, yoksa backend/.local/admin-token.txt (ilk açılışta üretilir, git'e girmez).
// Yalnızca /api/admin/redact ve /api/demo/tamper bu parolayı ister (X-Admin-Token başlığı).
function loadAdminToken() {
  if (process.env.ADMIN_TOKEN) return process.env.ADMIN_TOKEN;
  const file = path.join(ROOT, ".local", "admin-token.txt");
  try { const t = fs.readFileSync(file, "utf8").trim(); if (t) return t; } catch { /* ilk açılış */ }
  const t = crypto.randomBytes(9).toString("base64url");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, t + "\n", { mode: 0o600 });
  return t;
}
const ADMIN_TOKEN = loadAdminToken();
const isAdmin = (req) => {
  const a = Buffer.from(String(req.headers["x-admin-token"] ?? "")), b = Buffer.from(ADMIN_TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};
const UNAUTHORIZED = { error: "UNAUTHORIZED", message: "Moderatör parolası eksik ya da yanlış." };
// CORS varsayılan olarak kapalı (sayfalar aynı sunucudan geliyor). Ayrı bir geliştirme sunucusu gerekirse: CORS_ORIGIN=http://localhost:5173
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? null;
const PUBLIC = path.join(ROOT, "public");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".ico": "image/x-icon", ".webp": "image/webp",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };

async function pick(name) {
  try {
    const m = await import(`./${name}.mjs`);
    console.log(`[${name}] takımın modülü kullanılıyor`);
    return m;
  } catch (e) {
    if (e.code !== "ERR_MODULE_NOT_FOUND" || !String(e.message).includes(`${name}.mjs`)) throw e;
    console.log(`[${name}] bulunamadı, varsayılan (${name}.fallback.mjs) kullanılıyor`);
    return import(`./${name}.fallback.mjs`);
  }
}
const { moderate } = await pick("moderation");
const db = await pick("db");

// Kurulumda zincire yazılan ilk yorumu DB'ye de ekle (doğrulama demosu için).
async function seedFirstReview() {
  const f = path.join(ROOT, ".local", "first-review.json");
  if (!fs.existsSync(f) || (await db.getReview("SKU-1001", "demo-0001"))) return;
  const first = JSON.parse(fs.readFileSync(f, "utf8"));
  await db.saveReview({ sku: "SKU-1001", orderId: "demo-0001", rating: 5, text: first.text, saltHex: first.saltHex,
    commentHashHex: first.commentHashHex, reviewAddress: first.review, signature: first.signature,
    status: "Active", createdAt: new Date().toISOString() });
  console.log("İlk yorum DB'ye eklendi (SKU-1001 / demo-0001)");
}
await seedFirstReview();

const hasSku = (sku) => cfg.products.some((p) => p.sku === sku);
const ORDER_RE = /^[A-Za-z0-9_-]{3,40}$/;

function send(res, status, body) {
  const headers = { "Content-Type": "application/json; charset=utf-8" };
  if (CORS_ORIGIN) Object.assign(headers, { "Access-Control-Allow-Origin": CORS_ORIGIN,
    "Access-Control-Allow-Headers": "Content-Type, X-Admin-Token", "Access-Control-Allow-Methods": "GET,POST,OPTIONS" });
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 20_000) throw Object.assign(new Error("gövde çok büyük"), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { throw Object.assign(new Error("geçersiz JSON"), { status: 400 }); }
}
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

async function listProducts() {
  return Promise.all(cfg.products.map(async (p) => {
    const s = await readProduct(p.sku);
    return { sku: p.sku, name: p.name, address: s.address, average: s.average, averageWithoutRedacted: s.averageWithoutRedacted,
      totalReviews: s.totalReviews, ratingCounts: s.ratingCounts, redactedCounts: s.redactedCounts };
  }));
}

async function listReviews(sku) {
  const rows = await db.getReviews(sku);
  const productAddress = cfg.products.find((p) => p.sku === sku)?.pda ?? null;
  const batch = await verifyReviews(sku, rows.filter((r) => r.status !== "Redacted" && r.text && r.saltHex)); // tek RPC çağrısı
  const out = await Promise.all(rows.map(async (r) => {
    const base = { orderId: r.orderId, rating: r.rating, createdAt: r.createdAt, signature: r.signature ?? null, reviewAddress: r.reviewAddress ?? null };
    if (r.status === "Redacted" || !r.text || !r.saltHex) return { ...base, text: null, status: "Redacted", verified: null };
    const v = batch.get(r.orderId) ?? { ok: false, reason: "ZINCIRDE_YOK" };
    if (v.status === "Redacted") return { ...base, text: null, status: "Redacted", verified: null };
    // salt yalnızca yayında olan yorumda açılır: metin zaten herkese açık, kaldırılınca metin ve salt silinir.
    return { ...base, text: r.text, status: "Active", verified: v.ok, saltHex: r.saltHex, productAddress };
  }));
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function verifyCandidate(sku, orderId, body) {
  if (!hasSku(sku) || !ORDER_RE.test(orderId)) return [404, { status: "not_found" }];
  if (typeof body?.text !== "string" || Buffer.byteLength(body.text) > 9600) {
    throw bad("Aday metin geçersiz veya çok büyük.");
  }
  const row = await db.getReview(sku, orderId);
  if (!row) return [404, { status: "not_found" }];
  if (row.status === "Redacted" || !row.saltHex) return [200, { status: "redacted" }];

  let result;
  try {
    result = await verifyReview({ sku, orderId, text: body.text, saltHex: row.saltHex });
  } catch (error) {
    if (error.code === "INVALID_REVIEW_ACCOUNT") return [409, { status: "invalid_account" }];
    throw Object.assign(new Error("Devnet hesabı okunamadı."), { status: 503 });
  }
  if (result.reason === "ZINCIRDE_YOK") return [404, { status: "not_found" }];
  if (result.status === "Redacted") return [200, { status: "redacted" }];
  return [200, {
    status: result.ok && result.rating === row.rating ? "verified" : "mismatch",
    onChainHashHex: result.onChainHashHex,
    computedHashHex: result.computedHashHex,
  }];
}

async function createReview(body) {
  const { sku, orderId, rating, text } = body;
  if (!hasSku(sku)) throw bad("bilinmeyen sku");
  if (typeof orderId !== "string" || !ORDER_RE.test(orderId)) throw bad("orderId 3-40 karakter (harf, rakam, - _) olmalı");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad("rating 1-5 tam sayı olmalı");
  if (typeof text !== "string") throw bad("text zorunlu");

  // Mağaza sipariş kaydı: "sipariş gerçek" imzası (attester) yalnızca geçerli, teslim edilmiş ve kodu doğru siparişe atılır.
  const order = checkOrder({ sku, orderId, code: body.code });
  if (!order.ok) return [403, { error: order.error, message: order.message }];

  const m = await moderate(text);
  if (!m.ok) return [422, { ok: false, reason: m.reason, flags: m.flags }];
  if (await db.getReview(sku, orderId)) return [409, { error: "DUPLICATE_ORDER", message: "bu sipariş için zaten yorum var" }];

  let r;
  try { r = await submitReview({ sku, orderId, rating, text }); }
  catch (e) { if (e.code === "DUPLICATE_ORDER") return [409, { error: "DUPLICATE_ORDER", message: e.message }]; throw e; }
  try {
    await db.saveReview({ sku, orderId, rating, text: r.text, saltHex: r.saltHex, commentHashHex: r.commentHashHex,
      reviewAddress: r.review, signature: r.signature, status: "Active", createdAt: new Date().toISOString() });
  } catch (e) {
    console.error("!!! DB YAZILAMADI, BU SATIRI KAYBETME:", JSON.stringify({ sku, orderId, text: r.text, saltHex: r.saltHex }));
    throw e;
  }
  return [201, { review: r.review, signature: r.signature }];
}

// Demo: müşterinin "fatura listesi" (gerçek sistemde bu bilgi müşterinin faturasında/e-postasında olur).
async function demoOrders(sku) {
  return Promise.all(listOrders(sku).map(async (o) => ({ ...o, reviewed: Boolean(await db.getReview(o.sku, o.orderId)) })));
}

async function adminRedact(body) {
  const { sku, orderId, reason } = body;
  if (!hasSku(sku)) throw bad("bilinmeyen sku");
  if (![1, 2, 3].includes(reason)) throw bad("reason 1, 2 veya 3 olmalı");
  if (!(await db.getReview(sku, orderId))) return [404, { error: "yorum DB'de yok" }];
  const onChain = await readReview({ sku, orderId });
  if (!onChain) return [404, { error: "yorum zincirde yok" }];
  if (onChain.status === "Redacted") return [409, { error: "ALREADY_REDACTED" }];
  const signature = await redactReview({ sku, orderId, reason });
  await db.redactLocal(sku, orderId);
  return [200, { signature }];
}

async function demoTamper(body) {
  const { sku, orderId, text } = body;
  if (typeof text !== "string") throw bad("text zorunlu");
  return (await db.tamperText(sku, orderId, text)) ? [200, { ok: true }] : [404, { error: "yorum DB'de yok" }];
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const parts = url.pathname.split("/").filter(Boolean);
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
      const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const file = path.resolve(PUBLIC, rel);
      if (file.startsWith(PUBLIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
        return res.end(fs.readFileSync(file));
      }
      if (url.pathname === "/") return send(res, 200, { name: "ProofReview API", docs: "bkz. CONTEXT.md" });
      return send(res, 404, { error: "yok" });
    }
    if (req.method === "GET" && url.pathname === "/api/products") return send(res, 200, await listProducts());
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "products" && parts[3] === "reviews") {
      if (!hasSku(parts[2])) return send(res, 404, { error: "bilinmeyen sku" });
      return send(res, 200, await listReviews(parts[2]));
    }
    const verification = url.pathname.match(/^\/api\/products\/([A-Za-z0-9_-]+)\/reviews\/([A-Za-z0-9_-]+)\/verify$/);
    if (req.method === "POST" && verification) {
      const [status, result] = await verifyCandidate(verification[1], verification[2], await readBody(req));
      return send(res, status, result);
    }
    if (req.method === "GET" && url.pathname === "/api/demo/orders") return send(res, 200, await demoOrders(url.searchParams.get("sku")));
    if (req.method === "POST" && url.pathname === "/api/reviews") { const [s, b] = await createReview(await readBody(req)); return send(res, s, b); }
    if (req.method === "POST" && url.pathname === "/api/admin/redact") { if (!isAdmin(req)) return send(res, 401, UNAUTHORIZED); const [s, b] = await adminRedact(await readBody(req)); return send(res, s, b); }
    if (req.method === "POST" && url.pathname === "/api/demo/tamper") { if (!isAdmin(req)) return send(res, 401, UNAUTHORIZED); const [s, b] = await demoTamper(await readBody(req)); return send(res, s, b); }
    return send(res, 404, { error: "yok" });
  } catch (e) {
    if (!e.status) console.error(e);
    return send(res, e.status ?? 500, { error: e.message ?? String(e) });
  }
});
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`Port ${PORT} dolu: eski sunucu hâlâ çalışıyor. Kapatmak için: pkill -f "src/server.mjs"`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`ProofReview sunucusu: http://${HOST}:${PORT}`);
  console.log(`Moderatör sayfası: http://${HOST}:${PORT}/?mod=1   parola: ${ADMIN_TOKEN}`);
});
