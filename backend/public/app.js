const sku = new URLSearchParams(location.search.replace(/(?!^)\?/g, "&")).get("sku") ?? "SKU-1001"; // ?sku=SKU-1005 ile başka bir ürüne bakılır
document.querySelector("#sku-label").textContent = sku;
import { verifyInBrowser, renderProof, readProductStats, renderChainCheck } from "./verify-browser.js";
import { initLogin } from "./customer.js";
const reviewsPath = `/api/products/${sku}/reviews`;
const modMode = new URLSearchParams(location.search.replace(/(?!^)\?/g, "&")).has("mod"); // ?mod=1 -> moderatör ve saldırı düğmeleri
const moderationReasons = {
  KUFUR_HAKARET: "contains profanity or insults",
  KISISEL_VERI: "contains personal data (phone, ID number, IBAN, e-mail)",
  SPAM_ALAKASIZ: "is spam, contains a link, is empty or is too long",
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
const orderStatus = { delivered: "Delivered", cancelled: "Cancelled", shipped: "Shipped" };
const productStats = document.querySelector("#product-stats");
if (modMode) { // ?mod=1: moderatör parolası alanı (parola sunucu terminalinde yazar)
  const label = document.createElement("label");
  label.className = "mod-token";
  label.append("Moderator password ");
  const input = document.createElement("input");
  input.type = "password"; input.autocomplete = "off"; input.placeholder = "Password printed in the server terminal";
  try { input.value = sessionStorage.getItem("proofreview-admin") ?? ""; } catch { /* önbellek yoksa boş kalır */ }
  input.addEventListener("input", () => { try { sessionStorage.setItem("proofreview-admin", input.value.trim()); } catch { /* yoksay */ } });
  label.append(input);
  productStats.before(label);
}

const labels = {
  verified: ["Verified", "success"],
  mismatch: ["Content does not match", "error"],
  not_found: ["Expected review account not found.", "pending"],
  invalid_account: ["The review account does not match the expected program or product.", "error"],
  redacted: ["Removed on-chain", "pending"],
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
    throw new Error("Cannot reach the ProofReview API.");
  }
  const data = await response.json();
  if (response.ok || data.status) return data;
  if (response.status === 422) throw new Error(`Review not published: it ${moderationReasons[data.reason] ?? "is not allowed"}. Edit your review and try again.`);
  if (response.status === 401) throw new Error("Moderator password is missing or wrong.");
  if (response.status === 403) throw new Error(data.message || "Order could not be verified.");
  if (data.error === "RELAYER_LOW" || data.error?.startsWith("ORDER_SERVICE") || ([404, 409, 429].includes(response.status) && data.error !== "DUPLICATE_ORDER" && data.message)) throw new Error(data.message);
  if (response.status === 409) throw new Error("A review already exists for this order.");
  if (response.status === 503) throw new Error("Cannot reach the devnet account. Please try again.");
  if (response.status >= 500) throw new Error("The server could not complete the request. Check devnet access and the signing key files.");
  throw new Error(data.error || "Request failed.");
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
    ["On-chain hash", result.onChainHashHex],
    ["Hash of the text on screen", result.computedHashHex],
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
  stars.setAttribute("aria-label", `${review.rating} out of 5 stars`);
  card.querySelector(".review-order").textContent = review.orderId;
  const badge = card.querySelector(".row-status");
  const note = card.querySelector(".verification-feedback");
  const comment = card.querySelector(".review-comment");
  const candidate = card.querySelector("textarea");
  const hashes = card.querySelector(".proof-hashes");
  const originalButton = card.querySelector(".verify");
  const candidateButton = card.querySelector(".verify-candidate");
  const tamper = card.querySelector(".tamper");
  if (!modMode) tamper.hidden = true; // kurcalama denemesi yalnızca moderatör/demo görünümünde
  if (review.mine) card.classList.add("mine");
  const browserButton = card.querySelector(".verify-browser");
  const browserProof = card.querySelector(".browser-proof");
  browserButton.textContent = "Is this review genuine? Verify";
  browserButton.title = "Your browser compares the review text with the seal stored on Solana by itself. You do not have to trust our server.";
  originalButton.hidden = true; // tek doğrulama düğmesi kaldı
  browserButton.addEventListener("click", async () => {
    browserButton.disabled = true;
    browserProof.hidden = true;
    feedback(note, "Verifying: reading Solana and comparing fingerprints…", "pending");
    try {
      const result = await verifyInBrowser({ text: review.text, saltHex: review.saltHex, reviewAddress: review.reviewAddress, productAddress: review.productAddress, rating: review.rating });
      if (result.notFound) { feedback(note, "No on-chain record was found for this review.", "error"); return; }
      feedback(note, "");
      renderProof(browserProof, result);
      if (!result.ok) setStatus(badge, "mismatch");
    } catch {
      feedback(note, "Could not reach the chain from your browser, checking through the server…");
      await verify(comment.textContent, true);
      note.textContent += " (checked through the server, which is less independent than the in-browser check)";
    } finally {
      browserButton.disabled = false;
    }
  });

  comment.textContent = review.text;
  candidate.value = review.text ?? "";
  showLink(card.querySelector(".account-link"), "address", review.reviewAddress);
  showLink(card.querySelector(".transaction-link"), "tx", review.signature);
  showLink(card.querySelector(".removal-link"), "tx", review.redaction?.signature);

  function markRedacted() {
    setStatus(badge, "redacted");
    const r = review.redaction;
    comment.replaceChildren();
    const preserved = document.createElement("strong");
    preserved.className = "rating-preserved";
    preserved.textContent = `Text removed · ${review.rating}-star rating preserved`;
    comment.append(preserved);
    const why = document.createElement("small");
    why.style.display = "block";
    why.style.marginTop = "6px";
    why.textContent = r
      ? `Removed by: ${r.moderator} · Reason: ${r.reasonLabel} · Note: “${r.note}” · ${new Date(r.at).toLocaleString("en-US")}`
      : "The reason code is recorded on-chain (visible on the Explorer account). There is no detailed note for this removal.";
    comment.append(why);
    tamper.hidden = true;
    originalButton.hidden = true;
    browserButton.hidden = true;
    browserProof.hidden = true;
  }
  function markDeleted() {
    feedback(badge, "Deleted by author", "pending");
    comment.textContent = "The author deleted this review. The text and secret salt were erased; only the hash and rating remain on-chain.";
    tamper.hidden = true;
    originalButton.hidden = true;
    browserButton.hidden = true;
    browserProof.hidden = true;
  }
  if (review.status === "Deleted") markDeleted();
  else if (review.status === "Redacted") markRedacted();
  else setStatus(badge, review.verified ? "verified" : "mismatch");

  async function verify(text, original) {
    originalButton.disabled = true;
    candidateButton.disabled = true;
    feedback(note, "Reading the devnet account…");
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

  if (modMode && review.status === "Active") {
    const bar = document.createElement("div");
    bar.className = "actions mod-bar";
    const reason = document.createElement("select");
    reason.add(new Option("Choose a removal reason…", ""));
    for (const [value, label] of [[1, "Profanity/insults"], [2, "Personal data"], [3, "Spam/irrelevant"]]) reason.add(new Option(label, value));
    const who = document.createElement("input");
    who.placeholder = "Your moderator name"; who.maxLength = 40;
    try { who.value = sessionStorage.getItem("proofreview-modname") ?? ""; } catch { /* depolama kapalı */ }
    const why = document.createElement("input");
    why.placeholder = "Note (visible to everyone, at least 5 characters)"; why.maxLength = 200;
    const redact = document.createElement("button");
    redact.type = "button"; redact.className = "button"; redact.textContent = "Remove review";
    redact.disabled = true;
    const ready = () => { redact.disabled = !(reason.value && who.value.trim().length >= 2 && why.value.trim().length >= 5); };
    for (const n of [reason, who, why]) n.addEventListener("input", ready);
    const attack = document.createElement("button");
    attack.type = "button"; attack.className = "button danger"; attack.textContent = "Simulate database tampering";
    const run = async (button, path, body) => {
      button.disabled = true;
      try { await api(path, body); await Promise.all([refreshReviews(), refreshStats()]); }
      catch (error) { feedback(note, error.message, "error"); button.disabled = false; }
    };
    redact.addEventListener("click", () => {
      try { sessionStorage.setItem("proofreview-modname", who.value.trim()); } catch { /* depolama kapalı */ }
      run(redact, "/api/admin/redact", { sku, orderId: review.orderId, reason: Number(reason.value), moderator: who.value.trim(), note: why.value.trim() });
    });
    attack.addEventListener("click", () => run(attack, "/api/demo/tamper", { sku, orderId: review.orderId, text: "Terrible product, do not buy!" }));
    bar.style.width = "100%"; reason.style.width = "auto";
    bar.append(reason, who, why, redact);
    const demoBox = document.createElement("section");
    demoBox.className = "demo-attack";
    const demoTitle = document.createElement("h4");
    demoTitle.textContent = "Demo only: simulate database tampering";
    const demoHint = document.createElement("p");
    demoHint.textContent = "Test a server-side text edit. This is not a moderator feature. The on-chain fingerprint stays unchanged; verify again to detect the edit.";
    demoBox.append(demoTitle, demoHint, attack);
    card.append(bar, demoBox);
  }

  originalButton.addEventListener("click", () => verify(comment.textContent, true));
  candidateButton.addEventListener("click", () => verify(candidate.value, false));
  if (review.status === "Active" && review.mine) { // silme yalnızca giriş yapan müşterinin kendi yorumunda
    const own = document.createElement("details");
    own.className = "delete-own";
    const summary = document.createElement("summary");
    summary.textContent = "I wrote this review: delete it";
    const code = document.createElement("input");
    code.placeholder = "Invoice verification code";
    code.autocomplete = "off";
    code.hidden = true; // oturum açık: fatura kodu gerekmez
    const del = document.createElement("button");
    del.type = "button"; del.className = "button danger"; del.textContent = "Delete my review";
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.textContent = "The text and secret salt are erased. The hash and rating stay on-chain (the hash alone does not reveal the text).";
    del.addEventListener("click", async () => {
      del.disabled = true;
      try {
        await api(`${reviewsPath}/${encodeURIComponent(review.orderId)}/delete`, { code: code.value });
        await Promise.all([refreshReviews(), refreshStats()]);
      } catch (error) { feedback(note, error.message, "error"); del.disabled = false; }
    });
    own.append(summary, code, del, hint);
    card.append(own);
  }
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
    feedback(productStats, `Average ${fmt(p.average)} ★ · ${p.totalReviews} ${p.totalReviews === 1 ? "review" : "reviews"} (ratings are read from the chain)` +
      (removed ? ` · ${removed} reviews removed by moderators, average without removed ones ${fmt(p.averageWithoutRedacted)}` : ""));
  } catch { /* istatistik yoksa sayfa yine çalışır */ }
}

