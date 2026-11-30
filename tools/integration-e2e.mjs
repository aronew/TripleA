// End-to-end loop: title → hub (walk to Bridge star chart) → Ashkar → Hangar dropship → floors 0,1 (clear rooms, loot,
// augments, gate) → floor 2 warden → extraction → hub summary (KEPT) ; then a death run verifying KEPT vs LOST.
// Usage: node tools/integration-e2e.mjs [port=5130]   (VIDEO=1 records webm into captures/integration/video)
import fs from 'node:fs';
import os from 'node:os';
import { startVite, openPage, sleep, waitScene } from './integration-lib.mjs';
const port = +(process.argv[2] ?? 5130);
const OUT = 'captures/integration/e2e';
fs.mkdirSync(OUT, { recursive: true });
const vite = await startVite(port);
const { browser, page, errors } = await openPage(port, 'scene=title&fresh=1');
const log = []; const res = { steps: [], ok: true };
const note = (k, v) => { log.push(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); console.log(k, typeof v === 'string' ? v : JSON.stringify(v)); };
const check = (name, cond, info) => { res.steps.push({ name, ok: !!cond, info }); if (!cond) res.ok = false; note(cond ? 'PASS ' + name : 'FAIL ' + name, info ?? ''); };
let shot = 0;
const snap = async (n) => { await page.screenshot({ path: `${OUT}/${String(++shot).padStart(2, '0')}_${n}.png` }); };
const G = (fn, a) => page.evaluate(fn, a);
const enter = async () => { await page.keyboard.press('Enter'); await sleep(250); };
// walk with real (virtual) movement keys toward a point; returns final distance
async function walkTo(x, y, maxMs = 9000) {
  const t0 = Date.now(); let d = 1e9;
  while (Date.now() - t0 < maxMs) {
    const p = await G(() => window.__game.player);
    const dx = x - p.x, dy = y - p.y; d = Math.hypot(dx, dy);
    for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) await G(([k]) => window.__game.key(k, false), [k]);
    if (d < 14) break;
    if (dx > 6) await G(() => window.__game.key('KeyD', true)); if (dx < -6) await G(() => window.__game.key('KeyA', true));
    if (dy > 6) await G(() => window.__game.key('KeyS', true)); if (dy < -6) await G(() => window.__game.key('KeyW', true));
    await sleep(120);
  }
  for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) await G(([k]) => window.__game.key(k, false), [k]);
  return d;
}
async function closeModals() { for (let k = 0; k < 4; k++) { if (!(await G(() => window.__game.modal)).length) return; await page.keyboard.press('Escape'); await sleep(300); } }
async function interact(id) {
  await closeModals();
  const it = (await G(() => window.__game.interactables())).find((i) => i.id === id);
  if (!it) return false;
  let d = await walkTo(it.x, it.y + 8, 6000);
  if (d > 24) { await G(([x, y]) => window.__game.teleport(x, y + 8), [it.x, it.y]); await sleep(300); }
  await sleep(200);
  const f = await G(() => window.__game.focus);
  for (let k = 0; k < 3; k++) { await page.keyboard.press('KeyE'); await sleep(450); if ((await G(() => window.__game.modal)).length || (await G(() => window.__game.scene)) !== 'hub' && id === 'gate') break; }
  if (f !== id) { await page.keyboard.press('Escape'); await sleep(300); await G(([i]) => window.__game.use(i), [id]); await sleep(400); note('interact fallback (focus stolen)', { wanted: id, focus: f }); }
  return f === id;
}
const fpsSamples = [];
async function clearFloor(floor) {
  await waitScene(page, 'dungeon', 60000);
  await page.waitForFunction((f) => window.__game.dungeon && window.__game.dungeon.floor === f, floor, { timeout: 60000 }); await sleep(2200);
  const d0 = await G(() => window.__game.dungeon);
  note(`floor ${floor} timings`, d0.timings); res[`floor${floor}`] = { timings: d0.timings, provider: d0.provider, rooms: d0.rooms };
  await G(() => window.__game.godmode(true));
  await snap(`floor${floor}_landing`);
  const rooms = await G(() => window.__game.rooms());
  const path = await G(() => window.__game.path());
  const order = (path.length ? path : rooms.map((r) => r.id)).concat(rooms.filter((r) => ['treasure', 'secret', 'rest', 'shop', 'event', 'elite', 'combat'].includes(r.kind)).map((r) => r.id));
  const seen = new Set(); let sealedSeen = false, augments = 0, firstCombatShot = false;
  for (const id of order) {
    if (seen.has(id)) continue; seen.add(id);
    const r = rooms.find((x) => x.id === id);
    if (!r || r.kind === 'exit') continue;
    await closeModals();
    await G(([x, y]) => window.__game.teleport(x, y), [r.cx, r.cy + (r.kind === 'boss' ? 40 : 0)]); await sleep(r.kind === 'boss' ? 2600 : 900);
    if (r.kind === 'boss') await snap('boss_intro');
    for (let k = 0; k < (r.kind === 'boss' ? 80 : 40); k++) {
      const d = await G(() => window.__game.dungeon);
      if (d.doorsSealed) sealedSeen = true;
      if (d.active == null && !d.pending) break;
      if (!firstCombatShot && d.active != null) { await sleep(900); await snap(`floor${floor}_combat`); firstCombatShot = true; fpsSamples.push(await G(() => window.__game.fps)); }
      await G(() => window.__game.killAll()); await sleep(400);
    }
    // augment / choice screens: take the first offer
    for (let k = 0; k < 3; k++) { const m = await G(() => window.__game.modal); if (!m.length) break; if (k === 0 && augments === 0) await snap(`floor${floor}_augment`); await enter(); augments++; }
    const ints = await G(() => window.__game.interactables());
    const chest = ints.find((i) => /^chest/.test(i.id));
    if (chest && (r.kind === 'treasure' || r.kind === 'secret')) { await interact(chest.id); await sleep(500); await snap(`floor${floor}_chest`); }
    const items = (await G(() => window.__game.interactables())).filter((i) => i.id.startsWith('item'));
    if (items.length) { await interact(items[0].id); await sleep(300); await snap(`floor${floor}_itemcompare`); await page.keyboard.press('ArrowDown'); await enter(); await closeModals(); }
    await G(() => window.__game.takeItems()); await G(() => window.__game.collectAll());
  }
  const dd = await G(() => window.__game.dungeon);
  check(`floor ${floor}: rooms cleared`, dd.cleared >= 3, dd);
  check(`floor ${floor}: doors sealed during combat`, sealedSeen);
  res[`floor${floor}`].augmentsPicked = augments;
  if (floor === 2) check('boss defeated', dd.bossDead, dd);
  const run = await G(() => window.__game.run);
  note(`run after floor ${floor}`, { scrap: run.scrap, ash: run.ash, cores: run.cores, pack: run.pack.length, augments: run.augments.length, kills: run.kills });
  const gate = (await G(() => window.__game.interactables())).find((i) => i.id === 'gate');
  check(`floor ${floor}: gate available`, !!gate);
  await interact('gate'); await sleep(300); await snap(`floor${floor}_gate`);
  if (floor < 2) await enter(); // descend
}

