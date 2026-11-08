// @ts-mandatory: Vanilla browser client runtime without bundler build step
const token = location.hash.slice(1);
let ws, role, character = 'fire', sessionEpoch = null, lastUrl;
let activeGameId = 'forest';
let friendOnline = null;
let inputSeq = 0;
let currentView = 'menu';

const screen = /** @type {HTMLImageElement} */ (document.querySelector('#screen'));
const screenContainer = /** @type {HTMLElement} */ (document.querySelector('#screenContainer'));
const statusEl = document.querySelector('#status');
const chatLog = document.querySelector('#chatLog');
const chatInput = /** @type {HTMLInputElement} */ (document.querySelector('#chatInput'));

function send(x, reliable) {
  if (x.type === 'inputState' || x.type === 'key' || x.type === 'heartbeat') {
    x.seq = ++inputSeq;
    if (!reliable && receiver.input(x)) return true;
  }
  if (ws?.readyState === 1) ws.send(JSON.stringify(x));
  return false;
}

const receiver = new CoopVideo(document.querySelector('#liveVideo'), screen, send, document.querySelector('#transport'));
window.__coopVideo = receiver;
const controls = new CoopControls(send);
window.__coopControls = controls;

// View Routing
function setView(v) {
  currentView = v;
  document.body.classList.remove('view-menu', 'view-offline-hub', 'view-offline-game', 'view-coop-hub', 'view-coop-game', 'in-game');

  const frame = /** @type {HTMLIFrameElement} */ (document.querySelector('#offlineGameFrame'));

  if (v === 'menu') {
    document.body.classList.add('view-menu');
    if (frame && frame.src !== 'about:blank') frame.src = 'about:blank';
  } else if (v === 'offline-hub') {
    document.body.classList.add('view-offline-hub');
    if (frame && frame.src !== 'about:blank') frame.src = 'about:blank';
  } else if (v === 'offline-game') {
    document.body.classList.add('view-offline-game');
    setTimeout(() => {
      try { frame?.focus(); frame?.contentWindow?.focus(); } catch (e) {}
    }, 150);
  } else if (v === 'coop-hub' || v === 'hub') {
    document.body.classList.add('view-coop-hub');
  } else if (v === 'coop-game' || v === 'game') {
    document.body.classList.add('view-coop-game', 'in-game');
    if (receiver?.video?.srcObject) receiver.video.play().catch(() => {});
    if (ws?.readyState === 1 && !receiver.pc) send({ type: 'rtcStart' });
    screenContainer?.focus();
  }
}
window.setView = setView;

// Offline Games Dictionary & Launcher
const OFFLINE_GAMES = {
  forest: { name: '1. Orman Tapınağı', url: '/games/forest/game.html' },
  light: { name: '2. Işık Tapınağı', url: '/games/light/index.html' },
  ice: { name: '3. Buz Tapınağı', url: '/games/ice/index.html' },
  crystal: { name: '4. Kristal Tapınağı', url: '/games/crystal/index.html' },
  elements: { name: '5. Elementler', url: '/games/elements/index.html' },
  fairytales: { name: '6. Peri Masalları', url: '/games/fairytales/index.html' }
};

function launchOfflineGame(templeId) {
  const g = OFFLINE_GAMES[templeId] || OFFLINE_GAMES.forest;
  const frame = /** @type {HTMLIFrameElement} */ (document.querySelector('#offlineGameFrame'));
  const title = document.querySelector('#offlineCurrentGameTitle');
  if (title) title.textContent = g.name;
  if (frame) {
    frame.src = g.url;
    frame.onload = () => {
      try { frame.contentWindow?.focus(); } catch (e) {}
    };
  }
  setView('offline-game');
}

// Mode Selection Navigation Handlers
document.querySelector('#modeCardSingle')?.addEventListener('click', () => setView('offline-hub'));
document.querySelector('#btnLaunchSingle')?.addEventListener('click', (e) => {
  e.stopPropagation();
  setView('offline-hub');
});
document.querySelector('#modeCardMulti')?.addEventListener('click', () => setView('coop-hub'));
document.querySelector('#btnLaunchMulti')?.addEventListener('click', (e) => {
  e.stopPropagation();
  setView('coop-hub');
});

// Back Navigation Handlers
document.querySelector('#offlineBackToMainBtn')?.addEventListener('click', () => setView('menu'));
document.querySelector('#coopBackToMenuBtn')?.addEventListener('click', () => setView('menu'));
document.querySelector('#offlineGameBackBtn')?.addEventListener('click', () => setView('offline-hub'));
document.querySelector('#offlineGameToMenuBtn')?.addEventListener('click', () => setView('menu'));
document.querySelector('#coopInGameBackToMenuBtn')?.addEventListener('click', () => setView('menu'));
document.querySelector('#openHubBtn')?.addEventListener('click', () => setView('coop-hub'));

