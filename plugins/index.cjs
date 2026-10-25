const path = require('node:path');
function load(name) {
  try { return require(name); } catch {
    const root = path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
    if(name==='ws') { const bundle=require(path.join(root,'playwright-core/lib/utilsBundle.js')); return {WebSocket:bundle.ws,Server:bundle.wsServer}; }
    return require(path.join(root,name));
  }
}
module.exports = {load};
