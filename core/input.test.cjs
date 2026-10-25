const {test} = require('node:test');
const assert = require('node:assert/strict');
const {allowedKey} = require('./input.cjs');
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
