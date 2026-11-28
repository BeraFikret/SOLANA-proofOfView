// Müşteri görünümü: e-postadaki tek kullanımlık bağlantıyla yorum hakkı. Moderatör görünümünde (?mod=1) hiçbir şeye dokunmaz.
// Gerçek mağazada bağlantıyı mağaza e-postayla gönderir; ProofReview yalnızca "bu bağlantı bu siparişin sahibini gösteriyor" bilgisini kullanır.
const KEY = "proofreview-link";
const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const write = (v) => { try { if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch { /* depolama kapalıysa bağlantı sayfa ömrü kadar */ } };

// Bağlantı adresin #t=... kısmında gelir (sunucu loglarına ve Referer başlığına düşmez). Okunur, saklanır, adresten silinir.
(() => {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ""));
  const token = hash.get("t") ?? new URLSearchParams(location.search).get("link");
  if (!token) return;
  write(token);
  const clean = new URL(location.href);
  clean.hash = ""; clean.searchParams.delete("link");
  history.replaceState(null, "", clean.pathname + clean.search);
})();
export const getLink = read;

// /api/ isteklerine bağlantı başlığını ekler (app.js'teki api() fonksiyonuna dokunmadan)
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init = {}) => {
  const token = read();
  const url = typeof input === "string" ? input : input?.url ?? "";
  if (token && url.startsWith("/api/")) init = { ...init, headers: { ...(init.headers ?? {}), "X-Review-Link": token } };
  return nativeFetch(input, init);
};

const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const when = (ms) => new Date(ms).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export function initLogin({ sku, enabled, form, orderField, codeField, formFeedback, onChange }) {
  if (!enabled) return; // moderatör/demo görünümü: eski davranış korunur
  const card = document.querySelector("#login-card");
  const selected = document.querySelector("#selected-order");
  card.hidden = false;
  document.querySelector(".demo-orders")?.remove();
  for (const field of [orderField, codeField]) { // sipariş bağlantıdan gelir, kod istenmez
    field.required = false;
    field.style.display = "none";
    form.querySelector(`label[for="${field.id}"]`).style.display = "none";
  }
  let canWrite = false;
  const say = (text) => { formFeedback.textContent = text; formFeedback.dataset.tone = "error"; };
  const paintSelected = () => { if (selected) { selected.hidden = !orderField.value; selected.textContent = orderField.value ? `Reviewing order: ${orderField.value}` : ""; } };
  form.addEventListener("submit", (event) => {
    if (!canWrite) { event.preventDefault(); event.stopImmediatePropagation(); say(read() ? "A review cannot be written with this link right now." : "To write a review, use the link in your order e-mail."); }
  }, true);

  async function render() {
    card.replaceChildren();
    canWrite = false; orderField.value = "";
    const token = read();
    let info = { state: "none" };
    if (token) {
      try {
        const res = await nativeFetch("/api/review-links/peek", { headers: { "X-Review-Link": token } });
        info = res.ok ? await res.json() : { state: "unknown", message: (await res.json().catch(() => ({}))).message };
      } catch { info = { state: "error" }; }
    }
    if (info.sku && info.sku !== sku) info = { state: "other", productName: info.productName };
    const title = (t) => el("h3", { textContent: t });
    const note = (t) => el("p", { className: "muted", textContent: t });
    if (info.state === "valid") {
      canWrite = true; orderField.value = info.orderId;
      card.append(title("Your review link is valid"), el("p", {}, "Product: ", el("strong", { textContent: info.productName ?? info.sku }), ` · Order: ${info.orderId}`),
        note(`This link is for one review only. Expires: ${when(info.expiresAt)}.`));
    } else if (info.state === "used") {
      card.append(title("This link has been used"), note(document.querySelector(".review-card.mine .delete-own") ? "Your review for this order has been written; no further review can be added. You can delete your own review below." : "The review right for this order has been used; no further review can be added."));
    } else if (info.state === "other") {
      card.append(title("This link belongs to a different product"), note(`This link was issued for “${info.productName ?? "another product"}”. Use it on that product's page.`));
    } else if (["expired", "revoked", "pending", "unknown"].includes(info.state)) {
      card.append(title("A review cannot be written with this link"), note(info.message ?? "The link is not valid."));
    } else {
      card.append(title("Want to write a review?"),
        note("For a delivered order, a single-use review link is e-mailed to you. Open that link to write your review."),
        el("p", { className: "muted" }, "Demo: sent e-mails appear in the ", el("a", { href: "/mailbox.html", target: "_blank", rel: "noopener", textContent: "Inbox" }), " page."));
    }
    if (token) {
      const forget = el("button", { type: "button", className: "button", textContent: "Forget link" });
      forget.addEventListener("click", async () => { write(null); await render(); onChange(); });
      card.append(forget);
    }
    form.style.display = canWrite || formFeedback.textContent ? "" : "none"; // geçerli bağlantı yoksa yorum formu görünmez
    paintSelected();
  }
  document.addEventListener("proofreview:reviews", render); // yorum yazılınca/silinince durum tazelenir
  render();
}
