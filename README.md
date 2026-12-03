<div align="center">

# 🎮 WebRTC Co-op Streamer

**Turn local 2-player same-keyboard web games into low-latency (60 FPS WebRTC) online co-op sessions.**  
An open-source, ad-free streaming engine and game lobby powered by Headless Chromium, WebRTC Canvas/Audio capture, WebSockets, and Cloudflare Quick Tunnels.

[![License: GPL-3.0](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)
[![TypeCheck](https://img.shields.io/badge/TypeCheck-checkJs%20passing-brightgreen.svg)](jsconfig.json)
[![WebRTC](https://img.shields.io/badge/WebRTC-60%20FPS%20Canvas-orange.svg)](ARCHITECTURE.md)
[![Cloudflare Tunnel](https://img.shields.io/badge/Tunnel-Cloudflare%20QUIC-F38020.svg)](ARCHITECTURE.md)

<br>

<img src="screenshots/1_main_menu.png" alt="WebRTC Co-op Streamer Main Menu" width="390" /> <img src="screenshots/4_coop_lobby.png" alt="WebRTC Co-op Lobby" width="390" />

</div>

---

## ✨ Overview & Features

```mermaid
flowchart LR
    A["Headless Chromium (Local Game Engine)"] -->|Canvas captureStream 60fps| B["WebRTC MediaStream"]
    A -->|AudioNode Destination| B
    B -->|P2P WebRTC Video + Audio| C["Host Browser (Player 1 - Arrow Keys)"]
    B -->|Cloudflare Quick Tunnel| D["Guest Mobile/Web (Player 2 - Touch / WASD)"]
    C -->|WebSocket Bitmask| A
    D -->|WebSocket Bitmask| A
```

- **60 FPS WebRTC Streaming & Zero Port Forwarding:** Streams game canvas and audio directly over WebRTC, using Cloudflare Quick Tunnels (`https://`) so guests can join from any browser or mobile device without port forwarding or a static IP.
- **6-Temple Local Game Launcher:** Supports loading the 6 classic co-op temple games locally from disk (`~0.2 s` startup) with zero ads, cookie banners, or third-party portal lag.
- **Conflict-Free Controls (Keyboard, Gamepad & Multi-Touch):**
  - Player 1 uses **Arrow Keys**; Player 2 uses **WASD**, **Gamepad** (Xbox/PlayStation left stick or D-pad + A/Cross), or an adaptive **multi-touch overlay** on mobile (`touch-action: none`).
  - Inputs from keyboard, gamepad, and touch are merged via bitwise `OR`, and full input snapshots are sent at `20 Hz` (`50 ms`) with `250 ms` server-side stale-key release to prevent stuck keys.
- **Resilient Reconnection:** Automatically attempts up to 3 WebRTC ICE restarts on `disconnected` (`2 s` grace) or `failed` states before falling back to JPEG frames, with `5 s` WebSocket ping/pong keepalive.
- **Echo-Isolated Voice Chat:** Optional peer-to-peer microphone relay over a dedicated WebRTC audio transceiver with Push-to-Talk (`V`) and an independent volume slider (`<audio id="peerVoice">`).
- **Persistent Save State:** Mirrors game `localStorage` keys (`fb-*`, `fbrq_*`, `fbwg*`) atomically to `local/save.json` (with `save.json.bak`) every `3 s` on change, restoring missing keys on startup.

---

## 🛠️ Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Runtime & Engine** | Node.js, Playwright (`1.62.1`), Headless Chromium |
| **Transport & Signaling** | WebRTC (`MediaStream`, `RTCPeerConnection`), WebSockets (`ws`), Cloudflare Quick Tunnel |
| **Testing & Type Safety** | Node built-in test runner (`node --test`), TypeScript `checkJs` (`jsconfig.json`), `jpeg-js` |

---

## 🚀 Installation & Quick Start

### 1. Install Dependencies

```bash
git clone https://github.com/halilogia/webrtc-coop-streamer.git
cd webrtc-coop-streamer
npm install
```

### 2. Set Up Local Game Packages

This repository respects copyright and **does not** bundle copyrighted game files. Download/configure the local game assets to disk:

```bash
npm run setup-games
```

### 3. Start a Co-op Session

```bash
npm start
```

Open the generated `hostUrl` in your browser and share the `guestUrl` invite link with your co-op partner.

### Testing & Verification

```bash
npm test              # Unit tests (input, rules, mask, save)
npm run typecheck     # TypeScript checkJs verification (tsc -p jsconfig.json)
npm run test:live     # Live protocol check with two clients (game running on tutorial level)
npm run test:ui       # Dual browser interface verification
```

> **Sandbox Benchmark:** `node features/session/sandbox-check.cjs` launches two sandboxed Chrome processes and records `60 s` of compositor FPS, decoder stats, and a 30-FPS gate into `local/sandbox-performance.json` (supports `MEASURE_SECONDS`, `START_LEVEL=1`, `KEEP_OPEN=0`).

---

## 📁 Project Structure

```text
webrtc-coop-streamer/
├── core/               # Input bitmasking, game rules, save state, adblock, chat, screencast
├── features/
│   ├── session/        # Session server, verification, browser & sandbox checks
│   └── stream/         # WebRTC / JPEG streaming pipeline
├── shared/             # Browser client UI (index.html, app.js, stream.js, style.css)
├── scripts/            # Game setup and utility scripts
├── pipelines/          # Build/automation pipelines
├── plugins/            # Extension modules
├── screenshots/        # UI & gameplay screenshots
├── launcher.cjs        # Desktop launcher entrypoint
├── offline.cjs         # Offline mode runner
├── jsconfig.json       # checkJs TypeScript configuration
└── package.json
```

---

## ⚖️ Legal Notice & License

This project is strictly a **streaming and co-op input engine**. All names, artwork, and audio of *Fireboy and Watergirl* belong to Oslo Albet / Agame / Spil Games. No copyrighted game files are hosted or distributed in this repository.

- **Documentation:** [ARCHITECTURE.md](ARCHITECTURE.md) · [ROADMAP.md](ROADMAP.md) · [CHANGELOG.md](CHANGELOG.md) · [KNOWLEDGE.md](KNOWLEDGE.md) · [TASKS.md](TASKS.md) · [SKILLS.md](SKILLS.md)
- **License:** GNU General Public License v3.0 — see [LICENSE](LICENSE).
