// Tarayıcıda bağımsız doğrulama: hash'i bu sayfa kendi hesaplar (WebCrypto), zincirdeki değeri
// ProofReview sunucusuna hiç sormadan doğrudan Solana devnet RPC'sinden okur.
// Sunucudan yalnızca yorum metni, salt ve hesap adresi gelir; "doğru" kararını sunucu vermez.
const RPC = "https://api.devnet.solana.com";
const PROGRAM_ID = "DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo";

const enc = new TextEncoder();
const toHex = (u8) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
const sha256 = async (u8) => new Uint8Array(await crypto.subtle.digest("SHA-256", u8));
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58(u8) {
  let n = 0n;
  for (const b of u8) n = n * 256n + BigInt(b);
  let s = "";
  while (n > 0n) { s = B58[Number(n % 58n)] + s; n /= 58n; }
  for (const b of u8) { if (b === 0) s = "1" + s; else break; }
  return s;
}

// hash = SHA-256( "proofreview:v1:" || u32BE(bayt uzunluğu) || metin || reviewPDA(base58) || salt )
export async function commentHashHex(text, reviewAddress, saltHex) {
  const t = enc.encode(text.trim().normalize("NFC"));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, t.length, false);
  return toHex(await sha256(concat([enc.encode("proofreview:v1:"), len, t, enc.encode(reviewAddress), fromHex(saltHex)])));
}

async function readAccount(address) {
  let res;
  try {
    res = await fetch(RPC, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [address, { encoding: "base64", commitment: "confirmed" }] }),
    });
  } catch { throw new Error("Devnet RPC'ye tarayıcıdan ulaşılamıyor."); }
  const json = await res.json();
  if (json.error) throw new Error("Devnet RPC hatası: " + (json.error.message ?? "bilinmiyor"));
  const v = json.result?.value;
  if (!v) return null;
  return { owner: v.owner, data: Uint8Array.from(atob(v.data[0]), (c) => c.charCodeAt(0)) };
}

// ReviewAccount: 8 kimlik | product(32) | rating(1) | tags(4) | commentHash(32) | status(1) | ...
export async function verifyInBrowser({ text, saltHex, reviewAddress, productAddress, rating }) {
  if (!text || !saltHex || !reviewAddress) throw new Error("Bu yorum için doğrulama verisi yok.");
  const [computed, account, disc] = await Promise.all([
    commentHashHex(text, reviewAddress, saltHex),
    readAccount(reviewAddress),
    sha256(enc.encode("account:ReviewAccount")),
  ]);
  if (!account) return { notFound: true };
  const d = account.data;
  if (d.length < 96) throw new Error("Hesap verisi beklenenden kısa.");
  const onChainHashHex = toHex(d.subarray(45, 77));
  const onChainRating = d[40];
  const redacted = d[77] !== 0;
  const checks = [
    ["Hesabın sahibi ProofReview programı", account.owner === PROGRAM_ID],
    ["Hesap türü ReviewAccount", toHex(d.subarray(0, 8)) === toHex(disc.subarray(0, 8))],
    ...(productAddress ? [["Hesap bu ürüne ait", base58(d.subarray(8, 40)) === productAddress]] : []),
    ["Zincirdeki puan ekrandakiyle aynı", onChainRating === rating],
    ["Zincirdeki hash = tarayıcıda hesaplanan hash", onChainHashHex === computed],
  ];
  return { redacted, computedHashHex: computed, onChainHashHex, onChainRating, checks, ok: checks.every((c) => c[1]) };
}

export function renderProof(node, result) {
  node.replaceChildren();
  node.hidden = false;
  const title = document.createElement("strong");
  const ok = result.ok && !result.redacted;
  title.textContent = result.redacted ? "Zincirde kaldırılmış" : ok ? "Bağımsız doğrulama başarılı" : "Bağımsız doğrulama BAŞARISIZ: metin zincirdekiyle uyuşmuyor";
  title.dataset.tone = ok ? "ok" : "bad";
  node.append(title);
  for (const [label, pass] of result.checks) {
    const line = document.createElement("div");
    line.textContent = `${pass ? "✓" : "✗"} ${label}`;
    line.dataset.tone = pass ? "ok" : "bad";
    node.append(line);
  }
  for (const [label, hash] of [["Zincirden okunan hash (RPC)", result.onChainHashHex], ["Tarayıcıda hesaplanan hash (SHA-256)", result.computedHashHex]]) {
    const line = document.createElement("div");
    const code = document.createElement("code");
    line.textContent = label;
    code.textContent = hash;
    line.append(code);
    node.append(line);
  }
  const foot = document.createElement("small");
  foot.textContent = "Hesaplama bu sekmede yapıldı; sunucu yalnızca metni ve salt'ı verdi, kararı vermedi.";
  node.append(foot);
}
