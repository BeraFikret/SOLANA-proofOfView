// Sipariş doğrulama sınaması: node scripts/orders-test.mjs
import { checkOrder } from "../src/orders.mjs";
const cases = [
  [{ sku: "SKU-1001", orderId: "DEMO-1001", code: "K7M2-9QXA" }, true],
  [{ sku: "SKU-1001", orderId: "DEMO-1001", code: " k7m2-9qxa " }, true],            // boşluk ve küçük harf toleransı
  [{ sku: "SKU-1001", orderId: "ORD-9999", code: "K7M2-9QXA" }, "ORDER_NOT_FOUND"],   // uydurma sipariş
  [{ sku: "SKU-1002", orderId: "DEMO-1001", code: "K7M2-9QXA" }, "ORDER_SKU_MISMATCH"],// başka ürünün siparişi
  [{ sku: "SKU-1001", orderId: "DEMO-1001", code: "YANLIS-KOD" }, "ORDER_CODE_INVALID"],
  [{ sku: "SKU-1001", orderId: "DEMO-1001" }, "ORDER_CODE_INVALID"],                  // kod yok
  [{ sku: "SKU-1001", orderId: "DEMO-1009", code: "Q1NF-6DXT" }, "ORDER_NOT_ELIGIBLE"],// iptal edilmiş
  [{ sku: "SKU-1001", orderId: "DEMO-1010", code: "G7HC-92WE" }, "ORDER_NOT_ELIGIBLE"],// kargoda, teslim edilmemiş
];
let fails = 0;
for (const [input, want] of cases) {
  const r = checkOrder(input), got = r.ok ? true : r.error;
  if (got !== want) { fails++; console.log("HATA:", JSON.stringify(input), "beklenen", want, "gelen", got); }
}
console.log(fails === 0 ? `SİPARİŞ TESTİ OK (${cases.length} durum)` : `${fails} HATA`);
process.exit(fails ? 1 : 0);
