/**
 * Rook's gun overlay layer (Direction v2). One sheet per archetype + tier: getGunSheet(arch, tier) / name 'gun_<arch>_t<tier>'.
 * Natively rasterised at 16 aim angles (no runtime rotation). Anims (facing 'side' only, never mirror):
 *   'a<i>'  hold, 1 frame                 i = round(aim / (2PI/16)) mod 16 (0 = +x, y down)
 *   'f<i>'  fire recoil, 3 frames (40/50/60 ms), 'active' on frame 0 (spawn muzzle flash + projectile then)
 *   'c<i>'  alt-fire charge, 2-frame loop (core glow pulses)
 * Origin (ox, oy) = the two-handed grip pivot. Engine draws it at ROOK_HAND_ANCHOR[facing] (mirror x when the body is mirrored),
 * behind the body when sin(aim) < -0.35. Muzzle position = pivot + (cos, sin)(aim) * GUN_MUZZLE[arch].
 * Guns aimed left are flipped across their own axis so they are never upside-down.
 */
import type { BakedAnim, BakedSheet, Facing } from '@/shared/types';
import { PixelCanvas } from '@/art/core/pixel';
import { c } from '@/art/core/palette';

export type GunArch = 'carbine' | 'scatter' | 'rail' | 'launcher' | 'arc';
export const GUN_ARCHES: GunArch[] = ['carbine', 'scatter', 'rail', 'launcher', 'arc'];
export const GUN_DIRS = 16;
const S = 44, O = 22;

type MatId = 'body' | 'ceramic' | 'steel' | 'core' | 'dark';
const RAMP: Record<MatId, string[]> = {
  body: [c('ink', 2), c('ink', 3), c('steel', 0)],
  dark: [c('ink', 1), c('ink', 2), c('ink', 3)],
  ceramic: [c('bone', 3), c('bone', 4), c('bone', 5)],
  steel: [c('steel', 1), c('steel', 2), c('steel', 3)],
  core: [c('cyan', 3), c('cyan', 4), c('cyan', 5)],
};
/** rect in gun space: x along barrel from grip (px), y across (+ = underside), w, h */
type Part = [MatId, number, number, number, number];

/** px from the grip pivot to the muzzle, per archetype (tier 1 adds muzzle devices: +1) */
export const GUN_MUZZLE: Record<GunArch, number> = { carbine: 15, scatter: 13, rail: 20, launcher: 11, arc: 13 };

function parts(a: GunArch, tier: number): Part[] {
  const t = tier >= 1;
  switch (a) {
    case 'carbine': return [
      ['body', -6, -1, 6, 3], ['dark', -6, 2, 2, 1],             // stock
      ['body', 0, -2, 8, 4],                                       // receiver
      ['dark', 2, 2, 3, 4],                                        // magazine
      ['ceramic', 7, -1, 5, 3],                                    // handguard
      ['steel', 12, -1, 3, 2],                                     // barrel
      ['core', 3, -1, 3, 1],                                       // core window
      ...(t ? [['body', 2, -4, 5, 2], ['core', 6, -4, 1, 1], ['steel', 15, -2, 2, 3]] as Part[] : []),
    ];
    case 'scatter': return [
      ['body', -5, -1, 5, 3],
      ['body', 0, -3, 7, 6],
      ['steel', 7, -2, 6, 2], ['steel', 7, 0, 6, 2],              // twin barrels
      ['ceramic', 6, 2, 5, 2],                                     // pump
      ['core', 2, -2, 3, 2],
      ...(t ? [['dark', 1, 3, 4, 3], ['ceramic', 7, -4, 6, 1], ['core', 2, 4, 2, 1]] as Part[] : []),
    ];
    case 'rail': return [
      ['body', -7, -1, 7, 3], ['ceramic', -7, -1, 2, 3],
      ['body', 0, -2, 7, 4],
      ['steel', 7, -2, 13, 1], ['steel', 7, 1, 13, 1],             // twin rails
      ['core', 8, -1, 11, 2],                                      // charged gap
      ['dark', 2, -4, 6, 2], ['core', 7, -4, 1, 1],                // scope
      ...(t ? [['ceramic', 9, -3, 2, 6], ['ceramic', 14, -3, 2, 6], ['dark', 1, 2, 3, 3]] as Part[] : []),
    ];
    case 'launcher': return [
      ['body', -4, -1, 4, 3],
      ['dark', 0, -3, 5, 7],                                       // drum
      ['ceramic', 1, -2, 3, 5], ['core', 2, 0, 1, 1],
      ['body', 5, -3, 6, 6],                                       // tube
      ['steel', 10, -3, 1, 6],
      ...(t ? [['ceramic', 5, -5, 5, 2], ['core', 8, -5, 1, 1], ['dark', 2, 4, 2, 3]] as Part[] : []),
    ];
    case 'arc': return [
      ['body', -4, -1, 4, 3],
      ['body', 0, -2, 9, 4],
      ['core', 2, -2, 1, 4], ['core', 5, -2, 1, 4],                // coil rings
      ['steel', 9, -3, 4, 1], ['steel', 9, 2, 4, 1],               // emitter prongs
      ['core', 12, -1, 1, 2],
      ...(t ? [['core', 8, -2, 1, 4], ['ceramic', 0, -4, 7, 2], ['dark', -2, 2, 3, 3]] as Part[] : []),
    ];
  }
}

