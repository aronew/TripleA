// Perf probe (records os.loadavg with every sample; software-GL numbers on a shared box depend on load).
// node tools/engine-perf.mjs [perf=default|high] [trials=2] [burn=0]
//   burn = number of extra busy-loop processes to start (controlled background load, e.g. 3 ≈ loadavg 4 on this 4-core box)
// Scenario per trial: 20 mixed enemies in the critic's spawn pattern (5 s), then lab wave 2 and wave 3 (5 s each).
import { createRequire } from 'node:module';
import os from 'node:os';
import { fork } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const [mode = 'default', trials = 2, burn = 0] = process.argv.slice(2);
if (process.argv[2] === '__burn') { for (;;) Math.sqrt(Math.random()); }
const burners = Array.from({ length: +burn }, () => fork(new URL(import.meta.url).pathname, ['__burn']));
await new Promise((r) => setTimeout(r, +burn ? 4000 : 0));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const la = () => +os.loadavg()[0].toFixed(2);
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
for (let t = 0; t < +trials; t++) {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  await p.goto(`http://localhost:5101/?scene=lab${mode === 'high' ? '&perf=high' : ''}`); await p.waitForTimeout(1500);
  const sample = async (n) => { const r = []; for (let i = 0; i < n; i++) { await p.waitForTimeout(500); r.push({ fps: +(await p.evaluate('__game.fps')).toFixed(1), load: la() }); } return r; };
  await p.evaluate(`__game.godmode(true);__game.clear();for(let i=0;i<20;i++){const p=__game.player;const ids=['cinder_husk','slag_spitter','forge_brute','ember_mite'];__game.spawn(ids[i%4],p.x-120+(i%5)*60,p.y-90+Math.floor(i/5)*50)}`);
  await p.waitForTimeout(1500);
  const e20 = await sample(10);
  const out = { mode, burn: +burn, enemies20: { fpsMedian: med(e20.map((x) => x.fps)), fpsMin: Math.min(...e20.map((x) => x.fps)), load: med(e20.map((x) => x.load)) } };
  for (const w of [2, 3]) {
    await p.evaluate(`__game.clear(); __game.wave(${w}); __game.wave(${w})`);
    await p.waitForTimeout(1000);
    const s = await sample(10);
    out['wave' + w + 'x2'] = { fpsMedian: med(s.map((x) => x.fps)), fpsMin: Math.min(...s.map((x) => x.fps)), load: med(s.map((x) => x.load)) };
  }
  await p.evaluate('__engine.renderer.profile=true'); await p.waitForTimeout(1500);
  out.passMs = await p.evaluate('__engine.renderer.passMs');
  console.log(JSON.stringify(out));
  await p.close();
}
await b.close();
for (const c of burners) c.kill();
