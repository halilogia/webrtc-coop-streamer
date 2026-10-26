const {test} = require('node:test');
const assert = require('node:assert/strict');
const M = require('./mask.cjs');
const {isInputStale, INPUT_TIMEOUT_MS} = require('./input.cjs');

const pad = (axes = [0, 0], pressedIdx = [], extra = {}) => ({connected: true, axes, buttons: Array.from({length: 17}, (_, i) => ({pressed: pressedIdx.includes(i)})), ...extra});

test('gamepad stick respects the 0.25 deadzone', () => {
  assert.equal(M.gamepadMask(pad([0.25, 0])), 0);
  assert.equal(M.gamepadMask(pad([-0.26, 0])), M.LEFT);
  assert.equal(M.gamepadMask(pad([0.9, 0])), M.RIGHT);
  assert.equal(M.gamepadMask(pad([0, -0.4])), M.JUMP);
  assert.equal(M.gamepadMask(pad([0, 0.9])), 0, 'stick down is not a jump');
  assert.equal(M.gamepadMask(pad([0.2, -0.2])), 0);
});
test('gamepad D-pad and A button map to left, right and jump', () => {
  assert.equal(M.gamepadMask(pad([0, 0], [14])), M.LEFT);
  assert.equal(M.gamepadMask(pad([0, 0], [15])), M.RIGHT);
  assert.equal(M.gamepadMask(pad([0, 0], [12])), M.JUMP);
  assert.equal(M.gamepadMask(pad([0, 0], [0])), M.JUMP);
  assert.equal(M.gamepadMask(pad([0, 0], [0, 15])), M.JUMP | M.RIGHT);
  assert.equal(M.gamepadMask(pad([-1, 0], [15])), M.LEFT | M.RIGHT);
});
test('gamepad mask ignores missing, disconnected and malformed pads', () => {
  assert.equal(M.gamepadMask(null), 0);
  assert.equal(M.gamepadMask({connected: false, axes: [1, 0], buttons: []}), 0);
  assert.equal(M.gamepadMask({}), 0);
  assert.equal(M.gamepadMask({axes: ['x', NaN], buttons: [null]}), 0);
});
test('keyboard, gamepad and touch merge with OR and never exceed three bits', () => {
  assert.equal(M.combineMasks(M.LEFT, M.RIGHT), 3);
  assert.equal(M.combineMasks(M.LEFT, M.LEFT, 0), M.LEFT);
  assert.equal(M.combineMasks(0, 0, 0), 0);
  assert.equal(M.combineMasks(0xff), 7);
  // Releasing the keyboard must not release a direction the gamepad still holds.
  const keyboard = M.keyboardMask('guest', new Set());
  assert.equal(M.combineMasks(keyboard, M.gamepadMask(pad([-1, 0]))), M.LEFT);
});
test('keyboard mask follows the role and ignores foreign keys', () => {
  assert.equal(M.keyboardMask('host', ['ArrowLeft', 'ArrowUp']), M.LEFT | M.JUMP);
  assert.equal(M.keyboardMask('guest', ['KeyD', 'KeyW']), M.RIGHT | M.JUMP);
  assert.equal(M.keyboardMask('guest', ['ArrowLeft']), 0);
  assert.equal(M.keyboardMask(null, ['KeyA']), 0);
});
test('gamepad labels distinguish Xbox, PlayStation and Nintendo pads', () => {
  assert.equal(M.gamepadLabel('Xbox 360 Controller (XInput STANDARD GAMEPAD)'), 'Xbox');
  assert.equal(M.gamepadLabel('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'PlayStation');
  assert.equal(M.gamepadLabel('Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)'), 'Nintendo');
  assert.equal(M.gamepadLabel('Generic USB Joystick'), 'Gamepad');
  assert.equal(M.gamepadLabel(undefined), 'Gamepad');
});
test('a snapshot is due once 50 ms passed without any inputState', () => {
  assert.equal(M.snapshotDue(1000, 960), false);
  assert.equal(M.snapshotDue(1000, 951), true, 'timer slack still counts as 50 ms');
  assert.equal(M.snapshotDue(1000, 900), true);
  assert.equal(M.SNAPSHOT_MS, 50);
});
test('server watchdog releases input after 250 ms of silence', () => {
  assert.equal(INPUT_TIMEOUT_MS, 250);
  assert.ok(INPUT_TIMEOUT_MS >= 200 && INPUT_TIMEOUT_MS <= 250);
  assert.equal(isInputStale(1200, 1000), false);
  assert.equal(isInputStale(1250, 1000), false);
  assert.equal(isInputStale(1251, 1000), true);
  // Snapshots every 50 ms keep a held key alive; losing four in a row (200 ms) still does not release it.
  assert.equal(isInputStale(1000 + 4 * M.SNAPSHOT_MS, 1000), false);
});
test('ICE restart backs off, then gives up so a fresh connection is negotiated', () => {
  assert.equal(M.restartDelay(0, 'failed'), 0);
  assert.equal(M.restartDelay(0, 'disconnected'), 2000);
  assert.equal(M.restartDelay(1, 'disconnected'), 4000);
  assert.equal(M.restartDelay(2, 'failed'), 4000);
  assert.equal(M.restartDelay(3, 'failed'), null);
});
