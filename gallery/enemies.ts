/**
 * Enemy & boss gallery (owner: enemy/boss art).
 * URL params:
 *   ?id=<sheet id>     only that sheet (comma list ok)
 *   ?strip=1           show static filmstrips of every frame (best for screenshots)
 *   ?s=<n>             filmstrip scale (default 3)
 *   ?mode=lit|albedo|emissive   layer view (default lit = albedo + emissive over)
 *   ?section=all|sheets|sil|lineup
 *   ?bg=floor|grey|black
 */
import type { BakedAnim, BakedSheet } from '@/shared/types';
import { getEnemySheet, listEnemySheets, ENEMY_META } from '@/art/characters/enemies';
import { getBossSheet, listBossSheets } from '@/art/characters/bosses';
import { RAMPS } from '@/art/core/palette';

const q = new URLSearchParams(location.search);
const onlyIds = q.get('id')?.split(',').filter(Boolean) ?? null;
const strip = q.get('strip') === '1';
const stripScale = +(q.get('s') ?? 3);
const mode = (q.get('mode') ?? 'lit') as 'lit' | 'albedo' | 'emissive';
const section = q.get('section') ?? 'all';
const bgName = q.get('bg') ?? 'floor';
const BG = bgName === 'grey' ? RAMPS.steel[2] : bgName === 'black' ? '#000000' : RAMPS.ink[2];

const root = document.getElementById('root')!;
const controls = document.getElementById('controls')!;
controls.innerHTML = [
  ['all', '?'], ['strips', '?strip=1'], ['silhouettes', '?section=sil'], ['lineup', '?section=lineup'],
  ['emissive only', '?mode=emissive'], ['albedo only', '?mode=albedo'],
].map(([t, h]) => `<a href="${h}">${t}</a>`).join('');

let hunterSheet: BakedSheet | null = null;
/** Hunter comes from the hunter/VFX agent's registry; loaded lazily so their WIP never breaks this page. */
async function loadHunter(): Promise<void> {
  try {
    const mods = import.meta.glob('../src/art/characters/index.ts') as Record<string, () => Promise<{ getCharacterSheet?: (n: string) => BakedSheet }>>;
    for (const load of Object.values(mods)) {
      const m = await load();
      if (m.getCharacterSheet) hunterSheet = m.getCharacterSheet('hunter');
    }
  } catch (e) { console.warn('[enemies gallery] hunter unavailable (their WIP):', (e as Error).message); }
}

const allIds = [...listEnemySheets(), ...listBossSheets()];
const ids = onlyIds ?? allIds;
const sheetOf = (id: string): BakedSheet | null => getEnemySheet(id) ?? getBossSheet(id);

// ---------------------------------------------------------------- frame compositing
function composite(a: BakedAnim, i: number, m: typeof mode): HTMLCanvasElement {
  const src = a.frames[i] as HTMLCanvasElement;
  const cv = document.createElement('canvas');
  cv.width = src.width; cv.height = src.height;
  const ctx = cv.getContext('2d')!;
  if (m !== 'emissive') ctx.drawImage(src, 0, 0);
  const e = a.emissive?.[i] as HTMLCanvasElement | null | undefined;
  if (e && m !== 'albedo') ctx.drawImage(e, 0, 0);
  return cv;
}

const compCache = new Map<BakedAnim, HTMLCanvasElement[]>();
function frames(a: BakedAnim): HTMLCanvasElement[] {
  let f = compCache.get(a);
  if (!f) { f = a.frames.map((_, i) => composite(a, i, mode)); compCache.set(a, f); }
  return f;
}

function silhouetteOf(a: BakedAnim, i: number): HTMLCanvasElement {
  const src = frames(a)[i];
  const cv = document.createElement('canvas');
  cv.width = src.width; cv.height = src.height;
  const ctx = cv.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, cv.width, cv.height);
  const d = img.data;
  for (let p = 0; p < d.length; p += 4) {
    if (d[p + 3] === 255) { d[p] = d[p + 1] = d[p + 2] = 0; } else d[p + 3] = 0;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

// ---------------------------------------------------------------- live cells
interface Live { cv: HTMLCanvasElement; cell: HTMLElement; a: BakedAnim; scale: number; t: number; i: number }
const lives: Live[] = [];

function liveCell(parent: HTMLElement, a: BakedAnim, scale: number, label?: string) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  const cv = document.createElement('canvas');
  const fw = (a.frames[0] as HTMLCanvasElement).width, fh = (a.frames[0] as HTMLCanvasElement).height;
  cv.width = fw * scale; cv.height = fh * scale;
  cell.appendChild(cv);
  if (label) { const m = document.createElement('div'); m.className = 'meta'; m.textContent = label; cell.appendChild(m); }
  parent.appendChild(cell);
  lives.push({ cv, cell, a, scale, t: 0, i: 0 });
}

