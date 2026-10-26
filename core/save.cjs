// Save-state helpers: which localStorage entries belong to the game, and how they are stored in local/save.json.
const SAVE_KEY = /^fb-|fbrq_|fbwg/i;
const IGNORED_KEY = /^GA::|testingLocalStorage/;
const MAX_ENTRIES = 64;
const MAX_VALUE = 512 * 1024;

const isSaveKey = key => typeof key === 'string' && key.length > 0 && key.length <= 200 && SAVE_KEY.test(key) && !IGNORED_KEY.test(key);

// Keeps only game entries with string values of sane size, sorted by key so equal saves serialize identically.
function pickSaveEntries(entries) {
  const out = {};
  if (!entries || typeof entries !== 'object') return out;
  for (const key of Object.keys(entries).sort()) {
    const value = entries[key];
    if (!isSaveKey(key) || typeof value !== 'string' || value.length > MAX_VALUE) continue;
    if (Object.keys(out).length >= MAX_ENTRIES) break;
    out[key] = value;
  }
  return out;
}

function serializeSave(entries, now = Date.now()) {
  return JSON.stringify({ version: 1, savedAt: new Date(now).toISOString(), entries: pickSaveEntries(entries) }, null, 2);
}

// Returns the entries of a save file, or null when the text is not a valid save.
function parseSave(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!data || data.version !== 1 || !data.entries || typeof data.entries !== 'object') return null;
  return pickSaveEntries(data.entries);
}

// Source of a page init script that copies backed-up entries into localStorage wherever the key is missing.
function restoreScript(entries) {
  return `(()=>{try{const e=${JSON.stringify(pickSaveEntries(entries))};for(const k in e)if(localStorage.getItem(k)===null)localStorage.setItem(k,e[k])}catch(_){}})()`;
}

const sameEntries = (a, b) => JSON.stringify(pickSaveEntries(a)) === JSON.stringify(pickSaveEntries(b));

module.exports = { isSaveKey, pickSaveEntries, serializeSave, parseSave, sameEntries, restoreScript, MAX_ENTRIES, MAX_VALUE };
