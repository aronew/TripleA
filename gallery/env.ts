/**
 * Environment gallery: bakes sample LogicalMaps with renderMapLayers and composites them the way the
 * engine does (ground -> animated ground -> y-sorted uppers+actors -> light multiply -> emissive add)
 * at the 640x360 logical viewport, upscaled 2x.
 * URL: ?biome=lab|labgame|hub|ashkar|ulun|verge &x=&y= (camera centre, tiles) &mode=lit|albedo|light|sheet &t=ms
 */
import { renderMapLayers, listPropKinds, getPropSprite, getDoorSprite, type MapLayers } from '@/art/env';
import { sampleFor, sampleLab, sampleGate } from '@/art/env/samples';
import { buildHubMap } from '@/art/env/hubmap';
import { getCharacterSheet } from '@/art/characters';
import { TILE, LOGICAL_W, LOGICAL_H, type BiomeId, type LogicalMap } from '@/shared/types';

const q = new URLSearchParams(location.search);
const BIOMES = ['labgame', 'lab', 'hub', 'hub0', 'hub1', 'ashkar', 'gate', 'ulun', 'verge'];
let biome = q.get('biome') ?? 'ashkar';
let mode = q.get('mode') ?? 'lit';
const fixedT = q.has('t') ? +q.get('t')! : null;
const view = document.getElementById('view') as HTMLCanvasElement;
const vctx = view.getContext('2d')!;
vctx.imageSmoothingEnabled = false;
const scene = document.createElement('canvas'); scene.width = LOGICAL_W; scene.height = LOGICAL_H;
const sctx = scene.getContext('2d')!;
const light = document.createElement('canvas'); light.width = LOGICAL_W; light.height = LOGICAL_H;
const lctx = light.getContext('2d')!;
const emis = document.createElement('canvas'); emis.width = LOGICAL_W; emis.height = LOGICAL_H;
const ectx = emis.getContext('2d')!;

let map: LogicalMap, layers: MapLayers, camX = 0, camY = 0, bakeMs = 0;
const hunter = (() => {
  try {
    const s = getCharacterSheet('hunter');
    const a = s.anims.idle?.down;
    if (a && !s.name.startsWith('TEMP')) return { c: a.frames[0] as HTMLCanvasElement, ox: a.ox, oy: a.oy };
  } catch { /* placeholder below */ }
  const c = document.createElement('canvas'); c.width = 12; c.height = 26;
  const g = c.getContext('2d')!; g.fillStyle = '#04060b'; g.fillRect(0, 0, 12, 26); g.fillStyle = '#1c2a46'; g.fillRect(1, 1, 10, 24); g.fillStyle = '#4fd2e6'; g.fillRect(5, 5, 3, 1);
  return { c, ox: 6, oy: 25 };
})();
const actors: Array<{ x: number; y: number }> = [];

function load() {
  map = biome === 'labgame' ? sampleLab() : biome.startsWith('hub') ? buildHubMap(biome === 'hub' ? 2 : +biome[3]) : biome === 'gate' ? sampleGate('ashkar') : sampleFor(biome as BiomeId);
  const t0 = performance.now();
  layers = renderMapLayers(map);
  bakeMs = performance.now() - t0;
  camX = q.has('x') ? +q.get('x')! * TILE : (map.w * TILE) / 2;
  camY = q.has('y') ? +q.get('y')! * TILE : (map.h * TILE) / 2;
  actors.length = 0;
  // hunters next to walls, cover, pit and liquid to judge scale/occlusion
  const spots = biome === 'labgame' ? [[12, 12], [10, 8.6], [19, 6.9], [20, 16.4], [6, 2.9], [20, 22.7]] : biome.startsWith('hub') ? [[40, 51], [36, 47.5], [40, 12], [44, 27], [12, 30]] : [[8, 5.6], [10, 8.9], [16, 9], [20, 16.3], [7, 25.4], [15, 30], [20, 24.6]];
  for (const [x, y] of spots) actors.push({ x: x * TILE, y: y * TILE });
  drawBar();
}

