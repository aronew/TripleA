// Perf probe: fps in the lab at a viewport, N enemies. node tools/engine-perf.mjs [w] [h] [n] [disable]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [w = 1280, h = 720, n = 20, dis = ''] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
await p.goto('http://localhost:5101/?scene=lab' + (process.env.Q||'')); await p.waitForTimeout(1500);
await p.evaluate(`__game.godmode(true); for (let i=0;i<${n};i++) __game.spawn(['cinder_husk','slag_spitter','forge_brute','cinder_husk'][i%4], 120+ (i%5)*90, 80+Math.floor(i/5)*60); ${dis}`);
await p.waitForTimeout(2500);
const r = [];
for (let i = 0; i < 4; i++) { await p.waitForTimeout(700); r.push(await p.evaluate('[__game.fps.toFixed(1), __game.timing.renderMs.toFixed(1), __game.counts.enemies]')); }
console.log(w, h, n, dis, JSON.stringify(r));
await b.close();