// Offline Temple Selection Handlers
document.querySelectorAll('#offlineCardGrid .temple-card').forEach(card => {
  const tid = card.getAttribute('data-temple');
  card.addEventListener('click', () => launchOfflineGame(tid));
});

// Role Swap Request
function triggerRoleSwap() {
  send({ type: 'swapRoles' });
}
document.querySelector('#lobbySwapRolesBtn')?.addEventListener('click', triggerRoleSwap);
document.querySelector('#gameSwapRolesBtn')?.addEventListener('click', triggerRoleSwap);

// Render Role & Keys (Clean text without emoji)
function renderRole(c, r) {
  character = c;
  role = r;
  controls.setCharacter(c);

  const isFire = c === 'fire';
  const isMobile = window.innerWidth <= 900;
  const roleText = isMobile
    ? (isFire ? 'Ateş' : 'Su')
    : (isFire ? 'Ateş (← ↑ →)' : 'Su (A W D)');

  const topPill = document.querySelector('#topRolePill');
  if (topPill) {
    topPill.className = 'role-pill ' + (isFire ? 'fire' : 'water');
    topPill.textContent = roleText;
  }

  const hostText = document.querySelector('#hostSeatText');
  const guestText = document.querySelector('#guestSeatText');
  if (hostText) {
    hostText.textContent = (r === 'host' ? 'Ev Sahibi (Sen): ' : 'Ev Sahibi: ') + (isFire ? 'Ateş' : 'Su');
  }
  if (guestText) {
    if (friendOnline) {
      guestText.textContent = (r === 'guest' ? 'Misafir (Sen): ' : 'Misafir: ') + (isFire ? 'Su' : 'Ateş');
    } else {
      guestText.textContent = r === 'guest' ? 'Misafir (Sen): ' + (isFire ? 'Su' : 'Ateş') : 'Misafir Bekleniyor';
    }
  }
}

// Fullscreen Toggle for Co-op
const fsBtn = document.querySelector('#fsBtn');
function toggleFullscreen() {
  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    if (screenContainer?.requestFullscreen) screenContainer.requestFullscreen();
    else if (screenContainer?.webkitRequestFullscreen) screenContainer.webkitRequestFullscreen();
  } else {
    if (document.exitFullscreen) document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
}
fsBtn?.addEventListener('click', toggleFullscreen);
screen?.addEventListener('dblclick', toggleFullscreen);
document.querySelector('#liveVideo')?.addEventListener('dblclick', toggleFullscreen);

// Fullscreen Toggle for Offline Mode
const offlineFsBtn = document.querySelector('#offlineFullscreenBtn');
const offlineFrameWrapper = document.querySelector('#offlineFrameWrapper');
function toggleOfflineFullscreen() {
  if (!document.fullscreenElement && !document.webkitFullscreenElement) {
    if (offlineFrameWrapper?.requestFullscreen) offlineFrameWrapper.requestFullscreen();
    else if (offlineFrameWrapper?.webkitRequestFullscreen) offlineFrameWrapper.webkitRequestFullscreen();
  } else {
    if (document.exitFullscreen) document.exitFullscreen();
    else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
  }
}
offlineFsBtn?.addEventListener('click', toggleOfflineFullscreen);

function updateFsButton() {
  const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
  const fsLabel = document.querySelector('#fsLabel');
  if (fsLabel) fsLabel.textContent = isFs ? 'Pencere' : 'Tam Ekran';
  const offlineFsLabel = document.querySelector('#offlineFsLabel');
  if (offlineFsLabel) offlineFsLabel.textContent = isFs ? 'Pencere' : 'Tam Ekran';
}
document.addEventListener('fullscreenchange', updateFsButton);
document.addEventListener('webkitfullscreenchange', updateFsButton);

// Chat Focus Return UX
const chatForm = document.querySelector('#chatForm');
chatForm?.addEventListener('submit', e => {
  e.preventDefault();
  const text = chatInput?.value?.trim();
  if (text) {
    send({ type: 'chat', text });
    if (chatInput) chatInput.value = '';
  }
  chatInput?.blur();
  screenContainer?.focus();
});
chatInput?.addEventListener('keydown', e => {
  const ke = /** @type {KeyboardEvent} */ (e);
  if (ke.key === 'Escape') {
    chatInput?.blur();
    screenContainer?.focus();
  }
});

// Mobile Chat Drawer Toggle
const chatPanel = document.querySelector('#chatPanel');
const mobileChatBtn = document.querySelector('#mobileChatToggleBtn');
const chatCloseBtn = document.querySelector('#chatCloseBtn');

