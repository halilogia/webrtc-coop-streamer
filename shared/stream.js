// Real-time game-canvas video with adaptive resolution and background throttling protection,
// plus the browser-side input (keyboard, gamepad, touch), resilient reconnect and voice chat.
const PRESETS = {
  ultra: { scale: 1.0, bitrate: 5500000, fps: 60, label: '1080p Ultra · 60 FPS' },
  high: { scale: 1.25, bitrate: 3000000, fps: 60, label: '720p HD · 60 FPS' },
  medium: { scale: 1.6, bitrate: 1600000, fps: 60, label: '540p · 60 FPS' },
  low: { scale: 2.2, bitrate: 800000, fps: 30, label: '360p · 30 FPS' }
};

const STUN_URLS = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];

class CoopVideo {
  constructor(video, image, send, status) {
    this.video = video;
    this.image = image;
    this.send = send;
    this.status = status;
    this.pc = null;
    this.channel = null;
    this.pending = [];
    this.ready = false;
    this.frameTimes = [];
    this.generation = 0;
    this.lastFrames = 0;
    this.presentedFrames = 0;
    this.audioEl = null;
    this.onTelemetry = null;
    this.onVoice = null;
    this.voiceMid = null;
    this.voiceTx = null;
    this.restarts = 0;
    this.reconnecting = false;
    this.reconnectTimer = 0;
    this.wsFrames = 0;
    this.wsBytes = 0;
    this.wsRtts = [];
    this.wsLast = { frames: 0, bytes: 0, at: performance.now() };

    // Quality & ABR state
    this.qualityMode = 'auto'; // 'auto' | 'high' | 'medium' | 'low'
    this.activePreset = 'high';
    this.lastBytes = 0;
    this.lastDecoded = 0;
    this.lastPacketsLost = 0;
    this.lastPacketsReceived = 0;
    this.lastStatsTime = performance.now();
    this.measuredBps = 0;
    this.stableCount = 0;
    this.candidatePreset = 'high';
    this.currentWidth = 960;
    this.currentHeight = 720;

    this.initAudioKeepalive();
    this.statsTimer = setInterval(() => this.updateStats(), 1000);

    const wakeUp = () => {
      if (this.video && this.video.srcObject) {
        this.video.play().catch(() => {});
      }
      if (!this.ready && Date.now() - (this.lastWakeAttempt || 0) > 2000) {
        this.lastWakeAttempt = Date.now();
        console.log('[StreamReceiver] Window focused/visible, recovering WebRTC stream...');
        this.send({ type: 'rtcStart' });
      }
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wakeUp(); });
    window.addEventListener('focus', wakeUp);
  }

  initAudioKeepalive() {
    const resume = () => {
      try {
        if (this.keepaliveCtx) {
          if (this.keepaliveCtx.state === 'suspended') this.keepaliveCtx.resume();
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = new AC();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.00001; // Inaudible keepalive
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        this.keepaliveCtx = ctx;
      } catch (e) {}
    };
    ['click', 'keydown', 'pointerdown'].forEach(e => document.addEventListener(e, resume, { once: true }));
  }

  async offer(offer, voiceMid = null) {
    this.pc?.close();
    clearTimeout(this.reconnectTimer);
    this.restarts = 0;
    this.reconnecting = false;
    this.voiceMid = voiceMid;
    this.voiceTx = null;
    this.previous = null;
    const generation = ++this.generation;
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: STUN_URLS }] });

    pc.onicecandidate = e => { if (e.candidate) this.send({ type: 'rtcIce', candidate: e.candidate.toJSON() }); };
    pc.ondatachannel = e => { this.channel = e.channel; };
    pc.onconnectionstatechange = () => this.linkChanged(pc);

    pc.ontrack = e => {
      if (e.transceiver && this.voiceMid !== null && e.transceiver.mid === this.voiceMid) return;
      if (e.track.kind === 'audio') {
        if (!this.audioEl) {
          this.audioEl = document.createElement('audio');
          this.audioEl.autoplay = true;
          this.audioEl.volume = 0.8;
          document.body.appendChild(this.audioEl);
        }
        this.audioEl.srcObject = e.streams[0];
        this.audioEl.play().catch(() => {});
        return;
      }

      this.video.srcObject = e.streams[0];
      this.video.play().catch(() => {});

      const tick = (now, metadata) => {
        if (generation !== this.generation) return;
        if (!this.ready) {
          this.ready = true;
          this.video.style.display = 'block';
          this.image.style.display = 'none';
          this.send({ type: 'rtcReady' });
          this.applyQuality(this.qualityMode, this.activePreset);
        }
        this.presentedFrames = metadata.presentedFrames;
        this.frameTimes.push({ at: performance.now(), presented: metadata.presentedFrames });
        if (this.frameTimes.length > 7200) this.frameTimes.splice(0, 3600);
        this.video.requestVideoFrameCallback(tick);
      };
      this.video.requestVideoFrameCallback(tick);
    };

    await pc.setRemoteDescription(offer);
    for (const ice of this.pending) await pc.addIceCandidate(ice);
    this.pending = [];

    // The host's page offers a sendrecv voice m-line; answer it as sendrecv so the mic can be attached without renegotiation.
    const voiceTx = this.voiceMid === null ? null : pc.getTransceivers().find(t => t.mid === this.voiceMid);
    if (voiceTx) {
      voiceTx.direction = 'sendrecv';
      this.voiceTx = voiceTx;
      this.onVoice?.(voiceTx);
    }

    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.send({ type: 'rtcAnswer', answer: { type: answer.type, sdp: answer.sdp } });
    setTimeout(() => { if (this.pc === pc && !this.ready) this.fallback(); }, 10000);
  }

  // ICE restart: the host sends a fresh offer for the same connection; answer it without rebuilding anything.
  async reoffer(offer) {
    const pc = this.pc;
    if (!pc) return;
    await pc.setRemoteDescription(offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.send({ type: 'rtcAnswer', answer: { type: answer.type, sdp: answer.sdp } });
  }

  // 'disconnected' often heals by itself, so it gets a short grace period; 'failed' restarts ICE at once.
  // After the allowed attempts the old connection is dropped and a fresh one is negotiated (JPEG shows meanwhile).
  linkChanged(pc) {
    if (this.pc !== pc) return;
    const state = pc.connectionState;
    if (state === 'connected') {
      clearTimeout(this.reconnectTimer);
      this.restarts = 0;
      this.reconnecting = false;
    } else if (state === 'disconnected' || state === 'failed') {
      this.scheduleRestart(pc, state);
    } else if (state === 'closed') {
      this.fallback();
    }
  }

  scheduleRestart(pc, state) {
    clearTimeout(this.reconnectTimer);
    const delay = CoopMask.restartDelay(this.restarts, state);
    if (delay === null) { this.fallback(); return; }
    this.reconnecting = true;
    this.reconnectTimer = /** @type {any} */ (setTimeout(() => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'connected') { this.reconnecting = false; this.restarts = 0; return; }
      this.restartIce();
      this.scheduleRestart(pc, 'disconnected');
    }, delay));
  }

  // Asks the host page for an ICE-restart offer; the answer goes out from reoffer().
  restartIce() {
    this.restarts++;
    this.send({ type: 'rtcRestart' });
  }

  async ice(candidate) {
    if (this.pc?.remoteDescription) await this.pc.addIceCandidate(candidate);
    else this.pending.push(candidate);
  }

  input(message) {
    if (this.channel?.readyState !== 'open') return false;
    this.channel.send(JSON.stringify(message));
    return true;
  }

  setQuality(mode) {
    if (mode === 'auto') {
      this.qualityMode = 'auto';
      this.stableCount = 0;
      this.adaptQuality();
    } else if (PRESETS[mode]) {
      this.qualityMode = 'manual';
      this.activePreset = mode;
      this.applyQuality('manual', mode);
    }
  }

  applyQuality(mode, presetKey) {
    const preset = PRESETS[presetKey] || PRESETS.high;
    this.activePreset = presetKey;
    this.send({
      type: 'setQuality',
      mode,
      label: preset.label,
      scale: preset.scale,
      bitrate: preset.bitrate,
      fps: preset.fps
    });
  }

  adaptQuality(rtt = 0, lossRate = 0) {
    if (this.qualityMode !== 'auto') return;

    // Estimate network speed: use WebRTC measured bps and navigator.connection
    let speedBps = this.measuredBps;
    if (navigator.connection?.downlink) {
      const navBps = navigator.connection.downlink * 1e6;
      speedBps = speedBps > 0 ? Math.max(speedBps, navBps * 0.7) : navBps;
    }

    let target = 'high';
    if (speedBps > 4200000 && rtt < 80 && lossRate < 0.015) {
      target = 'ultra';
    } else if (speedBps > 2200000 && rtt < 130 && lossRate < 0.03) {
      target = 'high';
    } else if (speedBps > 900000 && rtt < 240 && lossRate < 0.06) {
      target = 'medium';
    } else {
      target = 'low';
    }

    if (target === this.candidatePreset) {
      this.stableCount++;
      // Hysteresis: step down quickly (2s), step up carefully (4s)
      const threshold = target === 'low' ? 2 : (target === 'medium' && this.activePreset === 'high' ? 2 : 4);
      if (this.stableCount >= threshold && this.activePreset !== target) {
        this.applyQuality('auto', target);
      }
    } else {
      this.candidatePreset = target;
      this.stableCount = 1;
    }
  }

  fallback(notify = true) {
    const pc = this.pc;
    clearTimeout(this.reconnectTimer);
    this.reconnecting = false;
    this.restarts = 0;
    this.voiceTx = null;
    this.onVoice?.(null);
    this.pc = null;
    this.channel = null;
    this.generation++;
    this.ready = false;
    this.video.style.display = 'none';
    this.image.style.display = 'block';
    this.video.srcObject = null;
    pc?.close();
    this.pending = [];
    this.status.textContent = 'Görüntü · JPEG yedek aktarım';
    if (notify) this.send({ type: 'rtcFallback' });
  }

  // WebSocket (JPEG) mode: the page reports every frame and every ping round trip.
  noteFrame(bytes) { this.wsFrames++; this.wsBytes += bytes; }

  notePong(rtt) {
    this.wsRtts.push(rtt);
    if (this.wsRtts.length > 10) this.wsRtts.shift();
  }

  wsTelemetry() {
    const now = performance.now();
    const elapsed = Math.max((now - this.wsLast.at) / 1000, 0.2);
    const fps = Math.round((this.wsFrames - this.wsLast.frames) / elapsed);
    const bps = Math.round(((this.wsBytes - this.wsLast.bytes) * 8) / elapsed);
    this.wsLast = { frames: this.wsFrames, bytes: this.wsBytes, at: now };
    const r = this.wsRtts;
    const rtt = r.length ? Math.round(r[r.length - 1]) : null;
    let jitter = 0;
    for (let i = 1; i < r.length; i++) jitter += Math.abs(r[i] - r[i - 1]);
    if (r.length > 1) jitter = Math.round(jitter / (r.length - 1));
    const img = this.image;
    if (img.naturalWidth) this.wsRes = `${img.naturalWidth}x${img.naturalHeight}`;
    const res = this.wsRes || null;
    this.onTelemetry?.({ rtt, jitter, loss: 0, fps, res, bps, transport: 'WebSocket (TCP)' });
  }

  async updateStats() {
    if (!this.ready || !this.pc) { this.wsTelemetry(); return; }
    const now = performance.now();
    const elapsed = Math.max((now - this.lastStatsTime) / 1000, 0.2);
    this.lastStatsTime = now;

    let rtt, jitterMs = 0, protocol = '', relay = false, bytes = 0, framesDecoded = 0, packetsReceived = 0, packetsLost = 0, w = 0, h = 0;
    try {
      const stats = await this.pc.getStats();
      for (const stat of stats.values()) {
        if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated) {
          rtt = Math.round((stat.currentRoundTripTime || 0) * 1000);
          const local = stats.get(stat.localCandidateId);
          protocol = local?.protocol || '';
          relay = local?.candidateType === 'relay';
        }
        if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
          bytes = stat.bytesReceived || 0;
          framesDecoded = stat.framesDecoded || 0;
          packetsLost = stat.packetsLost || 0;
          packetsReceived = stat.packetsReceived || 0;
          jitterMs = Math.round((stat.jitter || 0) * 1000);
          if (stat.frameWidth) { w = stat.frameWidth; h = stat.frameHeight; }
        }
      }
    } catch (e) {}

    if (w && h) { this.currentWidth = w; this.currentHeight = h; }

    // Bandwidth calculation
    if (this.lastBytes > 0 && bytes >= this.lastBytes) {
      this.measuredBps = Math.round(((bytes - this.lastBytes) * 8) / elapsed);
    }
    this.lastBytes = bytes;

    // Decoder FPS vs Compositor FPS: handles background/occluded windows seamlessly
    const decodedFps = this.lastDecoded > 0 && framesDecoded >= this.lastDecoded
      ? Math.round((framesDecoded - this.lastDecoded) / elapsed)
      : 0;
    this.lastDecoded = framesDecoded;

    const presentedDelta = this.previous ? this.presentedFrames - this.previous.frames : 0;
    const compositorFps = this.previous ? Math.round(presentedDelta / elapsed) : 0;
    this.previous = { at: now, frames: this.presentedFrames };

    // When window is in background / occluded, compositor pauses but video decoder stays active
    const fps = document.hidden || compositorFps === 0 ? decodedFps : compositorFps;

    // Packet loss rate
    const lossDelta = Math.max(packetsLost - this.lastPacketsLost, 0);
    this.lastPacketsLost = packetsLost;
    const recvDelta = Math.max(packetsReceived - this.lastPacketsReceived, 0);
    this.lastPacketsReceived = packetsReceived;
    const lossPct = recvDelta + lossDelta > 0 ? (lossDelta / (recvDelta + lossDelta)) * 100 : 0;
    const lossRate = decodedFps > 0 ? lossDelta / (decodedFps + lossDelta) : 0;

    // Run ABR
    this.adaptQuality(rtt || 0, lossRate);

    // Format UI text
    const mbps = (this.measuredBps / 1e6).toFixed(1);
    const resText = this.currentWidth && this.currentHeight ? `${this.currentWidth}x${this.currentHeight}` : PRESETS[this.activePreset].label.split(' ')[0];
    const modeBadge = this.qualityMode === 'auto' ? 'Otomatik' : 'Sabit';
    const rttText = rtt !== undefined ? ` · ${rtt} ms` : '';

    const transport = protocol === 'udp' && !relay ? 'WebRTC P2P (UDP)' : `WebRTC (${relay ? 'TURN' : (protocol || 'UDP').toUpperCase()})`;
    this.onTelemetry?.({ rtt: rtt ?? null, jitter: jitterMs, loss: lossPct, fps, res: resText, bps: this.measuredBps, transport });
    this.status.textContent = this.reconnecting
      ? `Bağlantı yeniden kuruluyor… (deneme ${Math.max(this.restarts, 1)}/3)`
      : `Canlı video · ${fps} FPS${rttText} · ${resText} (${modeBadge} · ${mbps} Mbps)`;

    // Update quality dropdown display if present
    const qBadge = document.querySelector('#currentQualityBadge');
    if (qBadge) {
      qBadge.textContent = `${resText} (${modeBadge})`;
    }
  }
}