async function loadDemoOrders() {
  try {
    const orders = await api(`/api/demo/orders?sku=${encodeURIComponent(sku)}`);
    const opened = new Set([...orderList.querySelectorAll("details[open]")].map((d) => d.dataset.order)); // yenilenince açık kalanlar korunur
    orderList.replaceChildren(...orders.map((order) => {
      const row = document.createElement("li");
      const item = document.createElement("details");
      item.dataset.order = order.orderId;
      item.open = opened.has(order.orderId);
      const state = order.reviewed ? "Review written" : orderStatus[order.status] ?? order.status;
      const summary = document.createElement("summary");
      summary.textContent = `${order.customer} · ${order.orderId} · ${state}`;
      const info = document.createElement("p");
      const code = document.createElement("code");
      code.textContent = order.code;
      info.append("Tracking code: ", code);
      item.append(summary, info);
      row.append(item);
      return row;
    }));
  } catch { /* liste yoksa sayfa yine çalışır */ }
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
      empty.textContent = "No reviews yet. Use a demo order to add the first one.";
      cards.push(empty);
    }
    reviewList.replaceChildren(...cards);
    shownCount = reviews.length;
    updateChainCheck();
    document.dispatchEvent(new Event("proofreview:reviews"));
  } catch (error) {
    feedback(listFeedback, error.message, "error");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submit.disabled = true;
  submit.textContent = "Submitting…";
  form.setAttribute("aria-busy", "true");
  feedback(formFeedback, "Submitting review · checking eligibility and content, then waiting for Devnet confirmation…", "pending");
  try {
    const orderId = orderField.value;
    await api("/api/reviews", { sku, orderId, rating: Number(form.elements.rating.value), text: form.elements.comment.value, code: codeField.value });
    feedback(formFeedback, "✓ Confirmed on Devnet · rating and fingerprint recorded.", "success");
    form.elements.comment.value = "";
    orderField.value = "";
    codeField.value = "";
    await Promise.all([refreshReviews(), refreshStats()]);
  } catch (error) {
    feedback(formFeedback, error.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Submit review";
    form.setAttribute("aria-busy", "false");
  }
});

submit.disabled = false;
if (modMode) form.style.display = "none"; // moderatör başkası adına yorum yazamaz
initLogin({ sku, enabled: !modMode, form, orderField, codeField, formFeedback, onChange: () => refreshReviews() });
await Promise.all([refreshReviews(), refreshStats()]);
