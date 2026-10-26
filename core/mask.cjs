// Pure input-mask helpers shared by the Node server (require) and the browser (<script src="/mask.js">).
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CoopMask = api;
})(typeof self !== 'undefined' ? self : this, function () {
  // Wire format: bit 1 = left, bit 2 = right, bit 4 = jump (see MASK_KEYS in input.cjs).
  const LEFT = 1, RIGHT = 2, JUMP = 4;
  const DEADZONE = 0.25;
  const SNAPSHOT_MS = 50;
  const SNAPSHOT_SLACK_MS = 5;
  const INPUT_TIMEOUT_MS = 250;

  const KEY_BITS = {
    host: { ArrowLeft: LEFT, ArrowRight: RIGHT, ArrowUp: JUMP },
    guest: { KeyA: LEFT, KeyD: RIGHT, KeyW: JUMP }
  };

  function keyboardMask(role, codes) {
    const map = KEY_BITS[role];
    if (!map) return 0;
    let mask = 0;
    for (const code of codes) mask |= map[code] || 0;
    return mask;
  }

  const pressed = (pad, i) => !!(pad.buttons && pad.buttons[i] && pad.buttons[i].pressed);

  // Standard mapping: 0 = A / Cross, 12 = D-pad up, 14 = D-pad left, 15 = D-pad right; axes 0/1 = left stick.
  function gamepadMask(pad, deadzone = DEADZONE) {
    if (!pad || pad.connected === false) return 0;
    const x = Number(pad.axes && pad.axes[0]) || 0, y = Number(pad.axes && pad.axes[1]) || 0;
    let mask = 0;
    if (x < -deadzone || pressed(pad, 14)) mask |= LEFT;
    if (x > deadzone || pressed(pad, 15)) mask |= RIGHT;
    if (y < -deadzone || pressed(pad, 0) || pressed(pad, 12)) mask |= JUMP;
    return mask;
  }

  // Keyboard, gamepad and touch can be active together; the result is the union of what each holds.
  function combineMasks(...masks) {
    let mask = 0;
    for (const m of masks) mask |= m;
    return mask & 0x07;
  }

  function gamepadLabel(id) {
    const s = String(id || '');
    if (/054c|playstation|dualshock|dualsense|sony/i.test(s)) return 'PlayStation';
    if (/057e|nintendo|switch|joy-?con/i.test(s)) return 'Nintendo';
    if (/045e|xbox|xinput|microsoft/i.test(s)) return 'Xbox';
    return 'Gamepad';
  }

  // A periodic snapshot is due when no inputState went out during the last SNAPSHOT_MS.
  function snapshotDue(now, lastSentAt) {
    return now - lastSentAt >= SNAPSHOT_MS - SNAPSHOT_SLACK_MS;
  }

  // Server watchdog: a client that sent neither input nor snapshot recently must not keep keys down.
  function isInputStale(now, lastBeat) {
    return now - lastBeat > INPUT_TIMEOUT_MS;
  }

  // Delay before the n-th (0-based) ICE restart attempt after the link degrades; null = give up and fall back.
  function restartDelay(attempt, state) {
    if (attempt >= 3) return null;
    if (attempt > 0) return 4000;
    return state === 'failed' ? 0 : 2000;
  }

  return { LEFT, RIGHT, JUMP, DEADZONE, SNAPSHOT_MS, INPUT_TIMEOUT_MS, KEY_BITS, keyboardMask, gamepadMask, combineMasks, gamepadLabel, snapshotDue, isInputStale, restartDelay };
});