// Keyboard, gamepad and touch merge into one bitmask (OR). The mask goes out on every change and, whatever happens,
// at least every SNAPSHOT_MS, so a lost UDP packet (e.g. the key-up) is corrected by the next snapshot.
class CoopControls {
  constructor(send) {
    this.send = send;
    this.role = null;
    this.epoch = null;
    this.held = new Set();
    this.padMask = 0;
    this.padLabel = null;
    this.onPad = null;
    this.touch = { [CoopMask.LEFT]: new Set(), [CoopMask.RIGHT]: new Set(), [CoopMask.JUMP]: new Set() };
    this.touchButtons = [];
    this.lastMask = 0;
    this.lastSentAt = 0;
    this.wsTick = 0;

    window.addEventListener('gamepadconnected', () => this.poll());
    window.addEventListener('gamepaddisconnected', () => this.poll());
    this.timer = setInterval(() => this.tick(), CoopMask.SNAPSHOT_MS);
    const frame = () => { this.tick(); this.raf = requestAnimationFrame(frame); };
    this.raf = requestAnimationFrame(frame);
  }

  setSession(role, epoch) {
    this.role = role;
    this.epoch = epoch;
    this.lastMask = 0;
    this.lastSentAt = 0;
  }

  touchMask() {
    let mask = 0;
    for (const bit in this.touch) if (this.touch[bit].size) mask |= Number(bit);
    return mask;
  }

