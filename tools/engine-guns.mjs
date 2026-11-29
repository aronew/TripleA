// Gun probe: per archetype, hold primary at a target group, then alt-fire; screenshots mid-fire + stats.
// node tools/engine-guns.mjs [prefix=captures/engine/gun] [ids=carbine,scatter,rail,launcher,arc]
import { createRequire } from 'node:module';
import os from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');
const pre = process.argv[2] ?? 'captures/engine/gun';
const ids = (process.argv[3] ?? 'carbine,scatter,rail,launcher,arc').split(',');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:5101/?scene=lab'); await p.waitForTimeout(1500);
const G = (js) => p.evaluate(js);
for (const id of ids) {
  await G(`__game.clear(); __game.godmode(true); __game.setWeapon('${id}'); __game.teleport(330, 205); __game.world().stats.dealt = 0;
    for (const [x,y] of [[400,190],[420,230],[380,250],[440,170]]) __game.spawn('cinder_husk', x, y); __game.spawn('forge_brute', 470, 215); 0`);
  await p.waitForTimeout(400);
  const v = await G('__game.world().camera.view()'); await p.mouse.move((430 - v.x) * 2, (205 - v.y) * 2);
  const semi = id === 'rail' || id === 'scatter' || id === 'launcher';
  if (semi) {
    for (let i = 0; i < 4; i++) {
      await G(`__game.key('Mouse0', true)`); await p.waitForTimeout(50); await G(`__game.key('Mouse0', false)`);
      await p.waitForTimeout(i === 1 ? 30 : 650);
      if (i === 1) { await p.screenshot({ path: `${pre}_${id}_fire.png`, clip: { x: 300, y: 150, width: 680, height: 400 } }); await p.waitForTimeout(620); }
    }
  } else {
    await G(`__game.key('Mouse0', true)`);
    await p.waitForTimeout(520); await p.screenshot({ path: `${pre}_${id}_fire.png`, clip: { x: 300, y: 150, width: 680, height: 400 } });
    await p.waitForTimeout(500); await G(`__game.key('Mouse0', false)`);
  }
  const mid = await G('({gun: __game.gun, dealt: __game.world().stats.dealt, fps: __game.fps, proj: __game.counts.projectiles})');
  await G(`__game.key('Mouse2', true)`); await p.waitForTimeout(id === 'rail' ? 900 : 60); await G(`__game.key('Mouse2', false)`);
  await p.waitForTimeout(id === 'launcher' ? 500 : 120);
  if (id === 'launcher') { await p.waitForTimeout(500); await G(`__game.key('Mouse2', true)`); await p.waitForTimeout(40); await G(`__game.key('Mouse2', false)`); await p.waitForTimeout(60); }
  await p.screenshot({ path: `${pre}_${id}_alt.png`, clip: { x: 300, y: 150, width: 680, height: 400 } });
  await p.waitForTimeout(600);
  const end = await G('({gun: __game.gun, dealt: __game.world().stats.dealt, enemies: __game.counts.enemies})');
  console.log(JSON.stringify({ id, afterPrimary: mid, afterAlt: end, load: os.loadavg()[0].toFixed(2) }));
}
console.log('errors', JSON.stringify(errs.slice(0, 5)));
await b.close();
