/**
 * VFX registry (owner: hunter/VFX art). getVfxSheet(name) never throws; unknown names -> TEMP placeholder.
 * Convention: one-shot/loop effects use anim 'play', facing 'side' (do NOT mirror).
 * Smears (blade_*): pre-baked natively at 16 aim angles: anims 'a0'..'a15' (sweep as sprite) and 'm0'..'m15'
 * (mirrored sweep, use when the hunter sprite is mirrored). Origin = hunter feet; arc drawn at chest height (-10px).
 * All bright pixels are also in the emissive layer.
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { PixelCanvas, hash2 } from '@/art/core/pixel';
import { c } from '@/art/core/palette';

const cache = new Map<string, BakedSheet>();
const DIRS = 16;
type Draw = (p: PixelCanvas, i: number) => void;

function anim(w: number, h: number, ox: number, oy: number, ms: number[], draw: Draw, loop = false, emissive = true, events?: Record<number, string>): BakedAnim {
  const frames: HTMLCanvasElement[] = [], em: Array<HTMLCanvasElement | null> = [];
  ms.forEach((_, i) => { const p = new PixelCanvas(w, h); draw(p, i); const cv = p.toCanvas(); frames.push(cv); em.push(emissive ? cv : null); });
  return { frames, emissive: em, durations: ms, ox, oy, loop, events };
}
const one = (name: string, a: BakedAnim): BakedSheet => ({ name, anims: { play: { side: a } } });

// ------------------------------------------------------------------ smears
interface SmearDef { r0: number; r1: number; span: number; frames: number; ramp: string[]; ring?: boolean; thrust?: boolean }
const EMBER = [c('ember', 3), c('ember', 5), c('ember', 6), c('ember', 7)];
const SMEARS: Record<string, SmearDef> = {
  blade_light1: { r0: 9, r1: 29, span: 2.6, frames: 3, ramp: EMBER },
  blade_light2: { r0: 9, r1: 29, span: 2.6, frames: 3, ramp: EMBER },
  blade_light3: { r0: 6, r1: 35, span: 0.35, frames: 3, ramp: EMBER, thrust: true },
  blade_heavy: { r0: 9, r1: 37, span: 3.5, frames: 4, ramp: EMBER },
  blade_ring: { r0: 14, r1: 38, span: Math.PI * 2, frames: 4, ramp: EMBER, ring: true },
};

function smearAnim(d: SmearDef, aim: number, dir: number, key: string): BakedAnim {
  const S = Math.ceil(d.r1) * 2 + 8, o = S / 2;
  const CY = o - 10; // chest height
  return anim(S, S, o, o, Array(d.frames).fill(45).map((v, i) => (i === 0 ? 40 : v + i * 15)), (p, f) => {
    const fade = f / d.frames;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - o, dy = y + 0.5 - CY;
      const r = Math.hypot(dx, dy);
      let a = Math.atan2(dy, dx) - aim;
      while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI;
      let t: number; // 0 trailing .. 1 leading
      if (d.thrust) {
        const along = r * Math.cos(a), across = Math.abs(r * Math.sin(a));
        const L0 = d.r0 + f * 6, L1 = d.r1 + f * 2;
        if (along < L0 || along > L1) continue;
        const u = (along - L0) / (L1 - L0); // 0 tail .. 1 tip
        const wdt = 4.2 * Math.sin(Math.PI * Math.min(1, 0.15 + u * 0.95)) * (1 - fade * 0.55);
        if (across > wdt) continue;
        if (u < 0.35 && hash2(Math.round(across * 2), 1, f) * 0.9 > u / 0.35) continue; // streaked tail
        const core = across < wdt * 0.35 ? 3 : across < wdt * 0.7 ? 2 : 1;
        p.px(x, y, d.ramp[Math.max(0, core - f)]);
        continue;
      }
      else { if (!d.ring && Math.abs(a) > d.span / 2) continue; t = d.ring ? (a + Math.PI) / (2 * Math.PI) : (a * dir) / d.span + 0.5; }
      if (!d.thrust) {
        const mid = (d.r0 + d.r1) / 2 + fade * 3, half = ((d.r1 - d.r0) / 2) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 0.75 + 0.25))) * (1 - fade * 0.6);
        if (Math.abs(r - mid) > half) continue;
        if (t < fade * 0.9) continue;
        // frayed, wispy tail: break the trailing 30% into streaks along the arc
        const tailT = t - fade * 0.9;
        if (!d.ring && tailT < 0.3 && hash2(Math.round(r), 0, f + 7) * 0.85 > tailT / 0.3) continue;
        const edge = (r - (mid - half)) / (2 * half + 0.01); // outer edge brightest
        const v = edge > 0.82 && t > 0.25 ? 3 - Math.min(1, f) : Math.min(3, Math.floor((edge * 0.7 + t * 0.5) * 3.4 + 0.4) - f);
        if (v < 0) { if (hash2(x, y, f) > 0.5) continue; }
        p.px(x, y, d.ramp[Math.max(0, v)]);
      } else p.px(x, y, d.ramp[Math.max(0, Math.min(3, Math.floor(t * 3.5) - f))]);
    }
    p.outline(c('ember', 3));
  }, false, true, { 0: 'active' });
}

function smearSheet(name: string): BakedSheet | null {
  const d = SMEARS[name]; if (!d) return null;
  const anims: BakedSheet['anims'] = {};
  const dir = name === 'blade_light2' ? -1 : 1;
  for (let i = 0; i < DIRS; i++) {
    const aim = (i / DIRS) * Math.PI * 2;
    for (const [pre, dd] of [['a', dir], ['m', -dir]] as const) {
      let cached: BakedAnim | null = null;
      const per: Partial<Record<Facing, BakedAnim>> = {};
      Object.defineProperty(per, 'side', { enumerable: true, get: () => (cached ??= smearAnim(d, aim, dd, pre + i)) });
      anims[pre + i] = per;
    }
  }
  return { name, anims };
}

/** Pick the pre-baked smear for an aim angle (rad, 0 = +x, y down). mirrored = hunter sprite is mirrored. */
export function getSmearAnim(name: string, aimRad: number, mirrored = false): BakedAnim | null {
  const s = getVfxSheet(name);
  const i = ((Math.round((aimRad / (Math.PI * 2)) * DIRS) % DIRS) + DIRS) % DIRS;
  return s.anims[(mirrored ? 'm' : 'a') + i]?.side ?? null;
}