  mask() {
    return CoopMask.combineMasks(CoopMask.keyboardMask(this.role, this.held), this.padMask, this.touchMask());
  }

  key(code, down) {
    if (!CoopMask.KEY_BITS[this.role]?.[code]) return false;
    if (down) this.held.add(code); else this.held.delete(code);
    this.sync();
    return true;
  }

  releaseAll() {
    this.held.clear();
    for (const bit in this.touch) this.touch[bit].clear();
    for (const b of this.touchButtons) b.classList.remove('on');
    this.sync();
  }

  tick() {
    this.poll();
    this.sync();
  }

  poll() {
    const pads = !document.hidden && navigator.getGamepads ? [...navigator.getGamepads()].filter(p => p && p.connected) : [];
    let mask = 0;
    for (const pad of pads) mask |= CoopMask.gamepadMask(pad);
    this.padMask = mask;
    const label = pads.length ? CoopMask.gamepadLabel(pads[0].id) : null;
    if (label !== this.padLabel && (label || !document.hidden)) {
      this.padLabel = label;
      this.onPad?.(label, pads[0]?.id || '');
    }
  }

  sync() {
    if (!this.epoch) return;
    const mask = this.mask();
    const changed = mask !== this.lastMask;
    const now = performance.now();
    if (!changed && !CoopMask.snapshotDue(now, this.lastSentAt)) return;
    this.lastMask = mask;
    this.lastSentAt = now;
    const viaChannel = this.send({ type: 'inputState', epoch: this.epoch, buttons: mask });
    // Edges and every third snapshot also travel over the reliable WebSocket, so a dead data channel cannot strand a key.
    if (viaChannel && (changed || ++this.wsTick % 3 === 0)) this.send({ type: 'inputState', epoch: this.epoch, buttons: mask }, true);
  }

