# Mimari ve Tasarım Prensipleri (ARCHITECTURE)

WebRTC Co-op Streamer, yerel 2 oyunculu HTML5 oyunlarını internet üzerinden sıfır gecikmeli (WebRTC 60 FPS) eşli oyuna dönüştüren güvenli bir yayın motorudur.

```mermaid
flowchart TD
    subgraph Host Workstation
        A[Headless Chrome Runtime] -->|Canvas captureStream 60fps| B[WebRTC PeerConnection]
        A -->|AudioNode Destination| B
        C[HTTP / WebSocket Server :4183] -->|Signaling & Bitmask| A
        D[Local Games Storage local/games/] -->|Static HTTP 0.2s| A
    end
    subgraph Clients
        B -->|P2P WebRTC / Video + Audio| E[Host Player / Arrows]
        B -->|QUIC Cloudflare Tunnel| F[Guest Player / WASD / Touch D-Pad]
        E -->|WebSocket Bitmask| C
        F -->|WebSocket Bitmask| C
    end
```

---

## 1. Katmanlı Mimari Sorumlulukları (SRP)

1. **`core/` (İş Mantığı ve Kurallar):**
   - `mask.cjs`: Oyuncu girdilerini 3-bit durum maskesine dönüştürme ve tuş çözümleme.
   - `input.cjs`: Oyuncuların sadece izin verilen tuşları tetiklemesini sağlayan rol filtresi.
   - `save.cjs`: Yerel Chrome profilindeki ilerlemeyi (`localStorage`) JSON yedek olarak yakalama.
2. **`features/` (Oturum ve Medya Akış Altyapısı):**
   - `features/session/index.cjs`: WebSocket oturum yönetimi, Cloudflare tünel orkestrasyonu, oyun seçici ve HTTP sunucusu.
   - `features/stream/index.cjs`: Headless tarayıcı tuvalini `captureStream` ile WebRTC akışına dönüştürme ve ses aktarımı.
3. **`shared/` (Kullanıcı Arayüzü & İstemci):**
   - `shared/index.html`: Karanlık cam (glassmorphism) tapınak kütüphanesi ana sayfası ve canlı oyun sahnesi.
   - `shared/stream.js`: WebRTC video alıcısı, dinamik çözünürlük uyarlaması (ABR), sanal dokunmatik D-pad kontrolleri ve yeniden bağlanma mekanizması.

---

## 2. Güvenlik ve İzolasyon Sınırları

- **Girdi İzolasyonu:** Misafir oyuncu yalnızca `A / W / D` tuşlarını veya sanal dokunmatik kontrolleri tetikleyebilir. Sunucu tarafında key-whitelisting uygulanır; rastgele tuşlar, kısayollar veya fare tıklamaları engellenir.
- **Telifli Varlık İzolasyonu:** Telifli oyun dosyaları (`local/games/`) motor kodundan bağımsızdır. Asla Git reposuna dahil edilmez.
- **Ses Yankı İzolasyonu:** Headless tarayıcı hoparlöre doğrudan ses basmaz. `AudioNode.prototype.connect` kancası ile ses doğrudan WebRTC hedefine akıtılır; ev sahibinde çift ses oluşmaz.

---

## 3. Tip Güvenliği Standardı (`checkJs`)

Projede `jsconfig.json` ile `checkJs: true` aktif edilmiştir. `npm run typecheck` komutu kod tabanında 0 hatayla çalışır.
