const KEYS = { KeyA: 'a', KeyW: 'w', KeyD: 'd', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp' };
function allowedKey(role, code) {
  return (role === 'host' ? ['ArrowLeft','ArrowRight','ArrowUp'] : ['KeyA','KeyW','KeyD']).includes(code) ? KEYS[code] : null;
}
module.exports = { allowedKey };
