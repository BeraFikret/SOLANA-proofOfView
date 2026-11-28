// Product page header: name, price and image for ?sku=... plus an "All products" link. Without a product it goes to the storefront.
import { art, monogram } from "/art.js";
const params = new URLSearchParams(location.search.replace(/(?!^)\?/g, "&"));
if (!params.has("sku") && !params.has("mod")) { location.replace("/shop.html"); }
else {
  const sku = params.get("sku") ?? "SKU-1001";
  const mod = params.has("mod") ? "?mod=1" : "";
  const brand = document.querySelector(".brand");
  if (brand) brand.href = "/shop.html" + mod;
  const badge = document.querySelector(".top-inner .mode");
  if (badge) { // moderator/customer view switch (same product)
    const sw = document.createElement("a");
    sw.href = `/?sku=${encodeURIComponent(sku)}` + (mod ? "" : "&mod=1");
    sw.textContent = mod ? "Customer view" : "Moderator view";
    sw.style.cssText = "margin-left:auto;margin-right:12px;font-size:.85rem;font-weight:600;color:#224d36";
    badge.before(sw);
  }
  try {
    const [products, catalog] = await Promise.all([
      fetch("/api/products").then((r) => r.json()),
      fetch("/catalog.json").then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
    ]);
    const p = products.find((x) => x.sku === sku);
    const c = catalog[sku] ?? {};
    if (p) {
      const name = c.name ?? p.name;
      document.title = `${name} · Patika Demo Store · ProofReview`;
      const title = document.querySelector("#product-title");
      if (title) title.textContent = name;
      const desc = document.querySelector(".hero .description");
      if (desc) desc.textContent = [c.blurb, c.price].filter(Boolean).join(" · ") || sku;
      const eyebrow = document.querySelector(".hero .eyebrow");
      if (eyebrow && c.category) eyebrow.textContent = `${c.category.toUpperCase()} · ${sku}`;
      const img = document.querySelector(".hero .product-image");
      if (img) {
        img.setAttribute("aria-label", name);
        const useArt = () => {
          img.style.backgroundImage = "none";
          img.style.display = "grid"; img.style.placeItems = "center";
          if (c.kind) {
            img.innerHTML = art(c.kind, c.tint);
            img.querySelector("svg").style.cssText = "width:100%;height:100%;min-height:330px;display:block";
          } else {
            img.textContent = monogram(name);
            img.style.cssText += ";font-size:5rem;font-weight:800;color:#224d36";
          }
        };
        if (c.image) {
          if (c.kind !== "headphones") img.style.backgroundImage = "none";
          const probe = new Image();
          probe.onload = () => { img.style.backgroundImage = `url('${c.image}')`; };
          probe.onerror = () => { if (c.kind !== "headphones") useArt(); };
          probe.src = c.image;
        } else if (c.kind !== "headphones") useArt();
      }
    }
    const heroCopy = document.querySelector(".hero-copy");
    if (heroCopy && !document.querySelector(".back-link")) {
      const back = document.createElement("a");
      back.className = "back-link"; back.href = "/shop.html" + mod; back.textContent = "← All products";
      heroCopy.prepend(back);
    }
  } catch { /* the page still works without the catalog */ }
}
