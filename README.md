# Forest Temple remote co-op

Runs Oslo Albet / Agame's original HTML5 Forest Temple from its GameDistribution player in an isolated Chrome session. No game assets are copied, modified or redistributed. Two browsers share one live game: the host controls Fireboy with arrow keys; the guest controls Watergirl with W/A/D. Host-only mouse clicks operate menus. The remote guest cannot send arbitrary keys, mouse input, shell commands or file paths.

Run `npm install`, then `npm start` (Chrome must be installed). This workstation can also use the bundled Playwright runtime. `local/cloudflared.exe` is Cloudflare's official Windows amd64 release 2026.10.3, SHA-256 `76b2805253d0d6ffacb092a7acfbee99e7af6917835c0c5410e23f3ef5052da2`.

Open `hostUrl` from `local/session.json` on this PC. Send only `guestUrl` to your friend. Invitation tokens are private, generated per session, and can be rotated from the host page. There is one guest seat. The game tab is streamed as JPEG over an HTTPS/WebSocket Cloudflare Quick Tunnel; no desktop capture, microphone or audio capture. Expected latency and image quality depend on both connections. This is remote shared-keyboard play, not native game networking.

The host uses the publisher's displayed consent/menu buttons. Both players need the host process to stay running. Stop with Ctrl+C in the launcher terminal. Quick Tunnel addresses expire when the tunnel stops; restart creates a new invitation. Cloudflare may enforce availability or rate limits. No ports need forwarding. Do not expose the local session file or host URL.

Tests: `npm test`. With the game running in its first tutorial level, `npm run test:live` checks two real protocol clients, including one via the public tunnel, using character positions in game frames. `npm run test:ui` checks the two browser interfaces. Real remote-PC testing is separate from same-PC/tunnel tests. `local/` is ignored and contains the private Chrome profile, session secrets, screenshots and tunnel logs.

Sources: https://www.agame.com/game/fireboy-and-watergirl-the-forest-temple · https://github.com/cranebeaker/coop-anything · https://github.com/cloudflare/cloudflared/releases/tag/2026.10.3
