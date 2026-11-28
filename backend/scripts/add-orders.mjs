// Kullanım: node scripts/add-orders.mjs SKU-1010 [adet=8]
// Verilen ürün için yeni, teslim edilmiş demo siparişler ekler (data/orders.json). Zincire dokunmaz.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const [sku, countArg] = process.argv.slice(2);
if (!/^[A-Za-z0-9_-]+$/.test(sku ?? "")) { console.error("Kullanım: node scripts/add-orders.mjs SKU-1010 [adet]"); process.exit(1); }
const file = path.join(import.meta.dirname, "..", "data", "orders.json");
const orders = JSON.parse(fs.readFileSync(file, "utf8"));
const names = ["A. Yılmaz", "M. Demir", "E. Kaya", "S. Çelik", "B. Aydın", "Z. Şahin", "C. Arslan", "D. Koç", "F. Öztürk", "G. Polat"];
const n = Math.min(Math.max(Number(countArg) || 8, 1), names.length);
const tag = sku.replace(/\D/g, "") || "0";
const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const part = () => Array.from({ length: 4 }, () => abc[crypto.randomInt(abc.length)]).join("");
const ids = new Set(orders.map((o) => o.orderId));
let added = 0;
for (let i = 1; added < n; i++) {
  const orderId = `ORD-${tag}-${String(i).padStart(2, "0")}`;
  if (ids.has(orderId)) continue;
  orders.push({ orderId, sku, status: "delivered", code: `${part()}-${part()}`, customer: names[added], date: new Date().toISOString().slice(0, 10) });
  ids.add(orderId); added++;
}
fs.writeFileSync(file, JSON.stringify(orders, null, 2) + "\n");
console.log(`${sku} için ${added} yeni sipariş eklendi (toplam sipariş: ${orders.length}).`);
