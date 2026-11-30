// node tools/hunter-vfx-ingame3.mjs <prefix> — Rook gun states in game, clipped at Rook's real screen position (slow-mo)
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'captures/hunter-vfx/k';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto(process.argv[3] ?? 'http://localhost:5102/?scene=lab'); await p.waitForTimeout(3500);
await p.evaluate(() => { const G = window.__game; G.clear?.(); G.godmode?.(true); G.spawn?.('training_dummy', G.player.x + 110, G.player.y + 10); });
const shot = async (name) => {
  const { sx, sy } = await p.evaluate(() => { const G = window.__game, w = G.world(), c = w.camera; return { sx: (G.player.x - c.x) * 2 + 640, sy: (G.player.y - c.y) * 2 + 360 }; });
  const x = Math.max(0, Math.min(1280 - 240, sx - 120)), y = Math.max(0, Math.min(720 - 200, sy - 130));
  await p.screenshot({ path: `${out}_${name}.png`, clip: { x, y, width: 240, height: 200 } });
};
const key = (k, d) => p.evaluate(([k, d]) => window.__game.key(k, d), [k, d]);
await p.mouse.move(900, 380);
await p.evaluate(() => window.__game.timeScale(0.25));
await p.mouse.down();
for (const [k, tag] of [[null, 'fire'], ['KeyS', 'strafe'], ['KeyA', 'back']]) {
  if (k) await key(k, true);
  await p.waitForTimeout(150);
  for (let i = 0; i < 2; i++) { await p.waitForTimeout(80); await shot(tag + i); }
  if (k) await key(k, false);
}
await p.mouse.up();
await key('KeyR', true); await p.waitForTimeout(60); await key('KeyR', false);
for (let i = 0; i < 3; i++) { await p.waitForTimeout(200); await shot('vent' + i); }
await p.waitForTimeout(1500);
await p.mouse.down({ button: 'right' }); await p.waitForTimeout(250); await p.mouse.up({ button: 'right' });
for (let i = 0; i < 3; i++) { await p.waitForTimeout(90); await shot('alt' + i); }
await p.waitForTimeout(800);
await p.evaluate(() => { try { window.__game.player.ember = 100; } catch {} }).catch(() => {});
await key('KeyQ', true); await p.waitForTimeout(60); await key('KeyQ', false);
for (let i = 0; i < 4; i++) { await p.waitForTimeout(110); await shot('ability' + i); }
await b.close();
