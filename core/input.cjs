const KEYS = { KeyA: 'a', KeyW: 'w', KeyD: 'd', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp' };
const MASK_KEYS = {
  host: { 1: 'ArrowLeft', 2: 'ArrowRight', 4: 'ArrowUp' },
  guest: { 1: 'a', 2: 'd', 4: 'w' }
};

function allowedKey(role, code) {
  return (role === 'host' ? ['ArrowLeft','ArrowRight','ArrowUp'] : ['KeyA','KeyW','KeyD']).includes(code) ? KEYS[code] : null;
}

function resolveBitmask(role, mask) {
  const mapping = MASK_KEYS[role];
  if (!mapping) return [];
  const clean = (mask || 0) & 0x07;
  const active = [];
  if (clean & 1) active.push(mapping[1]);
  if (clean & 2) active.push(mapping[2]);
  if (clean & 4) active.push(mapping[4]);
  return active;
}

const { isInputStale, INPUT_TIMEOUT_MS } = require('./mask.cjs');

module.exports = { allowedKey, resolveBitmask, MASK_KEYS, isInputStale, INPUT_TIMEOUT_MS };