function hex(n: number) { return '#' + n.toString(16).padStart(6, '0'); }

function frame(now: number) {
  const t = fixedT ?? now;
  const x0 = Math.round(camX - LOGICAL_W / 2), y0 = Math.round(camY - LOGICAL_H / 2);
  sctx.fillStyle = hex(layers.clearColor); sctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  const vis = (x: number, y: number, w: number, h: number) => x + w > x0 && y + h > y0 && x < x0 + LOGICAL_W && y < y0 + LOGICAL_H;
  for (const c of layers.ground) if (vis(c.x, c.y, c.canvas.width, c.canvas.height)) sctx.drawImage(c.canvas, c.x - x0, c.y - y0);
  const anims = layers.animated ?? [];
  for (const a of anims) if (a.layer === 'ground' && vis(a.x, a.y, a.w, a.h)) sctx.drawImage(a.frames[Math.floor(t / a.frameMs) % a.frames.length], a.x - x0, a.y - y0);
  type D = { sortY: number; draw: () => void };
  const list: D[] = [];
  for (const u of layers.uppers) if (vis(u.x, u.y, u.canvas.width, u.canvas.height)) list.push({ sortY: u.sortY, draw: () => sctx.drawImage(u.canvas, u.x - x0, u.y - y0) });
  for (const a of anims) if (a.layer === 'upper' && vis(a.x, a.y, a.w, a.h)) list.push({ sortY: a.sortY ?? a.y + a.h, draw: () => sctx.drawImage(a.frames[Math.floor(t / a.frameMs) % a.frames.length], a.x - x0, a.y - y0) });
  for (const p of actors) list.push({ sortY: p.y, draw: () => {
    sctx.fillStyle = 'rgba(4,6,11,0.45)'; sctx.beginPath(); sctx.ellipse(p.x - x0, p.y - y0, 6, 2.5, 0, 0, 7); sctx.fill();
    sctx.drawImage(hunter.c, Math.round(p.x - hunter.ox - x0), Math.round(p.y - hunter.oy - y0));
  } });
  list.sort((a, b) => a.sortY - b.sortY);
  for (const d of list) d.draw();

  // light buffer: ambient + quantised point lights (additive)
  lctx.globalCompositeOperation = 'source-over';
  lctx.fillStyle = hex(layers.ambient); lctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
  lctx.globalCompositeOperation = 'lighter';
  for (const l of layers.lights) {
    if (!vis(l.x - l.radius, l.y - l.radius, l.radius * 2, l.radius * 2)) continue;
    const fl = l.flicker ? 1 - l.flicker * 0.5 * (0.5 + 0.5 * Math.sin(t / 90 + l.x * 0.7) * Math.sin(t / 37 + l.y)) : 1;
    const steps = 5;
    for (let k = 1; k <= steps; k++) {
      const r = (l.radius * k) / steps;
      const a = (l.intensity * fl) / steps * 0.9;
      lctx.fillStyle = `rgba(${(l.color >> 16) & 255},${(l.color >> 8) & 255},${l.color & 255},${Math.min(1, a)})`;
      lctx.beginPath(); lctx.arc(Math.round(l.x - x0), Math.round(l.y - y0), r, 0, 7); lctx.fill();
    }
  }
  // emissive
  ectx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);
  for (const c of layers.groundEmissive) if (vis(c.x, c.y, c.canvas.width, c.canvas.height)) ectx.drawImage(c.canvas, c.x - x0, c.y - y0);
  for (const a of anims) { const e = a.emissive?.[Math.floor(t / a.frameMs) % a.frames.length]; if (e && vis(a.x, a.y, a.w, a.h)) ectx.drawImage(e, a.x - x0, a.y - y0); }
  for (const u of layers.uppers) if (u.emissive && vis(u.x, u.y, u.canvas.width, u.canvas.height)) ectx.drawImage(u.emissive, u.x - x0, u.y - y0);

  if (mode === 'lit') {
    sctx.globalCompositeOperation = 'multiply'; sctx.drawImage(light, 0, 0);
    sctx.globalCompositeOperation = 'lighter'; sctx.drawImage(emis, 0, 0);
    sctx.globalCompositeOperation = 'source-over';
  } else if (mode === 'light') sctx.drawImage(light, 0, 0);
  vctx.imageSmoothingEnabled = false;
  vctx.drawImage(scene, 0, 0, 1280, 720);
  if (fixedT === null) requestAnimationFrame(frame);
}

