// @ts-mandatory: Node.js launcher CLI script without typescript transpilation step
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const sessionFile = path.join(root, 'local', 'session.json');

// Delete previous session.json so we only trigger on fresh session
if (fs.existsSync(sessionFile)) {
  try { fs.unlinkSync(sessionFile); } catch (e) {}
}

console.log('============================================================');
console.log('   ATES VE SU (6 TAPINAK) - BIRLESIK OYUN BASLATICI');
console.log('   Tek Oyunculu ve Cok Oyunculu (Uzaktan Co-op)');
console.log('============================================================');
console.log('Oyun sunucusu ve baglanti baslatiliyor, lutfen bekleyin...\n');

const serverProc = spawn('node', ['features/session/index.cjs'], {
  cwd: root,
  stdio: ['inherit', 'pipe', 'pipe']
});

let openedBrowser = false;
let copiedLink = false;

function checkSession() {
  if (openedBrowser && copiedLink) return;
  if (!fs.existsSync(sessionFile)) return;

  try {
    const raw = fs.readFileSync(sessionFile, 'utf8');
    const s = JSON.parse(raw);

    if (s.hostUrl && !openedBrowser) {
      openedBrowser = true;
      console.log('[1/2] Oyun Menusu tarayicinizda aciliyor...');
      spawn('cmd.exe', ['/c', 'start', '', s.hostUrl], { detached: true, stdio: 'ignore' });
    }

    if (s.guestUrl && !s.guestUrl.includes('api.trycloudflare.com') && !copiedLink) {
      copiedLink = true;
      console.log('[2/2] Cok oyunculu arkadas davet linkiniz hazirlandi!');

      // Copy to clipboard via PowerShell
      const ps = spawn('powershell.exe', [
        '-NoProfile',
        '-ExecutionPolicy', 'Bypass',
        '-Command',
        `Set-Clipboard -Value '${s.guestUrl}'`
      ], { stdio: 'ignore' });

      ps.on('close', () => {
        console.log('\n============================================================');
        console.log('  >>> [OK] ATES VE SU BASARIYLA BASLATILDI! <<<');
        console.log('============================================================');
        console.log('  1. Oyun Menusu: Tarayicinizda acildi.');
        console.log('     * Tek Oyunculu: Ayni PC, 0 gecikme, cevrimdisi.');
        console.log('     * Cok Oyunculu: Uzaktan esli oyun, sesli iletisim.');
        console.log('');
        console.log('  2. Cok Oyunculu Oynayacaksaniz:');
        console.log('     Arkadas linki PANONUZA KOPYALANDI!');
        console.log('     CTRL + V ile arkadasiniza gonderebilirsiniz:');
        console.log('     ' + s.guestUrl);
        console.log('============================================================');
        console.log('  ONEMLI: Oyun boyunca bu konsol penceresini ACIK TUTUN.');
        console.log('  Oyunu kapatmak istediginizde bu pencereyi kapatabilirsiniz.');
        console.log('============================================================\n');
      });
    }
  } catch (err) {
    // Retry on next tick
  }
}

// Forward server output
serverProc.stdout.on('data', (data) => {
  process.stdout.write(data);
  checkSession();
});

serverProc.stderr.on('data', (data) => {
  process.stderr.write(data);
});

// Watch session.json periodically as well
const interval = setInterval(checkSession, 1000);

serverProc.on('exit', (code, signal) => {
  clearInterval(interval);
  console.log(`\nSunucu kapandi (Kod: ${code}, Sinyal: ${signal})`);
  process.exit(code || 0);
});

process.on('SIGINT', () => {
  serverProc.kill('SIGINT');
});
process.on('SIGTERM', () => {
  serverProc.kill('SIGTERM');
});
