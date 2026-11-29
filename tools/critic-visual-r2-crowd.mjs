import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:5121/?scene=lab'); await p.waitForTimeout(3000);
await p.evaluate(() => { const G = window.__game; G.clear(); G.godmode(true); const { x, y } = G.player;
  const ids = ['cinder_husk','slag_spitter','forge_brute','ember_mite'];
  for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; G.spawn(ids[i % 4] === 'ember_mite' && i > 8 ? 'cinder_husk' : ids[i % 4], x + 60 + Math.cos(a) * (80 + (i % 2) * 40), y + Math.sin(a) * (60 + (i % 2) * 30)); } });
await p.mouse.move(900, 360);
for (let i = 0; i < 10; i++) { await p.waitForTimeout(250); const c = JSON.parse(await p.evaluate(() => JSON.stringify(window.__game.counts)));
  console.log(i, JSON.stringify(c)); if (i >= 5 && i % 2) await p.screenshot({ path: `captures/critic-visual/r2/c_crowd16_${i}.png` }); }
await b.close();
