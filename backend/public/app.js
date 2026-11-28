const sku = new URLSearchParams(location.search).get("sku") ?? "SKU-1001"; // ?sku=SKU-1005 ile başka bir ürüne bakılır
document.querySelector("#sku-label").textContent = sku;
import { verifyInBrowser, renderProof, readProductStats, renderChainCheck } from "./verify-browser.js";
const reviewsPath = `/api/products/${sku}/reviews`;
const modMode = new URLSearchParams(location.search).has("mod"); // ?mod=1 -> moderatör ve saldırı düğmeleri
const moderationReasons = {
  KUFUR_HAKARET: "küfür veya hakaret içeriyor",
  KISISEL_VERI: "kişisel veri içeriyor (telefon, TC kimlik, IBAN, e-posta)",
  SPAM_ALAKASIZ: "spam, bağlantı, boş veya aşırı uzun",
};
const explorer = (kind, id) => `https://explorer.solana.com/${kind}/${encodeURIComponent(id)}?cluster=devnet`;

const form = document.querySelector("#review-form");
const submit = form.querySelector('button[type="submit"]');
const formFeedback = document.querySelector("#form-feedback");
const reviewList = document.querySelector("#review-list");
const listFeedback = document.querySelector("#review-list-status");
const template = document.querySelector("#review-template");
const orderField = form.elements.orderId;
const codeField = form.elements.code;
const orderList = document.querySelector("#demo-orders");
const orderStatus = { delivered: "Teslim edildi", cancelled: "İptal edildi", shipped: "Kargoda" };
const productStats = document.querySelector("#product-stats");
if (modMode) { // ?mod=1: moderatör parolası alanı (parola sunucu terminalinde yazar)
  const label = document.createElement("label");
  label.className = "mod-token";
  label.append("Moderatör parolası ");
  const input = document.createElement("input");
  input.type = "password"; input.autocomplete = "off"; input.placeholder = "sunucu terminalindeki parola";
  try { input.value = sessionStorage.getItem("proofreview-admin") ?? ""; } catch { /* önbellek yoksa boş kalır */ }
  input.addEventListener("input", () => { try { sessionStorage.setItem("proofreview-admin", input.value.trim()); } catch { /* yoksay */ } });
  label.append(input);
  productStats.before(label);
}

const labels = {
  verified: ["Doğrulandı", "success"],
  mismatch: ["İçerik uyuşmuyor", "error"],
  not_found: ["Beklenen yorum hesabı bulunamadı.", "pending"],
  invalid_account: ["Yorum hesabı beklenen program veya ürünle eşleşmiyor.", "error"],
  redacted: ["Zincirde kaldırıldı", "pending"],
};

const adminHeader = () => {
  try { const t = sessionStorage.getItem("proofreview-admin"); return t ? { "X-Admin-Token": t } : {}; } catch { return {}; }
};

