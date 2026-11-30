// Bullet perf: 200+ live projectiles (player carbine/scatter spam + enemy spitter globs), fps + loadavg.
// node tools/engine-bullets.mjs
import { createRequire } from 'node:module';
import os from 'node:os';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.goto('http://localhost:5101/?scene=lab'); await p.waitForTimeout(1500);
// bullet storm: spawn 250 slow player+enemy projectiles bouncing around the arena every 0.5 s, plus 10 enemies
await p.evaluate(() => {
  const G = window.__game, w = G.world(); G.godmode(true); G.clear();
  for (let i = 0; i < 10; i++) G.spawn(['cinder_husk', 'forge_brute', 'slag_spitter'][i % 3]);
  window.__storm = setInterval(() => {
    const live = w.projectiles.length;
    for (let i = live; i < 260; i++) {
      const a = Math.random() * 6.28, x = 60 + Math.random() * 520, y = 70 + Math.random() * 280, sp = 60 + Math.random() * 80, enemy = i % 3 === 0;
      const q = w.spawnProjectile({ team: enemy ? 1 : 0, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 3, life: 4, kind: enemy ? 'enemy_bolt' : 'bullet', info: { amount: 1, team: enemy ? 1 : 0, weight: 'tick', hitstop: 0 }, pierce: 99 });
      if (!enemy) { q.tracer = 12; q.color = 0x4fd2e6; q.z = 10; }
    }
  }, 250);
});
await p.waitForTimeout(2000);
const s = [];
for (let i = 0; i < 12; i++) { await p.waitForTimeout(500); s.push({ fps: +(await p.evaluate('__game.fps')).toFixed(1), stepMs: await p.evaluate('__game.timing.stepMs'), renderMs: await p.evaluate('__game.timing.renderMs'), proj: await p.evaluate('__game.counts.projectiles'), load: +os.loadavg()[0].toFixed(2) }); }
await p.evaluate('__engine.renderer.profile=true'); await p.waitForTimeout(1500);
const passMs = await p.evaluate('__engine.renderer.passMs');
const rs = await p.evaluate('__engine.renderer.stats');
const f = s.map((x) => x.fps).sort((a, c) => a - c);
console.log(JSON.stringify({ passMs, rs, fpsMedian: f[6], fpsMin: f[0], projMin: Math.min(...s.map((x) => x.proj)), load: s.map((x) => x.load)[6], samples: s }));
// same session without bullets (isolates bullet cost from machine load)
await p.evaluate(() => { clearInterval(window.__storm); const w = window.__game.world(); for (const q of w.projectiles) q.dead = true; });
await p.waitForTimeout(1500);
const s2 = []; for (let i = 0; i < 8; i++) { await p.waitForTimeout(500); s2.push(+(await p.evaluate('__game.fps')).toFixed(1)); }
const passNo = await p.evaluate('__engine.renderer.passMs');
s2.sort((a, c) => a - c);
console.log(JSON.stringify({ noBullets: { fpsMedian: s2[4], passMs: passNo, load: +os.loadavg()[0].toFixed(2) } }));
await b.close();