  // Virtual D-pad / jump button: every [data-bit] element under root acts as a multi-touch button.
  bindTouch(root) {
    for (const btn of root.querySelectorAll('[data-bit]')) {
      const ids = this.touch[Number(btn.dataset.bit)];
      this.touchButtons.push(btn);
      const update = () => { btn.classList.toggle('on', ids.size > 0); this.sync(); };
      const up = e => { if (ids.delete(e.pointerId)) update(); };
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        // Let a sliding finger move from one button to its neighbour instead of staying captured by the first.
        try { btn.releasePointerCapture(e.pointerId); } catch (err) {}
        ids.add(e.pointerId);
        update();
      });
      btn.addEventListener('pointerenter', e => { if (e.buttons & 1) { ids.add(e.pointerId); update(); } });
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      btn.addEventListener('contextmenu', e => e.preventDefault());
    }
  }
}

// Peer-to-peer voice: the mic rides on the voice transceiver of the existing connection (the host page relays it to the other player).
class CoopVoice {
  constructor({ audio, micBtn, pttBtn, volume, onMessage }) {
    this.audio = audio;
    this.micBtn = micBtn;
    this.pttBtn = pttBtn;
    this.volume = volume;
    this.onMessage = onMessage || (() => {});
    this.tx = null;
    this.stream = null;
    this.track = null;
    this.micOn = false;
    this.ptt = false;
    this.pttHeld = false;

    let saved = 100;
    try { saved = Number(localStorage.getItem('coop_voice_volume') ?? 100); } catch (e) {}
    volume.value = Number.isFinite(saved) ? saved : 100;
    audio.volume = volume.value / 100;
    volume.addEventListener('input', () => {
      audio.volume = volume.value / 100;
      try { localStorage.setItem('coop_voice_volume', volume.value); } catch (e) {}
    });
    micBtn.addEventListener('click', () => this.setMic(!this.micOn));
    pttBtn.addEventListener('click', () => this.setPtt(!this.ptt));
    document.addEventListener('keydown', e => {
      if (e.code !== 'KeyV' || e.repeat || this.typing(e)) return;
      this.setHeld(true);
    });
    document.addEventListener('keyup', e => { if (e.code === 'KeyV') this.setHeld(false); });
    window.addEventListener('blur', () => this.setHeld(false));
    const unlock = () => this.audio.play().catch(() => {});
    ['pointerdown', 'keydown'].forEach(n => document.addEventListener(n, unlock));
    this.render();
  }

