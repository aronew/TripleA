// node tools/hunter-vfx-ingame.mjs <outPrefix>  — lab scene, 8 enemies, swing combo at aim; captures + 3x crops
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2] ?? 'captures/hunter-vfx/game';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('[pageerror]', e.message));
await p.goto('http://localhost:5102/?scene=lab'); await p.waitForTimeout(3500);
await p.evaluate(() => { const G = window.__game; G.clear?.(); G.godmode?.(true); const { x, y } = G.player;
  const ids = ['cinder_husk', 'forge_brute', 'slag_spitter', 'cinder_husk'];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; G.spawn(ids[i % 4], x + 40 + Math.cos(a) * 55, y + Math.sin(a) * 40); } });
await p.mouse.move(760, 360);
await p.waitForTimeout(400);
await p.screenshot({ path: `${out}_crowd.png` });
await p.evaluate(() => window.__game.timeScale?.(0.15));
for (let k = 0; k < 3; k++) { await p.mouse.down(); await p.waitForTimeout(200); await p.mouse.up(); for (let j = 0; j < 10; j++) { await p.waitForTimeout(110); await p.screenshot({ path: `${out}_swing${k}${j}.png` }); } await p.waitForTimeout(120); }
await b.close();
