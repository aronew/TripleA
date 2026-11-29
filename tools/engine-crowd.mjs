// Crowd captures (critic's 16-enemy ring pattern) + forced occlusion (hunter north of a brute). node tools/engine-crowd.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:5101/?scene=lab'); await p.waitForTimeout(2500);
await p.evaluate(() => { const G = window.__game; G.clear(); G.godmode(true); const { x, y } = G.player;
  const ids = ['cinder_husk', 'slag_spitter', 'forge_brute', 'ember_mite'];
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; G.spawn(ids[i % 4] === 'ember_mite' && i > 8 ? 'cinder_husk' : ids[i % 4], x + 60 + Math.cos(a) * (80 + (i % 2) * 40), y + Math.sin(a) * (60 + (i % 2) * 30)); } });
await p.mouse.move(900, 360);
for (let i = 0; i < 4; i++) { await p.mouse.down(); await p.waitForTimeout(30); await p.mouse.up(); await p.waitForTimeout(220); }
for (const t of [1500, 3000]) { await p.waitForTimeout(t === 1500 ? 1500 : 1500); await p.screenshot({ path: `captures/engine/crowd_${t}.png` }); }
// forced occlusion: hunter just north of a brute
await p.evaluate(() => { const G = window.__game; G.clear(); G.timeScale(0); const pl = G.player; G.spawn('forge_brute', pl.x, pl.y + 10); G.spawn('forge_brute', pl.x + 30, pl.y + 14); G.spawn('forge_brute', pl.x - 28, pl.y + 16); });
await p.evaluate(() => { const G = window.__game; G.timeScale(1); }); await p.waitForTimeout(60); await p.evaluate(() => window.__game.timeScale(0));
await p.waitForTimeout(300);
const pp = await p.evaluate(() => { const w = window.__game.world(); const v = w.camera.view(); return { x: w.player.x - v.x, y: w.player.y - v.y, occ: w.player.isOccluded(w) }; });
console.log(JSON.stringify(pp));
await p.screenshot({ path: 'captures/engine/occlusion.png', clip: { x: Math.max(0, pp.x * 2 - 200), y: Math.max(0, pp.y * 2 - 200), width: 400, height: 300 } });
await b.close();