// ------------------------------------------------------------------ particles
function burst(name: string, n: number, R: number, ramp: string[], frames: number, size = 1, star = false): BakedSheet {
  const S = R * 2 + 6, o = S / 2;
  return one(name, anim(S, S, o, o, Array(frames).fill(45), (p, f) => {
    const t = (f + 1) / frames;
    if (star && f < 2) { const L = f === 0 ? 4 : 6; for (let k = -L; k <= L; k++) { p.px(o + k, o, ramp[3]); p.px(o, o + k, ramp[3]); } p.disc(o, o, f === 0 ? 2.5 : 1.5, ramp[3]); }
    for (let k = 0; k < n; k++) {
      const a = hash2(k, 1, n) * Math.PI * 2, sp = 0.5 + hash2(k, 2, n) * 0.5;
      const r = R * sp * Math.pow(t, 0.6);
      const x = o + Math.cos(a) * r, y = o + Math.sin(a) * r * 0.8;
      const col = ramp[Math.max(0, 3 - f - (k % 2))];
      p.px(x, y, col); if (size > 1 && f < frames - 2) { p.px(x + 1, y, col); p.px(x, y + 1, col); }
      if (f < frames - 2) p.px(x - Math.cos(a) * 1.5, y - Math.sin(a) * 1.2, ramp[Math.max(0, 2 - f)]);
    }
  }));
}

function dust(name: string, R: number, frames: number): BakedSheet {
  const S = R * 2 + 6, o = S / 2;
  return one(name, anim(S, S, o, o + 2, Array(frames).fill(70), (p, f) => {
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.3, r = R * (0.5 + 0.5 * (f + 1) / frames) + 1;
      const rad = Math.max(0.7, 1.7 - f * 0.35);
      const x = o + Math.cos(a) * r, y = o + Math.sin(a) * r * 0.45 - f * 0.7;
      if (f >= frames - 1 && k % 2) continue;
      p.disc(x, y, rad, f < 2 ? c('steel', 1) : c('steel', 0));
      if (f < 2) p.px(x - 0.5, y - 0.8, c('steel', 2)); // upper-left highlight per puff
    }
  }, false, false));
}