function drawLive(l: Live) {
  const ctx = l.cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, l.cv.width, l.cv.height);
  // origin cross
  ctx.drawImage(frames(l.a)[l.i], 0, 0, l.cv.width, l.cv.height);
  ctx.fillStyle = RAMPS.teal[4];
  if (l.scale >= 3) { ctx.fillRect(l.a.ox * l.scale, l.a.oy * l.scale, l.scale, 1); }
  const ev = l.a.events?.[l.i];
  l.cell.classList.toggle('active', ev === 'active');
}

let last = performance.now();
function tick(now: number) {
  const dt = Math.min(100, now - last);
  last = now;
  for (const l of lives) {
    l.t += dt;
    const d = l.a.durations[l.i] ?? 100;
    if (l.t >= d) {
      l.t -= d;
      l.i++;
      if (l.i >= l.a.frames.length) l.i = l.a.loop ? 0 : (l.t = -600, 0); // non-loop: pause then restart
    }
    if (l.t < 0) { l.i = 0; }
    drawLive(l);
  }
  requestAnimationFrame(tick);
}

function animInfo(k: string, a: BakedAnim): string {
  const total = a.durations.reduce((s, d) => s + d, 0);
  const act = a.events ? Object.entries(a.events).filter(([, v]) => v === 'active').map(([i]) => i) : [];
  return `${k} · ${a.frames.length}f · ${total}ms${a.loop ? ' · loop' : ''}${act.length ? ' · active@' + act.join(',') : ''}`;
}

// ---------------------------------------------------------------- sections
function sheetSection(id: string) {
  const s = sheetOf(id);
  if (!s) return;
  const meta = ENEMY_META.find((m) => m.id === id);
  const h = document.createElement('h2');
  const a0 = s.anims.idle?.side;
  h.textContent = `${s.name}${meta ? ` — ${meta.planet} · ${meta.role}` : ' — boss'}${a0 ? ` · frame ${(a0.frames[0] as HTMLCanvasElement).width}² origin (${a0.ox},${a0.oy})` : ''}`;
  root.appendChild(h);
  for (const [k, facings] of Object.entries(s.anims)) {
    const a = facings.side ?? facings.down;
    if (!a) continue;
    const row = document.createElement('div');
    row.className = 'row';
    const lab = document.createElement('h3');
    lab.textContent = animInfo(k, a);
    lab.style.width = '100%';
    row.appendChild(lab);
    if (strip) {
      const fw = (a.frames[0] as HTMLCanvasElement).width, fh = (a.frames[0] as HTMLCanvasElement).height;
      a.frames.forEach((_, i) => {
        const cell = document.createElement('div');
        cell.className = 'cell' + (a.events?.[i] === 'active' ? ' active' : '');
        const cv = document.createElement('canvas');
        cv.width = fw * stripScale; cv.height = fh * stripScale;
        const ctx = cv.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.fillStyle = BG; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.drawImage(frames(a)[i], 0, 0, cv.width, cv.height);
        cell.appendChild(cv);
        const m = document.createElement('div'); m.className = 'meta'; m.textContent = `${i} · ${a.durations[i]}ms`;
        cell.appendChild(m);
        row.appendChild(cell);
      });
    } else {
      liveCell(row, a, 1);
      liveCell(row, a, 3);
    }
    root.appendChild(row);
  }
}

