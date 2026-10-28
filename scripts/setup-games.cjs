const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const gamesDir = path.join(root, 'local', 'games');
fs.mkdirSync(gamesDir, { recursive: true });

const repos = [
  { id: 'light', name: '2. Işık Tapınağı', url: 'https://github.com/incrediblewebsite/fbwg2.git' },
  { id: 'ice', name: '3. Buz Tapınağı', url: 'https://github.com/incrediblewebsite/fbwg3.git' },
  { id: 'crystal', name: '4. Kristal Tapınağı', url: 'https://github.com/incrediblewebsite/fbwg4.git' },
  { id: 'elements', name: '5. Elementler', url: 'https://github.com/ahrdevelopers/fireboy-and-watergirl-5-elements.git' },
  { id: 'fairytales', name: '6. Peri Masalları', url: 'https://github.com/ahrdevelopers/fireboy-watergirl-6-fairy-tales.git' }
];

console.log('--- Yerel Oyun Kurulum Aracı ---');

for (const r of repos) {
  const dest = path.join(gamesDir, r.id);
  if (fs.existsSync(dest)) {
    console.log(`[HAZIR] ${r.name} (${r.id}) zaten yerel diskte mevcut.`);
  } else {
    console.log(`[İNDİRİLİYOR] ${r.name} yerel diske klonlanıyor...`);
    try {
      execSync(`git clone --depth 1 ${r.url} "${dest}"`, { stdio: 'inherit' });
      console.log(`[TAMAMLANDI] ${r.name} yerel diske başarıyla kuruldu.`);
    } catch (e) {
      console.error(`[HATA] ${r.name} kurulamadı:`, e.message);
    }
  }
}

console.log('--- Tüm Yerel Oyun Paketleri Hazır ---');
