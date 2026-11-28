// Basit bellek içi hız sınırı (sunucu yeniden başlayınca sıfırlanır). Kapatmak için: GUARD=off
const buckets = new Map();
const prune = (a, windowMs, now) => { while (a.length && now - a[0] >= windowMs) a.shift(); return a; };

export const enabled = () => process.env.GUARD !== "off";
// Olayı kaydeder, penceredeki toplam olay sayısını döndürür.
export function hit(key, windowMs) {
  const now = Date.now();
  const a = prune(buckets.get(key) ?? [], windowMs, now);
  a.push(now);
  buckets.set(key, a);
  return a.length;
}
// Kaydetmeden penceredeki olay sayısını okur.
export function count(key, windowMs) {
  const a = buckets.get(key);
  return a ? prune(a, windowMs, Date.now()).length : 0;
}
export const clear = (key) => buckets.delete(key);
// Arkada bir vekil sunucu (proxy) varsa TRUST_PROXY=1 ile X-Forwarded-For kullanılır; yoksa bu başlık taklit edilebilir.
export const clientIp = (req) =>
  (process.env.TRUST_PROXY === "1" && req.headers["x-forwarded-for"]?.split(",")[0].trim()) || req.socket.remoteAddress || "?";

setInterval(() => {
  const now = Date.now();
  for (const [k, a] of buckets) if (!a.length || now - a[a.length - 1] > 3_600_000) buckets.delete(k);
}, 60_000).unref();
