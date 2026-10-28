# Yol Haritası (ROADMAP)

WebRTC Co-op Streamer platformunun makro geliştirme aşamaları ve vizyonu.

---

## v1.0 - Temel Eşli Oyun ve WebRTC Motoru (Tamamlandı)
- [x] Headless Chromium üzerinden tuval (`canvas`) yakalama ve WebRTC 60 FPS yayın.
- [x] Host ve Guest için tuş ayrımı (Ateş: Yön Tuşları | Su: W/A/D).
- [x] Cloudflare Quick Tunnel ile port açmadan güvenli HTTPS/WSS davet linki üretimi.
- [x] WebRTC başarısız olduğunda 15 FPS JPEG yedek akış mekanizması.
- [x] Çift taraflı sesli iletişim (Push-to-Talk ve açık mikrofon).
- [x] Oyuncu kayıtlarının (`localStorage`) `save.json` olarak otomatik yedeklenmesi.

---

## v1.1 - 6 Tapınaklı Oyun Kütüphanesi ve Yerel Disk Mimarisi (Mevcut Sürüm)
- [x] Orijinal serinin 6 oyununu (Orman, Işık, Buz, Kristal, Elementler, Masallar) destekleyen ana sayfa (`#hubView`).
- [x] Telifli oyun dosyalarının `local/games/` altında yerel diske indirilmesi ve 0.2 saniyede açılması.
- [x] Harici portal reklamlarının ve seviye sonu çökmesine sebep olan `SideBanners` çağrılarının temizlenmesi.
- [x] Mobil-first dokunmatik kontroller (Sol/Sağ D-pad ve Zıplama) ve akıcı alt çekmece sohbeti.
- [x] `checkJs: true` tip kontrolü ve Playwright tabanlı uçtan uca etkileşim testleri.
- [x] Telif izolasyonu: Sadece özgün motorun Git'e yüklenmesi ve `npm run setup-games` kurulum aracı.

---

## v2.0 - Gelecek Vizyon ve Genişletilebilirlik
- [ ] **Özel Oyun Ekleme (Custom ROM/HTML5 Loader):** Kullanıcıların kendi 2 kişilik HTML5 oyunlarını sürükleyip bırakarak odaya ekleyebilmesi.
- [ ] **Turn Relay (Garantili P2P):** Kısıtlayıcı kurumsal ağlar ve SIM kartlı mobil bağlantılar için yedek WebRTC TURN sunucusu entegrasyonu.
- [ ] **Düşük Gecikmeli WebCodecs / AV1 Donanım Kodlaması:** Daha düşük bant genişliğinde kristal netliğinde 1080p60 akış.
- [ ] **Seyirci Modu (Spectator Mode):** Odaya 3. ve 4. kişilerin yalnızca izleyici ve sohbetçi olarak katılabilmesi.
