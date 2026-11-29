/** VFX gallery: every sheet live at 1x/3x/6x + contact strip. ?t=<ms> freezes time; smears show 4 of 16 angles. */
import type { BakedAnim } from '@/shared/types';
import { getVfxSheet, listVfxSheets } from '@/art/vfx';
import { RAMPS } from '@/art/core/palette';

const q = new URLSearchParams(location.search);
const freezeT = q.has('t') ? +q.get('t')! : null;
const root = document.getElementById('root')!;
const live: Array<() => void> = [];
function frameAt(a: BakedAnim, t: number) { const tot = a.durations.reduce((s, v) => s + v, 0) + 300; let tt = t % tot; for (let i = 0; i < a.durations.length; i++) { if (tt < a.durations[i]) return i; tt -= a.durations[i]; } return a.durations.length - 1; }
function cell(parent: HTMLElement, a: BakedAnim, s: number, label: string, fixed?: number) {
  const d = document.createElement('div'); d.className = 'cell';
  const f0 = a.frames[0] as HTMLCanvasElement;
  const cv = document.createElement('canvas'); cv.width = f0.width * s; cv.height = f0.height * s;
  const ctx = cv.getContext('2d')!; d.appendChild(cv);
  const l = document.createElement('div'); l.className = 'meta'; d.appendChild(l); parent.appendChild(d);
  live.push(() => {
    const i = fixed ?? frameAt(a, freezeT ?? performance.now());
    ctx.imageSmoothingEnabled = false; ctx.fillStyle = RAMPS.ink[2]; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(a.frames[i] as HTMLCanvasElement, 0, 0, cv.width, cv.height);
    ctx.fillStyle = RAMPS.cyan[2]; ctx.fillRect(a.ox * s, a.oy * s, s, s);
    l.textContent = `${label} f${i}${a.events?.[i] ? ' [' + a.events[i] + ']' : ''}`;
    d.classList.toggle('active', a.events?.[i] === 'active');
  });
}
const only = q.get('only')?.split(',');
for (const n of listVfxSheets().filter((n) => !only || only.includes(n))) {
  const s = getVfxSheet(n);
  const h = document.createElement('h2'); h.textContent = n; root.appendChild(h);
  const r = document.createElement('div'); r.className = 'row'; root.appendChild(r);
  const keys = s.anims.play ? ['play'] : ['a0', 'a4', 'a8', 'a12', 'm0'].filter((k) => s.anims[k]);
  for (const k of keys) { const a = s.anims[k].side!; for (const sc of [1, 3]) cell(r, a, sc, `${k} ${sc}x`); }
  const a = s.anims[keys[0]].side!; cell(r, a, 6, '6x');
  a.frames.forEach((_, i) => cell(r, a, 2, 'contact', i));
}
function tick() { live.forEach((f) => f()); if (freezeT === null) requestAnimationFrame(tick); }
tick();