mobileChatBtn?.addEventListener('click', () => {
  chatPanel?.classList.toggle('mobile-open');
});
chatCloseBtn?.addEventListener('click', () => {
  chatPanel?.classList.remove('mobile-open');
  screenContainer?.focus();
});

// Chat Logger
function addChat(m) {
  if (typeof m === 'string') m = { role: 'sys', text: m };
  const el = document.createElement('div');
  el.className = 'msg ' + (m.role || 'sys');
  if (m.sender) {
    const s = document.createElement('small');
    s.textContent = m.sender;
    el.append(s);
  }
  const t = document.createElement('span');
  t.textContent = m.text || '';
  el.append(t);
  chatLog?.append(el);
  if (chatLog) {
    while (chatLog.children.length > 100) chatLog.firstChild?.remove();
    chatLog.scrollTop = chatLog.scrollHeight;
  }
}

function setFriend(online, silent) {
  const name = role === 'host' ? 'Misafir' : 'Ev Sahibi';
  const gp = document.querySelector('#guestPulse');
  const gt = document.querySelector('#guestSeatText');
  const guestChar = character === 'fire' ? 'Su' : 'Ateş';
  if (gp) gp.className = 'pulse-dot ' + (online ? 'on' : 'wait');
  if (gt) {
    if (online) gt.textContent = (role === 'guest' ? 'Misafir (Sen): ' : 'Misafir: ') + guestChar;
    else gt.textContent = role === 'guest' ? 'Misafir (Sen)' : 'Misafir Bekleniyor';
  }
  if (!silent && friendOnline !== online && (online || friendOnline !== null)) {
    addChat({ role: 'sys', text: online ? `Arkadasin (${name}) odaya baglandi.` : `Arkadasin (${name}) baglantisi koptu.` });
  }
  friendOnline = online;
}

// Temple Card Synchronizer for Co-op
function syncHubState(gameId, gameName) {
  activeGameId = gameId;
  const subtitle = document.querySelector('#gameSubtitle');
  if (subtitle) subtitle.textContent = gameName || (gameId ? gameId : 'Tapınak Seçimi');

  document.querySelectorAll('#hubCardGrid .temple-card').forEach(card => {
    const cid = card.getAttribute('data-id');
    const btn = card.querySelector('.temple-play-btn');
    if (gameId && cid === gameId) {
      card.classList.add('active');
      if (btn) btn.textContent = 'Şu An Açık';
    } else {
      card.classList.remove('active');
      if (btn) btn.textContent = 'Oyna';
    }
  });
}

function handleSelectTemple(targetId) {
  if (role === 'host' || !activeGameId) {
    if (targetId !== activeGameId) {
      send({ type: 'switchGame', gameId: targetId });
    }
    setView('game');
  } else {
    addChat({ role: 'sys', text: 'Ev sahibine tapinak onerildi: ' + targetId });
    send({ type: 'chat', text: 'Su tapinaga gecelim mi: ' + targetId });
  }
}

document.querySelectorAll('#hubCardGrid .temple-card').forEach(card => {
  const tid = card.getAttribute('data-id');
  card.addEventListener('click', () => handleSelectTemple(tid));
});

// Copy Invite URL
const copyBtn = document.querySelector('#hubCopyBtn');
copyBtn?.addEventListener('click', () => {
  const url = document.querySelector('#hubInviteLink')?.textContent;
  if (url && url.startsWith('http')) {
    navigator.clipboard.writeText(url);
    copyBtn.textContent = 'Kopyalandı!';
    setTimeout(() => copyBtn.textContent = 'Kopyala', 2000);
  }
});

