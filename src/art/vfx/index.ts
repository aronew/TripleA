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
        const v = edge > 0.82 && t > 0.25 ? 3 - Math.min(1, f) : Math.min(2, Math.floor((edge * 0.7 + t * 0.5) * 3.0) - f);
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
    if (star && f < 2) { const L = f === 0 ? 6 : 9; for (let k = -L; k <= L; k++) { p.px(o + k, o, ramp[3]); p.px(o, o + k, ramp[3]); } p.disc(o, o, f === 0 ? 2.5 : 1.5, ramp[3]); }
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

// ------------------------------------------------------------------ gun VFX (Direction v2: player = cyan/white)
const CY = [c('cyan', 2), c('cyan', 3), c('cyan', 4), c('cyan', 5)];
type GunA = 'carbine' | 'scatter' | 'rail' | 'launcher' | 'arc';

/** muzzle flash drawn in local space (x forward from the muzzle) then natively rotated per angle. */
function muzzleShape(a: GunA, f: number): (x: number, y: number) => number {
  // returns ramp index 0..3, or -1 for empty
  return (x, y) => {
    const ax = Math.abs(y);
    switch (a) {
      case 'carbine': { const L = [17, 11, 5][f], W = [5.5, 3.5, 1.8][f]; if (x < -1 || x > L) return -1; const w = W * (1 - x / (L + 1)) + (x < 1 ? 1.2 : 0); if (ax > w) return -1; return ax < w * 0.45 ? 3 - f : 2 - f; }
      case 'scatter': { const L = [18, 13, 6][f]; if (x < -1 || x > L) return -1; const w = 1 + x * [0.75, 0.6, 0.4][f]; if (ax > w) return -1; return ax < w * 0.4 ? 3 - f : (x + ax) % 3 < 1.5 ? 1 : 2 - f; }
      case 'rail': { const L = [26, 17, 7][f]; if (x < -2 || x > L) return -1; const ring = Math.abs(Math.hypot(x, y * 1.6) - [5, 7.5, 9][f]) < 1.1; if (ring) return 2 - Math.min(f, 2); if (ax > (x < 2 ? 2 : 0.6)) return -1; return 3 - f; }
      case 'launcher': { const r = Math.hypot(x - 3, y); const R = [6, 8.5, 10][f]; if (r > R) return -1; if (f >= 1 && r < R - 1.6) return -1; return r < 2 ? 3 - f : 1; }
      case 'arc': { if (Math.hypot(x, y) < 3.2 - f) return 3; if (x < 0 || x > 15 - f * 3) return -1; const zig = Math.round(Math.sin(x * 1.2 + f * 2) * 2.6); if (Math.abs(y - zig) <= 0.5 || Math.abs(y + zig) <= 0.5) return 3 - f; return -1; }
    }
  };
}

function muzzleSheet(a: GunA): BakedSheet {
  const anims: BakedSheet['anims'] = {};
  const S = 60, o = 30;
  for (let i = 0; i < DIRS; i++) {
    const ang = (i / DIRS) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
    let v: BakedAnim | null = null;
    const per: Partial<Record<Facing, BakedAnim>> = {};
    Object.defineProperty(per, 'side', { enumerable: true, get: () => (v ??= anim(S, S, o, o, [30, 35, 45], (p, f) => {
      const fn = muzzleShape(a, f);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const dx = x + 0.5 - o, dy = y + 0.5 - o;
        const t = fn(dx * ca + dy * sa, -dx * sa + dy * ca);
        if (t >= 0) p.px(x, y, t >= 3 ? c('cyan', 5) : CY[Math.max(0, t)]);
      }
      if (f === 0) { p.disc(o, o, 3.6, c('cyan', 4)); p.disc(o, o, 2.4, c('cyan', 5)); } // white-hot muzzle bloom
      if (f < 2) p.outline(c('cyan', 1));
    }, false, true, { 0: 'active' })) });
    anims['a' + i] = per;
  }
  return { name: 'muzzle_' + a, anims };
}

/** a small sprite facing +x (engine may rotate small projectiles in the low-res target per ART_SPEC). */
function proj(name: string, w: number, h: number, ms: number[], draw: Draw, loop = true): BakedSheet {
  return one(name, anim(w, h, w >> 1, h >> 1, ms, draw, loop, true));
}