  typing(e) {
    const tag = e.target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  // Called by CoopVideo with the voice transceiver of a new connection (or null when it is gone).
  attach(tx) {
    this.tx = tx;
    if (!tx) { this.audio.srcObject = null; return; }
    this.audio.srcObject = new MediaStream([tx.receiver.track]);
    this.audio.play().catch(() => {});
    this.apply();
  }

  async setMic(on) {
    if (on && !this.track) {
      if (!navigator.mediaDevices?.getUserMedia) { this.onMessage('Bu tarayıcı mikrofonu desteklemiyor (HTTPS gerekir).'); return; }
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
        this.track = this.stream.getAudioTracks()[0];
      } catch (e) {
        this.onMessage('Mikrofon izni verilmedi veya mikrofon bulunamadı.');
        this.micOn = false;
        this.render();
        return;
      }
    }
    this.micOn = on;
    if (!on) this.releaseMic();
    this.apply();
  }

  setPtt(on) {
    this.ptt = on;
    if (on && !this.micOn) { this.setMic(true); return; }
    this.apply();
  }

  setHeld(down) {
    if (this.pttHeld === down) return;
    this.pttHeld = down;
    this.apply();
  }

  releaseMic() {
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.track = null;
  }

  get talking() { return this.micOn && !!this.track && (!this.ptt || this.pttHeld); }

  apply() {
    if (this.track) this.track.enabled = this.talking;
    this.tx?.sender.replaceTrack(this.track).catch(() => {});
    this.render();
  }

  render() {
    this.micBtn.setAttribute('aria-pressed', String(this.micOn));
    this.micBtn.classList.toggle('on', this.micOn);
    this.micBtn.classList.toggle('talking', this.talking);
    this.micBtn.querySelector('.label').textContent = this.micOn ? 'Mikrofonu Kapat' : 'Mikrofonu Aç';
    this.pttBtn.setAttribute('aria-pressed', String(this.ptt));
    this.pttBtn.classList.toggle('on', this.ptt);
  }
}

window.CoopVideo = CoopVideo;
window.CoopControls = CoopControls;
window.CoopVoice = CoopVoice;
