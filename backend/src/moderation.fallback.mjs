// Varsayılan moderasyon: katmanlı kelime/regex filtresi. backend/src/moderation.mjs varsa sunucu onu kullanır.
// moderate(text) -> { ok, reason: "KUFUR_HAKARET"|"KISISEL_VERI"|"SPAM_ALAKASIZ"|null, flags: string[] }
// Dış sözlükler: backend/data/badwords.tr.txt ve badwords.en.txt (satır başına bir girdi, # yorum).
//
// Eşleştirme kuralı (Türkçe tuzakları için): "şık", "sık", "sıkık" temiz, "sik", "SIKTIR", "göt", "piç" küfürdür.
//  - Türkçe karakterli kelime: sözlükteki yazımıyla AYNEN eşleşmeli ("şık" != "sik")
//  - Hiç Türkçe karakter içermeyen kelime (kasıtlı ASCII yazım): sadeleştirilmiş hâliyle eşleşir ("SIKTIR", "got")
import fs from "node:fs";
import path from "node:path";

const TR = { "ç": "c", "ğ": "g", "ı": "i", "ö": "o", "ş": "s", "ü": "u", "â": "a", "î": "i", "û": "u" };
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "$": "s" };
const lower = (s) => s.toLocaleLowerCase("tr-TR");
const ascii = (s) => lower(s).replace(/[çğıöşüâîû]/g, (c) => TR[c]);
const collapse = (s) => s.replace(/(.)\1+/g, "$1"); // "orospuuuu" -> "orospu", "amkkk" -> "amk"
const withLeet = (s) => s.replace(/[0134@$]/g, (c) => LEET[c]);
const TOKEN_SPLIT = /[^A-Za-zÇĞİIıÖŞÜçğöşüÂÎÛâîû]+/;
const IS_ASCII = /^[A-Za-z]+$/;
// Kaçış denemeleri: görünmez karakterler ve Kiril/Yunan benzer harfler ("аmına" içindeki Kiril а)
const INVISIBLE = /[\u200B-\u200F\u2060\uFEFF\u00AD\u202A-\u202E]/g;
const LOOKALIKE = { "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "у": "y", "х": "x", "і": "i", "ѕ": "s", "ј": "j", "к": "k", "м": "m", "н": "h", "т": "t", "в": "b",
  "α": "a", "ο": "o", "ν": "v", "ι": "i", "κ": "k", "ρ": "p", "τ": "t", "υ": "u", "χ": "x" };
const prep = (s) => s.replace(INVISIBLE, "").normalize("NFC").replace(/[\u0370-\u03FF\u0400-\u04FF]/g, (c) => LOOKALIKE[c.toLowerCase()] ?? c);
const normCompact = (s) => collapse(ascii(withLeet(s))).replace(/[^a-z]/g, "");

// Yerleşik çekirdek liste (dış sözlük bunun ÜSTÜNE eklenir). Türkçe karakterli yazımları bilerek dahil.
const BUILTIN = [
  "amk", "amq", "aq", "piç", "sik", "sikik", "göt", "ibne", "bok", "kahpe", "gavat", "puşt", "salak", "aptal",
  "orospu", "siktir", "sikeyim", "sikerim", "siktim", "pezevenk", "yarrak", "gotveren", "gerizekalı", "şerefsiz", "amcık",
  "koduğum", "goduğum", "yavşak", "kaltak", "sürtük", "fahişe", "dangalak", "embesil", "amına koy", "amına kod", "anani sik", "anasını sik",
];

const EXACT_A = new Set(), EXACT_L = new Set(); // kısa kelimeler (tam eşleşme): ASCII ve Türkçe-karakterli yazım
const PREFIX_A = [], PREFIX_L = [];             // 6+ harf: ek almış hâllerini de yakalar ("siktirgit", "orospuluk")
const PHRASE = [];                              // çok kelimeli ifadeler (boşluksuz birleşik karşılaştırılır)

function addWord(raw) {
  const w = raw.trim();
  if (!w || w.startsWith("#")) return;
  if (/\s/.test(w)) { const c = normCompact(w); if (c.length >= 6) PHRASE.push(c); return; }
  const a = collapse(ascii(w)).replace(/[^a-z]/g, "");
  const l = collapse(lower(w)).replace(/[^a-zçğıöşüâîû]/g, "");
  if (a.length < 3) return;
  if (a.length >= 6) { PREFIX_A.push(a); PREFIX_L.push(l); } else { EXACT_A.add(a); EXACT_L.add(l); }
}
function dictionaryLines(filename) {
  const file = path.join(import.meta.dirname, "..", "data", filename);
  try {
    return fs.readFileSync(file, "utf8").split(/\r?\n/)
      .map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return [];
  }
}

BUILTIN.forEach(addWord);
dictionaryLines("badwords.tr.txt").forEach(addWord);

