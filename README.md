# ProofReview

Doğrulanabilir yorum sistemi (Solana devnet). Yorum metni normal veritabanında durur, **parmak izi (hash) + puan** zincire yazılır. Biri veritabanındaki yorumu değiştirirse hash tutmaz ve arayüz kırmızıya döner. Moderasyon yorumu silmez, "kaldırıldı" olarak işaretler ve kaldırma sayısı herkese açık kalır.

## Durum
| Parça | Durum |
|---|---|
| Anchor programı (4 talimat) | Hazır, devnet'te deploy edilmiş, 8 test geçiyor |
| Hash modülü | Hazır, spec test vektörleriyle doğrulandı (`backend/src/hash.mjs`) |
| Mağaza/ürün kaydı (setup script) | Yapılacak |
| Backend (moderasyon, SQLite, zincire yazma) | Yapılacak |
| Demo sayfası + kurcalama butonu | Yapılacak |

Program ID (devnet): `DbhKFTaeExt5MAeLsRVbPqTeoy1AgrZa1gY5Wx9EkwWo`

## Zincirdeki yapı
| Hesap | Seed'ler |
|---|---|
| MerchantConfig | `["merchant", authority]` |
| ProductStats | `["product", merchant, product_id_hash]` |
| ReviewAccount | `["review", product, order_ref]` |

Talimatlar: `initialize_merchant`, `register_product`, `submit_review` (attester imzası gerekir, aynı sipariş ikinci kez yorum yazamaz), `redact_review` (sadece moderatör). Tam arayüz: `idl/proofreview.json`.

## Çalıştırma
```bash
node backend/src/hash.test.mjs   # sadece Node gerekir, V1-V3 OK görmelisin
anchor test                      # program testleri (Anchor 1.2.x, Solana CLI 4.x)
```

## Önemli kurallar
- **Anahtar dosyalarını (.json cüzdanlar, .env) asla commit etme.** `backend/.env.example`'a bak, gerçek anahtarlar özel kanaldan verilir.
- `submit_review` için attester, `redact_review` için moderatör anahtarı gerekir. Bu anahtarlar olmadan zincire yazamazsın. Zincir tarafı hazır, geri kalan işler anahtarsız da yapılabilir (mock kullan).
- Her iş kendi branch'inde yapılır, `main`'e doğrudan push yok.

## Branch'ler
| Branch | İş |
|---|---|
| `backend/moderation` | Küfür, telefon, TC kontrolü (regex + kelime listesi) |
| `backend/db` | SQLite şeması, yorum kaydetme/okuma, salt üretimi |
| `backend/chain-submit` | Yorumu zincire yazma (relayer + attester) |
| `frontend/demo` | Demo sayfası, hash doğrulama, kurcalama butonu |
| `docs/pitch` | Pitch, demo videosu, 30 Türkçe örnek yorum |

## Lisanslar
The [Turkish word list](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/blob/5faf2ba42d7b1c0977169ec3611df25a3c08eb13/tr) (`backend/data/badwords.tr.txt`) and the [English source list](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/blob/5faf2ba42d7b1c0977169ec3611df25a3c08eb13/en) are part of LDNOOBW, © 2012–2020 Shutterstock, Inc., under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The Turkish entries are unchanged. ProofReview's `backend/data/badwords.en.txt` uses a subset of English entries and adds common inflections. English matching uses whole words and covers selected masked, spaced, and letter–number variants.

## Patika tarayıcı demosu

Bu dal `SKU-1001` için mağaza ekranını mevcut backend’de sunar. Node 20.20+ ve pnpm ile:

```sh
cd backend
pnpm install --frozen-lockfile
node src/server.mjs
```

[Mağazayı tarayıcıda aç](http://127.0.0.1:3000/). Ekipteki yedek ekran `/classic.html` adresindedir. Sunucu varsayılan yerel imza dosyası yollarını kullanır. Başka bir dizin kullanıyorsan `RELAYER_KEYPAIR` ve `ATTESTER_KEYPAIR` dosya yollarını ortam değişkeni olarak ver. `.env` kullanıyorsan sunucuyu `node --env-file=.env src/server.mjs` ile başlat.

Ekran, yorumları mevcut listeleme ucundan okur ve mevcut `POST /api/reviews` üzerinden gönderir. Yorum kartında zincir hesabı ve işlem imzası varsa Explorer bağlantıları görünür. **Metni değiştir ve tekrar doğrula** kontrolü aday metni `POST /api/products/:sku/reviews/:orderId/verify` üzerinden karşılaştırır. Bu doğrulama ucu yalnızca okur. Aday metin tarayıcıda kalır ve mevcut yorum kaydı korunur.