function drawGun(a: GunArch, tier: number, ang: number, recoil: number, glow: number, scale = 1, size = S): { body: PixelCanvas; emi: PixelCanvas } {
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const flip = ca < -0.01 ? -1 : 1;
  const W = size, H = size, OC = size / 2 - (scale > 1 ? 4 : 0);
  const mat: (MatId | null)[] = new Array(W * H).fill(null);
  const gxs = new Float32Array(W * H), gys = new Float32Array(W * H);
  const ps = parts(a, tier);
  // inverse-map each screen pixel into gun space (crisp native rotation)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - OC) / scale, dy = (y + 0.5 - size / 2) / scale;
      const gx = dx * ca + dy * sa + recoil, gy = (-dx * sa + dy * ca) * flip;
      for (let k = ps.length - 1; k >= 0; k--) {
        const [m, px, py, pw, ph] = ps[k];
        if (gx >= px && gx < px + pw && gy >= py && gy < py + ph) { mat[y * W + x] = m; gxs[y * W + x] = gx - px; gys[y * W + x] = gy - py; break; }
      }
    }
  const body = new PixelCanvas(W, H), emi = new PixelCanvas(W, H);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? null : mat[y * W + x]);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const m = at(x, y);
      if (!m) continue;
      // edge shading: light where the upper/left neighbour is a different material or empty, shadow on the lower edge
      let t = 1;
      if (at(x, y - 1) !== m || at(x - 1, y) !== m) t = 2;
      else if (at(x, y + 1) !== m) t = 0;
      if (m === 'core') t = glow > 0.5 ? 2 : t === 0 ? 0 : 1;
      let hex = RAMP[m][t];
      const lx = Math.floor(gxs[y * W + x]), ly = Math.floor(gys[y * W + x]);
      const interior = t === 1;
      // material detail (round 2): panel seams on charcoal bodies, vent slots on ceramic, specular top edge on metal
      if (m === 'body' && interior && lx % 4 === 3) hex = c('ink', 1);
      if (m === 'body' && t === 2) hex = c('steel', 1);
      if (m === 'ceramic' && interior && lx % 2 === 1) hex = c('bone', 2);
      if (m === 'steel' && t === 2 && lx % 3 === 0) hex = c('steel', 4);
      if (m === 'dark' && t === 2) hex = c('ink', 4);
      body.px(x, y, hex);
      if (m === 'core') emi.px(x, y, hex);
    }
  body.outline(c('ink', 0));
  return { body, emi };
}

const cache = new Map<string, BakedSheet>();

export function gunSheetName(a: GunArch, tier: number) { return `gun_${a}_t${tier}`; }

export function getGunSheet(a: GunArch, tier = 0): BakedSheet {
  const name = gunSheetName(a, tier);
  const hit = cache.get(name);
  if (hit) return hit;
  const anims: BakedSheet['anims'] = {};
  const mk = (ang: number, frames: Array<[number, number]>, ms: number[], loop: boolean, events?: Record<number, string>): BakedAnim => {
    const fr: HTMLCanvasElement[] = [], em: HTMLCanvasElement[] = [];
    for (const [rec, glow] of frames) { const g = drawGun(a, tier, ang, rec, glow); fr.push(g.body.toCanvas()); em.push(g.emi.toCanvas()); }
    return { frames: fr, emissive: em, durations: ms, ox: O, oy: O, loop, events };
  };
  for (let i = 0; i < GUN_DIRS; i++) {
    const ang = (i / GUN_DIRS) * Math.PI * 2;
    const lazy = (key: string, f: () => BakedAnim) => {
      let v: BakedAnim | null = null;
      const per: Partial<Record<Facing, BakedAnim>> = {};
      Object.defineProperty(per, 'side', { enumerable: true, get: () => (v ??= f()) });
      anims[key + i] = per;
    };
    lazy('a', () => mk(ang, [[0, tier >= 1 ? 1 : 0]], [200], true));
    lazy('f', () => mk(ang, [[2.5, 1], [1.2, 0.6], [0, 0]], [40, 50, 60], false, { 0: 'active' }));
    lazy('c', () => mk(ang, [[0.5, 1], [0, 0.2]], [90, 90], true));
  }
  const s = { name, anims };
  cache.set(name, s);
  return s;
}

/** helper: index for an aim angle */
export function gunDirIndex(aimRad: number): number {
  return ((Math.round((aimRad / (Math.PI * 2)) * GUN_DIRS) % GUN_DIRS) + GUN_DIRS) % GUN_DIRS;
}

/**
 * Large weapon render icon for Armory/Forge UI: natively rasterised at 2x detail (not pixel-doubled), tilted 20° up,
 * returns { canvas, emissive } of size x size (default 48). Tier 1 shows attachments + a lit core.
 */
export function getWeaponIcon(a: GunArch, tier = 0, size = 48): { canvas: HTMLCanvasElement; emissive: HTMLCanvasElement } {
  const g = drawGun(a, tier, -0.35, 0, tier >= 1 ? 1 : 0, a === 'rail' ? 1.6 : 2, size);
  return { canvas: g.body.toCanvas(), emissive: g.emi.toCanvas() };
}
