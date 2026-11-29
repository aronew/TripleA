// Visual capture set: quiet lab, sabre combo close-up frames (slow-mo), brute slam telegraph, damage numbers.
// node tools/engine-visual.mjs <prefix>
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const pre = process.argv[2] ?? 'captures/engine/vis';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:5101/?scene=lab&perf=high'); await p.waitForTimeout(1500); await p.mouse.move(900, 330);
await p.screenshot({ path: `${pre}_quiet.png` });
const G = (js) => p.evaluate(js);
await G('__game.godmode(); __game.teleport(26*16+8-26, 11*16+8)'); await p.waitForTimeout(300);
const v = await G('__game.world().camera.view()'); await p.mouse.move((26 * 16 + 8 - v.x) * 2, (11 * 16 - v.y) * 2);
await G('__game.timeScale(0.25)');
// sample many frames through the combo; keep shots at fixed real intervals
await p.mouse.down(); await p.waitForTimeout(30); await p.mouse.up();
for (let i = 0; i < 12; i++) { await p.waitForTimeout(70); await p.screenshot({ path: `${pre}_combo_${String(i).padStart(2, '0')}.png`, clip: { x: 400, y: 160, width: 480, height: 300 } }); if (i === 4 || i === 8) { await p.mouse.down(); await p.waitForTimeout(30); await p.mouse.up(); } }
await G('__game.timeScale(1); __game.teleport(320, 200); __game.spawn("forge_brute", 382, 200)');
await p.waitForFunction(() => { const e = __game.world().enemies()[0]; return e?.state === 'windup' && e.stateMs > 450; }, null, { timeout: 8000, polling: 'raf' }).catch(() => {});
await p.screenshot({ path: `${pre}_slam.png` });
await G('__game.teleport(350,200)');
for (let i = 0; i < 4; i++) { await p.mouse.down(); await p.waitForTimeout(30); await p.mouse.up(); await p.waitForTimeout(110); }
await p.screenshot({ path: `${pre}_numbers.png` });
await b.close();
