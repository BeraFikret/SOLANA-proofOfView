// ProofReview backend sunucusu. Çalıştır: cd backend && node src/server.mjs  (PORT, HOST ile değişir)
// Akış: moderasyon -> zincir (chain.mjs) -> veritabanı. Moderasyon ve DB için önce arkadaşların dosyaları
// (moderation.mjs, db.mjs) aranır, yoksa *.fallback.mjs kullanılır.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { checkOrder, listOrders, verifyOrder } from "./orders.mjs";
import { readProduct, readReview, submitReview, redactReview, verifyReview, verifyReviews, relayerLamports } from "./chain.mjs";
import * as guard from "./guard.mjs";
import * as auth from "./auth.mjs";
import * as links from "./links.mjs";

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
const UNAUTHORIZED = { error: "UNAUTHORIZED", message: "Moderator password is missing or wrong." };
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
  for await (const c of req) { size += c.length; if (size > 20_000) throw Object.assign(new Error("request body too large"), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { throw Object.assign(new Error("invalid JSON"), { status: 400 }); }
}
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

async function listProductsFresh() {
  return Promise.all(cfg.products.map(async (p) => {
    const s = await readProduct(p.sku);
    return { sku: p.sku, name: p.name, address: s.address, average: s.average, averageWithoutRedacted: s.averageWithoutRedacted,
      totalReviews: s.totalReviews, ratingCounts: s.ratingCounts, redactedCounts: s.redactedCounts };
  }));
}

// Herkese acik devnet RPC hiz siniri: urun listesi 20 sn onbellekte tutulur, yazma islemlerinden sonra tazelenir.
const prodCache = { at: 0, data: null, flight: null, last: new Map() };
async function listProducts() {
  if (prodCache.data && Date.now() - prodCache.at < 20_000) return prodCache.data;
  if (prodCache.flight) return prodCache.flight;
  prodCache.flight = (async () => {
    const results = await Promise.allSettled(cfg.products.map(async (p) => {
      const s = await readProduct(p.sku);
      return { sku: p.sku, name: p.name, address: s.address, average: s.average, averageWithoutRedacted: s.averageWithoutRedacted,
        totalReviews: s.totalReviews, ratingCounts: s.ratingCounts, redactedCounts: s.redactedCounts };
    }));
    const out = [];
    results.forEach((r, i) => {
      const sku = cfg.products[i].sku;
      if (r.status === "fulfilled") { prodCache.last.set(sku, r.value); out.push(r.value); }
      else if (prodCache.last.has(sku)) out.push(prodCache.last.get(sku)); // RPC hata verdi: son bilinen deger
    });
    if (!out.length) throw new Error("Devnet RPC su an cevap vermiyor, birkac saniye sonra tekrar dene.");
    prodCache.data = out; prodCache.at = results.every((r) => r.status === "fulfilled") ? Date.now() : Date.now() - 15_000;
    return out;
  })().finally(() => { prodCache.flight = null; });
  return prodCache.flight;
}

async function listReviews(sku, customer, linkOrder) {
  const rows = await db.getReviews(sku);
  const productAddress = cfg.products.find((p) => p.sku === sku)?.pda ?? null;
  const deleted = loadDeleted();
  const modlog = loadModLog();
  const owners = new Map(listOrders(sku).map((o) => [o.orderId, o.customer]));
  const batch = await verifyReviews(sku, rows.filter((r) => r.status !== "Redacted" && r.text && r.saltHex)); // tek RPC çağrısı
  const out = await Promise.all(rows.map(async (r) => {
    const base = { mine: (Boolean(customer) && owners.get(r.orderId) === customer) || r.orderId === linkOrder, orderId: r.orderId, rating: r.rating, createdAt: r.createdAt, signature: r.signature ?? null, reviewAddress: r.reviewAddress ?? null };
    if (deleted.has(`${sku}|${r.orderId}`)) return { ...base, text: null, status: "Deleted", verified: null };
    if (r.status === "Redacted" || !r.text || !r.saltHex) return { ...base, text: null, status: "Redacted", verified: null, redaction: redactionInfo(modlog, sku, r.orderId) };
    const v = batch.get(r.orderId) ?? { ok: false, reason: "ZINCIRDE_YOK" };
    if (v.status === "Redacted") return { ...base, text: null, status: "Redacted", verified: null, redaction: redactionInfo(modlog, sku, r.orderId) };
    // salt yalnızca yayında olan yorumda açılır: metin zaten herkese açık, kaldırılınca metin ve salt silinir.
    return { ...base, text: r.text, status: "Active", verified: v.ok, saltHex: r.saltHex, productAddress };
  }));
  return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function verifyCandidate(sku, orderId, body) {
  if (!hasSku(sku) || !ORDER_RE.test(orderId)) return [404, { status: "not_found" }];
  if (typeof body?.text !== "string" || Buffer.byteLength(body.text) > 9600) {
    throw bad("Candidate text is invalid or too large.");
  }
  const row = await db.getReview(sku, orderId);
  if (!row) return [404, { status: "not_found" }];
  if (row.status === "Redacted" || !row.saltHex) return [200, { status: "redacted" }];

  let result;
  try {
    result = await verifyReview({ sku, orderId, text: body.text, saltHex: row.saltHex });
  } catch (error) {
    if (error.code === "INVALID_REVIEW_ACCOUNT") return [409, { status: "invalid_account" }];
    throw Object.assign(new Error("Could not read the devnet account."), { status: 503 });
  }
  if (result.reason === "ZINCIRDE_YOK") return [404, { status: "not_found" }];
  if (result.status === "Redacted") return [200, { status: "redacted" }];
  return [200, {
    status: result.ok && result.rating === row.rating ? "verified" : "mismatch",
    onChainHashHex: result.onChainHashHex,
    computedHashHex: result.computedHashHex,
  }];
}

const LINK_MESSAGES = {
  used: "This link has already been used. Each link is for one review only.",
  expired: "This link has expired. Ask the store for a new one.",
  revoked: "This link was replaced by a newer one. Use the latest link in your e-mail.",
  pending: "A review is being submitted with this link right now. Try again in a few seconds.",
  unknown: "This link is not valid.",
};
const slug = (s) => String(s).toLocaleLowerCase("tr").replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u").replace(/[^a-z0-9]+/g, ".").replace(/^\.+|\.+$/g, "");

// Yorum hakkı: e-postadaki tek kullanımlık bağlantı (X-Review-Link). Bağlantı yorum yazılırken kilitlenir, yorum yazılınca tüketilir, yazılamazsa geri açılır.
async function createReview(body, ip, customer, linkToken) {
  if (typeof linkToken !== "string" || !linkToken) {
    if (process.env.LEGACY_CODES === "0") return [403, { error: "LINK_REQUIRED", message: "To write a review, use the single-use link in your order e-mail." }];
    return createReviewCore(body, ip, customer);
  }
  if (guard.enabled() && guard.count(`link:${ip}`, GUARD_WINDOW) >= 15) return [429, { error: "RATE_LIMITED", message: "Too many invalid link attempts. Try again in a few minutes." }];
  const claim = links.claim(linkToken);
  if (!claim.ok) { guard.hit(`link:${ip}`, GUARD_WINDOW); return [403, { error: `LINK_${claim.state.toUpperCase()}`, message: LINK_MESSAGES[claim.state] ?? LINK_MESSAGES.unknown }]; }
  const order = listOrders(claim.sku).find((o) => o.orderId === claim.orderId);
  if (!order) { links.release(linkToken); return [403, { error: "ORDER_UNKNOWN", message: "The order for this link could not be found." }]; }
  try {
    const result = await createReviewCore({ ...body, sku: claim.sku, orderId: claim.orderId, code: order.code }, ip, null);
    if (result[0] === 201) links.commit(linkToken); else links.release(linkToken);
    return result;
  } catch (error) { links.release(linkToken); throw error; }
}

async function createReviewCore(body, ip, customer) {
  const { sku, orderId, rating, text } = body;
  if (!hasSku(sku)) throw bad("unknown sku");
  if (typeof orderId !== "string" || !ORDER_RE.test(orderId)) throw bad("orderId must be 3-40 characters (letters, digits, - _)");
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw bad("rating must be an integer 1-5");
  if (typeof text !== "string") throw bad("text is required");

  // Mağaza sipariş kaydı: "sipariş gerçek" imzası (attester) yalnızca geçerli, teslim edilmiş ve kodu doğru siparişe atılır.
  const own = auth.ownedOrderCode(customer, sku, orderId);
  if (own?.error) return [403, own.error];
  if (!own && !customer && !body.code) return [403, { error: "LOGIN_REQUIRED", message: "You need to sign in before writing a review." }];
  const blocked = await orderGate(sku, orderId, own?.code ?? body.code, ip);
  if (blocked) return blocked;
  if (guard.enabled() && guard.hit(`submit:${ip}`, GUARD_WINDOW) > 20) {
    return [429, { error: "RATE_LIMITED", message: "Too many reviews submitted. Try again in a few minutes." }];
  }

  const m = await moderate(text);
  if (!m.ok) return [422, { ok: false, reason: m.reason, flags: m.flags }];
  if (await db.getReview(sku, orderId)) return [409, { error: "DUPLICATE_ORDER", message: "a review already exists for this order" }];

  try { // ücret cüzdanı neredeyse boşsa işlem yarıda hata vermesin, kullanıcıya açıkça söyle
    if ((await relayerLamports()) < 5_000_000) return [503, { error: "RELAYER_LOW", message: "The fee wallet is almost empty, so reviews cannot be written right now. (For the server owner: send devnet SOL to the relayer address.)" }];
  } catch { /* bakiye okunamazsa denemeyi zincire bırak */ }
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

// Moderatör kaldırma kayıtları (herkese açık): kim, hangi sebeple, ne zaman. Sebep kodu ayrıca zincirde de yazılıdır.
const MODLOG_FILE = path.join(import.meta.dirname, "..", ".local", "moderation-log.json");
const loadModLog = () => { try { return JSON.parse(fs.readFileSync(MODLOG_FILE, "utf8")); } catch { return {}; } };
const REASON_LABELS = { 1: "Profanity or insults", 2: "Personal data", 3: "Spam or irrelevant" };
const redactionInfo = (log, sku, orderId) => {
  const e = log[`${sku}|${orderId}`];
  return e ? { signature: e.signature ?? null, moderator: e.moderator, note: e.note, reasonLabel: REASON_LABELS[e.reason] ?? "Not specified", at: e.at } : null;
};

async function adminRedact(body) {
  const { sku, orderId, reason } = body;
  if (!hasSku(sku)) throw bad("unknown sku");
  if (![1, 2, 3].includes(reason)) throw bad("Choose a removal reason.");
  const moderator = typeof body.moderator === "string" ? body.moderator.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (moderator.length < 2 || moderator.length > 40) throw bad("Moderator name must be 2-40 characters.");
  if (note.length < 5 || note.length > 200) throw bad("Note must be 5-200 characters (visible to everyone).");
  if (!(await db.getReview(sku, orderId))) return [404, { error: "review not in DB" }];
  const onChain = await readReview({ sku, orderId });
  if (!onChain) return [404, { error: "review not on chain" }];
  if (onChain.status === "Redacted") return [409, { error: "ALREADY_REDACTED" }];
  const signature = await redactReview({ sku, orderId, reason });
  await db.redactLocal(sku, orderId);
  try {
    const log = loadModLog();
    log[`${sku}|${orderId}`] = { reason, moderator, note, at: new Date().toISOString(), signature };
    fs.mkdirSync(path.dirname(MODLOG_FILE), { recursive: true });
    fs.writeFileSync(MODLOG_FILE, JSON.stringify(log, null, 2));
  } catch { /* kayıt yazılamazsa kaldırma yine geçerli: sebep kodu zincirde duruyor */ }
  return [200, { signature }];
}

// ---- Hız sınırı ve sipariş kapısı ----
const GUARD_WINDOW = 10 * 60 * 1000;
// Sipariş + fatura kodu kontrolü. Aynı siparişe 5 hatalı kod, aynı IP'den 15 hatalı sipariş denemesi 10 dakika engellenir.
async function orderGate(sku, orderId, code, ip) {
  const failure = (o) => [o.error.startsWith("ORDER_SERVICE") ? 503 : 403, { error: o.error, message: o.message }];
  if (!guard.enabled()) { const o = await verifyOrder({ sku, orderId, code }); return o.ok ? null : failure(o); }
  const codeKey = `code:${sku}|${orderId}`, ipKey = `fail:${ip}`;
  if (guard.count(codeKey, GUARD_WINDOW) >= 5) return [429, { error: "TOO_MANY_ATTEMPTS", message: "Too many wrong code attempts for this order. Try again in 10 minutes." }];
  if (guard.count(ipKey, GUARD_WINDOW) >= 15) return [429, { error: "RATE_LIMITED", message: "Too many failed attempts. Try again in a few minutes." }];
  const o = await verifyOrder({ sku, orderId, code });
  if (o.ok) { guard.clear(codeKey); return null; }
  if (o.error.startsWith("ORDER_SERVICE")) return failure(o); // servis sorunu kullanıcının hatalı denemesi sayılmaz
  guard.hit(ipKey, GUARD_WINDOW);
  if (o.error === "ORDER_CODE_INVALID") guard.hit(codeKey, GUARD_WINDOW);
  return failure(o);
}

// ---- Yazarın kendi yorumunu silmesi (KVKK/GDPR "silinme hakkı") ----
// Sipariş no + fatura koduyla doğrulanır. Metin ve salt silinir; zincirdeki hash ve puan program gereği kalır
// (puan kimliksizdir, hash tek başına metni açığa çıkarmaz).
const DELETED_FILE = path.join(import.meta.dirname, "..", ".local", "deleted.json");
const loadDeleted = () => { try { return new Set(JSON.parse(fs.readFileSync(DELETED_FILE, "utf8"))); } catch { return new Set(); } };
function markDeleted(sku, orderId) {
  const set = loadDeleted();
  set.add(`${sku}|${orderId}`);
  fs.mkdirSync(path.dirname(DELETED_FILE), { recursive: true });
  fs.writeFileSync(DELETED_FILE, JSON.stringify([...set]));
}

async function deleteOwnReview(sku, orderId, body, ip, customer, linkToken) {
  if (!hasSku(sku) || !ORDER_RE.test(orderId)) return [404, { error: "NOT_FOUND", message: "There is no review for this order." }];
  if (process.env.ORDER_CHECK === "off") return [403, { error: "DISABLED", message: "Deletion is disabled while order checking is off." }];
  if (!linkToken && process.env.LEGACY_CODES === "0") return [403, { error: "LINK_REQUIRED", message: "To delete your review, use the link in your order e-mail." }];
  const linked = linkToken ? links.ownedOrder(linkToken, sku) : null;
  if (linkToken && linked !== orderId) return [403, { error: "ORDER_NOT_YOURS", message: "This link does not belong to this review." }];
  const own = linked ? { code: listOrders(sku).find((o) => o.orderId === orderId)?.code } : auth.ownedOrderCode(customer, sku, orderId);
  if (own?.error) return [403, own.error];
  const blocked = await orderGate(sku, orderId, own?.code ?? body?.code, ip);
  if (blocked) return blocked;
  const row = await db.getReview(sku, orderId);
  if (!row) return [404, { error: "NOT_FOUND", message: "There is no review for this order." }];
  if (loadDeleted().has(`${sku}|${orderId}`)) return [409, { error: "ALREADY_DELETED", message: "This review has already been deleted." }];
  if (row.status === "Redacted" || !row.text) return [409, { error: "ALREADY_GONE", message: "This review's text has already been removed." }];
  await db.redactLocal(sku, orderId);
  markDeleted(sku, orderId);
  return [200, { ok: true }];
}

// Giriş yapan demo müşterinin siparişleri (fatura kodu istemciye verilmez)
async function myOrders(customer, sku) {
  return Promise.all(listOrders(sku).filter((o) => o.customer === customer).map(async (o) =>
    ({ orderId: o.orderId, status: o.status, date: o.date, reviewed: Boolean(await db.getReview(o.sku, o.orderId)) })));
}

// Mağaza "sipariş teslim edildi" dediğinde çağrılır (yönetici anahtarı gerekir). Müşteriye tek kullanımlık bağlantı e-postası gider.
// Bağlantı yanıtta dönmez; yalnızca e-postada bulunur.
async function inviteReview(body, req) {
  const { sku, orderId } = body ?? {};
  if (!hasSku(sku) || !ORDER_RE.test(String(orderId ?? ""))) throw bad("sku and orderId are required.");
  const order = listOrders(sku).find((o) => o.orderId === orderId);
  if (!order) return [404, { error: "ORDER_UNKNOWN", message: "No such order." }];
  if (order.status !== "delivered") return [409, { error: "NOT_DELIVERED", message: "The order has not been delivered yet, so no invitation is sent." }];
  if (await db.getReview(sku, orderId)) return [409, { error: "ALREADY_REVIEWED", message: "A review has already been written for this order." }];
  const { token, expiresAt } = links.issue({ sku, orderId });
  const origin = process.env.LINK_BASE_URL || `http://${req.headers.host ?? "localhost:3000"}`;
  const link = `${origin}/?sku=${encodeURIComponent(sku)}#t=${token}`;
  const to = order.email || `${slug(order.customer)}@example.com`;
  const product = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "public", "catalog.json"), "utf8"))[sku]?.name; } catch { return null; } })() ?? cfg.products.find((p) => p.sku === sku)?.name ?? sku;
  const hours = Number(process.env.LINK_TTL_HOURS) || 72;
  links.sendMail({ to, sku, orderId, link, subject: `You can review your ${product} order`,
    body: `Hello ${order.customer},\n\nYour ${product} order (${orderId}) has been delivered. Use the single-use link below to share your experience:\n\n${link}\n\n• The link only works for your order and is for a single review.\n• It expires if unused within ${hours} hours.\n• Your review is sealed on-chain; you can delete your own review later if you wish.` });
  return [200, { sent: true, to, expiresAt }];
}

