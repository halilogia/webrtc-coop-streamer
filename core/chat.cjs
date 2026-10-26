const SENDERS = { host: 'Ateş', guest: 'Su' };
const MAX_CHAT = 300;

// Builds the broadcast message; role and sender always come from the server, never from the client.
function normalizeChat(role, text, now = Date.now()) {
  if (!SENDERS[role] || typeof text !== 'string') return null;
  const clean = text.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_CHAT);
  return clean ? { type: 'chat', text: clean, role, sender: SENDERS[role], at: now } : null;
}

module.exports = { normalizeChat, SENDERS, MAX_CHAT };