async function api(path, body) {
  let response;
  try {
    response = await fetch(path, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json", ...adminHeader() }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("ProofReview API’ye ulaşılamıyor.");
  }
  const data = await response.json();
  if (response.ok || data.status) return data;
  if (response.status === 422) throw new Error(`Yorum yayınlanmadı: ${moderationReasons[data.reason] ?? "uygun değil"}. Düzenleyip tekrar deneyebilirsin.`);
  if (response.status === 401) throw new Error("Moderatör parolası eksik ya da yanlış.");
  if (response.status === 403) throw new Error(data.message || "Sipariş doğrulanamadı.");
  if (response.status === 409) throw new Error("Bu sipariş için zaten yorum var.");
  if (response.status === 503) throw new Error("Devnet hesabına erişilemiyor. Tekrar dene.");
  if (response.status >= 500) throw new Error("Sunucu işlemi tamamlayamadı. Devnet erişimini ve imza dosyalarını kontrol et.");
  throw new Error(data.error || "İstek tamamlanamadı.");
}

function feedback(node, message, tone = "") {
  node.textContent = message;
  node.dataset.tone = tone;
}

function setStatus(node, status) {
  feedback(node, ...labels[status]);
}

function showLink(node, kind, id) {
  if (id) node.href = explorer(kind, id);
  node.hidden = !id;
}

function showHashes(node, result) {
  node.replaceChildren();
  node.hidden = !result?.onChainHashHex;
  if (node.hidden) return;
  for (const [label, hash] of [
    ["Zincirdeki hash", result.onChainHashHex],
    ["Ekrandaki metnin hash’i", result.computedHashHex],
  ]) {
    const line = document.createElement("div");
    const code = document.createElement("code");
    line.textContent = label;
    code.textContent = hash;
    line.append(code);
    node.append(line);
  }
}

function renderReview(review) {
  const card = template.content.firstElementChild.cloneNode(true);
  const stars = card.querySelector(".stars");
  stars.textContent = "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
  stars.setAttribute("aria-label", `5 üzerinden ${review.rating} yıldız`);
  card.querySelector(".review-order").textContent = review.orderId;
  const badge = card.querySelector(".row-status");
  const note = card.querySelector(".verification-feedback");
  const comment = card.querySelector(".review-comment");
  const candidate = card.querySelector("textarea");
  const hashes = card.querySelector(".proof-hashes");
  const originalButton = card.querySelector(".verify");
  const candidateButton = card.querySelector(".verify-candidate");
  const tamper = card.querySelector(".tamper");
  const browserButton = card.querySelector(".verify-browser");
  const browserProof = card.querySelector(".browser-proof");
  browserButton.addEventListener("click", async () => {
    browserButton.disabled = true;
    feedback(note, "Devnet hesabı tarayıcıdan doğrudan okunuyor…");
    try {
      const result = await verifyInBrowser({ text: review.text, saltHex: review.saltHex, reviewAddress: review.reviewAddress, productAddress: review.productAddress, rating: review.rating });
      if (result.notFound) { feedback(note, "Bu hesap zincirde bulunamadı.", "error"); return; }
      feedback(note, "");
      renderProof(browserProof, result);
    } catch (error) {
      feedback(note, error.message, "error");
    } finally {
      browserButton.disabled = false;
    }
  });

  comment.textContent = review.text;
  candidate.value = review.text ?? "";
  showLink(card.querySelector(".account-link"), "address", review.reviewAddress);
  showLink(card.querySelector(".transaction-link"), "tx", review.signature);

  function markRedacted() {
    setStatus(badge, "redacted");
    comment.textContent = "Bu yorum zincirde kaldırıldı.";
    tamper.hidden = true;
    originalButton.hidden = true;
    browserButton.hidden = true;
    browserProof.hidden = true;
  }
  if (review.status === "Redacted") markRedacted();
  else setStatus(badge, review.verified ? "verified" : "mismatch");

  async function verify(text, original) {
    originalButton.disabled = true;
    candidateButton.disabled = true;
    feedback(note, "Devnet hesabı okunuyor…");
    showHashes(hashes);
    try {
      const result = await api(`${reviewsPath}/${encodeURIComponent(review.orderId)}/verify`, { text });
      if (result.status === "redacted") markRedacted();
      else if (original) setStatus(badge, result.status);
      setStatus(note, result.status);
      showHashes(hashes, result);
    } catch (error) {
      feedback(note, error.message, "error");
    } finally {
      originalButton.disabled = false;
      candidateButton.disabled = false;
    }
  }

  if (modMode && review.status !== "Redacted") {
    const bar = document.createElement("div");
    bar.className = "actions mod-bar";
    const reason = document.createElement("select");
    for (const [value, label] of [[1, "Küfür/hakaret"], [2, "Kişisel veri"], [3, "Spam/alakasız"]]) reason.add(new Option(label, value));
    const redact = document.createElement("button");
    redact.type = "button"; redact.className = "button"; redact.textContent = "Moderatör olarak kaldır";
    const attack = document.createElement("button");
    attack.type = "button"; attack.className = "button danger"; attack.textContent = "Saldırı: veritabanındaki metni değiştir";
    const run = async (button, path, body) => {
      button.disabled = true;
      try { await api(path, body); await Promise.all([refreshReviews(), refreshStats()]); }
      catch (error) { feedback(note, error.message, "error"); button.disabled = false; }
    };
    redact.addEventListener("click", () => run(redact, "/api/admin/redact", { sku, orderId: review.orderId, reason: Number(reason.value) }));
    attack.addEventListener("click", () => run(attack, "/api/demo/tamper", { sku, orderId: review.orderId, text: "Ürün berbat, sakın almayın!" }));
    bar.style.width = "100%"; reason.style.width = "auto";
    bar.append(reason, redact, attack);
    card.append(bar);
  }

  originalButton.addEventListener("click", () => verify(comment.textContent, true));
  candidateButton.addEventListener("click", () => verify(candidate.value, false));
  return card;
}

const chainCheck = document.querySelector("#chain-check");
let shownCount = null, productAddr = null, chainCheckRun = 0;
async function updateChainCheck() {
  if (shownCount === null || !productAddr) return;
  const run = ++chainCheckRun;
  try {
    const stats = await readProductStats(productAddr);
    if (run === chainCheckRun && stats) renderChainCheck(chainCheck, stats, shownCount);
  } catch { chainCheck.hidden = true; } // RPC yoksa satır gizlenir, sayfa yine çalışır
}

async function refreshStats() {
  try {
    const products = await api("/api/products");
    const p = products.find((x) => x.sku === sku);
    if (!p) return;
    productAddr = p.address ?? null;
    updateChainCheck();
    const removed = (p.redactedCounts ?? []).reduce((a, b) => a + b, 0);
    const fmt = (n) => (n == null ? "-" : Number(n).toFixed(2));
    feedback(productStats, `Ortalama ${fmt(p.average)} ★ · ${p.totalReviews} yorum (puanlar zincirden okunur)` +
      (removed ? ` · ${removed} yorum moderatörce kaldırıldı, kaldırılanlar hariç ortalama ${fmt(p.averageWithoutRedacted)}` : ""));
  } catch { /* istatistik yoksa sayfa yine çalışır */ }
}

async function loadDemoOrders() {
  try {
    const orders = await api(`/api/demo/orders?sku=${encodeURIComponent(sku)}`);
    orderList.replaceChildren(...orders.map((order) => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = order.reviewed;
      const state = order.reviewed ? "Yorum yazıldı" : orderStatus[order.status] ?? order.status;
      button.textContent = `${order.orderId} · ${order.customer} · ${state}`;
      button.addEventListener("click", () => { orderField.value = order.orderId; codeField.value = order.code; });
      row.append(button);
      return row;
    }));
  } catch { /* fatura listesi yoksa form elle de doldurulabilir */ }
}