try {
  await waitScene(page, 'title'); await sleep(1500); await snap('title');
  await enter(); // focused item = New Expedition (no save)
  await waitScene(page, 'hub', 40000); await sleep(1500); await snap('hub_bridge');
  check('title → hub', (await G(() => window.__game.flow)).phase === 'hub');
  const t0 = Date.now();
  check('walk to star chart', await interact('star_chart'));
  await snap('star_chart'); await enter();
  check('planet chosen', (await G(() => window.__game.flow)).planet === 'ashkar');
  await snap('course_set');
  // walk Bridge → Engineering → Hangar via corridors (waypoints), then the dropship
  for (const [x, y] of [[648, 300], [648, 520], [648, 700]]) await walkTo(x, y, 7000);
  note('hub walk ms', Date.now() - t0);
  await snap('hangar');
  check('dropship prompt', await interact('dropship'));
  await snap('loadout_confirm'); await enter();
  for (const f of [0, 1, 2]) await clearFloor(f);
  await waitScene(page, 'hub', 60000); await sleep(1500); await snap('return_summary');
  const s1 = await G(() => ({ sum: window.__game.summary, save: window.__game.save, flow: window.__game.flow }));
  check('extraction summary shows returned', s1.sum?.outcome === 'returned', s1.sum && { kept: s1.sum.kept.length, lost: s1.sum.lost.length });
  check('return: nothing lost', s1.sum?.lost.length === 0);
  check('return: scrap banked', s1.save.wallet.scrap > 0, s1.save.wallet);
  check('return: boss counted', Object.keys(s1.save.progress.lifetime.bossKills).length > 0, s1.save.progress.lifetime.bossKills);
  await enter(); await sleep(800); await snap('hub_after_return');
  // ---- death run
  const before = await G(() => window.__game.save);
  await G(() => { window.__game.choose('ashkar'); window.__game.launch(777); });
  await waitScene(page, 'dungeon', 60000); await sleep(2500);
  await G(() => window.__game.godmode(true));
  const rooms = await G(() => window.__game.rooms());
  const c = rooms.find((r) => r.kind === 'combat' || r.kind === 'elite');
  await G(([x, y]) => window.__game.teleport(x, y), [c.cx, c.cy]); await sleep(1200);
  for (let k = 0; k < 30; k++) { const d = await G(() => window.__game.dungeon); if (d.active == null && !d.pending) break; await G(() => window.__game.killAll()); await sleep(400); }
  for (let k = 0; k < 3; k++) { if (!(await G(() => window.__game.modal)).length) break; await enter(); }
  await G(() => { window.__game.takeItems(); window.__game.collectAll(); });
  const carried = await G(() => window.__game.run);
  note('death run carried', { scrap: carried.scrap, pack: carried.pack.length, augments: carried.augments.length, ash: carried.ash });
  await G(() => window.__game.godmode(false)); await G(() => window.__game.kill());
  await waitScene(page, 'hub', 60000); await sleep(1500); await snap('death_summary');
  const s2 = await G(() => ({ sum: window.__game.summary, save: window.__game.save }));
  check('death summary shows died', s2.sum?.outcome === 'died');
  check('death: scrap lost', s2.save.wallet.scrap === before.wallet.scrap && (carried.scrap === 0 || s2.sum.lost.some((l) => l.kind === 'scrap')), { before: before.wallet.scrap, after: s2.save.wallet.scrap, carried: carried.scrap });
  check('death: pack items lost', s2.save.pack.length === 0 && s2.sum.lost.filter((l) => l.kind === 'item').length === carried.pack.length, { packBefore: before.pack.length, packAfter: s2.save.pack.length, carried: carried.pack.length });
  check('death: equipped kept', s2.save.loadout.weapon?.uid === carried.loadout.weapon?.uid && s2.sum.kept.some((l) => l.kind === 'equipped'));
  check('death: ash kept', s2.save.wallet.ash === before.wallet.ash + carried.ash, { before: before.wallet.ash, after: s2.save.wallet.ash, carried: carried.ash });
  await enter(); await sleep(500);
  // persistence across reload
  await page.goto(`http://localhost:${port}/?scene=title`); await waitScene(page, 'title'); await sleep(800); await snap('title_continue');
  await enter(); await waitScene(page, 'hub', 40000); await sleep(1000);
  const s3 = await G(() => window.__game.save);
  check('continue restores save', s3.wallet.scrap === s2.save.wallet.scrap && s3.progress.lifetime.runs === s2.save.progress.lifetime.runs, { runs: s3.progress.lifetime.runs, variant: await G(() => window.__game.hubVariant) });
} catch (e) { res.ok = false; note('EXCEPTION', String(e && e.stack || e)); await snap('exception'); }
res.fpsInCombat = fpsSamples; res.loadavg = os.loadavg(); res.errors = [...new Set(errors)].slice(0, 10);
check('no page errors', !res.errors.length, res.errors);
fs.writeFileSync(`${OUT}/result.json`, JSON.stringify(res, null, 1));
console.log(res.ok ? 'E2E OK' : 'E2E FAIL');
await browser.close(); vite.kill();
process.exit(res.ok ? 0 : 1);
