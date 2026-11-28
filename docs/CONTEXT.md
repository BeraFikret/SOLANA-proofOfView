> **Not:** Bu belge 2026-11-28 öğleden sonrasının bağlam özetidir, kod bundan sonra ilerledi. Güncel özet için ana dizindeki README.md dosyasına bak.

> **Not:** Bu belge 2026-11-28 öğleden sonrasının bağlam özetidir, kod bundan sonra ilerledi. Güncel özet için README.md ve docs/AI-BRIEFING.md dosyalarına bak.

# ProofReview: AI Bağlam ve Checkpoint Belgesi

> Bu belge bir yapay zekâ asistanına verilmek üzere yazılmıştır. Sıfır bağlamla başlıyorsan önce baştan sona oku, sonra yalnızca kendi görevinin (bkz. "Görevler") sınırları içinde çalış. Burada yazılmayan bir şeyi uydurma, emin olmadığında kullanıcıya sor.
> Checkpoint: 2026-11-28 ~13:30 (Europe/Istanbul). Hackathon teslimine yaklaşık 18-19 saat var. Repo: https://github.com/BeraFikret/SOLANA-proofOfView

## 1. Ürün tek paragrafta
Yorum sistemlerindeki sahte/satın alınmış/bot yorum sorununu çözmeye çalışan, Solana (devnet) üzerinde çalışan bir "doğrulanabilir yorum" sistemi. Yorum metni normal veritabanında durur. Zincire yalnızca **puan + metnin parmak izi (hash)** yazılır. Biri veritabanındaki metni değiştirirse hash tutmaz ve arayüz kırmızıya döner. Yorum yalnızca onaylı bir siparişe bağlı yazılabilir (sipariş başına tek yorum). Küfür/kişisel veri içeren yorum **zincire hiç girmez** (yayın öncesi moderasyon). Gözden kaçan yorumu moderatör "kaldırıldı" yapar. Puan zincirde kalır ve kaldırma sayısı herkese açıktır. Moderasyon sansürü gizleyemez, görünür kılar.

Hedef kitle: hackathon jürisi ve ileride e-ticaret firmaları (satıcıya "doğrulanmış yorum sertifikası" olarak sunulabilir). Bu bir **demo/prototip**, üretim sistemi değil.

**Güven modeli (jüriye dürüst anlat):** "trustless" değil, **"tamper-evident" (kurcalama izi bırakan)**. Zincir metni korumaz, metnin değiştirildiğini kanıtlar. Satıcı sahte sipariş onaylayabilir (attester güvenilir kabul edilir). Tek moderatör anahtarı merkezi bir noktadır. Bunlar bilinçli demo sadeleştirmeleridir. Yol haritası: ödeme kanıtına bağlı onay (Solana Pay), çoklu imza moderatör, yorum metni için IPFS.

## 2. Mimari ve akış
```
[Demo sayfası] --HTTP--> [Backend sunucu (Node)]
                              1) moderasyon (küfür/telefon/TC)  -> reddedilirse 422, zincire GİRMEZ
                              2) chain.mjs: submitReview()       -> Solana devnet programı (puan + hash)
                              3) veritabanı: metin + salt + zincir adresleri
[Demo sayfası] <-- doğrulama: DB'deki metin + salt'tan hash hesapla, zincirdeki hash ile karşılaştır
```
Sıra önemli: **önce moderasyon, sonra zincir, sonra DB.** Zincire yazıldıktan sonra DB yazımı başarısız olursa `text` ve `saltHex` kaybolur (yorum doğrulanamaz). Bu yüzden zincir çağrısı döner dönmez DB'ye yaz, yazamazsan hata günlüğüne `text` + `saltHex` bas.

**Kaldırma akışı:** Moderatör `redactReview` çağırır (zincirde durum `Redacted`, kaldırma sayacı artar). DB'de **metin ve salt silinir** (NULL). Salt silinince zincirdeki hash geri çözülemez (KVKK/GDPR argümanı). Puan zincirde ve DB'de kalır.

## 3. Zincir (Solana devnet), DEĞİŞTİRME
Program kilitlidir: deploy edilmiş ve 8 testle doğrulanmıştır. Program kodunu değiştirmek yeniden deploy gerektirir ve mevcut tüm veriyi bozar. **Programa dokunma.**

