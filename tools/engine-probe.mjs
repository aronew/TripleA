// Engine probe: drives the lab and logs measured numbers. node tools/engine-probe.mjs [url] [videoDir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] ?? 'http://localhost:5101/?scene=lab';
const video = process.argv[3];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...(video ? { recordVideo: { dir: video, size: { width: 1280, height: 720 } } } : {}) });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(url); await page.waitForTimeout(1500);
const G = (js) => page.evaluate(js);
const out = {};
// sample player speed every rAF while holding D
const sampleWhile = async (fn, ms) => {
  await G(`window.__stop=false;window.__s=[];(function f(){const p=__game.player;__s.push([performance.now(),p.speed,p.state,p.inv,p.move,p.moveMs,__engine.loop.gameMs]);if(!window.__stop)requestAnimationFrame(f)})()`);
  await fn(); await page.waitForTimeout(ms); await G('window.__stop=true'); return G('__s');
};
await G('__game.godmode(true)');
await page.mouse.move(900, 360);
// --- accel / stop (game-time based)
let s = await sampleWhile(async () => { await G(`__game.key('KeyD',true)`); await page.waitForTimeout(500); await G(`__game.key('KeyD',false)`); }, 400);
const top = Math.max(...s.map((x) => x[1]));
const t0 = s.find((x) => x[1] > 0)[6];
const t95 = s.find((x) => x[1] >= 0.95 * top)[6];
const peakI = s.findIndex((x) => x[1] >= top * 0.999);
const relI = s.findIndex((x, i) => i > peakI && x[1] < top * 0.98);
const stopI = s.findIndex((x, i) => i > relI && x[1] < top * 0.05);
out.topSpeed = +top.toFixed(1); out.timeTo95ms = +(t95 - t0).toFixed(0); out.stopMs = relI > 0 && stopI > 0 ? +(s[stopI][6] - s[relI - 1][6]).toFixed(0) : null;
// --- dash i-frames (game ms from dash start)
await page.waitForTimeout(300);
s = await sampleWhile(async () => { await G(`__game.key('Space',true)`); await page.waitForTimeout(40); await G(`__game.key('Space',false)`); }, 500);
const ds = s.filter((x) => x[2] === 'dash');
const dStart = ds.length ? ds[0][6] - ds[0][2 + 0] * 0 : 0;
const inv = s.filter((x) => x[2] === 'dash' && x[3]);
out.dash = ds.length ? { durationMs: Math.round(Math.max(...ds.map((x) => x[6])) - ds[0][6] + 16.7), iframeFirstMs: inv.length ? Math.round(inv[0][6] - ds[0][6] + 16.7) : null, iframeLastMs: inv.length ? Math.round(inv[inv.length - 1][6] - ds[0][6] + 16.7) : null } : null;
void dStart;
out.dashLog = (await G('__game.log')).filter((l) => /dash|iframe/.test(l.ev)).map((l) => `${l.ev}@${l.v ?? ''}`);
// --- perfect dodge: husk lunges at us, dash into it ~100 ms before its active frame
await G(`__game.clear(); __game.godmode(false); __game.world().player.hp=100; __game.teleport(320, 200); __game.spawn('cinder_husk', 360, 200)`);
let pd = false;
for (let k = 0; k < 120 && !pd; k++) {
  const e = await G('__game.enemies()');
  if (e[0] && e[0].state === 'windup') {
    const ws = await G('__game.world().enemies()[0].stateMs');
    if (ws > 290) { await G(`__game.key('KeyD',true);__game.key('Space',true)`); await page.waitForTimeout(50); await G(`__game.key('KeyD',false);__game.key('Space',false)`); await page.waitForTimeout(400); pd = true; }
  }
  await page.waitForTimeout(16);
}
out.perfectDodge = { perfectDodges: (await G('__game.stats')).perfectDodges, hp: (await G('__game.player')).hp, log: (await G('__game.log')).filter((l) => /perfect/.test(l.ev)).map((l) => `perfect@dashMs=${l.v}`) };
await G('__game.godmode(true)');
// --- light combo on dummy
await G('__game.teleport(26*16+8-26, 11*16+8)');
await page.mouse.move(1000, 360);
await page.waitForTimeout(200);
await G('__game.world().player.log.length=0');
for (let i = 0; i < 3; i++) { await page.keyboard.down('KeyF'); await page.waitForTimeout(40); await page.keyboard.up('KeyF'); await page.waitForTimeout(170); }
await page.waitForTimeout(600);
out.comboLog = (await G('__game.log')).map((l) => `${l.t.toFixed(3)} ${l.ev}${l.v !== undefined ? ' ' + l.v : ''}`);
await page.screenshot({ path: 'captures/engine/probe_combo_end.png' });
// --- heavy full charge
await page.keyboard.down('KeyF'); await page.waitForTimeout(1000); await page.screenshot({ path: 'captures/engine/probe_charge.png' }); await page.keyboard.up('KeyF');
await page.waitForTimeout(160); await page.screenshot({ path: 'captures/engine/probe_heavy.png' }); await page.waitForTimeout(500);
// --- kill each enemy type
await G('__game.godmode(true)');
for (const id of ['cinder_husk', 'slag_spitter', 'forge_brute', 'ember_mite']) {
  await G(`__game.clear(); __game.teleport(20*16, 13*16); __game.spawn('${id}', 20*16+40, 13*16)`);
  const t = Date.now(); let shot = false;
  while (Date.now() - t < 15000) {
    const e = await G('__game.enemies()');
    if (!e.length) break;
    const p = await G('__game.player');
    const vp = await G(`(()=>{const v=__game.world().camera.view();return v})()`);
    await page.mouse.move((e[0].x - vp.x) * 2, (e[0].y - 8 - vp.y) * 2);
    if (Math.hypot(e[0].x - p.x, e[0].y - p.y) > 30) await G(`__game.teleport(${e[0].x - 24}, ${e[0].y})`);
    await page.keyboard.down('KeyF'); await page.waitForTimeout(30); await page.keyboard.up('KeyF'); await page.waitForTimeout(120);
    if (!shot && e[0].state === 'windup') { await page.screenshot({ path: `captures/engine/windup_${id}.png` }); shot = true; }
  }
  out['kill_' + id] = (await G('__game.enemies()')).length === 0 ? `${((Date.now() - t) / 1000).toFixed(1)}s real` : 'FAILED';
}
// --- fps with 20 enemies
await G(`__game.clear(); __game.teleport(20*16, 12*16); for (let i=0;i<20;i++) __game.spawn(['cinder_husk','slag_spitter','forge_brute','ember_mite'][i%4])`);
await page.waitForTimeout(3000);
const samples = [];
for (let i = 0; i < 6; i++) { await page.waitForTimeout(500); samples.push(await G('({fps:__game.fps, ...__game.timing, n: __game.counts.enemies, lowRes: __engine.renderer.lowResOutput})')); }
out.perf20 = samples;
await page.screenshot({ path: 'captures/engine/probe_20enemies.png' });
out.errors = errs.slice(0, 10);
console.log(JSON.stringify(out, null, 1));
await ctx.close(); await browser.close();