// WebSocket Connection
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/play?token=${encodeURIComponent(token)}`);
  ws.binaryType = 'blob';

  ws.onmessage = e => {
    if (e.data instanceof Blob) {
      receiver.noteFrame(e.data.size);
      const next = URL.createObjectURL(e.data);
      if (screen) {
        screen.onload = () => {
          if (lastUrl) URL.revokeObjectURL(lastUrl);
          lastUrl = next;
          send({ type: 'frameAck' });
          screenContainer?.classList.add('loaded');
        };
        screen.src = next;
      }
      return;
    }

    const m = JSON.parse(e.data);
    if (m.type === 'rtcOffer') {
      (m.restart ? receiver.reoffer(m.offer) : receiver.offer(m.offer, m.voiceMid)).catch(() => receiver.fallback());
    }
    if (m.type === 'rtcIce') receiver.ice(m.candidate).catch(() => {});
    if (m.type === 'rtcFallback') receiver.fallback(false);

    if (m.type === 'hello') {
      role = m.role;
      sessionEpoch = m.epoch;
      character = m.character || (role === 'host' ? 'fire' : 'water');
      controls.setSession(role, sessionEpoch, character);
      renderRole(character, role);
      if (statusEl) statusEl.textContent = 'Bağlı';

      if (role === 'guest') {
        // Remote guest enters multiplayer directly
        setView(m.currentGame ? 'coop-game' : 'coop-hub');
      } else {
        // Host stays on Menu view initially
        if (currentView === 'menu') {
          setView('menu');
        }
      }

      if (m.currentGame) {
        syncHubState(m.currentGame, m.games?.find(g => g.id === m.currentGame)?.name);
      } else {
        syncHubState(null, null);
      }
    }

    if (m.type === 'rolesUpdated') {
      renderRole(m.myCharacter, role);
    }

    if (m.type === 'gameChanged') {
      syncHubState(m.gameId, m.gameName);
      addChat({ role: 'sys', text: 'Tapinak Secildi: ' + (m.gameName || m.gameId) });
      send({ type: 'rtcStart' });
      if (currentView !== 'menu' && currentView !== 'offline-hub' && currentView !== 'offline-game') {
        setView('game');
      }
    }

    if (m.type === 'invite') {
      const lk = document.querySelector('#hubInviteLink');
      if (lk) lk.textContent = m.url;
    }

    if (m.type === 'presence') {
      setFriend(role === 'host' ? m.guest : m.host);
    }

    if (m.type === 'chatHistory') {
      chatLog?.replaceChildren();
      friendOnline = null;
      for (const c of m.messages) addChat(c);
    }
    if (m.type === 'chat') addChat(m);
    if (m.type === 'pong') receiver.notePong(performance.now() - m.at);
  };

  ws.onclose = () => {
    receiver.fallback(false);
    controls.releaseAll();
    if (statusEl) statusEl.textContent = 'Yeniden bağlanılıyor…';
    setTimeout(connect, 1500);
  };
}

// Keyboard & Telemetry
document.addEventListener('keydown', e => {
  const target = /** @type {HTMLElement} */ (e.target);
  if (target?.tagName === 'INPUT' || target?.tagName === 'SELECT') return;
  const ke = /** @type {KeyboardEvent} */ (e);
  if (ke.key === 'f' || ke.key === 'F') {
    if (currentView === 'offline-game') {
      toggleOfflineFullscreen();
      e.preventDefault();
      return;
    } else if (currentView === 'coop-game' || currentView === 'game') {
      toggleFullscreen();
      e.preventDefault();
      return;
    }
  }
  if (currentView === 'coop-game' || currentView === 'game') {
    if (controls.key(ke.code, true)) e.preventDefault();
  }
});

document.addEventListener('keyup', e => {
  const target = /** @type {HTMLElement} */ (e.target);
  if (target?.tagName === 'INPUT') return;
  const ke = /** @type {KeyboardEvent} */ (e);
  if (currentView === 'coop-game' || currentView === 'game') {
    if (controls.key(ke.code, false)) e.preventDefault();
  }
});

window.addEventListener('blur', () => {
  if (currentView === 'coop-game' || currentView === 'game') {
    controls.releaseAll();
  }
});

// Game click for menu buttons in co-op stream
function clickGame(e) {
  if (role && (currentView === 'coop-game' || currentView === 'game')) {
    const r = /** @type {HTMLElement} */ (e.currentTarget).getBoundingClientRect();
    send({ type: 'click', x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  }
}
if (screen) screen.onclick = clickGame;
const liveVid = /** @type {HTMLElement} */ (document.querySelector('#liveVideo'));
if (liveVid) liveVid.onclick = clickGame;

// Telemetry display
const hudRtt = document.querySelector('#hudRtt');
const hudFps = document.querySelector('#hudFps');
receiver.onTelemetry = t => {
  if (hudRtt) hudRtt.textContent = (t.rtt == null ? '--' : t.rtt) + ' ms';
  if (hudFps) hudFps.textContent = (t.fps || 60) + ' FPS';
};

// Keepalive ping
setInterval(() => { if (ws?.readyState === 1) send({ type: 'ping', at: performance.now() }); }, 2000);

// Touch setup
function enableTouch() {
  document.documentElement.classList.add('touch');
  controls.bindTouch(document.querySelector('#touchControls'));
}
if ('ontouchstart' in window || navigator.maxTouchPoints > 0 || (window.innerWidth && window.innerWidth <= 900) || /Android|iPhone|iPad/i.test(navigator.userAgent)) {
  enableTouch();
}

// Voice Chat Setup
const voice = new CoopVoice({
  audio: document.querySelector('#peerVoice'),
  micBtn: document.querySelector('#micBtn'),
  pttBtn: document.querySelector('#pttBtn'),
  volume: document.querySelector('#voiceVol'),
  onMessage: msg => addChat({ role: 'sys', text: msg })
});
receiver.onVoice = tx => voice.attach(tx);

// Set default view to menu
setView('menu');

connect();
