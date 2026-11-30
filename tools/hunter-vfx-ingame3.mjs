// node tools/hunter-vfx-ingame3.mjs <prefix> — Rook gun layer in game: aim, fire while strafing, backpedal, vent (slow-mo)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'captures/hunter-vfx/k';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto('http://localhost:5102/?scene=lab'); await p.waitForTimeout(3500);
await p.evaluate(() => { const G = window.__game; G.clear(); G.godmode(true); G.spawn('training_dummy', G.player.x + 110, G.player.y + 10); });
await p.mouse.move(900, 380);
const G = (js) => p.evaluate(js);
await G(() => window.__game.timeScale(0.25));
await p.mouse.down();
for (const [k, tag] of [[null, 'fire'], ['KeyW', 'strafe'], ['KeyA', 'back']]) {
  if (k) await p.evaluate((k) => window.__game.key(k, true), k);
  await p.waitForTimeout(250);
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(70); await p.screenshot({ path: `${out}_${tag}${i}.png` }); }
  if (k) await p.evaluate((k) => window.__game.key(k, false), k);
}
await p.mouse.up();
await p.evaluate(() => window.__game.key('KeyR', true)); await p.waitForTimeout(60); await p.evaluate(() => window.__game.key('KeyR', false));
for (let i = 0; i < 4; i++) { await p.waitForTimeout(250); await p.screenshot({ path: `${out}_vent${i}.png` }); }
await b.close();
