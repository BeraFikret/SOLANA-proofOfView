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
  if (!order) return no("ORDER_NOT_FOUND", "Bu sipariş mağaza kayıtlarında yok.");
  if (order.sku !== sku) return no("ORDER_SKU_MISMATCH", "Bu sipariş bu ürüne ait değil.");
  if (typeof code !== "string" || !same(code.trim().toUpperCase(), order.code)) return no("ORDER_CODE_INVALID", "Fatura doğrulama kodu hatalı.");
  if (order.status !== "delivered") return no("ORDER_NOT_ELIGIBLE", "Bu sipariş yorum için uygun değil (iptal edilmiş ya da henüz teslim edilmemiş).");
  return { ok: true, order };
}
