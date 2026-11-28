const sku = "SKU-1001";
const reviewsPath = `/api/products/${sku}/reviews`;
const demoOrders = ["DEMO-1001", "DEMO-1002", "DEMO-1003"];
const explorer = (kind, id) => `https://explorer.solana.com/${kind}/${encodeURIComponent(id)}?cluster=devnet`;

const form = document.querySelector("#review-form");
const submit = form.querySelector('button[type="submit"]');
const formFeedback = document.querySelector("#form-feedback");
const reviewList = document.querySelector("#review-list");
const listFeedback = document.querySelector("#review-list-status");
const template = document.querySelector("#review-template");
const orderField = form.elements.orderId;

const labels = {
  verified: ["Doğrulandı", "success"],
  mismatch: ["İçerik uyuşmuyor", "error"],
  not_found: ["Beklenen yorum hesabı bulunamadı.", "pending"],
  invalid_account: ["Yorum hesabı beklenen program veya ürünle eşleşmiyor.", "error"],
  redacted: ["Zincirde kaldırıldı", "pending"],
};

async function api(path, body) {
  let response;
  try {
    response = await fetch(path, body === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  } catch {
    throw new Error("ProofReview API’ye ulaşılamıyor.");
  }
  const data = await response.json();
  if (response.ok || data.status) return data;
  if (response.status === 422) throw new Error("Yorum moderasyon tarafından reddedildi.");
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

  comment.textContent = review.text;
  candidate.value = review.text ?? "";
  showLink(card.querySelector(".account-link"), "address", review.reviewAddress);
  showLink(card.querySelector(".transaction-link"), "tx", review.signature);

  function markRedacted() {
    setStatus(badge, "redacted");
    comment.textContent = "Bu yorum zincirde kaldırıldı.";
    tamper.hidden = true;
    originalButton.hidden = true;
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

  originalButton.addEventListener("click", () => verify(comment.textContent, true));
  candidateButton.addEventListener("click", () => verify(candidate.value, false));
  return card;
}

async function refreshReviews() {
  feedback(listFeedback, "");
  try {
    const reviews = await api(reviewsPath);
    const cards = reviews.map(renderReview);
    if (!cards.length) {
      const empty = document.createElement("p");
      empty.className = "card empty";
      empty.textContent = "Henüz yorum yok. Bir demo siparişiyle ilk yorumu ekleyebilirsin.";
      cards.push(empty);
    }
    reviewList.replaceChildren(...cards);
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
    await api("/api/reviews", { sku, orderId, rating: Number(form.elements.rating.value), text: form.elements.comment.value });
    feedback(formFeedback, "Yorum Devnet’e yazıldı.", "success");
    await refreshReviews();
  } catch (error) {
    feedback(formFeedback, error.message, "error");
  } finally {
    submit.disabled = false;
  }
});

for (const order of demoOrders) orderField.add(new Option(order, order));
submit.disabled = false;
await refreshReviews();
