# Değişiklik Günlüğü (CHANGELOG)

Bu projedeki tüm önemli değişiklikler bu dosyada belgelenmektedir. Format [Keep a Changelog](https://keepachangelog.com/tr/1.0.0/) standardına ve [Semantic Versioning](https://semver.org/spec/v2.0.0.html) yapısına uygundur.

---

## [1.1.0] - 2026-10-28

### Added
- **6 Oyunlu Yerel Tapınak Kütüphanesi:** Orijinal serinin 6 oyunu yerel diske (`local/games/`) kuruldu ve `/games/` rotasıyla anında açılacak şekilde bağlandı.
- **Tek Tıkla Oyun Kurulum Aracı:** `npm run setup-games` komutu ile açık kaynak repoyu klonlayanların oyun paketlerini yerel disklerine tek tıkla kurabilmesi sağlandı.
- **Koyu Cam Tapınak Arayüzü (Stitch/Elemental Archives):** Pop-up arayüz kaldırıldı; doğrudan ana sayfa (`#hubView`) olarak 6 tapınak kartı, canlı oda bağlantısı ve rol göstergeleri konumlandırıldı.
- **Kalıcı `checkJs` Standardı:** `jsconfig.json` ve `globals.d.ts` ile tüm JavaScript projesinde tip kontrolü (`npm run typecheck`) zorunlu kılındı.

### Changed
- **Odaya Giriş Mekanizması:** Kartların tüm yüzeyi tıklanabilir hale getirildi; ana sayfaya büyük hero butonu, canlı oyun sahnesine kütüphaneye geri dönüş butonu eklendi.
- **Telif İzolasyonu:** `.gitignore` güncellenerek telifli oyun dosyalarının (`local/`, `games/`) Git reposuna asla girmemesi sağlandı.

### Fixed
- **Yavaş Açılma ve GDPR Çerez Takılması:** Uzak portal bağımlılıkları kesilerek oyunların 0.2 saniyede yerel diskten doğrudan tuval başlatması sağlandı.
- **SideBanners Reklam Çökmesi:** 4. seviyede ve yeniden boyutlandırmada ortaya çıkan `Uncaught TypeError: Cannot read properties of null (reading 'loadBanner')` hatası etkisizleştirildi.
- **WebSocket `hello` Olayındaki Hata:** `openHub is not defined` referans hatası temizlendi, rol atamaları garanti altına alındı.
- **Canlı Sohbet Kirliliği:** Otomasyon testlerinin sunucu bellek geçmişinde (`chatLog`) bıraktığı test mesajları temizlendi.

---

## [1.0.0] - 2026-10-26

### Added
- İlk kararlı sürüm: Headless Chrome tuval yakalama ve WebRTC 60 FPS yayın motoru.
- Oyuncu 1 (Ateş / Yön Tuşları) ve Oyuncu 2 (Su / WASD) girdi ayrımı.
- Cloudflare Quick Tunnel ve P2P WebRTC ses/video iletimi.
- Dokunmatik mobil kontroller ve oyun içi canlı sohbet.
