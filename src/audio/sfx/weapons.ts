import type { SfxTable } from './types';
import { METAL, GLASS } from '../dsp/kit';

/**
 * Weapon identities
 *  blade  — bright metallic whoosh + ember crackle
 *  glaive — long airy sweep (+ faint airfoil whistle)
 *  maul   — heavy low whoomp + stone crunch
 *  coil   — electric snap/zap; rail = charged whine + crack
 *  fangs  — quick light swishes (alternating L/R)
 */
const swing = { bus: 'sfx' as const, max: 3, gap: 0.04, priority: 2 };

export const WEAPON_SFX: SfxTable = {
  // ------------------------------------------------------------------ blade
  blade_light: {
    ...swing, dur: 0.42, level: -20, variants: 4,
    build(k, v) {
      const r = k.room(0.35, 0.18, 0.8);
      const dir = v % 2 ? [5200, 2000] : [1900, 5600];
      r.whoosh({ t: 0, dur: 0.17, f: dir, q: 1.6, gain: 0.7, peakAt: 0.45, pan: v % 2 ? [0.3, -0.3] : [-0.3, 0.3] });
      r.whoosh({ t: 0.0, dur: 0.15, f: [600, 1400], q: 0.9, gain: 0.3, peakAt: 0.4, color: 'pink' });
      // thin metallic shing
      r.metal(0.05, k.j(2900, 0.06), 0.22, 0.05, GLASS);
      // ember crackle trail
      r.impulses({ t: 0.04, dur: 0.3, rate: 90, bp: 3200, q: 0.6, gain: 0.35, grain: [0.3, 1.2] });
    },
  },
  blade_heavy: {
    ...swing, dur: 0.75, level: -16, variants: 2,
    build(k) {
      const r = k.room(0.6, 0.25, 0.6);
      r.whoosh({ t: 0, dur: 0.34, f: [500, 3600, 1400], q: 1.2, gain: 0.8, peakAt: 0.5, pan: [-0.5, 0.5] });
      r.noise({ t: 0.05, dur: 0.42, color: 'pink', lp: [400, 1800, 500], gain: 0.5, a: 0.1, drive: 2.2 });
      r.metal(0.14, k.j(2200, 0.05), 0.4, 0.07, METAL);
      r.sub(0.12, 110, 50, 0.22, 0.5);
      r.impulses({ t: 0.1, dur: 0.55, rate: 160, bp: 2800, q: 0.5, gain: 0.45 });
    },
  },
  blade_charge: {
    bus: 'sfx', dur: 1.05, level: -24, variants: 1, max: 1, gap: 0.1, priority: 2, pj: 0.01,
    build(k) {
      k.noise({ t: 0, dur: 1.0, color: 'pink', bp: [400, 3200], q: 1.4, gain: 0.35, shape: 'swell' });
      k.tone({ t: 0, dur: 1.0, f: [260, 880], type: 'sawtooth', lp: [600, 3000], gain: 0.12, shape: 'swell', vib: { rate: 9, depth: 18 } });
      k.tone({ t: 0, dur: 1.0, f: [130, 220], type: 'triangle', gain: 0.2, shape: 'swell' });
      k.impulses({ t: 0, dur: 1.0, rate: 260, bp: 3500, q: 0.6, gain: 0.4, shape: 'rise' });
    },
  },
  blade_charge_full: {
    bus: 'sfx', dur: 0.75, level: -19, variants: 1, max: 1, priority: 3, pj: 0.005,
    build(k) {
      const r = k.room(0.6, 0.3, 0.9);
      r.click(0, 0.4, 5000);
      r.bell(0, 1760, 0.6, 0.16);
      r.tone({ t: 0, dur: 0.5, f: 2637, gain: 0.12 });
      r.noise({ t: 0, dur: 0.18, color: 'pink', lp: [3000, 800], gain: 0.3 });
      r.impulses({ t: 0, dur: 0.4, rate: 220, bp: 3500, gain: 0.4 });
    },
  },
  blade_special: {
    bus: 'sfx', dur: 1.0, level: -16, variants: 2, max: 2, priority: 3,
    build(k) {
      const r = k.room(0.8, 0.3, 0.6);
      r.whoosh({ t: 0, dur: 0.55, f: [300, 2800, 900], q: 0.9, gain: 0.8, peakAt: 0.35 });
      r.noise({ t: 0, dur: 0.6, color: 'pink', lp: [300, 2400, 600], gain: 0.6, a: 0.06, drive: 3 });
      r.tone({ t: 0, dur: 0.5, f: [300, 1200], type: 'sawtooth', lp: 2400, gain: 0.08, a: 0.05, vib: { rate: 14, depth: 30 } });
      r.sub(0, 120, 55, 0.25, 0.45);
      r.impulses({ t: 0.05, dur: 0.85, rate: 220, bp: 3000, q: 0.5, gain: 0.5 });
      r.metal(0.08, 1760, 0.4, 0.04, GLASS);
    },
  },
  // ------------------------------------------------------------------ glaive
  glaive_light: {
    ...swing, dur: 0.55, level: -20, variants: 4,
    build(k, v) {
      const r = k.room(0.5, 0.22, 0.6);
      const p = v % 2 ? [0.6, -0.6] : [-0.6, 0.6];
      r.whoosh({ t: 0, dur: 0.34, f: [450, k.j(2200), 800], q: 0.7, gain: 0.8, peakAt: 0.5, pan: p });
      r.whoosh({ t: 0.02, dur: 0.3, f: [1800, 4500, 2500], q: 1.5, gain: 0.25, peakAt: 0.55, pan: p });
      // airfoil whistle
      r.tone({ t: 0.04, dur: 0.28, f: [k.j(820), 1300, 900], type: 'sine', gain: 0.05, a: 0.1 });
    },
  },
  glaive_heavy: {
    ...swing, dur: 0.9, level: -17, variants: 2,
    build(k) {
      const r = k.room(0.6, 0.25, 0.6);
      // spinning: amplitude-modulated airy noise, rotation accelerates then settles
      r.noise({ t: 0, dur: 0.75, color: 'white', bp: [700, 2400, 1000], q: 0.8, gain: 0.7, a: 0.08, trem: { rate: [7, 13, 9], depth: 0.85 }, pan: [-0.6, 0.6, -0.4] });
      r.noise({ t: 0, dur: 0.75, color: 'pink', lp: [300, 700, 300], gain: 0.4, a: 0.1 });
      r.tone({ t: 0, dur: 0.7, f: [700, 1150, 800], gain: 0.05, a: 0.1, trem: { rate: [7, 13, 9], depth: 0.9 } });
      r.sub(0, 70, 50, 0.4, 0.25);
    },
  },
  glaive_charge: {
    bus: 'sfx', dur: 1.05, level: -24, variants: 1, max: 1, gap: 0.1, priority: 2, pj: 0.01,
    build(k) {
      k.noise({ t: 0, dur: 1.0, color: 'white', bp: [500, 2600], q: 1.0, gain: 0.5, shape: 'swell', trem: { rate: [3, 16], depth: 0.8 } });
      k.tone({ t: 0, dur: 1.0, f: [500, 1100], gain: 0.06, shape: 'swell' });
    },
  },
  glaive_charge_full: {
    bus: 'sfx', dur: 0.8, level: -19, variants: 1, max: 1, priority: 3, pj: 0.005,
    build(k) {
      const r = k.room(0.7, 0.35, 0.9);
      r.whoosh({ t: 0, dur: 0.2, f: [3000, 1200], q: 0.8, gain: 0.4, peakAt: 0.15 });
      r.metal(0, 1318.5, 0.65, 0.12, GLASS, undefined, 0.6);
      r.tone({ t: 0, dur: 0.55, f: 1975.5, gain: 0.09 });
    },
  },
  glaive_special: {
    bus: 'sfx', dur: 1.2, level: -17, variants: 2, max: 2, priority: 3,
    build(k) {
      const r = k.room(0.6, 0.2, 0.6);
      // thrown and returning: whirr with doppler out and back
      r.noise({ t: 0, dur: 1.05, color: 'white', bp: [2000, 900, 2200], q: 1.0, gain: 0.7, a: 0.03, trem: { rate: [16, 11, 16], depth: 0.9 }, pan: [0, 0.7, -0.2], shape: 'sus' });
      r.tone({ t: 0, dur: 1.05, f: [1200, 700, 1250], gain: 0.05, trem: { rate: [16, 11, 16], depth: 0.9 }, shape: 'sus' });
      r.whoosh({ t: 0, dur: 0.25, f: [600, 2500], q: 0.7, gain: 0.5 });
    },
  },
  // ------------------------------------------------------------------ maul
  maul_light: {
    ...swing, dur: 0.8, level: -17, variants: 3,
    build(k) {
      const r = k.room(0.6, 0.22, 0.35);
      // heavy low whoomp (slow attack)
      r.noise({ t: 0, dur: 0.3, color: 'pink', lp: [180, 650, 220], gain: 0.9, a: 0.12 });
      r.tone({ t: 0, dur: 0.28, f: [60, 85, 55], gain: 0.3, a: 0.1 });
      // ground crack: stone crunch + sub
      const tc = 0.2;
      r.sub(tc, 95, 34, 0.35, 0.9);
      r.click(tc, 0.5, 1200, 0.01);
      r.impulses({ t: tc, dur: 0.22, rate: 900, grain: [2, 9], bp: [1600, 700], q: 0.6, gain: 0.7 });
      r.noise({ t: tc, dur: 0.45, color: 'brown', lp: [900, 150], gain: 0.5 });
    },
  },
  maul_heavy: {
    ...swing, dur: 1.6, level: -13, variants: 2, priority: 3, stereo: true, duck: { db: -6, hold: 0.25, release: 0.6 },
    build(k) {
      const r = k.room(1.2, 0.3, 0.35);
      r.noise({ t: 0, dur: 0.4, color: 'pink', lp: [150, 900], gain: 0.7, a: 0.3, shape: 'swell' });
      const ti = 0.36;
      r.sub(ti, 80, 26, 0.7, 1.0);
      r.click(ti, 0.6, 900, 0.015);
      r.impulses({ t: ti, dur: 0.5, rate: 1200, grain: [2, 14], bp: [1400, 500], q: 0.5, gain: 0.9, pan: [-0.3, 0.3] });
      r.noise({ t: ti, dur: 1.1, color: 'brown', lp: [1200, 90], gain: 0.8, drive: 1.6 });
      // shockwave ring out
      r.whoosh({ t: ti, dur: 0.6, f: [200, 1600], q: 0.6, gain: 0.35, peakAt: 0.2 });
      r.impulses({ t: ti + 0.15, dur: 0.9, rate: 60, grain: [3, 10], lp: 2200, gain: 0.35, pan: [0.6, -0.6] });
    },
  },
  maul_charge: {
    bus: 'sfx', dur: 1.05, level: -23, variants: 1, max: 1, gap: 0.1, priority: 2, pj: 0.01,
    build(k) {
      k.tone({ t: 0, dur: 1.0, f: [42, 70], type: 'sawtooth', lp: [200, 700], gain: 0.4, shape: 'swell', drive: 2 });
      k.impulses({ t: 0, dur: 1.0, rate: 350, grain: [2, 7], bp: 900, q: 0.6, gain: 0.5, shape: 'rise' });
      k.tone({ t: 0, dur: 1.0, f: [180, 420], type: 'triangle', gain: 0.08, shape: 'swell' });
    },
  },
  maul_charge_full: {
    bus: 'sfx', dur: 0.9, level: -18, variants: 1, max: 1, priority: 3, pj: 0.005,
    build(k) {
      const r = k.room(0.7, 0.3, 0.5);
      r.metal(0, 330, 0.8, 0.22, METAL, undefined, 0.75);
      r.sub(0, 90, 45, 0.25, 0.6);
      r.click(0, 0.4, 2000);
    },
  },
  maul_special: {
    bus: 'sfx', dur: 1.8, level: -15, variants: 1, max: 2, priority: 3, stereo: true, duck: { db: -5, hold: 0.4, release: 0.8 },
    build(k) {
      const r = k.room(1.4, 0.35, 0.4);
      // gravity well: descending FM "wub" + inward-sucking swell
      r.tone({ t: 0, dur: 1.5, f: [240, 38], type: 'sine', gain: 0.6, a: 0.02, fm: { ratio: 0.5, index: [2, 0.3] } });
      r.noise({ t: 0, dur: 0.7, color: 'white', bp: [5000, 400], q: 1.2, gain: 0.5, shape: 'swell', pan: [-0.6, 0.6] });
      r.tone({ t: 0.6, dur: 1.1, f: [55, 30], type: 'triangle', gain: 0.5, a: 0.05, trem: { rate: [4, 9], depth: 0.6 } });
      r.noise({ t: 0.6, dur: 1.0, color: 'brown', lp: 300, gain: 0.5, a: 0.05, trem: { rate: [4, 9], depth: 0.6 } });
    },
  },
  // ------------------------------------------------------------------ coil
  coil_light: {
    ...swing, dur: 0.16, level: -21, variants: 4, max: 4, gap: 0.025,
    build(k) {
      // muzzle snap: mechanical click + electric crack + square zap
      k.click(0, 0.6, 4500, 0.003);
      k.tone({ t: 0, dur: 0.07, f: [k.j(1800, 0.08), 320], type: 'square', bp: 1800, q: 0.8, gain: 0.35 });
      k.noise({ t: 0, dur: 0.04, hp: 3000, gain: 0.4 });
      k.tone({ t: 0, dur: 0.05, f: 120, type: 'sawtooth', drive: 4, lp: 2500, gain: 0.15 });
    },
  },
  coil_shot: {
    bus: 'sfx', dur: 0.22, level: -23, variants: 4, max: 4, gap: 0.025, priority: 1,
    build(k) {
      // plasma bolt zip
      k.tone({ t: 0, dur: 0.16, f: [k.j(2600, 0.1), 900], type: 'sawtooth', bp: [3000, 1100], q: 2, gain: 0.35, vib: { rate: 60, depth: 60 } });
      k.noise({ t: 0, dur: 0.12, bp: [6000, 2500], q: 1.5, gain: 0.25 });
      k.impulses({ t: 0, dur: 0.15, rate: 250, hp: 4000, gain: 0.3, grain: [0.2, 0.6] });
    },
  },
  coil_heavy: {
    ...swing, dur: 0.75, level: -14, variants: 2, priority: 3, duck: { db: -4, hold: 0.12, release: 0.4 },
    build(k) {
      const r = k.room(0.6, 0.25, 0.8);
      r.click(0, 0.8, 3000, 0.004);
      r.noise({ t: 0, dur: 0.05, hp: 1500, gain: 0.9, drive: 3 });
      r.sub(0, 160, 45, 0.25, 0.8);
      r.tone({ t: 0, dur: 0.12, f: [3500, 600], type: 'square', bp: 2000, q: 0.7, gain: 0.3 });
      r.impulses({ t: 0.02, dur: 0.6, rate: 300, hp: 3000, gain: 0.45, grain: [0.2, 0.8] });
      r.tone({ t: 0, dur: 0.4, f: 60, type: 'sawtooth', drive: 5, lp: [3000, 300], gain: 0.15 });
    },
  },
  coil_rail: {
    bus: 'sfx', dur: 0.8, level: -15, variants: 2, max: 2, gap: 0.05, priority: 3,
    build(k) {
      const r = k.room(0.7, 0.3, 0.8);
      // charged whine → crack → zing tail
      r.tone({ t: 0, dur: 0.12, f: [900, 4200], type: 'sawtooth', bp: [1200, 4500], q: 3, gain: 0.25, shape: 'swell' });
      r.click(0.12, 0.9, 2500, 0.004);
      r.noise({ t: 0.12, dur: 0.08, hp: 1200, gain: 0.8, drive: 4 });
      r.sub(0.12, 130, 40, 0.2, 0.6);
      r.tone({ t: 0.12, dur: 0.55, f: [5200, 3800], type: 'sine', gain: 0.08, vib: { rate: 45, depth: 40 } });
      r.impulses({ t: 0.12, dur: 0.5, rate: 250, hp: 3500, gain: 0.35 });
    },
  },
  coil_charge: {
    bus: 'sfx', dur: 1.05, level: -23, variants: 1, max: 1, gap: 0.1, priority: 2, pj: 0.01,
    build(k) {
      k.tone({ t: 0, dur: 1.0, f: [500, 3400], type: 'sawtooth', bp: [700, 3600], q: 4, gain: 0.25, shape: 'swell', vib: { rate: 30, depth: 25 } });
      k.tone({ t: 0, dur: 1.0, f: [100, 140], type: 'square', lp: 600, gain: 0.12, shape: 'swell' });
      k.impulses({ t: 0, dur: 1.0, rate: 180, hp: 3500, gain: 0.3, shape: 'rise' });
    },
  },
  coil_charge_full: {
    bus: 'sfx', dur: 0.6, level: -19, variants: 1, max: 1, priority: 3, pj: 0.005,
    build(k) {
      const r = k.room(0.5, 0.3, 0.9);
      r.tone({ t: 0, dur: 0.5, f: 3520, gain: 0.15, vib: { rate: 40, depth: 25 } });
      r.tone({ t: 0, dur: 0.4, f: 1760, type: 'square', lp: 4000, gain: 0.06 });
      r.click(0, 0.4, 5000);
      r.impulses({ t: 0, dur: 0.3, rate: 300, hp: 4000, gain: 0.35 });
    },
  },
  coil_special: {
    bus: 'sfx', dur: 1.0, level: -17, variants: 2, max: 2, priority: 3,
    build(k) {
      const r = k.room(0.6, 0.25, 0.8);
      // arc mine deploy: clack, hum, crackling arcs
      r.click(0, 0.6, 2500, 0.006);
      r.metal(0, 900, 0.2, 0.08, METAL);
      r.tone({ t: 0.05, dur: 0.85, f: [90, 120], type: 'sawtooth', lp: 900, gain: 0.25, a: 0.05, trem: { rate: 50, depth: 0.5 } });
      r.impulses({ t: 0.05, dur: 0.85, rate: 120, grain: [0.5, 4], hp: 2500, gain: 0.5, shape: 'flat' });
      r.tone({ t: 0.05, dur: 0.4, f: [1200, 2400], type: 'square', bp: 2000, q: 2, gain: 0.08 });
    },
  },
  // ------------------------------------------------------------------ fangs
  fangs_light: {
    ...swing, dur: 0.18, level: -22, variants: 4, max: 4, gap: 0.03,
    build(k, v) {
      const p = v % 2 ? 0.45 : -0.45;
      k.whoosh({ t: 0, dur: 0.09, f: [2400, k.j(6200, 0.1)], q: 1.4, gain: 0.7, peakAt: 0.5, pan: p, hp: 1200 });
      k.tone({ t: 0.045, dur: 0.06, f: k.j(6200, 0.05), gain: 0.04 });
      k.click(0.04, 0.12, 7000, 0.002);
    },
  },
  fangs_heavy: {
    ...swing, dur: 0.5, level: -18, variants: 2,
    build(k) {
      const r = k.room(0.4, 0.2, 0.8);
      r.whoosh({ t: 0, dur: 0.2, f: [900, 4500], q: 0.8, gain: 0.7, peakAt: 0.6 });
      // sharp metal shink scrape
      r.noise({ t: 0.12, dur: 0.22, bp: [4800, 7000], q: 5, gain: 0.5, a: 0.003 });
      r.metal(0.12, 3800, 0.25, 0.05, GLASS);
      r.whoosh({ t: 0.08, dur: 0.25, f: [400, 1200], q: 0.6, gain: 0.3, color: 'pink' });
    },
  },
  fangs_charge: {
    bus: 'sfx', dur: 0.9, level: -25, variants: 1, max: 1, gap: 0.1, priority: 2, pj: 0.01,
    build(k) {
      k.noise({ t: 0, dur: 0.85, bp: [2500, 6500], q: 2, gain: 0.4, shape: 'swell' });
      k.tone({ t: 0, dur: 0.85, f: [3000, 5200], gain: 0.05, shape: 'swell', trem: { rate: [8, 24], depth: 0.8 } });
    },
  },
  fangs_charge_full: {
    bus: 'sfx', dur: 0.5, level: -20, variants: 1, max: 1, priority: 3, pj: 0.005,
    build(k) {
      const r = k.room(0.4, 0.3, 0.9);
      r.metal(0, 3136, 0.3, 0.1, GLASS);
      r.metal(0.07, 4186, 0.35, 0.09, GLASS);
      r.click(0, 0.3, 6000);
      r.click(0.07, 0.3, 6000);
    },
  },
  fangs_special: {
    bus: 'sfx', dur: 0.9, level: -17, variants: 2, max: 1, priority: 3,
    build(k) {
      const r = k.room(0.5, 0.25, 0.8);
      // blade dance: 7 rapid alternating cuts + shimmer
      for (let i = 0; i < 7; i++) {
        const t = i * 0.075 + k.r(0, 0.01);
        r.whoosh({ t, dur: 0.08, f: [2200, k.j(6000, 0.1)], q: 1.3, gain: 0.55, peakAt: 0.5, pan: i % 2 ? 0.6 : -0.6, hp: 1200 });
      }
      r.noise({ t: 0, dur: 0.6, bp: [3000, 8000], q: 1.0, gain: 0.12, a: 0.05 });
      r.tone({ t: 0.48, dur: 0.35, f: 2637, gain: 0.08 });
    },
  },
};
