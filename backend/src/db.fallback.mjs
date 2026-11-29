// Basit varsayılan veri deposu (JSON dosyası). backend/src/db.mjs varsa sunucu onu kullanır.
// Satır: { sku, orderId, rating, text|null, saltHex|null, commentHashHex, reviewAddress, signature, status, createdAt }
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(import.meta.dirname, "..", ".local", "db.json");
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, "utf8")); } catch { return []; } };
const save = (rows) => { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(rows, null, 2)); };
const same = (sku, orderId) => (r) => r.sku === sku && r.orderId === orderId;

export async function saveReview(row) {
  const rows = load();
  if (rows.some(same(row.sku, row.orderId))) throw new Error("DB: a record already exists for this order");
  rows.push(row);
  save(rows);
}
export async function getReviews(sku) { return load().filter((r) => r.sku === sku); }
export async function getReview(sku, orderId) { return load().find(same(sku, orderId)) ?? null; }
export async function redactLocal(sku, orderId) {
  const rows = load();
  const r = rows.find(same(sku, orderId));
  if (!r) return false;
  r.status = "Redacted"; r.text = null; r.saltHex = null;
  save(rows);
  return true;
}
export async function tamperText(sku, orderId, newText) {
  const rows = load();
  const r = rows.find(same(sku, orderId));
  if (!r) return false;
  r.text = newText;
  save(rows);
  return true;
}
