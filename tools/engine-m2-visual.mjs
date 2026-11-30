// M2 visual check: hub, dungeon combat room, boss room framing (boss + held carbine fire). node tools/engine-m2-visual.mjs [prefix]
import { createRequire } from 'node:module';
import os from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');
const pre = process.argv[2] ?? 'captures/engine/m2';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:5101/?scene=hub&hubState=2'); await p.waitForTimeout(6000);
await p.screenshot({ path: `${pre}_hub.png` });
await p.goto('http://localhost:5101/?scene=dungeon&planet=ashkar&floor=2&seed=123'); await p.waitForTimeout(6000);
await p.screenshot({ path: `${pre}_dungeon.png` });
// jump to the boss room (largest room tagged boss) and fight
const info = await p.evaluate(() => { const r = window.__game.rooms().find((q) => q.kind === 'boss'); return r ? { x: r.cx, y: r.cy + 60 } : null; });
console.log('bossRoom', JSON.stringify(info));
if (info) {
  await p.evaluate(([x, y]) => { window.__game.godmode(true); window.__game.teleport(x, y); }, [info.x, info.y]);
  await p.waitForTimeout(5000);
  await p.screenshot({ path: `${pre}_boss_intro.png` });
  await p.mouse.move(640, 200);
  await p.evaluate(() => window.__game.key('Mouse0', true));
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(140); await p.screenshot({ path: `${pre}_boss_fire_${i}.png` }); }
  await p.evaluate(() => window.__game.key('Mouse0', false));
  const st = await p.evaluate(() => { const w = window.__game.world(); const v = w.camera.view(); const bs = w.actors.find((a) => typeof a.bossBar === 'function'); return { viewY: v.y, bossTop: bs ? bs.y - Math.max(56, bs.hurtY * 3.4) : null, bossTopOnScreen: bs ? bs.y - Math.max(56, bs.hurtY * 3.4) - v.y : null, playerOnScreenY: w.player.y - v.y }; });
  console.log('framing', JSON.stringify(st));
}
console.log('fps', await p.evaluate('window.__game?.fps'), 'load', os.loadavg()[0].toFixed(2), 'errors', JSON.stringify(errs.slice(0, 3)));
await b.close();
