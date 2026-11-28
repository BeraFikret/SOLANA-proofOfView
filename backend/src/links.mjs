// Tek kullanımlık yorum bağlantıları (kargo/fatura kodu yerine).
// Mağaza siparişi "teslim edildi" yapınca müşterinin e-postasına tek kullanımlık, süreli bir bağlantı gider.
// Bağlantıyı açan kişi o siparişin sahibi sayılır: yorum yazabilir (bir kez) ve kendi yorumunu silebilir.
// Güvenlik: 256 bit rastgele anahtar, diskte yalnızca SHA-256 özeti saklanır, süreli (varsayılan 72 saat),
// aynı sipariş için yeni bağlantı eskisini geçersiz kılar, yorum yazılırken bağlantı "beklemede" kilitlenir (aynı anda iki kullanım olmaz).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DIR = path.join(import.meta.dirname, "..", ".local");
const LINKS_FILE = path.join(DIR, "review-links.json");
const MAIL_FILE = path.join(DIR, "mailbox.json");
const TTL_MS = (Number(process.env.LINK_TTL_HOURS) || 72) * 3600 * 1000;
const PENDING_MS = 2 * 60 * 1000;          // yorum gönderimi bu süreden uzun sürerse kilit düşer
const DELETE_WINDOW_MS = 30 * 24 * 3600 * 1000; // yorum yazıldıktan sonra silme hakkı süresi
const sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
const read = (file, fallback) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return fallback; } };
const write = (file, data) => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); };

// Yönetici (mağaza paneli) yetkisi: ADMIN_TOKEN ya da .local/admin-token.txt ile aynı anahtar
export function isAdmin(req) {
  const expected = process.env.ADMIN_TOKEN || (() => { try { return fs.readFileSync(path.join(DIR, "admin-token.txt"), "utf8").trim(); } catch { return null; } })();
  const given = req.headers["x-admin-token"];
  if (!expected || typeof given !== "string") return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function effective(rec, now = Date.now()) {
  if (rec.state === "revoked") return "revoked";
  if (rec.state === "used") return now > rec.usedAt + DELETE_WINDOW_MS ? "used_closed" : "used";
  if (now > rec.expiresAt) return "expired";
  if (rec.state === "pending" && now - rec.stateAt < PENDING_MS) return "pending";
  return "valid";
}

// Yeni bağlantı üretir; aynı siparişin açık eski bağlantıları geçersiz olur. Dönüş: { token, expiresAt }
export function issue({ sku, orderId }) {
  const all = read(LINKS_FILE, {});
  const now = Date.now();
  for (const rec of Object.values(all)) {
    if (rec.sku === sku && rec.orderId === orderId && rec.state !== "used" && rec.state !== "revoked") rec.state = "revoked";
  }
  const token = crypto.randomBytes(32).toString("base64url");
  all[sha(token)] = { sku, orderId, createdAt: now, expiresAt: now + TTL_MS, state: "unused", stateAt: now };
  write(LINKS_FILE, all);
  return { token, expiresAt: now + TTL_MS };
}

// Yalnızca bakar, bir şeyi tüketmez. Dönüş: { state: valid|pending|used|expired|revoked|unknown, sku?, orderId?, expiresAt? }
export function peek(token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return { state: "unknown" };
  const rec = read(LINKS_FILE, {})[sha(token)];
  if (!rec) return { state: "unknown" };
  const state = effective(rec);
  return { state: state === "used_closed" ? "used" : state, sku: rec.sku, orderId: rec.orderId, expiresAt: rec.expiresAt };
}

// Yorum yazmadan önce bağlantıyı kilitler (beklemede). Dönüş: { ok, state, sku?, orderId? }
export function claim(token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return { ok: false, state: "unknown" };
  const all = read(LINKS_FILE, {});
  const rec = all[sha(token)];
  if (!rec) return { ok: false, state: "unknown" };
  const state = effective(rec);
  if (state !== "valid") return { ok: false, state: state === "used_closed" ? "used" : state };
  rec.state = "pending"; rec.stateAt = Date.now();
  write(LINKS_FILE, all);
  return { ok: true, state: "pending", sku: rec.sku, orderId: rec.orderId };
}
function setState(token, from, to, extra = {}) {
  const all = read(LINKS_FILE, {});
  const rec = all[sha(token)];
  if (!rec || rec.state !== from) return false;
  Object.assign(rec, { state: to, stateAt: Date.now() }, extra);
  write(LINKS_FILE, all);
  return true;
}
export const commit = (token) => setState(token, "pending", "used", { usedAt: Date.now() }); // yorum yazıldı: bağlantı tüketildi
export const release = (token) => setState(token, "pending", "unused");                     // yorum yazılamadı: bağlantı geri açıldı

// Bu bağlantı, bu üründe yorumu yazılmış hangi siparişin sahibi? (kendi yorumunu göstermek ve silmek için)
export function ownedOrder(token, sku) {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return null;
  const rec = read(LINKS_FILE, {})[sha(token)];
  return rec && rec.sku === sku && effective(rec) === "used" ? rec.orderId : null;
}

// ---- Demo gelen kutusu: gerçek e-posta servisi yerine gönderilen iletiler burada tutulur ----
export function sendMail({ to, subject, body, link, sku, orderId }) {
  const box = read(MAIL_FILE, []);
  box.push({ to, subject, body, link, sku, orderId, sentAt: new Date().toISOString() });
  write(MAIL_FILE, box.slice(-200));
}
export const listMail = () => read(MAIL_FILE, []).slice().reverse();
