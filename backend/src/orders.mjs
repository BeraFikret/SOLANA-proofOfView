// Mağazanın sipariş sistemini temsil eden demo modülü (data/orders.json).
// Gerçek sistemde bu bilgiyi mağazanın sipariş/e-fatura sistemi verir. Burada "sipariş gerçek" imzasını (attester)
// yalnızca checkOrder() onay verirse zincire yazmaya izin veriyoruz. Test için: ORDER_CHECK=off
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const FILE = path.join(import.meta.dirname, "..", "data", "orders.json");
const load = () => JSON.parse(fs.readFileSync(FILE, "utf8"));
const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const no = (error, message) => ({ ok: false, error, message });

export const listOrders = (sku) => load().filter((o) => !sku || o.sku === sku);

// Sırayla: sipariş var mı -> bu ürüne mi ait -> fatura kodu doğru mu -> teslim edilmiş mi
export function checkOrder({ sku, orderId, code }) {
  if (process.env.ORDER_CHECK === "off") return { ok: true };
  const order = load().find((o) => o.orderId === orderId);
  if (!order) return no("ORDER_NOT_FOUND", "This order is not in the store records.");
  if (order.sku !== sku) return no("ORDER_SKU_MISMATCH", "This order does not belong to this product.");
  if (typeof code !== "string" || !same(code.trim().toUpperCase(), order.code)) return no("ORDER_CODE_INVALID", "The invoice verification code is wrong.");
  if (order.status !== "delivered") return no("ORDER_NOT_ELIGIBLE", "This order is not eligible for a review (cancelled or not yet delivered).");
  return { ok: true, order };
}

// ---- Mağaza servisi (ORDER_SOURCE=merchant) ----
// Sipariş doğrulamasını ProofReview değil mağazanın kendi sistemi yapar ve cevabını ed25519 ile imzalar.
// Sunucu yalnızca imzayı (mağazanın public key'i ile), istek eşleşmesini (nonce, sipariş, ürün) ve tazeliği (60 sn) doğrular.
// Varsayılan (ORDER_SOURCE yok): yerel data/orders.json. Ortam: MERCHANT_URL, MERCHANT_PUBLIC_KEY_FILE
const LOCAL_DIR = path.join(import.meta.dirname, "..", ".local");
const MESSAGES = {
  ORDER_NOT_FOUND: "This order is not in the store records.",
  ORDER_SKU_MISMATCH: "This order does not belong to this product.",
  ORDER_CODE_INVALID: "The invoice verification code is wrong.",
  ORDER_NOT_ELIGIBLE: "This order is not eligible for a review (cancelled or not yet delivered).",
};
// İmzalanan metin: alan sırası sabit, belirsizlik yok.
export const canonical = (p) => JSON.stringify([p.orderId, p.sku, p.eligible, p.status ?? null, p.reason ?? null, p.nonce, p.issuedAt]);

export async function verifyOrder({ sku, orderId, code }) {
  if (process.env.ORDER_CHECK === "off") return { ok: true };
  if (process.env.ORDER_SOURCE !== "merchant") return checkOrder({ sku, orderId, code });

  let publicKey;
  try { publicKey = crypto.createPublicKey(fs.readFileSync(process.env.MERCHANT_PUBLIC_KEY_FILE ?? path.join(LOCAL_DIR, "merchant-public.pem"))); }
  catch { return no("ORDER_SERVICE_NOKEY", "The store's public key file was not found. Run node scripts/merchant-mock.mjs first."); }

  const nonce = crypto.randomBytes(16).toString("hex");
  let body;
  try {
    const res = await fetch(`${process.env.MERCHANT_URL ?? "http://127.0.0.1:4000"}/api/verify-order`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sku, orderId, code: typeof code === "string" ? code : "", nonce }),
      signal: AbortSignal.timeout(5000),
    });
    body = await res.json();
  } catch { return no("ORDER_SERVICE_DOWN", "Cannot reach the store order service. Try again shortly."); }

  const p = body?.payload;
  let valid = false;
  try { valid = Boolean(p) && typeof body.signature === "string" && crypto.verify(null, Buffer.from(canonical(p)), publicKey, Buffer.from(body.signature, "base64")); } catch { valid = false; }
  if (!valid) return no("ORDER_SERVICE_BAD_SIGNATURE", "The store response signature could not be verified; the order was not accepted.");
  if (p.nonce !== nonce || p.orderId !== orderId || p.sku !== sku || Math.abs(Date.now() - p.issuedAt) > 60_000) {
    return no("ORDER_SERVICE_BAD_SIGNATURE", "The store response does not match this request or is stale; the order was not accepted.");
  }
  if (p.eligible === true) return { ok: true, order: { status: p.status } };
  return no(p.reason in MESSAGES ? p.reason : "ORDER_NOT_ELIGIBLE", MESSAGES[p.reason] ?? "Order could not be verified.");
}