async function demoTamper(body) {
  const { sku, orderId, text } = body;
  if (typeof text !== "string") throw bad("text is required");
  return (await db.tamperText(sku, orderId, text)) ? [200, { ok: true }] : [404, { error: "review not in DB" }];
}

function catalogName(sku) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "public", "catalog.json"), "utf8"))[sku]?.name; } catch { return undefined; } }

const server = http.createServer(async (req, res) => {
  if (req.method === "POST") res.on("finish", () => { prodCache.at = 0; });
  const url = new URL(req.url, "http://x");
  const parts = url.pathname.split("/").filter(Boolean);
  const ip = guard.clientIp(req);
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (url.pathname.startsWith("/api/") && guard.enabled() && guard.hit(`api:${ip}`, 60_000) > 300) {
      return send(res, 429, { error: "RATE_LIMITED", message: "Too many requests. Wait a moment and try again." });
    }
    if (req.method === "GET" && !url.pathname.startsWith("/api/")) {
      const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const file = path.resolve(PUBLIC, rel);
      if (file.startsWith(PUBLIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream" });
        return res.end(fs.readFileSync(file));
      }
      if (url.pathname === "/") return send(res, 200, { name: "ProofReview API", docs: "bkz. CONTEXT.md" });
      return send(res, 404, { error: "unknown product" });
    }
    if (req.method === "GET" && url.pathname === "/api/products") return send(res, 200, await listProducts());
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "products" && parts[3] === "reviews") {
      if (!hasSku(parts[2])) return send(res, 404, { error: "unknown sku" });
      return send(res, 200, await listReviews(parts[2], auth.customerOf(req), links.ownedOrder(req.headers["x-review-link"], parts[2])));
    }
    const verification = url.pathname.match(/^\/api\/products\/([A-Za-z0-9_-]+)\/reviews\/([A-Za-z0-9_-]+)\/verify$/);
    if (req.method === "POST" && verification) {
      const [status, result] = await verifyCandidate(verification[1], verification[2], await readBody(req));
      return send(res, status, result);
    }
    if (req.method === "POST" && url.pathname === "/api/demo/login") {
      const b = await readBody(req);
      if (guard.enabled() && guard.count(`login:${ip}`, GUARD_WINDOW) >= 10) return send(res, 429, { error: "RATE_LIMITED", message: "Too many failed sign-in attempts. Try again in a few minutes." });
      const session = auth.loginByCode(b?.sku, b?.code);
      if (!session) { guard.hit(`login:${ip}`, GUARD_WINDOW); return send(res, 404, { error: "CODE_INVALID", message: "This tracking code was not found. Check the code and try again." }); }
      return send(res, 200, session);
    }
    if (req.method === "POST" && url.pathname === "/api/demo/logout") { auth.logout(req.headers["x-session"]); return send(res, 200, { ok: true }); }
    if (req.method === "GET" && url.pathname === "/api/me/orders") {
      const customer = auth.customerOf(req);
      return customer ? send(res, 200, await myOrders(customer, url.searchParams.get("sku"))) : send(res, 401, { error: "LOGIN_REQUIRED", message: "No session, or it has expired." });
    }
    if (req.method === "POST" && url.pathname === "/api/admin/review-invite") {
      if (!links.isAdmin(req)) return send(res, 401, { error: "ADMIN_REQUIRED", message: "Admin key required." });
      const [s, b] = await inviteReview(await readBody(req), req); return send(res, s, b);
    }
    if (req.method === "GET" && url.pathname === "/api/admin/mailbox") {
      if (!links.isAdmin(req)) return send(res, 401, { error: "ADMIN_REQUIRED", message: "Admin key required." });
      return send(res, 200, links.listMail());
    }
    if (req.method === "GET" && url.pathname === "/api/review-links/peek") {
      if (guard.enabled() && guard.count(`link:${ip}`, GUARD_WINDOW) >= 15) return send(res, 429, { error: "RATE_LIMITED", message: "Too many invalid link attempts. Try again in a few minutes." });
      const info = links.peek(req.headers["x-review-link"]);
      if (info.state === "unknown") guard.hit(`link:${ip}`, GUARD_WINDOW);
      const productName = info.sku ? catalogName(info.sku) ?? cfg.products.find((p) => p.sku === info.sku)?.name ?? info.sku : undefined;
      return send(res, 200, { state: info.state, sku: info.sku, orderId: info.orderId, productName, expiresAt: info.expiresAt, message: LINK_MESSAGES[info.state] });
    }
    const deletion = url.pathname.match(/^\/api\/products\/([A-Za-z0-9_-]+)\/reviews\/([A-Za-z0-9_-]+)\/delete$/);
    if (req.method === "POST" && deletion) { const [s, b] = await deleteOwnReview(deletion[1], deletion[2], await readBody(req), ip, auth.customerOf(req), req.headers["x-review-link"]); return send(res, s, b); }
    if (req.method === "GET" && url.pathname === "/api/demo/orders") return send(res, 200, await demoOrders(url.searchParams.get("sku")));
    if (req.method === "POST" && url.pathname === "/api/reviews") { const [s, b] = await createReview(await readBody(req), ip, auth.customerOf(req), req.headers["x-review-link"]); return send(res, s, b); }
    if (req.method === "POST" && url.pathname === "/api/admin/redact") { if (!isAdmin(req)) return send(res, 401, UNAUTHORIZED); const [s, b] = await adminRedact(await readBody(req)); return send(res, s, b); }
    if (req.method === "POST" && url.pathname === "/api/demo/tamper") { if (!isAdmin(req)) return send(res, 401, UNAUTHORIZED); const [s, b] = await demoTamper(await readBody(req)); return send(res, s, b); }
    return send(res, 404, { error: "unknown product" });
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
