const {test} = require('node:test');
const assert = require('node:assert/strict');
const {isSaveKey, pickSaveEntries, serializeSave, parseSave, sameEntries, MAX_VALUE} = require('./save.cjs');

test('only game save keys are kept; analytics and test keys are not', () => {
  assert.equal(isSaveKey('fbrq_fbwg1_save'), true);
  assert.equal(isSaveKey('fb-forestprogress'), true);
  assert.equal(isSaveKey('GA::ga_session'), false);
  assert.equal(isSaveKey('testingLocalStorage'), false);
  assert.equal(isSaveKey('random_key'), false);
  assert.equal(isSaveKey(''), false);
  assert.equal(isSaveKey(42), false);
});
test('pickSaveEntries filters values and sorts keys', () => {
  const out = pickSaveEntries({fbrq_b: '2', fbrq_a: '1', other: 'x', fbrq_num: 5, fbrq_big: 'x'.repeat(MAX_VALUE + 1)});
  assert.deepEqual(Object.keys(out), ['fbrq_a', 'fbrq_b']);
  assert.deepEqual(pickSaveEntries(null), {});
  assert.deepEqual(pickSaveEntries('str'), {});
});
test('a save round-trips through save.json text', () => {
  const entries = {fbrq_fbwg1_save: '{"level":3,"stars":[1,2,3]}'};
  const text = serializeSave(entries, Date.UTC(2026, 9, 26));
  assert.match(text, /"savedAt": "2026-10-26T00:00:00.000Z"/);
  assert.deepEqual(parseSave(text), entries);
});
test('corrupt or foreign save files are rejected', () => {
  assert.equal(parseSave('not json'), null);
  assert.equal(parseSave('{"version":2,"entries":{}}'), null);
  assert.equal(parseSave('{"version":1}'), null);
  assert.equal(parseSave(''), null);
  assert.deepEqual(parseSave('{"version":1,"entries":{"evil":"x","fbrq_ok":"1"}}'), {fbrq_ok: '1'});
});
test('sameEntries ignores key order and non-game keys', () => {
  assert.equal(sameEntries({fbrq_a: '1', fbrq_b: '2'}, {fbrq_b: '2', fbrq_a: '1', junk: 'z'}), true);
  assert.equal(sameEntries({fbrq_a: '1'}, {fbrq_a: '2'}), false);
  assert.equal(sameEntries({}, null), true);
});
test('restoreScript fills only missing keys and survives a broken storage', () => {
  const vm = require('node:vm');
  const {restoreScript} = require('./save.cjs');
  const make = initial => { const m = new Map(Object.entries(initial)); return {m, localStorage: {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v)}}; };
  const a = make({'fb-forest:progress': 'newer'});
  vm.runInNewContext(restoreScript({'fb-forest:progress': 'older', fbrq_x: '1', junk: 'no'}), a);
  assert.equal(a.m.get('fb-forest:progress'), 'newer', 'existing progress is never overwritten');
  assert.equal(a.m.get('fbrq_x'), '1');
  assert.equal(a.m.has('junk'), false);
  assert.doesNotThrow(() => vm.runInNewContext(restoreScript({fbrq_x: '1'}), {localStorage: {getItem() { throw new Error('denied'); }}}));
  assert.doesNotThrow(() => vm.runInNewContext(restoreScript(null), make({})));
});