function drawBar() {
  const bar = document.getElementById('bar')!;
  bar.innerHTML = '';
  for (const b of BIOMES) {
    const el = document.createElement('button'); el.textContent = b; if (b === biome) el.className = 'on';
    el.onclick = () => { biome = b; load(); if (mode === 'sheet') sheet(); }; bar.appendChild(el);
  }
  for (const m of ['lit', 'albedo', 'light', 'sheet']) {
    const el = document.createElement('button'); el.textContent = m; if (m === mode) el.className = 'on';
    el.onclick = () => { mode = m; drawBar(); if (m === 'sheet') sheet(); else document.getElementById('sheet')!.innerHTML = ''; }; bar.appendChild(el);
  }
  const info = document.createElement('span'); info.id = 'info';
  info.textContent = `bake ${bakeMs.toFixed(0)} ms · uppers ${layers.uppers.length} · lights ${layers.lights.length} · drag/WASD to pan`;
  bar.appendChild(info);
}

function sheet() {
  const root = document.getElementById('sheet')!;
  root.innerHTML = '';
  const b = (biome === 'labgame' ? 'lab' : biome.startsWith('hub') ? 'hub' : biome === 'gate' ? 'ashkar' : biome) as BiomeId;
  const kinds = listPropKinds(b);
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 220;
  const g = cv.getContext('2d')!; g.fillStyle = '#1c2a46'; g.fillRect(0, 0, 640, 220);
  let x = 6, y = 6, rowH = 0;
  const put = (c: HTMLCanvasElement, e: HTMLCanvasElement | null) => {
    if (x + c.width > 634) { x = 6; y += rowH + 6; rowH = 0; }
    g.drawImage(c, x, y); if (e) { g.globalCompositeOperation = 'lighter'; g.drawImage(e, x, y); g.globalCompositeOperation = 'source-over'; }
    x += c.width + 6; rowH = Math.max(rowH, c.height);
  };
  for (const k of kinds) for (let v = 0; v < 2; v++) { const p = getPropSprite(k, v, b); if (p) put(p.canvas, p.emissive); }
  for (const s of ['closed', 'sealed'] as const) for (const o of ['h', 'v'] as const) { const d = getDoorSprite(b, o, s, o === 'h' ? 3 : 2); if (d) put(d.canvas, d.emissive); }
  const big = document.createElement('canvas'); big.width = 1280; big.height = 440;
  const bg = big.getContext('2d')!; bg.imageSmoothingEnabled = false; bg.drawImage(cv, 0, 0, 1280, 440);
  root.appendChild(big);
  const p = document.createElement('div'); p.textContent = 'props: ' + kinds.join(', '); root.appendChild(p);
}

let drag: { x: number; y: number } | null = null;
view.onmousedown = (e) => { drag = { x: e.clientX, y: e.clientY }; };
window.onmouseup = () => { drag = null; };
window.onmousemove = (e) => { if (!drag) return; camX -= (e.clientX - drag.x) / 2; camY -= (e.clientY - drag.y) / 2; drag = { x: e.clientX, y: e.clientY }; };
window.onkeydown = (e) => { const s = 16; if (e.key === 'a') camX -= s; if (e.key === 'd') camX += s; if (e.key === 'w') camY -= s; if (e.key === 's') camY += s; };

load();
if (mode === 'sheet') sheet();
requestAnimationFrame(frame);
(window as unknown as { __env: unknown }).__env = { layers: () => layers, bakeMs: () => bakeMs };
