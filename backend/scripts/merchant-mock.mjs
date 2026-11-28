// Mağaza sipariş servisi (taklit): kendi anahtarıyla imzalı yanıt verir. Çalıştır: node scripts/merchant-mock.mjs
// ProofReview sunucusu bunu şöyle kullanır: ORDER_SOURCE=merchant node src/server.mjs
// Gerçekte bu servis mağazanın e-ticaret/e-fatura sistemidir; ProofReview onun yalnızca imzalı cevabına güvenir.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { checkOrder, canonical } from "../src/orders.mjs";

const DIR = path.join(import.meta.dirname, "..", ".local");
const KEY = path.join(DIR, "merchant-key.pem"), PUB = path.join(DIR, "merchant-public.pem");
const PORT = Number(process.env.MERCHANT_PORT ?? 4000);

if (!fs.existsSync(KEY) || !fs.existsSync(PUB)) {
  fs.mkdirSync(DIR, { recursive: true });
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  fs.writeFileSync(KEY, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  fs.writeFileSync(PUB, publicKey.export({ type: "spki", format: "pem" }));
  console.log("Yeni mağaza anahtarı üretildi:", DIR);
}
const privateKey = crypto.createPrivateKey(fs.readFileSync(KEY));

const server = http.createServer((req, res) => {
  const reply = (status, obj) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
  if (req.method === "GET" && req.url === "/api/public-key") { res.writeHead(200, { "Content-Type": "text/plain" }); return res.end(fs.readFileSync(PUB)); }
  if (req.method !== "POST" || req.url !== "/api/verify-order") return reply(404, { error: "yok" });
  let raw = "";
  req.on("data", (c) => { raw += c; if (raw.length > 4096) req.destroy(); });
  req.on("end", () => {
    let b; try { b = JSON.parse(raw); } catch { return reply(400, { error: "geçersiz JSON" }); }
    if (typeof b.sku !== "string" || typeof b.orderId !== "string" || !/^[a-f0-9]{8,64}$/.test(b.nonce ?? "")) return reply(400, { error: "sku, orderId, nonce gerekli" });
    const r = checkOrder({ sku: b.sku, orderId: b.orderId, code: b.code });
    const payload = { orderId: b.orderId, sku: b.sku, eligible: r.ok, status: r.ok ? r.order?.status ?? "delivered" : null, reason: r.ok ? null : r.error, nonce: b.nonce, issuedAt: Date.now() };
    const signature = crypto.sign(null, Buffer.from(canonical(payload)), privateKey).toString("base64");
    console.log(`${new Date().toLocaleTimeString()} ${b.orderId} -> ${r.ok ? "UYGUN (imzalandı)" : r.error}`);
    reply(200, { payload, signature });
  });
});
server.on("error", (e) => { console.error(e.code === "EADDRINUSE" ? `Port ${PORT} dolu: bir mağaza servisi zaten çalışıyor olabilir.` : e.message); process.exit(1); });
server.listen(PORT, "127.0.0.1", () => console.log(`Mağaza sipariş servisi (taklit): http://127.0.0.1:${PORT}`));
