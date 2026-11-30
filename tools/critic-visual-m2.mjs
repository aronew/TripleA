import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const O = 'captures/critic-visual/m2/';
const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const S = process.argv[2] || 'all';
async function page(q, video) { const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, ...(video ? { recordVideo: { dir: O + 'vid', size: { width: 1280, height: 720 } } } : {}) });
  const p = await ctx.newPage(); p.on('pageerror', e => console.log('ERR', e.message)); await p.goto('http://localhost:5121/?' + q); await p.waitForTimeout(6000); return [ctx, p]; }
const shot = (p, n) => p.screenshot({ path: O + n + '.png' });
const fire = async (p, ms, x = 900, y = 300) => { await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(ms); await p.mouse.up(); };
if (S === 'all' || S === 'hub') {
  let [c, p] = await page('scene=title'); await shot(p, 'title'); await c.close();
  for (const hs of [0, 2]) { [c, p] = await page('scene=hub&hubState=' + hs);
    const I = Object.fromEntries((await p.evaluate(() => __game.interactables())).map(i => [i.id, i]));
    for (const [n, id] of [['bridge','star_chart'],['hangar','dropship'],['armory','forge'],['medbay','core_scanner'],['quarters','mess'],['engineering','reactor']]) {
      await p.evaluate(([x, y]) => __game.teleport(x, y), [I[id].x, I[id].y + 30]); await p.waitForTimeout(1500); await shot(p, `hub${hs}_${n}`); }
    if (hs === 2) { await p.evaluate(([x, y]) => __game.teleport(x, y), [I.npc_ilo.x, I.npc_ilo.y + 24]); await p.waitForTimeout(800);
      await p.evaluate(() => __game.use('npc_ilo')); await p.waitForTimeout(1500); await shot(p, 'dialogue'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      for (const id of ['locker', 'shop', 'forge']) { await p.evaluate(([x, y]) => __game.teleport(x, y), [I[id].x, I[id].y + 24]); await p.waitForTimeout(600);
        await p.evaluate(i => __game.use(i), id); await p.waitForTimeout(1500); await shot(p, 'gear_' + id); await p.keyboard.press('Escape'); await p.waitForTimeout(600); } }
    await c.close(); }
}
if (S === 'all' || S === 'combat') {
  let [c, p] = await page('scene=dungeon&planet=ashkar&floor=1&seed=7', true);
  await p.evaluate(() => __game.godmode(true));
  const rooms = await p.evaluate(() => __game.rooms()); console.log(JSON.stringify(rooms.slice(0, 8)));
  const cr = rooms.filter(r => r.kind === 'combat' || r.kind === 'arena' || r.kind === 'elite');
  for (let k = 0; k < 2; k++) { const r = cr[k]; await p.evaluate(([x, y]) => __game.teleport(x, y), [r.cx, r.cy + 30]); await p.waitForTimeout(2500);
    for (let i = 0; i < 4; i++) { await fire(p, 700, 700 + i * 60, 260 + i * 40); await shot(p, `combat${k}_${i}`); } }
  // crowded: spawn extras if supported
  const r = cr[2]; await p.evaluate(([x, y]) => __game.teleport(x, y), [r.cx, r.cy + 30]); await p.waitForTimeout(2000);
  console.log('spawn', await p.evaluate(() => { try { const { x, y } = __game.player; const ids = ['cinder_husk','slag_spitter','forge_brute','cinder_husk'];
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.28; __game.spawn(ids[i % 4], x + Math.cos(a) * 110, y + Math.sin(a) * 80); } return __game.enemies().length; } catch (e) { return 'no ' + e.message; } }));
  for (let i = 0; i < 5; i++) { await fire(p, 600, 640 + (i % 2 ? 200 : -200), 360); await p.keyboard.press('Space'); await shot(p, `crowd_${i}`); }
  console.log(JSON.stringify(await p.evaluate(() => __game.counts)));
  await p.evaluate(() => __game.godmode(false)); await p.evaluate(() => __game.kill()); await p.waitForTimeout(5000); await shot(p, 'death_a');
  await p.waitForTimeout(4000); await shot(p, 'death_b'); await p.keyboard.press('Enter'); await p.waitForTimeout(4000); await shot(p, 'death_c');
  await c.close();
}
if (S === 'all' || S === 'boss') {
  let [c, p] = await page('scene=dungeon&planet=ashkar&floor=2&seed=123', true);
  await p.evaluate(() => __game.godmode(true));
  const bR = (await p.evaluate(() => __game.rooms())).find(r => r.kind === 'boss');
  await p.evaluate(([x, y]) => __game.teleport(x, y + 60), [bR.cx, bR.cy]); await p.waitForTimeout(3000); await shot(p, 'boss_intro');
  for (let i = 0; i < 70; i++) { await fire(p, 800, 640, 250); if (i % 6 === 2) await shot(p, `boss_${i}`);
    const e = await p.evaluate(() => __game.enemies().filter(x => /saint|boss/i.test(JSON.stringify(x))).map(x => JSON.stringify(x)).join('|'));
    if (i % 6 === 2) console.log(i, e.slice(0, 200)); if ((await p.evaluate(() => __game.dungeon)).bossDead) break; }
  await c.close();
}
await b.close();
