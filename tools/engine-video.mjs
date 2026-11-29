// Records a scripted lab fight to captures/engine/*.webm. node tools/engine-video.mjs [name] [scale]
import { createRequire } from 'node:module';
import { renameSync, readdirSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const name = process.argv[2] ?? 'lab_fight';
const ts = +(process.argv[3] ?? 1);
const dir = 'captures/engine/vid_tmp'; mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir, size: { width: 1280, height: 720 } } });
const p = await ctx.newPage();
await p.goto('http://localhost:5101/?scene=lab&perf=high'); await p.waitForTimeout(1200);
const G = (js) => p.evaluate(js);
const aimAt = async (wx, wy) => { const v = await G('__game.world().camera.view()'); await p.mouse.move((wx - v.x) * 2, (wy - v.y) * 2); };
const click = async (btn = 'left', hold = 40) => { await p.mouse.down({ button: btn }); await p.waitForTimeout(hold); await p.mouse.up({ button: btn }); };
await G(`__game.timeScale(${ts}); __game.teleport(380, 190)`);
await aimAt(430, 180);
for (let i = 0; i < 3; i++) { await click(); await p.waitForTimeout(200 / ts); }
await p.waitForTimeout(500 / ts);
await click('right', 1000 / ts); await p.waitForTimeout(700 / ts);
await G('__game.world().player.ember=100');
await G('__game.key("KeyQ",true)'); await p.waitForTimeout(60); await G('__game.key("KeyQ",false)'); await p.waitForTimeout(700 / ts);
// fight a mixed wave
await G('__game.teleport(320, 200); __game.spawn("cinder_husk", 400, 200); __game.spawn("cinder_husk", 380, 260); __game.spawn("forge_brute", 250, 160); __game.spawn("slag_spitter", 480, 120); for(let i=0;i<3;i++) __game.spawn("ember_mite", 200+i*12, 280)');
const t0 = Date.now();
while (Date.now() - t0 < 14000 / Math.max(ts, 0.5)) {
  const e = await G('__game.enemies()'); const pl = await G('__game.player');
  if (!e.length) break;
  e.sort((a, b) => Math.hypot(a.x - pl.x, a.y - pl.y) - Math.hypot(b.x - pl.x, b.y - pl.y));
  const t = e[0];
  await aimAt(t.x, t.y - 8);
  const threat = e.find((q) => q.state === 'windup' && Math.hypot(q.x - pl.x, q.y - pl.y) < 70);
  if (threat) { const dx = pl.x - threat.x, dy = pl.y - threat.y, k = dx > 0 ? 'KeyD' : 'KeyA'; await G(`__game.key('${k}',true);__game.key('Space',true)`); await p.waitForTimeout(50); await G(`__game.key('${k}',false);__game.key('Space',false)`); await p.waitForTimeout(120); continue; }
  const d = Math.hypot(t.x - pl.x, t.y - pl.y);
  if (d > 34) { const k = t.x > pl.x ? 'KeyD' : 'KeyA', k2 = t.y > pl.y ? 'KeyS' : 'KeyW'; await G(`__game.key('${k}',true);__game.key('${k2}',true)`); await p.waitForTimeout(90); await G(`__game.key('${k}',false);__game.key('${k2}',false)`); }
  else { await click(); await p.waitForTimeout(110); }
}
const res = await G('({stats: __game.stats, hp: __game.player.hp, left: __game.enemies().length})');
console.log(JSON.stringify({ kills: res.stats.kills, dealt: res.stats.dealt, taken: res.stats.taken, perfect: res.stats.perfectDodges, hp: res.hp, left: res.left }));
await ctx.close(); await b.close();
const f = readdirSync(dir).find((x) => x.endsWith('.webm'));
renameSync(`${dir}/${f}`, `captures/engine/${name}.webm`);
