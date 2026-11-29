// Perf probe: 20 mixed enemies (husk/spitter/brute/mite like the critic), fps over 5 s + per-pass GPU ms (readPixels-synced).
// node tools/engine-perf.mjs [perfMode=auto] [trials=2]   — prints loadavg too (other processes skew software-GL numbers)
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [mode = 'auto', trials = 2] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (let t = 0; t < +trials; t++) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(`http://localhost:5101/?scene=lab&perf=${mode}`); await p.waitForTimeout(1500);
  await p.evaluate(`__game.godmode(true);__game.clear();for(let i=0;i<20;i++){const p=__game.player;const ids=['cinder_husk','slag_spitter','forge_brute','ember_mite'];__game.spawn(ids[i%4],p.x-120+(i%5)*60,p.y-90+Math.floor(i/5)*50)}`);
  await p.waitForTimeout(2500);
  const fps = [];
  for (let i = 0; i < 10; i++) { await p.waitForTimeout(500); fps.push(await p.evaluate('[+__game.fps.toFixed(1), __game.counts.enemies]')); }
  await p.evaluate('__engine.renderer.profile=true'); await p.waitForTimeout(1500);
  const pass = await p.evaluate('__engine.renderer.passMs');
  const lowRes = await p.evaluate('__engine.renderer.lowResOutput');
  const f = fps.map((x) => x[0]).sort((a, c) => a - c);
  console.log(JSON.stringify({ mode, lowRes, fpsMedian: f[5], fpsMin: f[0], fpsMax: f[9], enemiesEnd: fps[9][1], passMs: pass, loadavg: readFileSync('/proc/loadavg', 'utf8').trim() }));
  await p.close();
}
await b.close();