// İngilizcede tam kelime eşleştirmesi, "Scunthorpe" gibi masum kelimeleri korur.
const ENGLISH_WORDS = new Set(dictionaryLines("badwords.en.txt").map((word) => word.toLowerCase()));
const containsSpelledEnglishWord = (run) => run.length >= 4 && [...ENGLISH_WORDS].some((word) => run.includes(word));
const ENGLISH_MASKED = /(?<![\p{L}\p{M}])(?:f\*ck(?:ing|ed|ers?|s)?|sh\*t(?:ty|s)?|b\*tch(?:es)?|a\*{2}holes?)(?![\p{L}\p{M}])/iu;

function hasEnglishProfanity(text) {
  const replaced = withLeet(text.replace(/(?<=[A-Za-z])!(?=[A-Za-z])/g, "i")).toLowerCase();
  const words = replaced.match(/[\p{L}\p{M}]+/gu) ?? [];
  if (words.some((word) => ENGLISH_WORDS.has(word)) || ENGLISH_MASKED.test(replaced)) return true;

  // Noktalama veya aralıklarla tek harfe bölünen kelimeler.
  let spelling = "";
  for (const word of words) {
    if (/^[a-z]$/.test(word)) spelling += word;
    else {
      if (containsSpelledEnglishWord(spelling)) return true;
      spelling = "";
    }
  }
  return containsSpelledEnglishWord(spelling);
}

const PHONE = /(?<!\d)(?:\+?90[\s.\-]?)?\(?0?5\d{2}\)?[\s.\-]?\d{3}[\s.\-]?\d{2}[\s.\-]?\d{2}(?!\d)/;
const TC = /(?<!\d)[1-9]\d{10}(?!\d)/g;
const IBAN = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const URL_RE = /(https?:\/\/|www\.)\S+/i;

function validTc(s) {
  const d = s.split("").map(Number);
  const c10 = (((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10 + 10) % 10;
  const c11 = d.slice(0, 10).reduce((a, b) => a + b, 0) % 10;
  return d[9] === c10 && d[10] === c11;
}

// "amına koyayım" ailesi: en fazla 3 harfli kelime + ına/ina, ardından koy/kod fiili. Harf değişse de (@wına, @vına) yakalanır.
// "çantasına koydum", "kutusuna koy" gibi uzun kelimeler ve "bina koyu" (koyu = renk) etkilenmez.
const INA = /^[a-zçğıöşü]{1,3}[ıi]na$/, INA_OK = new Set(["kına", "kina", "ayına", "ayina"]);
const KOY = /^(?:[kgq]oy(?!u)[a-zçğıöşü]*|[kgq]od(?:um|u[ğg]um|ay[ıi]m|ar[ıi]m|[ıi]m)[a-zçğıöşü]*)$/; // koyayım, goyayım, koduğum, koydum (koyu/koyun/kodu hariç)
function hasInaKoy(toks) {
  const t = toks.map((x) => collapse(lower(x)));
  return t.some((w, i) => i + 1 < t.length && INA.test(w) && !INA_OK.has(w) && KOY.test(t[i + 1]));
}

const matchAscii = (a) => EXACT_A.has(a) || PREFIX_A.some((p) => a.startsWith(p));

function hasProfanity(t) {
  const toks = withLeet(t).split(TOKEN_SPLIT).filter(Boolean);
  for (const tok of toks) {
    const l = collapse(lower(tok));
    if (EXACT_L.has(l) || PREFIX_L.some((p) => l.startsWith(p))) return true;
    if (IS_ASCII.test(tok) && matchAscii(collapse(ascii(tok)))) return true;
  }
  // "s i k t i r", "s.i.k.t.i.r": ardışık tek harfli kelimeleri birleştir
  let run = [];
  const flush = () => { if (run.length >= 4 && matchAscii(collapse(ascii(run.join(""))))) return true; run = []; return false; };
  for (const tok of toks) {
    if (tok.length === 1 && /[A-Za-z]/.test(tok)) run.push(tok);
    else if (flush()) return true;
  }
  if (flush()) return true;
  if (hasInaKoy(toks)) return true;
  // çok kelimeli ifadeler ("amına koy...")
  const compact = normCompact(t);
  return PHRASE.some((p) => compact.includes(p));
}

export function moderate(text) {
  const flags = [];
  const t = typeof text === "string" ? prep(text).trim() : "";
  if (!t) return { ok: false, reason: "SPAM_ALAKASIZ", flags: ["bos"] };
  if (t.length > 500) flags.push("uzun");
  if (/(.)\1{9,}/.test(t)) flags.push("tekrar");
  if (hasProfanity(t) || hasEnglishProfanity(t)) flags.push("kufur");
  if ((t.match(TC) ?? []).some(validTc)) flags.push("tc_kimlik");
  if (PHONE.test(t)) flags.push("telefon");
  if (IBAN.test(t)) flags.push("iban");
  if (EMAIL.test(t)) flags.push("eposta");
  if (URL_RE.test(t)) flags.push("url");

  const reason = flags.includes("kufur") ? "KUFUR_HAKARET"
    : flags.some((f) => ["tc_kimlik", "telefon", "iban", "eposta"].includes(f)) ? "KISISEL_VERI"
    : flags.length ? "SPAM_ALAKASIZ" : null;
  return { ok: flags.length === 0, reason, flags };
}
