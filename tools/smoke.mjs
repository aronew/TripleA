// Smoke test: boots lab, title, hub and a dungeon floor; fails on any page error or missing __game within 6 s.
// Usage: node tools/smoke.mjs [port=5199]  (starts its own vite server)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] ?? '5199';
const vite = spawn('npx', ['vite', '--port', port, '--strictPort'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 4000));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
let ok = true;
for (const sc of ['lab', 'title', 'hub', 'dungeon&planet=ashkar&floor=0&seed=7']) {
  await page.goto(`http://localhost:${port}/?scene=${sc}`);
  await page.waitForTimeout(7000);
  const g = await page.evaluate(() => !!(window).__game);
  if (!g) { ok = false; errors.push('no __game in ' + sc); }
}
await browser.close(); vite.kill();
const uniq = [...new Set(errors)];
console.log(ok && !uniq.length ? 'SMOKE OK' : `SMOKE FAIL game=${ok}\n${uniq.slice(0, 5).join('\n')}`);
process.exit(ok && !uniq.length ? 0 : 1);
