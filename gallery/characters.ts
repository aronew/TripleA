/**
 * Characters gallery (owner: hunter/VFX art).
 * URL params:
 *   ?sheet=hunter|npc_maren|...   which sheet (default hunter)
 *   ?anim=<key>                   focused anim (default idle)
 *   ?section=all|live|contact|overview|mock   (default all)
 *   ?t=<ms>                       freeze time (deterministic captures)
 *   ?facing=side                  overview facing (default side)
 *   ?glow=0                       disable the emissive glow preview
 *   ?mode=albedo|emissive|lit     layer view
 *   ?ov=<scale>                   overview scale (default 2)
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { getCharacterSheet, listCharacterSheets, getGunSheet, GUN_ARCHES, getPortraitSheet, PORTRAIT_IDS, getWeaponIcon, getRookPreview } from '@/art/characters';
import { getVfxSheet } from '@/art/vfx';
import { RAMPS } from '@/art/core/palette';
import { hash2 } from '@/art/core/pixel';

const q = new URLSearchParams(location.search);
const sheetName = q.get('sheet') ?? 'rook';
const section = q.get('section') ?? 'all';
const freezeT = q.has('t') ? +q.get('t')! : null;
const ovFacing = (q.get('facing') ?? 'side') as Facing;
const glowOn = q.get('glow') !== '0';
const mode = q.get('mode') ?? 'lit';
const ovScale = +(q.get('ov') ?? 2);
const FACINGS: Facing[] = ['down', 'downSide', 'side', 'upSide', 'up'];

const sheet: BakedSheet = getCharacterSheet(sheetName);
const animKeys = Object.keys(sheet.anims);
const animKey = q.get('anim') && sheet.anims[q.get('anim')!] ? q.get('anim')! : animKeys[0];

const link = (over: Record<string, string>) => {
  const p = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(over)) p.set(k, v);
  return '?' + p.toString();
};
document.getElementById('sheets')!.innerHTML = listCharacterSheets().filter((n) => n.startsWith('rook') || n.startsWith('npc_'))
  .map((n) => `<a class="${n === sheetName ? 'on' : ''}" href="${link({ sheet: n, anim: 'idle' })}">${n}</a>`).join('') +
  ['all', 'live', 'contact', 'overview', 'mock', 'guns', 'npcs', 'ui'].map((s) => `<a class="${s === section ? 'on' : ''}" href="${link({ section: s })}">[${s}]</a>`).join('');
document.getElementById('anims')!.innerHTML = animKeys.map((k) => `<a class="${k === animKey ? 'on' : ''}" href="${link({ anim: k })}">${k}</a>`).join('');

// ---------------------------------------------------------------- floor backdrop (logical px)
export function floorColor(x: number, y: number): string {
  const tx = Math.floor(x / 16), ty = Math.floor(y / 16);
  const lx = ((x % 16) + 16) % 16, ly = ((y % 16) + 16) % 16;
  const h = hash2(tx, ty, 11);
  if (lx === 0 || ly === 0) return RAMPS.ink[1];
  if (lx === 1 || ly === 1) return h > 0.5 ? RAMPS.ink[3] : RAMPS.ink[2];
  const n = hash2(x, y, 3);
  if (n > 0.985) return RAMPS.ink[1];
  if (h > 0.78 && n > 0.6) return RAMPS.teal[0];
  return RAMPS.ink[2];
}

function floorCanvas(w: number, h: number, ox = 0, oy = 0): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = new Uint32Array(img.data.buffer);
  const cache = new Map<string, number>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const hex = floorColor(x + ox, y + oy);
      let v = cache.get(hex);
      if (v === undefined) { const n = parseInt(hex.slice(1), 16); v = (255 << 24) | ((n & 255) << 16) | (((n >> 8) & 255) << 8) | ((n >> 16) & 255); cache.set(hex, v); }
      d[y * w + x] = v;
    }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ---------------------------------------------------------------- anim timing
function frameAt(a: BakedAnim, t: number): number {
  const total = a.durations.reduce((s, v) => s + v, 0);
  let tt = a.loop ? t % total : Math.min(t % (total + 600), total - 1);
  for (let i = 0; i < a.durations.length; i++) { if (tt < a.durations[i]) return i; tt -= a.durations[i]; }
  return a.durations.length - 1;
}

function drawFrame(ctx: CanvasRenderingContext2D, a: BakedAnim, i: number, x: number, y: number, s: number, flip = false) {
  const f = a.frames[i] as HTMLCanvasElement;
  const e = a.emissive?.[i] as HTMLCanvasElement | null | undefined;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (flip) { ctx.translate(x + f.width * s, y); ctx.scale(-1, 1); x = 0; y = 0; }
  if (mode !== 'emissive') ctx.drawImage(f, x, y, f.width * s, f.height * s);
  if (e && mode !== 'albedo') {
    ctx.drawImage(e, x, y, f.width * s, f.height * s);
    if (glowOn && mode === 'lit') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5;
      ctx.filter = `blur(${Math.max(1, s * 1.5)}px)`;
      ctx.drawImage(e, x, y, f.width * s, f.height * s);
    }
  }
  ctx.restore();
}

const live: Array<() => void> = [];
const root = document.getElementById('root')!;

function h2(t: string) { const e = document.createElement('h2'); e.textContent = t; root.appendChild(e); }
function row() { const r = document.createElement('div'); r.className = 'row'; root.appendChild(r); return r; }

function liveCell(parent: HTMLElement, a: BakedAnim, s: number, label: string, flip = false) {
  const cell = document.createElement('div'); cell.className = 'cell';
  const fw = (a.frames[0] as HTMLCanvasElement).width, fh = (a.frames[0] as HTMLCanvasElement).height;
  const cv = document.createElement('canvas'); cv.width = fw * s; cv.height = fh * s;
  const bg = floorCanvas(fw, fh, 5, 3);
  const ctx = cv.getContext('2d')!;
  cell.appendChild(cv);
  const l = document.createElement('div'); l.className = 'meta'; cell.appendChild(l);
  parent.appendChild(cell);
  live.push(() => {
    const t = freezeT ?? performance.now();
    const i = frameAt(a, t);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(bg, 0, 0, fw * s, fh * s);
    drawFrame(ctx, a, i, 0, 0, s, flip);
    const ev = a.events?.[i];
    l.textContent = `${label} f${i}${ev ? ' [' + ev + ']' : ''}`;
    cell.classList.toggle('active', ev === 'active');
  });
}

// ---------------------------------------------------------------- sections
const anim = sheet.anims[animKey];
const facings = FACINGS.filter((f) => anim[f]);

if (section === 'all' || section === 'live') {
  h2(`${sheet.name} · ${animKey} — live at 1× / 3× / 6× (side mirrored = left)`);
  const r1 = row();
  for (const f of facings) liveCell(r1, anim[f]!, 1, f);
  liveCell(r1, anim.side ?? anim[facings[0]]!, 1, 'left', true);
  const r3 = row();
  for (const f of facings) liveCell(r3, anim[f]!, 3, f);
  const r6 = row();
  for (const f of facings.slice(0, 3)) liveCell(r6, anim[f]!, 6, f);
  const r6b = row();
  for (const f of facings.slice(3)) liveCell(r6b, anim[f]!, 6, f);
}

if (section === 'all' || section === 'contact') {
  h2(`contact sheet · ${animKey} (red border = 'active' impact frame, teal = 'step')`);
  for (const f of facings) {
    const a = anim[f]!;
    const r = row();
    const lab = document.createElement('div'); lab.className = 'lbl'; lab.style.width = '60px'; lab.textContent = f; r.appendChild(lab);
    a.frames.forEach((_, i) => {
      const cell = document.createElement('div'); cell.className = 'cell';
      const ev = a.events?.[i];
      if (ev === 'active') cell.classList.add('active');
      if (ev === 'step') cell.classList.add('step');
      const s = 3;
      const fw = (a.frames[0] as HTMLCanvasElement).width, fh = (a.frames[0] as HTMLCanvasElement).height;
      const cv = document.createElement('canvas'); cv.width = fw * s; cv.height = fh * s;
      const ctx = cv.getContext('2d')!; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(floorCanvas(fw, fh, 5, 3), 0, 0, fw * s, fh * s);
      drawFrame(ctx, a, i, 0, 0, s);
      // origin cross
      ctx.fillStyle = RAMPS.cyan[2];
      ctx.fillRect(a.ox * s, a.oy * s, s, 1); ctx.fillRect(a.ox * s, a.oy * s, 1, s);
      cell.appendChild(cv);
      const l = document.createElement('div'); l.className = 'meta'; l.textContent = `${i} · ${a.durations[i]}ms${ev ? ' · ' + ev : ''}`;
      cell.appendChild(l);
      r.appendChild(cell);
    });
  }
}

if (section === 'zoom') {
  // ?section=zoom&z=6&facings=down,side  — every frame of the anim at z× (critique captures)
  const z = +(q.get('z') ?? 6);
  const fl = (q.get('facings')?.split(',') as Facing[] | undefined) ?? facings;
  for (const f of fl) {
    const a = anim[f];
    if (!a) continue;
    const r = row();
    a.frames.forEach((_, i) => {
      const cell = document.createElement('div'); cell.className = 'cell';
      if (a.events?.[i] === 'active') cell.classList.add('active');
      const fw = (a.frames[0] as HTMLCanvasElement).width, fh = (a.frames[0] as HTMLCanvasElement).height;
      const cv = document.createElement('canvas'); cv.width = fw * z; cv.height = fh * z;
      const ctx = cv.getContext('2d')!; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(floorCanvas(fw, fh, 5, 3), 0, 0, fw * z, fh * z);
      drawFrame(ctx, a, i, 0, 0, z);
      cell.appendChild(cv);
      r.appendChild(cell);
    });
  }
}

if (section === 'npcs') {
  h2('crew + survivors — idle / talk, down / side, 3x');
  const r = row();
  for (const n of listCharacterSheets().filter((x) => x.startsWith('npc_'))) {
    const sh = getCharacterSheet(n);
    for (const k of ['idle', 'talk']) for (const f of ['down', 'side'] as Facing[]) { const a = sh.anims[k]?.[f]; if (a) liveCell(r, a, 3, `${n.slice(4)} ${k} ${f}`); }
  }
}

if (section === 'ui') {
  // portraits (all expressions, 3x), weapon icons (2x), Rook loadout previews (3x)
  h2('dialogue portraits — neutral / talk / happy / angry / sad (3x)');
  for (const id of PORTRAIT_IDS) { const r = row(); const ps = getPortraitSheet(id)!; for (const k of ['neutral', 'talk', 'happy', 'angry', 'sad']) liveCell(r, ps.anims[k].side!, 3, `${id} ${k}`); }
  h2('weapon icons (48px, 2x)');
  const ri = row();
  for (const a of GUN_ARCHES) for (const t of [0, 1]) { const ic = getWeaponIcon(a, t); const cv = document.createElement('canvas'); cv.width = 96; cv.height = 96; const x = cv.getContext('2d')!; x.imageSmoothingEnabled = false; x.fillStyle = RAMPS.ink[2]; x.fillRect(0, 0, 96, 96); x.drawImage(ic.canvas, 0, 0, 96, 96); const d = document.createElement('div'); d.className = 'cell'; d.appendChild(cv); d.append(`${a} t${t}`); ri.appendChild(d); }
  h2('getRookPreview(armorTier, gun, gunTier, facing) (3x)');
  const rp = row();
  for (const [at, g, gt, f] of [[0, 'carbine', 0, 'down'], [1, 'scatter', 1, 'downSide'], [2, 'rail', 1, 'side'], [2, 'launcher', 0, 'down'], [1, 'arc', 1, 'up']] as const) { const pv = getRookPreview(at, g, gt, f); const cv = document.createElement('canvas'); cv.width = 144; cv.height = 144; const x = cv.getContext('2d')!; x.imageSmoothingEnabled = false; x.fillStyle = RAMPS.ink[2]; x.fillRect(0, 0, 144, 144); x.drawImage(pv, 0, 0, 144, 144); const d = document.createElement('div'); d.className = 'cell'; d.appendChild(cv); d.append(`a${at} ${g} t${gt} ${f}`); rp.appendChild(d); }
}

if (section === 'guns') {
  // ?section=guns — every archetype x tier, 16 aim angles at 3x (hold), + fire frames for angle 0
  for (const a of GUN_ARCHES) for (const tier of [0, 1]) {
    h2(`gun_${a}_t${tier}`);
    const r = row();
    const gs = getGunSheet(a, tier);
    for (let i = 0; i < 16; i++) liveCell(r, gs.anims['a' + i].side!, 2, 'a' + i);
    liveCell(r, gs.anims.f0.side!, 3, 'fire');
  }
}

if (section === 'all' || section === 'overview') {
  h2(`all anims · facing ${ovFacing} · ${ovScale}×`);
  const r = row();
  for (const k of animKeys) {
    const a = sheet.anims[k][ovFacing] ?? sheet.anims[k].side ?? Object.values(sheet.anims[k])[0];
    if (a) liveCell(r, a, ovScale, k);
  }
}

// ---------------------------------------------------------------- gameplay mock (true 640x360 upscaled 2x)
if (section === 'all' || section === 'mock') {
  h2('gameplay mock — 640×360 logical, nearest ×2 (how players see it)');
  const r = row();
  const W = 640, H = 360;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  cv.style.width = W * 2 + 'px'; cv.style.height = H * 2 + 'px';
  r.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  const floor = floorCanvas(W, H, 0, 0);
  // simple walls for context (top band)
  const fctx = floor.getContext('2d')!;
  for (let x = 0; x < W; x += 16) {
    fctx.fillStyle = RAMPS.teal[2]; fctx.fillRect(x, 0, 16, 16);
    fctx.fillStyle = RAMPS.teal[3]; fctx.fillRect(x, 0, 15, 2);
    fctx.fillStyle = RAMPS.ink[3]; fctx.fillRect(x, 16, 16, 32);
    fctx.fillStyle = RAMPS.ink[4]; fctx.fillRect(x + 1, 18, 6, 12);
    fctx.fillStyle = RAMPS.ink[0]; fctx.fillRect(x, 47, 16, 1);
  }
  const hs = getCharacterSheet('hunter');
  const enemyIds = ['cinder_husk', 'slag_spitter', 'forge_brute'];
  const actors: Array<{ x: number; y: number; key: string; facing: Facing; flip?: boolean; sheet: BakedSheet }> = [
    { x: 200, y: 200, key: 'idle', facing: 'down', sheet: hs },
    { x: 260, y: 200, key: 'run', facing: 'side', sheet: hs },
    { x: 330, y: 205, key: 'blade.light1', facing: 'side', sheet: hs },
    { x: 400, y: 210, key: 'blade.light3', facing: 'down', sheet: hs },
    { x: 140, y: 260, key: 'run', facing: 'up', sheet: hs },
    { x: 470, y: 250, key: 'blade.heavy', facing: 'side', flip: true, sheet: hs },
    { x: 300, y: 290, key: 'dash', facing: 'side', sheet: hs },
    ...['npc_maren', 'npc_cinder', 'npc_ilo'].map((n, i) => ({ x: 90 + i * 34, y: 120, key: 'idle', facing: 'down' as Facing, sheet: getCharacterSheet(n) })),
    ...enemyIds.map((id, i) => ({ x: 380 + i * 50, y: 120, key: 'idle', facing: 'side' as Facing, flip: true, sheet: getCharacterSheet(id) })),
  ];
  const vfxDemo = ['spark_normal', 'dust_step', 'pickup_scrap', 'pickup_heal'];
  live.push(() => {
    const t = freezeT ?? performance.now();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(floor, 0, 0);
    const sorted = [...actors].sort((a, b) => a.y - b.y);
    for (const ac of sorted) {
      const a = ac.sheet.anims[ac.key]?.[ac.facing] ?? ac.sheet.anims.idle?.[ac.facing] ?? Object.values(ac.sheet.anims)[0]?.side;
      if (!a) continue;
      const i = frameAt(a, t);
      const f = a.frames[i] as HTMLCanvasElement;
      drawFrame(ctx, a, i, ac.x - (ac.flip ? f.width - a.ox : a.ox), ac.y - a.oy, 1, ac.flip);
    }
    vfxDemo.forEach((n, k) => {
      const s = getVfxSheet(n);
      const a = s.anims.play?.side ?? Object.values(Object.values(s.anims)[0] ?? {})[0];
      if (!a) return;
      drawFrame(ctx, a, frameAt({ ...a, loop: true }, t), 200 + k * 40 - a.ox, 320 - a.oy, 1);
    });
  });
}

function tick() { for (const f of live) f(); if (freezeT === null) requestAnimationFrame(tick); }
tick();
(window as unknown as { __ready: boolean }).__ready = true;
