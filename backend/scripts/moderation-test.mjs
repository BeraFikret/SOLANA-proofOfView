// Moderasyon sınaması: node scripts/moderation-test.mjs
import { moderate } from "../src/moderation.fallback.mjs";
const clean = [
  "Ürün çok kaliteli, kargo hızlıydı.", "Harika", "Normal bir ürün, malzeme sağlam ama biraz pahalı.",
  "Sipariş 3 günde geldi, 5 yıldız hak ediyor.", "Kulaklık gayet iyi, bas çok güçlü. Tavsiye ederim!",
  "Mal gibi kaliteli bir kulaklık", "Pil 12 saat gidiyor, şarj 2 saat sürüyor.", "Bokeh efekti yok ama fiyatına göre ok",
  "Salata gibi hafif bir saat", "İçinde amino asit takviyesi var gibi sağlıklı bir ürün", "Sıkıcı bir tasarım ama sağlam",
  "Kargo Sikkim'den geliyormuş gibi geç geldi", "Gotik tasarımı çok sevdim",
  // Türkçe karakter tuzakları (şık/sık/sıkık -> "sik" olarak okunmamalı)
  "Saat çok şık, pil uzun gidiyor.", "Çok şık tırnak koruması var", "Sık sık kullanıyorum", "Sıkı bir kılıf, sıkıntı yok",
  "Sıkık bir tasarım ama sağlam", "ŞIK ve hafif bir saat", "SAAT ÇOK ŞIK", "Bıçak gibi keskin bir ses", "Kayışı çok sıktım ama oldu",
  // "ına koy" kalıbı meşru cümleleri bozmamalı
  "Çantasına koydum, rahat sığıyor", "Kına koydum", "Bina koyu renk", "Ayına bir kez şarj ediyorum", "Kutusuna koyabilirsin", "Bina goyu renkli", "Bina kodu doğru yazılmış", "Koyun postu gibi yumuşak", "Kodum çalıştı, klavye hızlı", "Bina koyu mavi", "Kınaya gelmişim", "Pili cebine koydum",
  // Temiz İngilizce yorumlar, coğrafi isimler ve olumsuz geri bildirim.
  "The headphones fit well and the sound is clear.",
  "I disliked the fit and would return the item.",
  "The classic case includes a compass and a charging cable.",
  "I received it in Scunthorpe and the shipment arrived on time.",
  "A B C D buttons are easy to press.",
  // Dev3pack video fixtures: normal review and an explicitly fictional street address reach the manual-mod queue.
  "The speaker sounds clear and is easy to carry.",
  "Please deliver to 1 Example Street, Demo City."
];
const bad = [
  ["Bu ürün tam bir orospu çocuğu", "KUFUR_HAKARET"], ["amk kargo geç geldi", "KUFUR_HAKARET"], ["PİÇ gibi bir firma", "KUFUR_HAKARET"],
  ["s.i.k.t.i.r git bu ürünü alma", "KUFUR_HAKARET"], ["Siktir", "KUFUR_HAKARET"], ["Çok salak bir tasarım", "KUFUR_HAKARET"],
  ["@mına koyayım böyle ürünün", "KUFUR_HAKARET"], ["amıııına koyayım", "KUFUR_HAKARET"], ["orospuuuuu", "KUFUR_HAKARET"],
  ["o r o s p u çocukları", "KUFUR_HAKARET"], ["ANANI sikerim", "KUFUR_HAKARET"], ["siktirgit buradan", "KUFUR_HAKARET"],
  ["SIKTIR git", "KUFUR_HAKARET"], ["şerefsiz firma", "KUFUR_HAKARET"], ["piç kurusu", "KUFUR_HAKARET"], ["Göt herif", "KUFUR_HAKARET"],
  ["S I K T I R", "KUFUR_HAKARET"],
  // kaçış denemeleri
  ["böyle saatin @wına koyayım", "KUFUR_HAKARET"], ["@vına koyayım", "KUFUR_HAKARET"], ["a.mına koyayım", "KUFUR_HAKARET"],
  ["аmına koyayım", "KUFUR_HAKARET"], ["@wına goyayım", "KUFUR_HAKARET"], ["@wına _/goduğum", "KUFUR_HAKARET"], ["amına koduğum", "KUFUR_HAKARET"], ["Koduğumun saati", "KUFUR_HAKARET"], ["amına kodumun", "KUFUR_HAKARET"], ["@wına.goyayım böyle saatin çok şıkı", "KUFUR_HAKARET"], ["amına qoyayım", "KUFUR_HAKARET"], ["or\u200Bospu", "KUFUR_HAKARET"], ["sürtük", "KUFUR_HAKARET"], ["bu da bok gibi", "KUFUR_HAKARET"],
  ["Beni arayın 0532 123 45 67", "KISISEL_VERI"], ["+90 532 123 45 67 numaramdan ulaşın", "KISISEL_VERI"], ["05321234567", "KISISEL_VERI"],
  ["TC kimlik numaram 10000000146", "KISISEL_VERI"], ["mail: ali@example.com yazın", "KISISEL_VERI"],
  ["IBAN TR33 0006 1005 1978 6457 8413 26 buraya atın", "KISISEL_VERI"],
  ["Daha ucuzu için www.ornek.com adresine gidin", "SPAM_ALAKASIZ"], ["https://bit.ly/abc", "SPAM_ALAKASIZ"],
  ["aaaaaaaaaaaaaaaaaa", "SPAM_ALAKASIZ"], ["   ", "SPAM_ALAKASIZ"], ["x".repeat(501), "SPAM_ALAKASIZ"],
  ["This is fucking awful.", "KUFUR_HAKARET"], ["This is bullshit.", "KUFUR_HAKARET"],
  ["This sounds like sh1t.", "KUFUR_HAKARET"], ["What the f*ck?", "KUFUR_HAKARET"],
  ["This is sh*t.", "KUFUR_HAKARET"], ["You b!tch.", "KUFUR_HAKARET"],
  ["F.U.C.K. this product.", "KUFUR_HAKARET"], ["I said f.u.c.k this product.", "KUFUR_HAKARET"],
  ["I f.u.c.k with this.", "KUFUR_HAKARET"], ["f u c k this product", "KUFUR_HAKARET"],
  ["What an a**hole.", "KUFUR_HAKARET"], ["This is bullsh\u200bit.", "KUFUR_HAKARET"],
  ["@mına koyum", "KUFUR_HAKARET"], ["@mına_goyam", "KUFUR_HAKARET"],
];
let fails = 0;
for (const t of clean) { const r = moderate(t); if (!r.ok) { fails++; console.log("YANLIŞ RED:", JSON.stringify(t), r); } }
for (const [t, reason] of bad) { const r = moderate(t); if (r.ok || r.reason !== reason) { fails++; console.log("KAÇTI/YANLIŞ SEBEP:", JSON.stringify(t.slice(0, 40)), r); } }
console.log(fails === 0 ? `MODERASYON TESTİ OK (${clean.length} temiz, ${bad.length} kötü)` : `${fails} HATA`);
process.exit(fails ? 1 : 0);
