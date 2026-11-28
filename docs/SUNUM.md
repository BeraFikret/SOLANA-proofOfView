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
Hazırlık: sunucu çalışıyor (`cd backend && node src/server.mjs`), iki sekme açık: `http://localhost:3000/` (mağaza) ve `http://localhost:3000/?mod=1` (moderatör). İnternet var. Yedek: `/classic.html`.

1. **Temiz yorum:** Mağaza sayfasında "Kulaklık uzun kullanımda rahattı." yaz, gönder. "Doğrulandı" çıkar. "Explorer işlemi" bağlantısıyla zincirdeki kaydı göster.
2. **Küfürlü yorum:** Küfür içeren bir yorum dene. Sebebiyle reddedilir, zincire hiçbir şey yazılmaz.
3. **Metni değiştir:** Bir kartta "Metni değiştir ve tekrar doğrula" aç, metni değiştir, doğrula. İki hash farklı çıkar: "İçerik uyuşmuyor".
4. **Veritabanı saldırısı:** Moderatör sekmesinde "Saldırı" düğmesine bas. Kart kırmızıya döner: mağaza metni değiştirdi, zincirdeki parmak izi değişmedi.
5. **Moderatör kaldırması:** Filtrenin kaçırdığı bir yorumda "Moderatör olarak kaldır" de. Metin gider, puan kalır, özet satırı "N yorum kaldırıldı, kaldırılanlar hariç ortalama X" olur.

## Dürüst sınırlar (jüri sorarsa saklamayın)
- **Tamper-evident, trustless değil:** Mağaza hâlâ metni değiştirebilir, ama bu fark edilir. Engellemiyoruz, kanıtlıyoruz.
- **Prototipte sipariş doğrulaması yok:** "Sipariş gerçek" imzası backend'de otomatik atılıyor. Gerçek sistemde mağazanın sipariş/e-fatura sistemi verir.
- **Moderasyon kelime ve kalıp tabanlı:** Bir kısmını kaçırabilir. İkinci savunma hattı moderatör kaldırması. Üretimde makine öğrenmesi modeli de eklenir.
- **Kaldırılan yorumun puanı ortalamada kalır:** Bilinçli tasarım, şeffaflık için. İki ortalama da gösteriliyor.
- **Devnet:** Gerçek para yok, ücretleri sunucu (relayer) öder, kullanıcıdan cüzdan istemiyoruz.

## Jüri soruları ve cevaplar
- **Neden blockchain?** Mağaza kendi veritabanında sessizce değiştirmesin; doğrulamayı üçüncü bir taraf (zincir) yapsın.
- **Moderatör kötüye kullanırsa?** Her kaldırma zincirde imzalı bir işlem, kaldırılan sayısı herkese açık görünüyor.
- **KVKK / silme hakkı?** Metin zincirde değil. Metnin tuzu (salt) silinince parmak izi geri çözülemez, yani veri fiilen silinmiş olur.
- **Aynı kişi birden fazla yorum yazabilir mi?** Her gerçek siparişe bir yorum. Birden fazla sipariş varsa birden fazla yorum, kasıtlı.
- **Maliyet?** İşlem başına çok küçük bir ücret, mağaza ya da platform öder.
