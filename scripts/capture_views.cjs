// @ts-mandatory: Temporary Playwright visual capture and testing script
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const screenshotsDir = path.join(root, 'screenshots');
fs.mkdirSync(screenshotsDir, { recursive: true });

async function run() {
  console.log('Starting session server...');
  const serverProc = spawn('node', ['features/session/index.cjs'], {
    cwd: root,
    stdio: 'pipe',
    env: { ...process.env, NO_TUNNEL: '1' }
  });

  const sessionFile = path.join(root, 'local', 'session.json');
  let session = null;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 1000));
    if (fs.existsSync(sessionFile)) {
      try {
        session = JSON.parse(fs.readFileSync(sessionFile, 'utf8'));
        if (session && session.hostUrl) break;
      } catch (e) {}
    }
  }

  if (!session || !session.hostUrl) {
    console.error('Session failed to start');
    serverProc.kill();
    process.exit(1);
  }

  console.log('Session ready at:', session.hostUrl);
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1
  });
  const page = await context.newPage();

  console.log('1. Navigating to Main Menu...');
  await page.goto(session.hostUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(screenshotsDir, '1_main_menu.png') });
  console.log('Captured: 1_main_menu.png');

  console.log('2. Opening Single Player Temples...');
  await page.click('#modeCardSingle');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(screenshotsDir, '2_offline_temples.png') });
  console.log('Captured: 2_offline_temples.png');

  console.log('3. Launching Offline Forest Temple...');
  await page.click('[data-temple="forest"]');
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(screenshotsDir, '3_offline_game_forest.png') });
  console.log('Captured: 3_offline_game_forest.png');

  console.log('4. Returning to Main Menu and opening Co-op Lobby...');
  await page.click('#offlineGameToMenuBtn');
  await page.waitForTimeout(500);
  await page.click('#modeCardMulti');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(screenshotsDir, '4_coop_lobby.png') });
  console.log('Captured: 4_coop_lobby.png');

  await browser.close();
  serverProc.kill('SIGINT');
  console.log('All visual verification steps completed successfully.');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
