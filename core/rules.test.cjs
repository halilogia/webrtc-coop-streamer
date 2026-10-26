const {test} = require('node:test');
const assert = require('node:assert/strict');
const {isAdUrl} = require('./adblock.cjs');
const {normalizeChat} = require('./chat.cjs');
const {screencastSize} = require('./screencast.cjs');
test('ad networks are blocked while the game itself is not', () => {
  for (const u of ['https://securepubads.g.doubleclick.net/gpt.js', 'https://pagead2.googleads.g.doubleclick.net/x', 'https://x.adinplay.com/a.js', 'https://ib.adnxs.com/ut', 'https://html5.gamedistribution.com/cdns/ads/sdk.js'])
    assert.equal(isAdUrl(u), true, u);
  for (const u of ['https://html5.gamedistribution.com/a55c9cc9c21e4fc683c8c6857f3d0c75/', 'https://html5.gamedistribution.com/main.min.js', 'https://example.com/game.js'])
    assert.equal(isAdUrl(u), false, u);
});
test('chat messages take role and sender from the server and are sanitized', () => {
  assert.deepEqual(normalizeChat('host', '  merhaba\n ', 5), {type: 'chat', text: 'merhaba', role: 'host', sender: 'Ateş', at: 5});
  assert.equal(normalizeChat('guest', 'x', 1).sender, 'Su');
  assert.equal(normalizeChat('guest', '   '), null);
  assert.equal(normalizeChat('guest', 42), null);
  assert.equal(normalizeChat('admin', 'x'), null);
  assert.equal(normalizeChat('host', 'a'.repeat(1000)).text.length, 300);
});
test('screencast size follows the quality scale and rejects bad scales', () => {
  const vp = {width: 1280, height: 960};
  assert.deepEqual(screencastSize(vp, 1), {maxWidth: 1280, maxHeight: 960});
  assert.deepEqual(screencastSize(vp, 2), {maxWidth: 640, maxHeight: 480});
  assert.deepEqual(screencastSize(vp, NaN), {maxWidth: 960, maxHeight: 720});
  assert.deepEqual(screencastSize(vp, 9), {maxWidth: 960, maxHeight: 720});
});
