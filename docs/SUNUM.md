> **Not:** Türkçe sunum notları, demo akışı eskidir (e-posta tek kullanımlık link akışından önce yazıldı). Güncel akış için DEMO.md dosyasına bak.

# ProofReview: Sunum Notları

## Tek cümle
Yorum metnini değil, parmak izini (hash) Solana'ya yazıyoruz: yorum sonradan değiştirilirse fark edilir, her siparişe tek yorum hakkı var, küfürlü yorumlar yayına girmeden elenir, kaçanlar kaldırılır ama kaldırma kaydı kalır.

## Sorun
Mağazalar kendi veritabanındaki yorumları sessizce silebiliyor ya da değiştirebiliyor. Kullanıcı gördüğü yorumun gerçek ve değiştirilmemiş olduğundan emin olamıyor.

## Nasıl çalışıyor
1. **Sipariş:** Mağazanın sipariş sistemi "bu sipariş gerçek" der. Her siparişle tek yorum yazılabilir (zincirde aynı adres ikinci kez açılamaz).
2. **Yazım:** Yorum önce moderasyondan geçer. Metin sunucuda saklanır, zincire yalnızca puan ve metnin SHA-256 parmak izi yazılır.
3. **Doğrulama:** Ekrandaki metnin parmak izi hesaplanır, zincirdekiyle karşılaştırılır. Uyuşmuyorsa yorum değiştirilmiştir.
4. **Kaldırma:** Moderatör uygunsuz yorumu kaldırır. Metin silinir, puan ve kaldırma kaydı zincirde kalır, kaldırılan yorum sayısı herkese görünür.

## 3 dakikalık demo akışı
Hazırlık (sunumdan 1 saat önce): `cd backend && node scripts/preflight.mjs` ile `HAZIR` görmeden başlama. Sunum için **taze bir ürün** aç: `node scripts/add-product.mjs SKU-1010 "Patika Kablosuz Kulaklık"` (önce `--dry-run`), sunucuyu yeniden başlat ve bu ürünle **hiç deneme yapma**. Prova için ayrı bir ürün kullan (ör. SKU-1005). Sunucu terminalinde yazan moderatör parolasını hazır tut. İki sekme: `http://localhost:3000/?sku=SKU-1010` (mağaza) ve `http://localhost:3000/?sku=SKU-1010&mod=1` (moderatör). İnternet var. Yedek: `/classic.html` ve ekran kaydı videosu.

1. **Sahte sipariş:** Uydurma bir sipariş numarası (ör. ORD-9999) ya da iptal edilmiş bir sipariş (DEMO-1009) ile yorum yazmayı dene. Mağaza kayıtlarında yok ya da yorum için uygun değil denir, zincire hiçbir şey yazılmaz. Yanlış fatura kodu da reddedilir.
2. **Gerçek sipariş, temiz yorum:** Sağdaki “Demo: müşterinin fatura listesi”nden teslim edilmiş bir siparişe tıkla (numara ve fatura kodu forma dolar). “Kulaklık uzun kullanımda rahattı.” yaz, gönder. “Doğrulandı” çıkar. “Explorer işlemi” bağlantısıyla zincirdeki kaydı göster. Aynı siparişle ikinci yorum denenirse reddedilir.
3. **Küfürlü yorum:** Geçerli bir siparişle küfür içeren bir yorum dene. Sebebiyle reddedilir, zincire hiçbir şey yazılmaz ve sipariş harcanmaz.
4. **Metni değiştir:** Bir kartta “Metni değiştir ve tekrar doğrula” aç, metni değiştir, doğrula. İki hash farklı çıkar: “İçerik uyuşmuyor”.
5. **Veritabanı saldırısı:** Moderatör sekmesinde “Saldırı” düğmesine bas. Kart kırmızıya döner: mağaza metni değiştirdi, zincirdeki parmak izi değişmedi.
6. **Moderatör kaldırması:** Filtrenin kaçırdığı bir yorumda “Moderatör olarak kaldır” de. Metin gider, puan kalır, özet satırı “N yorum kaldırıldı, kaldırılanlar hariç ortalama X” olur.

## Dürüst sınırlar (jüri sorarsa saklamayın)
- **Tamper-evident, trustless değil:** Mağaza hâlâ metni değiştirebilir, ama bu fark edilir. Engellemiyoruz, kanıtlıyoruz.
- **Sipariş doğrulaması demo düzeyinde:** Mağazanın sipariş sistemini `backend/data/orders.json` temsil ediyor (sipariş var mı, bu ürüne mi ait, fatura kodu doğru mu, teslim edilmiş mi). “Sipariş gerçek” imzası yalnızca bu kontrolden geçince atılıyor. Gerçek sistemde bunu mağazanın sipariş ve e-fatura sistemi verir. Kodlar dosyada düz yazı duruyor ve deneme sayısı sınırlı değil; gerçek sistemde ikisi de olmaz.
- **Moderasyon kelime ve kalıp tabanlı:** Bir kısmını kaçırabilir. İkinci savunma hattı moderatör kaldırması. Üretimde makine öğrenmesi modeli de eklenir.
- **Kaldırılan yorumun puanı ortalamada kalır:** Bilinçli tasarım, şeffaflık için. İki ortalama da gösteriliyor.
- **Devnet:** Gerçek para yok, ücretleri sunucu (relayer) öder, kullanıcıdan cüzdan istemiyoruz.

## Jüri soruları ve cevaplar
- **Neden blockchain?** Mağaza kendi veritabanında sessizce değiştirmesin; doğrulamayı üçüncü bir taraf (zincir) yapsın.
- **Moderatör kötüye kullanırsa?** Her kaldırma zincirde imzalı bir işlem, kaldırılan sayısı herkese açık görünüyor.
- **KVKK / silme hakkı?** Metin zincirde değil. Metnin tuzu (salt) silinince parmak izi geri çözülemez, yani veri fiilen silinmiş olur.
- **Aynı kişi birden fazla yorum yazabilir mi?** Her gerçek siparişe bir yorum. Birden fazla sipariş varsa birden fazla yorum, kasıtlı.
- **Maliyet?** İşlem başına çok küçük bir ücret, mağaza ya da platform öder.
- **Sipariş gerçek mi, nasıl anlıyorsunuz?** Mağazanın kendi sipariş kaydıyla karşılaştırıyoruz: sipariş var mı, bu ürüne mi ait, fatura kodu doğru mu, teslim edilmiş mi. Hepsi geçerse “sipariş gerçek” imzası atılır; yorum hakkı zincirde bu siparişe bağlanır ve ikinci kez kullanılamaz.
