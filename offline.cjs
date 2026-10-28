const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const root = __dirname;
const local = path.join(root, 'local');

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const rel = decodeURIComponent(u.pathname.slice('/game/'.length)) || 'game.html';
  let filePath = path.join(local, 'game', rel.split('?')[0]);
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    const base = path.basename(filePath);
    const candidates = [
      path.join(local, 'game', base),
      path.join(local, 'game/assets', base),
      path.join(local, 'game/assets/images', base),
      path.join(local, 'game/img.gamedistribution.com', base),
      path.join(local, 'game/cdn.fbrq/@azerion/splash/assets/images', base)
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) {
        filePath = c;
        break;
      }
    }
  }
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.json': 'application/json',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.mp3': 'audio/mpeg',
      '.ogg': 'audio/ogg',
      '.wav': 'audio/wav',
      '.m4a': 'audio/mp4',
      '.aac': 'audio/aac',
      '.css': 'text/css; charset=utf-8',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2'
    };
    res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
    res.end(fs.readFileSync(filePath));
    return;
  }
  if (u.pathname === '/favicon.ico') {
    const icoPath = path.join(local, 'game/icon-60x60.png');
    if (fs.existsSync(icoPath)) {
      res.setHeader('Content-Type', 'image/png');
      res.end(fs.readFileSync(icoPath));
      return;
    }
    res.writeHead(204);
    res.end();
    return;
  }
  if (u.pathname.includes('.json')) {
    res.setHeader('Content-Type', 'application/json');
    res.end('{}');
    return;
  }
  res.writeHead(404);
  res.end();
});

const PORT = 4183;
server.listen(PORT, '127.0.0.1', () => {
  console.log('============================================================');
  console.log('      ATES VE SU (FOREST TEMPLE) - %100 CEVRIMDISI MOD');
  console.log('============================================================');
  console.log('Oyun tarayicinizda aciliyor (Internet baglantisi gerektirmez)...\n');
  console.log('Oyun Adresi: http://127.0.0.1:4183/game/game.html\n');
  console.log('KONTROLLER (Ayni Klavyede 2 Kisi veya Tek Basina):');
  console.log('  * ATES (Fireboy) : Yon Tuslari (<- ^ ->)');
  console.log('  * SU   (Watergirl): A, W, D\n');
  console.log('Oyundan cikmak icin bu pencereyi kapatabilirsiniz.');

  spawn('cmd.exe', ['/c', 'start', `http://127.0.0.1:${PORT}/game/game.html`], {
    detached: true,
    stdio: 'ignore'
  });
});