function explosion(name: string, R: number, frames: number, ramp: string[]): BakedSheet {
  const S = R * 2 + 8, o = S / 2;
  const puffs = Array.from({ length: 9 }, (_, k) => ({ a: hash2(k, 1, R) * Math.PI * 2, d: 0.25 + hash2(k, 2, R) * 0.55, r: 0.32 + hash2(k, 3, R) * 0.22 }));
  return one(name, anim(S, S, o, o + 2, Array(frames).fill(60), (p, f) => {
    const t = f / (frames - 1);
    if (f === 0) { // flash: hot irregular core + spikes
      p.disc(o, o, R * 0.32, ramp[3]); p.disc(o, o, R * 0.2, c('ember', 7));
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.3; p.line(o, o, o + Math.cos(a) * R * 0.6, o + Math.sin(a) * R * 0.5, ramp[2]); }
      return;
    }
    const grow = Math.pow(Math.min(1, t * 1.6), 0.6);
    const rise = t * R * 0.35;
    for (const q of puffs) {
      const x = o + Math.cos(q.a) * q.d * R * grow, y = o + Math.sin(q.a) * q.d * R * grow * 0.8 - rise * (1 - q.d);
      const r = q.r * R * (0.7 + grow * 0.5) * (t > 0.6 ? 1 - (t - 0.6) : 1);
      if (t < 0.5) { p.disc(x, y, r, ramp[1]); p.disc(x - r * 0.25, y - r * 0.25, r * 0.65, ramp[2]); if (t < 0.3) p.disc(x - r * 0.3, y - r * 0.3, r * 0.3, ramp[3]); }
      else { p.disc(x, y, r, t > 0.8 ? c('ink', 2) : c('ink', 3)); p.disc(x - r * 0.3, y - r * 0.3, r * 0.5, t > 0.8 ? c('ink', 3) : c('steel', 0)); if (t < 0.7) p.px(x, y + r * 0.4, ramp[1]); }
    }
    if (t < 0.5) p.outline(ramp[0]);
  }));
}

function afterimageFire(): BakedSheet {
  // cyan dash-through-fire ghost (silhouette of a hooded runner), fades over 3 frames via ordered dither
  const g = ['....##....', '...####...', '..######..', '..######..', '...####...', '..######..', '.########.', '.#########', '..########', '...######.', '...##..##.', '..##....##'];
  return one('afterimage_fire', anim(24, 30, 12, 26, [50, 60, 70], (p, f) => {
    g.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch !== '#') return;
      for (let yy = 0; yy < 2; yy++) for (let xx = 0; xx < 2; xx++) {
        const x = 2 + i * 2 + xx, y = 2 + j * 2 + yy;
        if (((x + y * 3) % 4) < f) continue;
        p.px(x, y, j < 4 ? c('cyan', 4) : c('cyan', 3 - (f > 1 ? 1 : 0)));
      }
    }));
  }));
}

