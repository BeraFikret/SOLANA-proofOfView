// Zincir modülünü dener. Varsayılan: sadece okur. --write: yeni bir test yorumu yazar ve kaldırır.
import fs from "node:fs";
import path from "node:path";
import { readProduct, readReview, verifyReview, submitReview, redactReview, REDACTION } from "../src/chain.mjs";

const SKU = "SKU-1001";
const first = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", ".local", "first-review.json"), "utf8"));
const show = (t, v) => console.log(`\n== ${t}\n`, v);

show("Ürün sayaçları", await readProduct(SKU));
show("Zincirdeki ilk yorum", await readReview({ sku: SKU, orderId: "demo-0001" }));
show("Doğrulama (orijinal metin) -> ok:true olmalı",
  await verifyReview({ sku: SKU, orderId: "demo-0001", text: first.text, saltHex: first.saltHex }));
show("Doğrulama (kurcalanmış metin) -> ok:false olmalı",
  await verifyReview({ sku: SKU, orderId: "demo-0001", text: first.text.replace("kaliteli", "berbat"), saltHex: first.saltHex }));

if (process.argv.includes("--write")) {
  const orderId = `test-${Date.now()}`;
  const w = await submitReview({ sku: SKU, orderId, rating: 2, text: "Test yorumu, kaldırılacak." });
  show("Yeni yorum yazıldı", { signature: w.signature, review: w.review });
  show("Doğrulama (yeni yorum) -> ok:true", await verifyReview({ sku: SKU, orderId, text: w.text, saltHex: w.saltHex }));
  show("Kaldırma imzası", await redactReview({ sku: SKU, orderId, reason: REDACTION.KUFUR_HAKARET }));
  show("Kaldırılmış yorum -> status:Redacted", await readReview({ sku: SKU, orderId }));
  show("Ürün sayaçları (redactedCounts arttı)", await readProduct(SKU));
}
