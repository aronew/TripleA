// NOTE (engine, wave 2): melee moved to F (LMB now fires the gun); clicks below were remapped to KeyF so M1 melee probes stay valid.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = 'captures/critic-visual/r2/';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: OUT + 'vid', size: { width: 1280, height: 720 } } });
const p = await ctx.newPage();
await p.goto('http://localhost:5121/?scene=lab'); await p.waitForTimeout(3000);
const g = (f, a) => p.evaluate(f, a);
const pl = await g(() => { const q = window.__game.player; return { x: q.x, y: q.y }; });
console.log('player', pl);
await g(() => { window.__game.clear(); window.__game.godmode(true); });
await p.mouse.move(800, 360); await p.waitForTimeout(800);
await p.screenshot({ path: OUT + 'a_quiet.png' });
// ordinary
await g(({ x, y }) => { const G = window.__game; G.spawn('cinder_husk', x + 50, y - 20); G.spawn('cinder_husk', x + 55, y + 25); G.spawn('slag_spitter', x - 110, y - 40); G.spawn('forge_brute', x + 90, y + 5); }, pl);
for (let i = 0; i < 6; i++) { await p.waitForTimeout(350); await p.keyboard.down('KeyF'); await p.waitForTimeout(60); await p.keyboard.up('KeyF'); if (i == 3) await p.screenshot({ path: OUT + 'b_combat1.png' }); }
await p.screenshot({ path: OUT + 'b_combat2.png' });
// crowded
await g(({ x, y }) => { const G = window.__game; G.clear(); const ids = ['cinder_husk','slag_spitter','ember_mite','forge_brute','cinder_husk','ember_mite','slag_spitter','cinder_husk','ember_mite','cinder_husk','slag_spitter','forge_brute','ember_mite','cinder_husk'];
  ids.forEach((id, i) => { const a = i / ids.length * 6.28; G.spawn(id, x + Math.cos(a) * (70 + (i % 3) * 30), y + Math.sin(a) * (50 + (i % 3) * 20)); }); }, pl);
for (let i = 0; i < 14; i++) { await p.waitForTimeout(300); await p.keyboard.down('KeyF'); await p.waitForTimeout(50); await p.keyboard.up('KeyF');
  if (i % 4 == 2) { await p.keyboard.press('Space'); }
  if (i == 5 || i == 9 || i == 13) await p.screenshot({ path: OUT + `c_crowd${i}.png` }); }
console.log(await g(() => JSON.stringify(window.__game.counts)));
await ctx.close(); await b.close();
