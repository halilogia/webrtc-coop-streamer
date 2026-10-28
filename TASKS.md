# Proje Görev Durumu (TASKS)

WebRTC Co-op Streamer projesinin aktif ve tamamlanan mühendislik görevleri.

---

## Tamamlanan Görevler
- [x] **Headless Chrome WebRTC Akış Motoru:** Canvas 60 FPS video ve ses yakalama.
- [x] **Klavye ve Dokunmatik Bitmasking:** Çakışmasız 2 oyunculu girdi ayrımı.
- [x] **Cloudflare Quick Tunnel:** NAT/Port açmadan internet üzerinden oynanabilirlik.
- [x] **Koyu Cam Tapınak Arayüzü (Stitch Hub):** 6 tapınaklı ana sayfa ve sahne navigasyonu.
- [x] **Mobil Uyum ve Ergonomik Kontroller:** D-pad ve alt çekmece sohbeti.
- [x] **JavaScript Tip Güvenliği:** `checkJs: true`, `jsconfig.json` ve `globals.d.ts` entegrasyonu.
- [x] **SideBanners Reklam Çökmesi Giderimi:** Seviye 4 sonu ve boyutlandırma hatalarının temizlenmesi.
- [x] **6 Tapınak Oyununun Yerel Diske İndirilmesi:** `local/games/` altında 100% offline çalıştırma.
- [x] **Telif İzolasyonu ve Temiz Git Standartı:** Oyunların `.gitignore` ile korunması, sadece motorun Git'e taşınması ve `npm run setup-games` komutunun yazılması.
- [x] **8 Çekirdek Dokümantasyon Kurulumu (core-docs):** README, ARCHITECTURE, ROADMAP, CHANGELOG, KNOWLEDGE, TASKS, SKILLS, LICENSE.

---

## Sıradaki Görevler
- [ ] **Özel Oyun Ekleme (Custom ROM/HTML5 Drag-Drop):** Kullanıcının kendi 2 kişilik web oyunlarını sürükleyip bırakarak oynamasını sağlayan modül.
- [ ] **WebCodecs Donanım Hızlandırma:** Çok düşük sistemli istemciler için doğrudan GPU tabanlı video çözümleme.
- [ ] **Seyirci Modu:** Odaya izleyici olarak bağlanabilme yeteneği.
