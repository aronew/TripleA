// Frame-exact dodge probe: dash (toward the enemy) at windupEnd - lead ms (game time, triggered inside the page on rAF).
// node tools/engine-dodge.mjs  → table of {enemy, attack, lead, hpLoss, perfect, log}
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const rows = [];
for (const [id, dist] of (process.env.ONLY ? [['forge_brute', 62]] : [['cinder_husk', 50], ['forge_brute', 40], ['forge_brute', 62], ['ember_mite', 40], ['slag_spitter', 150]]))
  for (const lead of (process.env.ONLY ? Array.from({ length: 15 }, (_, i) => i * 25) : [150, 80, 30, 0, -40])) {
    const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
    await pg.goto('http://localhost:5101/?scene=lab&perf=low'); await pg.mouse.move(1100, 360); await pg.waitForFunction(() => window.__game?.player); await pg.waitForTimeout(800);
    const r = await pg.evaluate(([id, dist, lead]) => new Promise((res) => {
      const w = __game.world(), p = w.player;
      __game.clear(); for (const a of w.actors) if (a.team === 2) a.remove = true;
      p.hp = 100; p.dashCharges = 2; p.log.length = 0;
      __game.spawn(id, p.x + dist, p.y);
      let fired = false, t0 = performance.now(), atk = null, tf = 0;
      const f = () => {
        const e = w.enemies()[0];
        if (!fired && e && e.state === 'windup' && e.atk) {
          atk = e.atk.id;
          const tEnd = e.atk.windup + (e.atk.id === 'spit' ? 0 : 0);
          if (e.stateMs >= tEnd - lead || (lead < 0 && false)) { fired = true; tf = performance.now(); __game.key('KeyD', true); __game.key('Space', true); setTimeout(() => { __game.key('Space', false); __game.key('KeyD', false); }, 40); }
        }
        if (!fired && lead < 0 && e && e.state === 'active' && e.stateMs >= -lead) { fired = true; tf = performance.now(); __game.key('KeyD', true); __game.key('Space', true); setTimeout(() => { __game.key('Space', false); __game.key('KeyD', false); }, 40); }
        if (performance.now() - t0 > 6000 || (fired && performance.now() - tf > (id === 'slag_spitter' ? 1600 : 700))) return res({ atk, hp: p.hp, pd: w.stats.perfectDodges, log: p.log.filter((l) => /perfect|dodge_late|dash$/.test(l.ev)).map((l) => l.ev + (l.v !== undefined ? '@' + Math.round(l.v) : '')) });
        requestAnimationFrame(f);
      };
      f();
    }), [id, dist, lead]);
    rows.push({ id, dist, atk: r.atk, lead, hpLoss: 100 - r.hp, perfect: r.pd, log: r.log.join(' ') });
    await pg.close();
  }
await b.close();
for (const r of rows) console.log(JSON.stringify(r));