function silSection() {
  const h = document.createElement('h2');
  h.textContent = 'silhouette test — idle / move / windup / attack / recover (black on grey; roles must read from shape alone)';
  root.appendChild(h);
  for (const id of ids) {
    const s = sheetOf(id);
    if (!s) continue;
    const row = document.createElement('div');
    row.className = 'row';
    const lab = document.createElement('h3'); lab.textContent = id; lab.style.width = '100%'; row.appendChild(lab);
    for (const k of ['idle', 'move', 'windup', 'attack', 'recover', 'windup_sweep', 'attack_sweep']) {
      const a = s.anims[k]?.side;
      if (!a) continue;
      const pick = k.startsWith('attack') ? +(Object.entries(a.events ?? {}).find(([, v]) => v === 'active')?.[0] ?? 0) : k.startsWith('windup') ? a.frames.length - 1 : 0;
      const sc = (a.frames[0] as HTMLCanvasElement).width > 100 ? 1 : 2;
      const sil = silhouetteOf(a, pick);
      const cell = document.createElement('div'); cell.className = 'cell grey';
      const cv = document.createElement('canvas'); cv.width = sil.width * sc; cv.height = sil.height * sc;
      const ctx = cv.getContext('2d')!; ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sil, 0, 0, cv.width, cv.height);
      cell.appendChild(cv);
      const m = document.createElement('div'); m.className = 'meta'; m.style.color = '#080c16'; m.textContent = k; cell.appendChild(m);
      row.appendChild(cell);
    }
    root.appendChild(row);
  }
}

function lineupSection() {
  const h = document.createElement('h2');
  h.textContent = 'lineup — true logical 640×360 at 2× (hunter left)';
  root.appendChild(h);
  const cv = document.createElement('canvas');
  cv.id = 'lineup';
  cv.width = 640; cv.height = 360;
  cv.style.width = '1280px'; cv.style.height = '720px';
  root.appendChild(cv);
  const ctx = cv.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const tilesDraw = () => {
    for (let y = 0; y < 360; y += 16)
      for (let x = 0; x < 640; x += 16) {
        ctx.fillStyle = ((x / 16 + y / 16) & 1) ? RAMPS.ink[2] : '#0f1628';
        ctx.fillStyle = ((x * 7 + y * 13) % 5 === 0) ? RAMPS.ink[3] : RAMPS.ink[2];
        ctx.fillRect(x, y, 16, 16);
        ctx.fillStyle = RAMPS.ink[1];
        ctx.fillRect(x, y, 16, 1); ctx.fillRect(x, y, 1, 16);
      }
  };
  // rows: hunter + enemies by planet; bosses on bottom row
  type Slot = { a: BakedAnim; x: number; y: number; t: number; i: number; key: string };
  const slots: Slot[] = [];
  const place = (s: BakedSheet | null, key: string, x: number, y: number) => {
    const a = s?.anims[key]?.side ?? s?.anims.idle?.side ?? s?.anims.idle?.down;
    if (a) slots.push({ a, x, y, t: 0, i: 0, key });
  };
  const enemyIds = listEnemySheets();
  let x = 24;
  place(hunterSheet, 'idle', x, 92);
  x += 40;
  const rowA = enemyIds.filter((id) => ['lab', 'ashkar'].includes(ENEMY_META.find((m) => m.id === id)!.planet));
  const rowB = enemyIds.filter((id) => !['lab', 'ashkar'].includes(ENEMY_META.find((m) => m.id === id)!.planet));
  for (const id of rowA) { const m = ENEMY_META.find((e) => e.id === id)!; x += Math.max(26, m.frame * 0.62); place(getEnemySheet(id), 'idle', x, 92); }
  x = 24; place(hunterSheet, 'idle', x, 180); x += 40;
  for (const id of rowB) { const m = ENEMY_META.find((e) => e.id === id)!; x += Math.max(24, m.frame * 0.55); place(getEnemySheet(id), 'idle', x, 180); }
  x = 24; place(hunterSheet, 'idle', x, 340); x += 70;
  for (const id of listBossSheets()) { place(getBossSheet(id), 'idle', x, 340); x += 175; }
  const draw = (dt: number) => {
    tilesDraw();
    slots.sort((p, q2) => p.y - q2.y);
    for (const s of slots) {
      s.t += dt;
      if (s.t >= s.a.durations[s.i]) { s.t = 0; s.i = (s.i + 1) % s.a.frames.length; }
      ctx.drawImage(frames(s.a)[s.i], Math.round(s.x - s.a.ox), Math.round(s.y - s.a.oy));
    }
    ctx.fillStyle = RAMPS.bone[3];
    ctx.font = '8px monospace';
    ctx.fillText('hunter', 10, 100);
  };
  let lt = performance.now();
  const loop = (now: number) => { draw(Math.min(100, now - lt)); lt = now; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}

if (section === 'all' || section === 'lineup') await loadHunter().then(lineupSection);
if (section === 'all' || section === 'sil') silSection();
if (section === 'all' || section === 'sheets') for (const id of ids) sheetSection(id);
requestAnimationFrame(tick);
(window as unknown as { __galleryReady: boolean }).__galleryReady = true;