- Program ID: `DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo`
- Adresler: `backend/config.devnet.json` (merchant, 3 ürün PDA'sı, roller). Hepsi herkese açık adreslerdir.
- Ürünler (SKU): `SKU-1001` Kablosuz Kulaklık, `SKU-1002` Akıllı Saat, `SKU-1003` Mekanik Klavye
- Kullanılan sürümler: Anchor 1.2.2, Solana CLI 4.4.1, Rust 1.100, Node 20.20 (WSL Ubuntu), pnpm 12. Eski örneklerdeki `@coral-xyz/anchor` API'sini **kullanma**. Backend `@solana/web3.js@1` ile elle kodlanmış talimatlar kullanır (bkz. `chain.mjs`).

### Roller (4 anahtar)
| Rol | Ne yapar |
|---|---|
| authority | Mağazayı ve ürünleri kaydeder (kurulum aşaması, bitti) |
| attester | "Bu sipariş gerçek" imzasını atar (`submit_review` için şart) |
| moderator | Yorumu kaldırır (`redact_review` için şart) |
| relayer | İşlem ücretini ve hesap kirasını öder (kullanıcının cüzdanı gerekmez) |

**Bu anahtarların gizli dosyaları yalnızca koordinatörün makinesindedir** (`~/proofreview-keys/*.json`). Repoda **yoktur ve olmamalıdır.** Zincire yazan işlemleri yalnızca koordinatör çalıştırabilir. Diğerleri kendi işlerini `chain.mjs` arayüzüne göre yazar, zincire ihtiyaç duyunca mock kullanır.

### Hesaplar ve PDA seed'leri
| Hesap | Seed'ler | Alanlar |
|---|---|---|
| MerchantConfig | `["merchant", authority]` | authority, moderator, attester, bump |
| ProductStats | `["product", merchant, product_id_hash]` | merchant, product_id_hash, rating_counts[5], redacted_counts[5], total_reviews, bump |
| ReviewAccount | `["review", product, order_ref]` | product, rating(1-5), tags_bitmask, comment_hash(32B), status(Active/Redacted), redaction_reason, created_at, redacted_at, bump |

- `product_id_hash = sha256("product:" + sku)`
- `order_ref = sha256("order:" + orderId)` (aynı siparişle ikinci yorum zincirde reddedilir: hesap zaten var)
- Ham veri yerleşimi (bayt offset'leri): `backend/src/layout.mjs`

### Talimatlar
| Talimat | İmzalar | Kural |
|---|---|---|
| `initialize_merchant` | authority | (bitti) |
| `register_product` | authority | (bitti) |
| `submit_review(order_ref, rating, tags_bitmask, comment_hash)` | relayer (ücret) + attester | rating 1-5, tag bitleri 0..15, sipariş başına tek |
| `redact_review(reason)` | moderator | reason 1-3, bir kez kaldırılabilir |

Program hata adları: `InvalidRating`, `InvalidTags`, `AlreadyRedacted`, `InvalidReason`, `WrongProduct`, `Overflow`. Yanlış attester/moderator `ConstraintHasOne`, tekrar eden sipariş "already in use" hatası verir.

Kaldırma nedenleri (program 1-3 kabul eder, anlamlar bizim sözleşmemiz): `1 = küfür/hakaret`, `2 = kişisel veri`, `3 = spam/alakasız`. Etiketler (`tags_bitmask`) demoda kullanılmaz, her zaman `0`.

## 4. Hash (sistemin kalbi, DEĞİŞTİRME)
```
hash = SHA-256( "proofreview:v1:" || u32 big-endian(metnin UTF-8 bayt uzunluğu) || metin(UTF-8)
                || review PDA adresi (base58 METİN olarak, UTF-8) || salt (32 bayt) )
```
- Metin önce normalize edilir: `trim()` + Unicode NFC (`normalizeComment`).
- Salt her yorum için 32 rastgele bayt, DB'de saklanır, zincire yazılmaz.
- Uygulama: `backend/src/hash.mjs`. Test vektörleri: `node backend/src/hash.test.mjs` (V1, V2, V3 yeşil olmalı). Bu testler geçmiyorsa hash'i bozmuşsundur, devam etme.
- Zincirdeki hash, review PDA adresini içerir. Yani aynı metin başka bir yoruma kopyalanamaz.

## 5. Repo yapısı
```
README.md                      kısa özet ve kurallar
CONTEXT.md                     bu belge
programs/proofreview/          Anchor programı (Rust), KİLİTLİ
  src/lib.rs                   program kodu
  tests/test_proofreview.rs    8 test (LiteSVM)
idl/proofreview.json           programın arayüz tanımı (IDL), idl/proofreview.ts tipler
backend/
  config.devnet.json           herkese açık adresler (program, merchant, ürünler, roller)
  src/hash.mjs                 hash fonksiyonu (doğrulanmış)
  src/layout.mjs               zincir hesap verisi okuyucu (saf Node)
  src/chain.mjs                ZİNCİR MODÜLÜ: backend'in geri kalanı yalnızca bunu çağırır
  scripts/setup-chain.mjs      mağaza + ürün + ilk yorum kurulumu (bir kez çalıştı)
  scripts/try-chain.mjs        zincir modülünü dener (varsayılan: sadece okur)
  .env.example                 anahtar yolları şablonu
```
Dil/biçim: JavaScript ES modülleri (`.mjs`), Node 20, harici derleme yok. TypeScript'e geçme. Paket yöneticisi pnpm (`ignoredBuilds` uyarısı zararsızdır).

## 6. Zincir modülü arayüzü (`backend/src/chain.mjs`), SÖZLEŞME
```js
submitReview({ sku, orderId, rating, text, tags = 0 })
  -> { signature, review, text, saltHex, commentHashHex, rating, tags }
  // text normalize edilmiş halidir. DÖNEN text + saltHex MUTLAKA DB'ye kaydedilmeli.
  // Tekrar eden sipariş: err.code === "DUPLICATE_ORDER"

redactReview({ sku, orderId, reason })      // reason: REDACTION.KUFUR_HAKARET | KISISEL_VERI | SPAM_ALAKASIZ
  -> signature

readReview({ sku, orderId })
  -> { address, rating, tagsBitmask, commentHashHex, status: "Active"|"Redacted",
       redactionReason, createdAt, redactedAt } | null

readProduct(sku)
  -> { sku, name, address, ratingCounts[5], redactedCounts[5], totalReviews,
       average, averageWithoutRedacted }

verifyReview({ sku, orderId, text, saltHex })
  -> { ok, status, rating, onChainHashHex, computedHashHex } | { ok:false, reason:"ZINCIRDE_YOK" }
  // DB'deki metni zincirle karşılaştırır. Kurcalama demosunun kalbi.
```
Doğrulandı (devnet, canlı): zincire yazma, okuma, doğrulama (orijinal metin `ok:true`, kurcalanmış `ok:false`), kaldırma ve sayaç güncellemesi çalışıyor.

## 7. Backend HTTP sözleşmesi (TASLAK, sunucu henüz yazılmadı)
Frontend ve DB bu sözleşmeye göre paralel çalışabilir, sunucu hazır olana kadar sabit (mock) veriyle:
| Uç nokta | Girdi | Çıktı |
|---|---|---|
| `GET /api/products` | - | `[{ sku, name, average, averageWithoutRedacted, totalReviews, redactedCounts }]` |
| `GET /api/products/:sku/reviews` | - | `[{ orderId, rating, text \| null, createdAt, status, verified: true \| false \| null }]` |
| `POST /api/reviews` | `{ sku, orderId, rating, text }` | 201 `{ review, signature }` / 422 `{ ok:false, reason, flags }` (moderasyon) / 409 `DUPLICATE_ORDER` |
| `POST /api/admin/redact` | `{ sku, orderId, reason }` | 200 `{ signature }` |
| `POST /api/demo/tamper` | `{ sku, orderId, text }` | DB'deki metni zincire dokunmadan değiştirir (demo butonu) |
Kaldırılmış yorumda `text` `null` döner. `verified` zincir doğrulamasının sonucudur (`true` yeşil, `false` kırmızı, `null` kaldırılmış). Demoda sipariş doğrulaması simüle edilir (sabit sipariş kimlikleri).

## 8. Durum (checkpoint)
| Parça | Durum | Sahibi |
|---|---|---|
| Anchor programı + 8 test | ✅ bitti, devnet'te | koordinatör |
| Hash modülü + test vektörleri | ✅ bitti | koordinatör |
| Mağaza, 3 ürün, ilk yorum (zincirde) | ✅ bitti | koordinatör |
| Zincir modülü (`chain.mjs`) | ✅ bitti, canlı doğrulandı | koordinatör |
| Backend sunucusu (HTTP) | ⬜ yapılacak | koordinatör |
| Moderasyon | ⬜ yapılacak | `backend/moderation` |
| Veritabanı | ⬜ yapılacak | `backend/db` |
| Demo sayfası + kurcalama butonu | ⬜ yapılacak | `frontend/demo` |
| Pitch, demo videosu, örnek yorumlar | ⬜ yapılacak | `docs/pitch` |

## 9. Görevler (branch başına)
Her görev kendi branch'inde yapılır (`git checkout -b <branch>`), `main`'e doğrudan push yok. Anahtar dosyası, `.env`, `.local/`, `node_modules` **asla commit edilmez.**

**`backend/moderation`**: `backend/src/moderation.mjs` dosyasında tek fonksiyon:
`moderate(text) -> { ok: boolean, reason: "KUFUR_HAKARET"|"KISISEL_VERI"|"SPAM_ALAKASIZ"|null, flags: string[] }`
- Türkçe küfür/hakaret kelime listesi (büyük/küçük harf, Türkçe karakter ve basit gizleme `s*k`, `a.m.k` gibi varyantlara dayanıklı), telefon numarası (`05xx xxx xx xx`, `+90...`), TC kimlik no (11 hane), IBAN, e-posta ve URL tespiti.
- Saf fonksiyon: ağ yok, harici servis yok. `node --test` ile test dosyası yaz (temiz yorumlar geçmeli, 15+ kötü örnek yakalanmalı).
- `reason` değerleri kaldırma nedenleriyle (1-3) birebir eşleşir.

**`backend/db`**: `backend/src/db.mjs` (SQLite ya da basit JSON dosya, demo için ikisi de olur). Tablo `reviews`:
`sku, orderId, rating, text (NULL olabilir), saltHex (NULL olabilir), commentHashHex, reviewAddress, signature, status ("Active"|"Redacted"), createdAt` ve (`sku`, `orderId`) birincil anahtar.
- Fonksiyonlar: `saveReview(row)`, `getReviews(sku)`, `getReview(sku, orderId)`, `redactLocal(sku, orderId)` (text + saltHex'i NULL yapar), `tamperText(sku, orderId, newText)` (demo için, sadece text'i değiştirir).
- Veritabanı dosyası `.gitignore`'dadır, commit edilmez.

**`frontend/demo`**: Tek sayfa (framework zorunlu değil, düz HTML + JS yeterli). Ürün seç, yorumları listele, her yorumda doğrulama rozeti (yeşil ✓ doğrulandı / kırmızı ✗ kurcalanmış / gri "kaldırıldı"), yorum yazma formu (küfür girince 422 hatasını göster), **"Veritabanını kurcala" butonu** (`/api/demo/tamper` çağırır, sayfa yenilenince yorum kırmızıya döner), kaldırılan yorum sayısı. Backend hazır değilse HTTP sözleşmesindeki şekle uygun sabit veriyle (mock) çalış.

**`docs/pitch`**: Kod yok. 3 dakikalık demo akışı: (1) temiz yorum yazılır ✓ (2) küfürlü yorum reddedilir (3) DB'de yorum kurcalanır, kırmızıya döner (4) moderatör yorumu kaldırır, sayı görünür. Slayt: problem, çözüm, güven modeli tablosu, yol haritası. 30 örnek Türkçe yorum (2-3 küfürlü, 1-2 telefon numaralı, çoğu temiz).

## 10. Çalıştırma
```bash
node backend/src/hash.test.mjs        # V1 OK, V2 OK, V3 OK
anchor test                           # 8 passed (yalnızca program geliştiren için)
cd backend && node scripts/try-chain.mjs   # zincirden okur ve doğrular (anahtar gerekmez ama .local/first-review.json gerekir)
```
`try-chain.mjs --write` zincire gerçekten yazar ve sayaçları şişirir, **çalıştırma** (yalnızca koordinatör).

## 11. Yapma listesi
- Anchor programını (`programs/`) değiştirme, `anchor deploy` çalıştırma.
- Hash formülünü, normalizasyonu veya PDA seed'lerini değiştirme.
- Anahtar dosyası, `.env`, seed phrase, jeton (token) commit etme ya da sohbete yapıştırma.
- Zincire yazan koddan gerçek `sendAndConfirmTransaction` çağrısı yapma (koordinatör dışında anahtarın yok).
- Mainnet'e dokunma. Her şey devnet'tedir.
- Uydurma paket/API ekleme. Bu dosyada olmayan bir sözleşme gerekiyorsa kullanıcıya sor.

## 12. Sözlük (insan okuyucu için)
**Hash:** metnin parmak izi, tek harf değişse tamamen değişir. **PDA:** programın türettiği, zincirdeki kayıt adresi. **Relayer:** işlem ücretini ödeyen hesap. **Attester:** siparişi onaylayan taraf (gerçek hayatta e-ticaret firması). **Devnet:** parasız test ağı. **Redact:** yorumu kaldır, ama kaldırıldığını sakla.

## Sipariş doğrulama (28 Kasım, akşam): yukarıdaki HTTP sözleşmesini günceller
"Sipariş gerçek" imzası (attester) artık yalnızca mağaza sipariş kaydı onaylarsa atılır.
- `backend/data/orders.json`: demo sipariş kaydı (orderId, sku, status: delivered|cancelled|shipped, code, customer, date).
- `backend/src/orders.mjs`: `checkOrder({ sku, orderId, code })` sırayla: sipariş var mı, bu ürüne mi ait, fatura kodu doğru mu, teslim edilmiş mi. `ORDER_CHECK=off` ile kapatılır (yalnızca test için).
- `backend/scripts/orders-test.mjs`: `node scripts/orders-test.mjs`.
- `POST /api/reviews` gövdesine `code` (fatura doğrulama kodu) eklendi. Yeni yanıt: 403 `{ error: ORDER_NOT_FOUND | ORDER_SKU_MISMATCH | ORDER_CODE_INVALID | ORDER_NOT_ELIGIBLE, message }`. Sıra: doğrulama -> sipariş kontrolü -> moderasyon -> zincir. Moderasyon reddi (422) siparişi harcamaz.
- `GET /api/demo/orders?sku=` -> demo "fatura listesi" `[{ orderId, sku, status, code, customer, date, reviewed }]` (yalnızca demo; gerçek sistemde yok).
- Sınır: kodlar dosyada düz yazı, deneme sayısı sınırlı değil. Gerçek sistemde sipariş bilgisini mağazanın sipariş/e-fatura sistemi verir.

## Güvenlik, ön kontrol ve taze ürün (28 Kasım, akşam)
- **Moderatör parolası:** `POST /api/admin/redact` ve `POST /api/demo/tamper` artık `X-Admin-Token` başlığı ister (yoksa/yanlışsa 401 UNAUTHORIZED). Parola `ADMIN_TOKEN` ortam değişkeninden, yoksa `backend/.local/admin-token.txt` dosyasından gelir (ilk açılışta üretilir, git'e girmez) ve sunucu açılışında terminale yazılır. Sayfada `?mod=1` ile parola alanı çıkar.
- **CORS** varsayılan olarak kapalı (sayfalar aynı sunucudan gelir). Ayrı geliştirme sunucusu için: `CORS_ORIGIN=http://localhost:5173`.
- **Ön kontrol:** `cd backend && node scripts/preflight.mjs`: Node, dosyalar, anahtar-adres eşleşmesi, devnet erişimi, program/mağaza/ürün hesapları, relayer bakiyesi, testler, sunucu ve sayfalar. Para harcamaz, yazmaz. `HAZIR` görmeden sunuma başlama.
- **Yeni ürün:** `node scripts/add-product.mjs SKU-1010 "Ad" [sipariş sayısı] [--dry-run]` zincire ürün kaydeder (authority öder), `config.devnet.json` ve `data/orders.json` dosyalarını günceller. Sunucuyu yeniden başlat. Mağaza sayfası `?sku=SKU-1010` ile o ürüne bakar. Sunum için hep taze bir ürün kullan; prova için ayrı bir ürün.

## Hız sınırı, relayer koruması ve yazar silmesi (28 Kasım, akşam)
- `backend/src/guard.mjs`: bellek içi hız sınırı (10 dk pencere). Aynı siparişe 5 hatalı kod, aynı IP'den 15 hatalı sipariş denemesi, 20 yorum gönderimi, dakikada 300 API isteği sınırı. 429 döner. Kapatmak: `GUARD=off`. Vekil sunucu arkasında: `TRUST_PROXY=1`.
- Relayer bakiyesi 0.005 SOL altındaysa yeni yorum 503 `RELAYER_LOW` ile reddedilir (30 sn önbellekli).
- `POST /api/products/:sku/reviews/:orderId/delete` `{code}`: yazar kendi yorumunun metnini ve salt'ını siler (KVKK). Zincirde hash ve puan kalır. Durum `.local/deleted.json` içinde, listede `status: "Deleted"`. `ORDER_CHECK=off` iken devre dışı.
- Listeleme artık tek `getMultipleAccountsInfo` çağrısıyla yapılır; zincir okumaları 3 kez denenir.
