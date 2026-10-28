# Mühendislik Hafızası ve Mimari Kararlar (KNOWLEDGE)

Bu doküman, WebRTC Co-op Streamer projesinin oturumlar arası kalıcı mühendislik hafızasını, karşılaşılan kritik tuzakları ve mimari kararları (ADR) içerir.

---

## 1. Mimari Kararlar (ADR)

### ADR-01: Telifli Varlıkların Git Dışında Tutulması (Emülatör Modeli)
- **Sorun:** Orijinal Ateş ve Su oyunlarının kodları, müzikleri ve görselleri telif hakkına tabidir. Repoya eklenmesi DMCA riskine yol açar.
- **Karar:** Oyun dosyaları `.gitignore` altında (`local/games/`) tutulur. Repoya yalnızca motor, arayüz ve orkestrasyon kodları yüklenir. İndirme işlemi `npm run setup-games` ile son kullanıcı bilgisayarında yerel olarak yapılır.

### ADR-02: Yerel Disk vs. Uzak Portal Yükleme
- **Sorun:** Uzak portallardan (GameDistribution vb.) iframe veya link ile çekilen oyunlar; GDPR/çerez izin pop-up'ları, üçüncü parti reklam SDK'ları ve ağ gecikmesi nedeniyle 20-30 saniye gecikmeyle veya mavi ekranda takılmaktadır.
- **Karar:** Tüm oyunlar Windows 10 UWP HTML5 paketlerinden yerel diske aktarılmıştır. Sunucu `/games/<id>/index.html` üzerinden doğrudan statik tuval sunar (Yükleme süresi: ~0.2 sn).

---

## 2. Kritik Gotchas (Tuzaklar ve Çözümleri)

1. **Cloudflare Tunnel Tünel Adresi Eşleşmesi (Hata 10005):**
   - Cloudflare tünel loglarında bazen `api.trycloudflare.com` geçer.
   - Bu adres davet linki olarak yakalanırsa misafir 405 Method Not Allowed alır.
   - **Çözüm:** Regex mutlaka negatif filtre içermelidir: `/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/`

2. **Gömülü Reklam (SideBanners) ve Yeniden Boyutlandırma Çökmesi:**
   - Oyun motoru pencere boyutu değiştiğinde `c.adWrapper.loadBanner()` çağırır. Reklam ağları engelli olduğunda nesne `null` döner ve Phaser render döngüsü durur. WebRTC 10 saniye sonra siyah ekranda kilitlenir.
   - **Çözüm:** `b.prototype.resize = function() { return; };` ve `c.prototype.loadBanner = function() { return null; };` ile kaynak kod düzeyinde etkisizleştirilmelidir.

3. **Sekme Minimizasyonu / Uyandırma:**
   - Tarayıcı arka plana atıldığında WebRTC video dekodunu durdurur. Geri dönüldüğünde siyah ekran kalmaması için `visibilitychange` ve `window.focus` dinleyicileriyle `rtcStart` tetiklenir.

4. **JavaScript Tip Güvenliği (`checkJs`):**
   - TypeScript derleyicisinin Node.js ve DOM API'lerini aynı anda tanıması için `jsconfig.json` içinde `lib: ["ES2022", "DOM"]` ve `types: ["node"]` tanımlanmalı, global kancalar `globals.d.ts` ile sağlanmalıdır.