const BUILDERS: Record<string, () => BakedSheet | null> = {
  spark_normal: () => burst('spark_normal', 9, 11, [c('ember', 4), c('ember', 5), c('ember', 6), c('ember', 7)], 4, 2, true),
  spark_crit: () => burst('spark_crit', 10, 11, [c('cyan', 3), c('cyan', 4), c('ember', 6), c('ember', 7)], 5, 2, true),
  spark_heavy: () => burst('spark_heavy', 12, 14, [c('ember', 3), c('ember', 5), c('ember', 6), c('ember', 7)], 6, 2, true),
  dust_step: () => dust('dust_step', 4, 4),
  dust_dash: () => dust('dust_dash', 7, 5),
  dust_land: () => dust('dust_land', 10, 5),
  death_burst: () => burst('death_burst', 18, 16, [c('bone', 1), c('ember', 4), c('ember', 6), c('ember', 7)], 8, 2, false),
  proj_ember_wave: emberWave,
  proj_slag_glob: slagGlob,
  spawn_portal: spawnPortal,
  ...Object.fromEntries((['carbine', 'scatter', 'rail', 'launcher', 'arc'] as GunA[]).map((a) => ['muzzle_' + a, () => muzzleSheet(a)])),
  proj_bullet: () => proj('proj_bullet', 18, 7, [60], (p) => { p.rect(1, 3, 10, 1, c('cyan', 2)); p.rect(4, 2, 12, 3, c('cyan', 3)); p.rect(8, 2, 8, 3, c('cyan', 4)); p.rect(10, 3, 7, 1, c('cyan', 5)); p.px(16, 3, c('cyan', 5)); }),
  proj_pellet: () => proj('proj_pellet', 10, 6, [60], (p) => { p.rect(0, 2, 5, 2, c('cyan', 3)); p.rect(4, 2, 4, 2, c('cyan', 4)); p.rect(6, 2, 3, 2, c('cyan', 5)); p.px(9, 2, c('cyan', 5)); }),
  proj_slug: () => proj('proj_slug', 12, 7, [60, 60], (p, f) => { p.ellipse(7, 3.5, 3.5, 2.2, c('cyan', 4)); p.ellipse(8, 3.5, 2, 1.2, c('cyan', 5)); p.line(0, 3, 4, 3, f ? c('cyan', 2) : c('cyan', 3)); }),
  rail_beam: () => proj('rail_beam', 16, 9, [40, 40, 40], (p, f) => { for (let x = 0; x < 16; x++) { const w = 2 + ((x + f * 3) % 6 < 3 ? 1 : 0); for (let y = -w; y <= w; y++) p.px(x, 4 + y, Math.abs(y) < 1 ? c('cyan', 5) : Math.abs(y) < 2 ? c('cyan', 4) : c('cyan', 2)); } }),
  arc_beam: () => proj('arc_beam', 16, 11, [40, 40, 40], (p, f) => { let y = 5; for (let x = 0; x < 16; x++) { const ny = Math.max(2, Math.min(8, y + Math.round((hash2(x, f, 31) - 0.5) * 2.6))); p.line(x, y, x + 1, ny, c('cyan', 4)); p.px(x, ny, c('cyan', 5)); y = ny; } }),
  arc_chain: () => proj('arc_chain', 16, 9, [35, 35, 35], (p, f) => { let y = 4; for (let x = 0; x < 16; x++) { const ny = 4 + Math.round((hash2(x >> 1, f, 17) - 0.5) * 5); p.line(x, y, x + 1, ny, c('cyan', 3)); y = ny; } }),
  proj_grenade: () => proj('proj_grenade', 9, 9, [70, 70, 70, 70], (p, f) => { p.disc(4.5, 4.5, 3, c('ink', 3)); p.disc(4, 4, 1.8, c('steel', 1)); const a = (f / 4) * Math.PI * 2; p.px(4.5 + Math.cos(a) * 2, 4.5 + Math.sin(a) * 2, c('cyan', 5)); p.outline(c('ink', 0)); }),
  shell_casing: () => proj('shell_casing', 5, 5, [50, 50, 50, 50], (p, f) => { const v = [[0, 2, 3, 2], [1, 1, 3, 3], [2, 0, 2, 3], [1, 3, 3, 1]][f]; p.line(v[0], v[1], v[2], v[3], c('ember', 4)); p.px(v[2], v[3], c('ember', 6)); }, true),
  scorch: () => one('scorch', anim(14, 8, 7, 4, [1000], (p) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 14; x++) { const d = Math.hypot((x + 0.5 - 7) / 6.5, (y + 0.5 - 4) / 3.5); if (d < 1 && hash2(x, y, 5) > d * 0.7) p.px(x, y, d < 0.5 ? c('ink', 0) : c('ink', 1)); } }, false, false)),
  explosion_small: () => explosion('explosion_small', 12, 6, [c('ember', 3), c('ember', 5), c('ember', 6), c('ember', 7)]),
  explosion_large: () => explosion('explosion_large', 22, 8, [c('ember', 3), c('ember', 5), c('ember', 6), c('ember', 7)]),
  vent_steam: () => one('vent_steam', anim(20, 28, 10, 24, [70, 70, 80, 90, 100, 110], (p, f) => {
    for (let k = 0; k < 5; k++) { const y = 22 - f * 3 - k * 3 - hash2(k, 1, 4) * 2, x = 10 + Math.sin(k * 2.1 + f * 0.6) * 3, r = 1.4 + f * 0.45 + k * 0.2; if (y < 2) continue; p.disc(x, y, r, f > 3 ? c('steel', 2) : c('steel', 3)); p.disc(x - r * 0.3, y - r * 0.35, r * 0.5, c('steel', 4)); }
  }, false, false)),
  core_burst: () => one('core_burst', anim(64, 48, 32, 30, [50, 50, 60, 60, 70, 80, 90], (p, f) => {
    const R = 5 + f * 4.2;
    for (let k = 0; k < 96; k++) { const a = (k / 96) * Math.PI * 2; if (f > 3 && (k + f) % 5 === 0) continue; p.px(32 + Math.cos(a) * R, 30 + Math.sin(a) * R * 0.55, f < 3 ? c('cyan', 5) : c('cyan', 3)); p.px(32 + Math.cos(a) * (R - 1), 30 + Math.sin(a) * (R - 1) * 0.55, c('cyan', 2)); }
    if (f < 3) p.ellipse(32, 30, 5 - f, (5 - f) * 0.6, c('cyan', 5));
    for (let k = 0; k < 10; k++) { const a = hash2(k, 2, 8) * Math.PI * 2, r = R * (0.5 + hash2(k, 3, 8) * 0.6); p.line(32 + Math.cos(a) * r, 30 - 6 + Math.sin(a) * r * 0.55 - f, 32 + Math.cos(a) * (r + 2), 30 - 6 + Math.sin(a) * (r + 2) * 0.55 - f, c('cyan', 4)); }
  }, false, true, { 1: 'active' })),
  afterimage_fire: afterimageFire,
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
