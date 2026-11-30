// Enemy-AI probe: real input (virtual keys) against real attacks in the combat lab.
// node tools/enemy-ai-probe.mjs [port=5131] [part=all|dodge|boss|fight]  -> captures/enemy-ai/probe.json + PNGs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const port = process.argv[2] ?? '5131', part = process.argv[3] ?? 'all';
// own vite instance with HMR + file watching off: other agents edit the tree concurrently (reloads kill the probe)
const { createServer } = await import('vite');
const server = await createServer({ server: { port: +port, strictPort: true, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const vite = { kill: () => server.close() };
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://localhost:${port}/?scene=lab`);
await page.waitForFunction(() => !!window.__game && !!window.__enemyAI, null, { timeout: 15000 });
await page.waitForTimeout(1500);
const out = { errors };
const shot = (n) => page.screenshot({ path: `captures/enemy-ai/${n}.png` });

// ---------------------------------------------------------------- dodge through bullets
if (part === 'all' || part === 'dodge') {
  out.dodge = await page.evaluate(async () => {
    const G = window.__game, w = G.world();
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const wait = async (f, ms = 4000) => { const t0 = performance.now(); while (!f() && performance.now() - t0 < ms) await frame(); return f(); };
    const res = [];
    const cases = [
      { id: 'slag_spitter', dx: 150, setup: (e) => { e.nextSpray = true; e.cooldown = 0; } },
      { id: 'forge_brute', dx: 130, setup: (e) => { e.cooldown = 0; } },
      { id: 'crucible_saint', dx: 120, setup: (e) => { e.phase = 'p1'; e.seq = 1; e.cooldown = 0; e.lastHp = e.hp; } },
    ];
    for (const c of cases) for (const lead of [-1, 8, 16, 24, 32, 48, 64]) {
      G.clear(); G.godmode(false); await frame();
      const p = w.player; p.hp = p.maxHp; p.iframeUntil = 0; p.dashCharges = 2;
      G.teleport(200, 200);
      G.spawn(c.id, 200 + c.dx, 200);
      const e = w.actors.find((a) => a.def?.id === c.id); c.setup(e);
      const hp0 = p.hp;
      // wait for the first enemy bullet that is aimed at the player
      const ok = await wait(() => w.projectiles.some((q) => q.team === 1 && !q.lob), 5000);
      if (!ok) { res.push({ id: c.id, lead, err: 'no bullet' }); continue; }
      let dashed = false, dashAt = null, dashT = 0, hpAfter = null;
      const t0 = performance.now();
      while (performance.now() - t0 < 2500) {
        const near = w.projectiles.filter((q) => q.team === 1 && !q.lob).map((q) => Math.hypot(q.x - p.x, q.y - (p.y - 6)));
        const d = near.length ? Math.min(...near) : 999;
        if (lead >= 0 && !dashed && d <= lead + 10) { G.key('KeyD', true); G.key('Space', true); dashed = true; dashAt = Math.round(d); dashT = w.time; await frame(); await frame(); G.key('Space', false); }
        if (dashed && p.state !== 'dash') G.key('KeyD', false);
        if (dashed && hpAfter === null && w.time - dashT > 0.22) hpAfter = p.hp; // through-dash window: dash 200 ms + 1 frame
        if (!near.length) break;
        await frame();
      }
      G.key('KeyD', false); G.key('Space', false);
      res.push({ id: c.id, lead, dashAt, dmg: Math.round(hp0 - p.hp), dmgThroughDash: hpAfter === null ? null : Math.round(hp0 - hpAfter) });
    }
    G.clear();
    return res;
  });
}

// ---------------------------------------------------------------- windup -> damage (real timings)
if (part === 'all' || part === 'dodge') {
  out.windup = await page.evaluate(async () => {
    const G = window.__game, w = G.world();
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    const res = [];
    for (const [id, dx] of [['cinder_husk', 50], ['forge_brute', 60], ['censer_knight', 50], ['ember_mite', 25]]) {
      G.clear(); G.godmode(false); await frame();
      const p = w.player; p.hp = p.maxHp; p.iframeUntil = 0; G.teleport(200, 200); G.spawn(id, 200 + dx, 200);
      const e = w.actors.find((a) => a.def?.id === id); e.cooldown = 0;
      let tw = null, th = null; const hp0 = p.hp; const t0 = performance.now();
      while (performance.now() - t0 < 5000 && th === null) {
        if (tw === null && e.state === 'windup') tw = w.time;
        if (p.hp < hp0) th = w.time;
        G.teleport(200, 200);
        await frame();
      }
      res.push({ id, atk: e.atk?.id ?? null, windupToDamageMs: tw !== null && th !== null ? Math.round((th - tw) * 1000) : null });
    }
    G.clear();
    return res;
  });
}

// ---------------------------------------------------------------- boss phases
if (part === 'all' || part === 'boss') {
  await page.evaluate(() => { window.__game.godmode(true); window.__enemyAI.bossArena(); });
  const t0 = Date.now(); const caps = [];
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(1000);
    const s = await page.evaluate(() => { const b = window.__enemyAI.boss(); return b ? { phase: b.phase, state: b.state, atk: b.atk?.id, exp: b.exposedMs > 0 } : null; });
    if (i % 3 === 1 || (s && s.state === 'windup')) { const n = `boss_${i}_${s?.phase}_${s?.atk ?? s?.state}`; if (caps.length < 14) { await shot(n); caps.push(n); } }
    if (i === 14) await page.evaluate(() => { const w = window.__game.world(); const b = window.__enemyAI.boss(); w.damage(b, { amount: b.hp - b.maxHp * 0.49, team: 0, weight: 'tick', canCrit: false, noTrigger: true }); });
    if (i === 15) { await shot('boss_transition'); caps.push('boss_transition'); }
  }
  out.boss = await page.evaluate(() => { const b = window.__enemyAI.boss(); return { log: b.log.map((l) => `${l.t.toFixed(2)} ${l.ev}`), bar: window.__enemyAI.bossBar(), adds: b.adds.length }; });
  out.bossCaps = caps; out.bossWallS = (Date.now() - t0) / 1000;
}

// ---------------------------------------------------------------- telegraph captures at 65% of each boss windup (time x0.25)
if (part === 'shots') {
  await page.evaluate(() => { window.__game.godmode(true); window.__enemyAI.bossArena(); });
  const seen = new Set();
  for (let i = 0; i < 400 && seen.size < 10; i++) {
    const s = await page.evaluate(() => { const b = window.__enemyAI.boss(); if (b.phase === 'p1' && b.seq >= 6) { const w = window.__game.world(); w.damage(b, { amount: b.hp - b.maxHp * 0.49, team: 0, weight: 'tick', canCrit: false, noTrigger: true }); }
      return b.state === 'windup' && b.stateMs > b.atk.windup * 0.65 ? b.atk.id : b.state === 'active' && b.atk.id === 'rain' && b.stateMs > 300 ? 'rain_active' : b.state === 'active' && b.atk.id === 'vents' && b.stateMs > 500 ? 'vents_active' : null; });
    if (s && !seen.has(s)) { seen.add(s); await page.evaluate(() => window.__game.timeScale(0)); await shot('tele_' + s); await page.evaluate(() => window.__game.timeScale(1)); }
    await page.waitForTimeout(60);
  }
  out.shots = [...seen];
}

// ---------------------------------------------------------------- Ashkar mixed wave + elite (readability captures)
if (part === 'wave') {
  await page.evaluate(() => { const G = window.__game; G.godmode(true); G.clear(); G.teleport(320, 200); for (const id of ['forge_brute', 'slag_spitter', 'slag_spitter', 'cinder_husk', 'cinder_husk', 'ember_mite', 'ember_mite', 'censer_knight']) G.spawn(id); });
  for (let i = 0; i < 8; i++) { await page.waitForTimeout(1200); await shot('wave_' + i); }
  out.wave = await page.evaluate(() => ({ taken: window.__game.world().stats.taken, enemies: window.__game.enemies().map((e) => e.id + ':' + e.state) }));
}

// ---------------------------------------------------------------- knight shield: shoot front vs back with real fire input
if (part === 'knight') {
  const fireAt = async (px, py) => {
    await page.evaluate(([px, py]) => { const G = window.__game; G.teleport(px, py); }, [px, py]);
    const before = await page.evaluate(() => { const k = window.__game.world().actors.find((a) => a.def?.id === 'censer_knight'); k.cooldown = 99999; k.facing = 0; return { hp: k.hp, blocked: k.blocked }; });
    for (let i = 0; i < 12; i++) {
      const s = await page.evaluate(() => { const w = window.__game.world(), k = w.actors.find((a) => a.def?.id === 'censer_knight'); k.facing = 0; k.cooldown = 99999; const v = w.camera.view(); return { sx: (k.x - v.x) * 2, sy: (k.y - 14 - v.y) * 2 }; });
      await page.mouse.move(s.sx, s.sy); await page.mouse.down(); await page.waitForTimeout(150); await page.mouse.up(); await page.waitForTimeout(100);
    }
    const after = await page.evaluate(() => { const k = window.__game.world().actors.find((a) => a.def?.id === 'censer_knight'); return { hp: k.hp, blocked: k.blocked }; });
    return { hpLost: Math.round(before.hp - after.hp), blocked: after.blocked - before.blocked };
  };
  await page.evaluate(() => { const G = window.__game; G.godmode(true); G.clear(); G.spawn('censer_knight', 320, 200); });
  out.knight = { front: await fireAt(420, 200), back: await fireAt(220, 200) };
  await shot('knight_block');
}

// ---------------------------------------------------------------- full fight with an auto-fire bot (godmode: DPS-bound kill time)
if (part === 'fight') {
  await page.evaluate(() => { window.__game.godmode(true); window.__enemyAI.bossArena(); window.__game.key('Mouse0', true); });
  const t0 = Date.now(); let r;
  for (let i = 0; i < 300; i++) {
    r = await page.evaluate(() => { const w = window.__game.world(), b = window.__enemyAI.boss(); const v = w.camera.view(); return b ? { sx: (b.x - v.x) * 2, sy: (b.y - 30 - v.y) * 2, hp: b.hp, phase: b.phase, dead: b.dead, t: w.time, taken: w.stats.taken } : null; });
    if (!r || r.dead) break;
    await page.mouse.move(r.sx, r.sy); await page.mouse.down();
    await page.waitForTimeout(500);
  }
  out.fight = { result: r, wallS: (Date.now() - t0) / 1000 };
}
writeFileSync(`captures/enemy-ai/probe_${part}.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1).slice(0, 6000));
await browser.close(); await vite.kill(); process.exit(0);
