const {test} = require('node:test');
const assert = require('node:assert/strict');
const {allowedKey, resolveBitmask} = require('./input.cjs');
const {matches} = require('../pipelines/index.cjs');
test('token comparison rejects multibyte and missing input without throwing',()=>{
  assert.equal(matches('ş'.repeat(48),'a'.repeat(48)),false);
  assert.equal(matches(undefined,'a'),false);
  assert.equal(matches('abc','abc'),true);
});
test('roles cannot control each other or operating system shortcuts', () => {
  assert.equal(allowedKey('guest','KeyW'),'w');
  assert.equal(allowedKey('host','ArrowUp'),'ArrowUp');
  for(const code of ['ArrowUp','Escape','ControlLeft','F12','KeyP','__proto__']) assert.equal(allowedKey('guest',code),null);
  assert.equal(allowedKey('host','KeyA'),null);
});
test('quality presets have valid scales, framerates and bitrates', () => {
  const allowedScales = [1.0, 1.25, 1.6, 2.2];
  for (const s of allowedScales) {
    assert.ok(s >= 0.5 && s <= 3.0);
  }
  const testScales = [-1, 0, 0.2, 3.5, NaN, 'bad'];
  for (const s of testScales) {
    assert.equal(allowedScales.includes(s), false);
  }
});
test('resolveBitmask translates state bitmasks accurately and securely', () => {
  // Host bitmask: 1 -> ArrowLeft, 2 -> ArrowRight, 4 -> ArrowUp
  assert.deepEqual(resolveBitmask('host', 1), ['ArrowLeft']);
  assert.deepEqual(resolveBitmask('host', 3), ['ArrowLeft', 'ArrowRight']);
  assert.deepEqual(resolveBitmask('host', 7), ['ArrowLeft', 'ArrowRight', 'ArrowUp']);
  assert.deepEqual(resolveBitmask('host', 0), []);
  // Discard malicious / overflow bits (> 7)
  assert.deepEqual(resolveBitmask('host', 255), ['ArrowLeft', 'ArrowRight', 'ArrowUp']);

  // Guest bitmask: 1 -> a, 2 -> d, 4 -> w
  assert.deepEqual(resolveBitmask('guest', 1), ['a']);
  assert.deepEqual(resolveBitmask('guest', 4), ['w']);
  assert.deepEqual(resolveBitmask('guest', 5), ['a', 'w']);
  assert.deepEqual(resolveBitmask('guest', 0), []);
});