async function refreshReviews() {
  feedback(listFeedback, "");
  try {
    const reviews = await api(reviewsPath);
    loadDemoOrders();
    const cards = reviews.map(renderReview);
    if (!cards.length) {
      const empty = document.createElement("p");
      empty.className = "card empty";
      empty.textContent = "Henüz yorum yok. Bir demo siparişiyle ilk yorumu ekleyebilirsin.";
      cards.push(empty);
    }
    reviewList.replaceChildren(...cards);
    shownCount = reviews.length;
    updateChainCheck();
  } catch (error) {
    feedback(listFeedback, error.message, "error");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submit.disabled = true;
  feedback(formFeedback, "Yorum Solana Devnet’e gönderiliyor…");
  try {
    const orderId = orderField.value;
    await api("/api/reviews", { sku, orderId, rating: Number(form.elements.rating.value), text: form.elements.comment.value, code: codeField.value });
    feedback(formFeedback, "Yorum Devnet’e yazıldı.", "success");
    form.elements.comment.value = "";
    orderField.value = "";
    codeField.value = "";
    await Promise.all([refreshReviews(), refreshStats()]);
  } catch (error) {
    feedback(formFeedback, error.message, "error");
  } finally {
    submit.disabled = false;
  }
});

submit.disabled = false;
await Promise.all([refreshReviews(), refreshStats()]);
