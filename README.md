# 🎮 WebRTC Co-op Streamer

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![TypeCheck](https://img.shields.io/badge/TypeCheck-checkJs%20passing-brightgreen.svg)](jsconfig.json)
[![WebRTC](https://img.shields.io/badge/WebRTC-60%20FPS%20Canvas-orange.svg)](ARCHITECTURE.md)
[![Cloudflare Tunnel](https://img.shields.io/badge/Tunnel-Cloudflare%20QUIC-F38020.svg)](ARCHITECTURE.md)

Yerel 2 oyunculu (aynı klavyeden oynanan) web oyunlarını internet üzerinden **sıfır gecikmeli (WebRTC 60 FPS)** eşli oyuna dönüştüren, telifsiz, açık kaynaklı yayın motoru ve oyun odası platformu.

```mermaid
flowchart LR
    A["Headless Chromium (Yerel Oyun Motoru)"] -->|Canvas captureStream 60fps| B["WebRTC MediaStream"]
    A -->|AudioNode Destination| B
    B -->|P2P WebRTC / Video + Ses| C["Ev Sahibi Tarayıcısı (Ateş - Ok Tuşları)"]
    B -->|Cloudflare Quick Tunnel| D["Misafir Mobil/Web (Su - Dokunmatik / WASD)"]
    C -->|WebSocket Bitmask| A
    D -->|WebSocket Bitmask| A
```

---

## ⚡ Hızlı Başlangıç (Quick Start)

### 1. Bağımlılıkları Yükleyin
```bash
npm install
```

### 2. Yerel Oyun Paketlerini Kurun
Motor telif haklarına saygı duyar; telifli oyun dosyaları repoda yer almaz. Oyun paketlerini yerel diskinize tek tıkla kurmak için:
```bash
npm run setup-games
```

### 3. Odayı Başlatın
```bash
npm start
```
Terminalde oluşan `hostUrl` adresini tarayıcınızda açın, `guestUrl` davet bağlantısını arkadaşınıza gönderin. Port açmaya veya statik IP'ye gerek yoktur.

---

## 🌟 Temel Özellikler

- **6 Tapınaklı Oyun Kütüphanesi:** Orijinal serinin 6 oyununu (Orman, Işık, Buz, Kristal, Elementler, Masallar) tek tıkla odaya yükleme.
- **%100 Yerel ve Reklamsız:** Tüm oyunlar yerel diskten sunulur (~0.2 sn açılış süresi). Üçüncü taraf reklam ağları, çerez onayları veya harici portal gecikmeleri yoktur.
- **Kusursuz Tuş Ayrımı:** Oyuncu 1 (Ateş) Ok Tuşları ile, Oyuncu 2 (Su) WASD veya sanal dokunmatik kontrollerle oynar; tuş çakışması yaşanmaz.
- **Ses Yankı İzolasyonu:** Oyun sesi ve oyuncuların mikrofon sesleri yankı yapmadan doğrudan WebRTC üzerinden aktarılır.
- **Kalıcı İlerleme:** Oyuncuların seviye kayıtları (`localStorage`) `local/save.json` dosyasında otomatik yedeklenir.
- **Tip Güvenliği:** Proje genelinde `checkJs: true` aktif edilmiştir (`npm run typecheck`).

---

## 📚 Dokümantasyon

| Doküman | Açıklama |
| :--- | :--- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Katmanlı mimari, WebRTC/WebSocket veri akışı ve güvenlik sınırları |
| [ROADMAP.md](ROADMAP.md) | Proje sürüm geçmişi ve gelecek vizyonu |
| [CHANGELOG.md](CHANGELOG.md) | Keep a Changelog standardında sürüm tarihçesi |
| [KNOWLEDGE.md](KNOWLEDGE.md) | Mühendislik hafızası, kritik gotchas ve mimari kararlar (ADR) |
| [TASKS.md](TASKS.md) | Tamamlanan ve sıradaki mühendislik görevleri |
| [SKILLS.md](SKILLS.md) | Geliştirme sürecinde kullanılan beceri ve standartlar |
| [LICENSE](LICENSE) | GNU General Public License v3.0 |

---

## ⚖️ Yasal Uyarı
Bu proje yalnızca bir **yayın ve eşli oyun motorudur**. Ateş ve Su oyunlarının isim, görsel ve ses hakları Oslo Albet / Agame / Spil Games'e aittir. Bu repository hiçbir telifli oyun dosyasını barındırmaz ve dağıtmaz.

---

## Controls and resilience

- **Gamepad:** plug in or wake a controller (press any button) and the header shows "Gamepad Bağlandı (Xbox / PlayStation / ...)". Left stick (deadzone 0.25) or D-pad left/right move, A / Cross, D-pad up or stick up jump. Keyboard, gamepad and touch are merged with OR, so releasing one device never releases a direction another still holds.
- **Touch:** on touch devices a left/right pad and a large jump button appear over the game (hidden on desktop). They are multi-touch, a finger can slide between buttons, and `touch-action: none`, no-zoom viewport and `overscroll-behavior` stop scrolling, pinch zoom and pull-to-refresh from stealing the gesture.
- **Stuck keys:** the page sends the full input state at least every 50 ms (20 Hz) even when nothing changed, edges are duplicated over the reliable WebSocket, and the server releases every key of a client that was silent for 250 ms. A lost UDP packet therefore corrects itself on the next snapshot.
- **Reconnect:** if the WebRTC state becomes `disconnected` (2 s grace) or `failed`, the page asks the host for an ICE restart on the same connection (up to 3 attempts). Only after that does it drop to the JPEG fallback and negotiate a fresh connection. WebSocket drops reconnect automatically; a half-open socket is terminated by a 5 s ping so the seat frees quickly.

## Voice chat

Each player can switch the microphone on in the chat panel ("Mikrofonu Aç"). The mic rides on a dedicated audio transceiver of the existing WebRTC connection; the host's game page relays it to the other player (no mixing, no recording, nothing is stored). "Bas-Konuş (V)" makes the mic transmit only while V is held. The friend's voice plays in its own `<audio id="peerVoice">` with its own volume slider, separate from the game sound. Browsers only allow microphones on `https://` or `localhost`; the tunnel link is https. Voice needs the WebRTC video path (not the JPEG fallback).

## Save state

The persistent Chrome profile (`local/chrome-profile`) keeps the game's localStorage. The server additionally mirrors the game keys (`fb-*`, `fbrq_*`, `fbwg*`) into `local/save.json` every 3 s when they change (previous version kept as `save.json.bak`, written atomically, empty reads never overwrite a backup). On start, any backed-up key that is missing from the profile is restored before the game boots, so deleting the profile does not lose progress. The host can download the file from `/save.json?token=<hostToken>`; the host page shows the last backup time.

Tests: `npm test`. With the game running in its first tutorial level, `npm run test:live` checks two real protocol clients, including one via the public tunnel, using character positions in game frames. `npm run test:ui` checks the two browser interfaces. Real remote-PC testing is separate from same-PC/tunnel tests. `local/` is ignored and contains the private Chrome profile, session secrets, screenshots and tunnel logs.

`node features/session/sandbox-check.cjs` opens two visible, independent Chrome processes with separate browser contexts and Chromium sandboxing enabled. The guest opens the public invitation. After video connects and a 10-second warmup, it records 60 seconds of compositor `presentedFrames`, per-second FPS, decoder statistics, screenshots, and a 30-FPS gate in `local/sandbox-performance.json`. The windows remain open. This shares the physical CPU, GPU and network; it is not a pair of VMs or remote physical computers. The video peer path can remain local even though signaling traverses the public tunnel. `MEASURE_SECONDS` changes the duration. `START_LEVEL=1` clicks the first tutorial node when the level-selection map is open. `KEEP_OPEN=0` closes the test windows after measurement.

Sources: https://www.agame.com/game/fireboy-and-watergirl-the-forest-temple · https://github.com/cranebeaker/coop-anything · https://github.com/cloudflare/cloudflared/releases/tag/2026.10.3
