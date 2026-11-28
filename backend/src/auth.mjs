// Demo müşteri girişi (gösterim amaçlı). Müşteri, siparişinin takip kodunu girerek kendini ve siparişini bulur.
// Gerçek mağazada bunun yerine mağazanın kendi oturumu kullanılır; ProofReview'un bilmesi gereken tek şey
// "bu oturumdaki kişi bu siparişin sahibi" bilgisidir. Bu modül o sınırı temsil eder.
// Oturum bellekte tutulur, 8 saat geçerlidir, en fazla 500 oturum tutulur, sunucu yeniden başlayınca silinir.
import crypto from "node:crypto";
import { listOrders } from "./orders.mjs";

const TTL = 8 * 3600 * 1000;
const MAX_SESSIONS = 500;
const sessions = new Map(); // token -> { customer, exp }

// Takip kodu bu üründeki bir siparişe aitse oturum açar. Dönüş: { token, customer, orderId } | null
export function loginByCode(sku, code) {
  const wanted = String(code ?? "").trim().toUpperCase();
  if (typeof sku !== "string" || !sku || !wanted) return null;
  const order = listOrders(sku).find((o) => String(o.code).toUpperCase() === wanted);
  if (!order) return null;
  const now = Date.now();
  for (const [t, s] of sessions) if (s.exp < now) sessions.delete(t);
  while (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  const token = crypto.randomBytes(24).toString("hex");
  sessions.set(token, { customer: order.customer, exp: now + TTL });
  return { token, customer: order.customer, orderId: order.orderId };
}
export const logout = (token) => typeof token === "string" && sessions.delete(token);
export function customerOf(req) {
  const token = req.headers["x-session"];
  const s = typeof token === "string" ? sessions.get(token) : null;
  if (!s) return null;
  if (s.exp < Date.now()) { sessions.delete(token); return null; }
  return s.customer;
}
// Oturum açan müşteri siparişin sahibiyse takip kodunu sistem bilir (gerçek mağazada oturumun kendisi kanıttır).
// Dönüş: null (oturum yok / sipariş bulunamadı: normal kod kontrolü sürer) | { code } | { error }
export function ownedOrderCode(customer, sku, orderId) {
  if (!customer) return null;
  const order = listOrders().find((o) => o.orderId === orderId);
  if (!order || order.sku !== sku) return null;
  if (order.customer !== customer) return { error: { error: "ORDER_NOT_YOURS", message: "This order does not belong to your account." } };
  return { code: order.code };
}