function emberWave(): BakedSheet {
  const S = 28, o = 14;
  return one('proj_ember_wave', anim(S, S, o, o, [60, 60, 60, 60], (p, f) => {
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = x + 0.5 - o + 6, dy = y + 0.5 - o, r = Math.hypot(dx, dy), a = Math.abs(Math.atan2(dy, dx));
      if (a > 1.25 || r < 8 || r > 13) continue;
      const th = (13 - 8) * Math.cos(a * 1.2);
      if (r > 8 + th) continue;
      const e = (r - 8) / Math.max(1, th);
      p.px(x, y, e > 0.7 ? c('ember', 7) : e > 0.4 ? c('ember', 6) : hash2(x, y, f) > 0.3 ? c('ember', 5) : c('ember', 4));
    }
    for (let k = 0; k < 4; k++) p.px(o - 6 - hash2(k, f, 9) * 5, o - 8 + hash2(k, f, 3) * 16, c('ember', 5));
    p.outline(c('ember', 2));
  }, true));
}

function slagGlob(): BakedSheet {
  const S = 16, o = 8;
  return one('proj_slag_glob', anim(S, S, o, o, [90, 90, 90], (p, f) => {
    p.disc(o, o, 4.5, c('crimson', 2)); p.disc(o - 0.5, o - 0.5, 3.2, c('ember', 3)); p.disc(o - 1, o - 1, 1.8 + (f % 2) * 0.4, c('ember', 5));
    p.px(o - 2, o - 2, c('ember', 7)); p.px(o + 2 + (f - 1), o + 2, c('crimson', 3));
    p.outline(c('ink', 0));
  }, true, false));
}

function spawnPortal(): BakedSheet {
  // 8 frames x 75ms = 600ms warning: crimson ground ring closing in, then flash
  const S = 36, o = 18;
  return one('spawn_portal', anim(S, S, o, o, [75, 75, 75, 75, 75, 75, 75, 75], (p, f) => {
    const r = 15 - f * 1.4;
    for (let k = 0; k < 64; k++) {
      const a = (k / 64) * Math.PI * 2 + f * 0.25;
      if ((k + f) % 8 < 2) continue; // rotating gaps = motion cue
      p.px(o + Math.cos(a) * r, o + Math.sin(a) * r * 0.5, f > 5 ? c('crimson', 5) : c('crimson', 4));
      p.px(o + Math.cos(a) * (r - 1), o + Math.sin(a) * (r - 1) * 0.5, c('crimson', 2));
    }
    p.ellipse(o, o, 3 + f * 0.6, (3 + f * 0.6) * 0.5, f > 5 ? c('crimson', 4) : c('crimson', 1));
    if (f >= 6) { p.ellipse(o, o, 2, 1, c('ember', 7)); for (let y = 0; y < o; y++) if (y % 2 === f % 2) p.px(o, y + 2, c('crimson', 5)); }
  }, false, true, { 7: 'spawn' }));
}

const BUILDERS: Record<string, () => BakedSheet | null> = {
  spark_normal: () => burst('spark_normal', 6, 7, [c('ember', 4), c('ember', 5), c('ember', 6), c('ember', 7)], 4, 1, true),
  spark_crit: () => burst('spark_crit', 10, 11, [c('cyan', 3), c('cyan', 4), c('ember', 6), c('ember', 7)], 5, 2, true),
  spark_heavy: () => burst('spark_heavy', 12, 14, [c('ember', 3), c('ember', 5), c('ember', 6), c('ember', 7)], 6, 2, true),
  dust_step: () => dust('dust_step', 4, 4),
  dust_dash: () => dust('dust_dash', 7, 5),
  dust_land: () => dust('dust_land', 10, 5),
  death_burst: () => burst('death_burst', 18, 16, [c('bone', 1), c('ember', 4), c('ember', 6), c('ember', 7)], 8, 2, false),
  proj_ember_wave: emberWave,
  proj_slag_glob: slagGlob,
  spawn_portal: spawnPortal,
};
for (const k of Object.keys(SMEARS)) BUILDERS[k] = () => smearSheet(k);

export function getVfxSheet(name: string): BakedSheet {
  let s = cache.get(name);
  if (s) return s;
  s = BUILDERS[name]?.() ?? undefined;
  if (!s) {
    const p = new PixelCanvas(8, 8); p.disc(4, 4, 3, c('ember', 5));
    s = one('TEMP:' + name, { frames: [p.toCanvas()], durations: [100], ox: 4, oy: 4, loop: false });
  }
  cache.set(name, s);
  return s;
}

export function listVfxSheets(): string[] { return Object.keys(BUILDERS); }
