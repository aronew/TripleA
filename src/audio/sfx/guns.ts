import type { SfxTable } from './types';
import { METAL, PLATE, GLASS, mtof } from '../dsp/kit';

/**
 * Twin-stick firearms (DIRECTION v2). Identity per gun:
 *  carbine  — tight mid "chk-pow", short slap tail; 6 variants, mid-heavy, no harsh highs (sustained-fire safe)
 *  scatter  — wide broadband boom + pellet spray crackle + sub; slug = narrower crack + deep thump
 *  rail     — glassy crack + metallic zing ring; beam = crack + sustained ionised hiss
 *  launcher — hollow tube "thoonk" + mechanical clack; detonation = fiery burst + ember crackle
 *  arc      — buzzing electrical beam chunk (re-triggered while held) + crackle
 */
const gun = { bus: 'sfx' as const, priority: 3 };

export const GUN_SFX: SfxTable = {
  carbine_fire: {
    ...gun, dur: 0.32, level: -22, variants: 6, max: 3, gap: 0.045, pj: 0.04,
    build(k) {
      const r = k.room(0.25, 0.14, 0.4);
      r.click(0, 0.5, 2500, 0.003);
      r.noise({ t: 0, dur: 0.07, color: 'pink', lp: [k.j(3200, 0.15), 700], gain: 0.8, drive: 2.5 });
      r.sub(0, k.j(150, 0.08), 70, 0.07, 0.7);
      r.tone({ t: 0, dur: 0.05, f: [k.j(420, 0.1), 180], type: 'triangle', gain: 0.25 });
      r.click(0.035, 0.05, 3000, 0.002); // bolt cycle tick (kept soft: sustained-fire fatigue)
    },
  },
  carbine_alt: {
    ...gun, dur: 0.5, level: -16, variants: 3, max: 2, gap: 0.15, pj: 0.02,
    build(k) {
      const r = k.room(0.35, 0.18, 0.4);
      for (let i = 0; i < 3; i++) {
        const t = i * 0.065;
        r.click(t, 0.55, 2200, 0.003);
        r.noise({ t, dur: 0.08, color: 'pink', lp: [3600 - i * 300, 600], gain: 0.85, drive: 3 });
        r.sub(t, 170 - i * 10, 60, 0.09, 0.85);
      }
      r.metal(0.14, 760, 0.18, 0.04, PLATE);
    },
  },
  scatter_fire: {
    ...gun, dur: 0.75, level: -14, variants: 4, max: 2, gap: 0.12, pj: 0.03, duck: { db: -3, hold: 0.08, release: 0.3 },
    build(k) {
      const r = k.room(0.5, 0.2, 0.35);
      r.click(0, 0.7, 1500, 0.006);
      r.sub(0, 120, 38, 0.24, 1.0);
      r.noise({ t: 0, dur: 0.16, color: 'white', lp: [6000, 900], gain: 0.8, drive: 3, pan: [-0.2, 0.2] });
      r.noise({ t: 0, dur: 0.3, color: 'brown', lp: [1200, 150], gain: 0.6 });
      r.impulses({ t: 0.01, dur: 0.18, rate: 700, grain: [0.5, 2], bp: 2800, q: 0.5, gain: 0.5 }); // pellet spray
      // pump rack
      r.click(0.36, 0.25, 1800, 0.008);
      r.metal(0.36, 420, 0.1, 0.05, PLATE);
      r.click(0.43, 0.25, 2200, 0.006);
    },
  },
  scatter_alt: {
    ...gun, dur: 0.7, level: -14, variants: 3, max: 2, gap: 0.15, pj: 0.025, duck: { db: -3, hold: 0.08, release: 0.3 },
    build(k) {
      const r = k.room(0.5, 0.2, 0.4);
      r.click(0, 0.8, 2000, 0.005);
      r.sub(0, 100, 30, 0.3, 1.0);
      r.noise({ t: 0, dur: 0.1, color: 'pink', bp: 1400, q: 0.8, gain: 0.9, drive: 4 });
      r.whoosh({ t: 0.02, dur: 0.25, f: [3000, 900], q: 2, gain: 0.25, peakAt: 0.15 }); // slug whizz
    },
  },
  rail_fire: {
    ...gun, dur: 0.8, level: -15, variants: 4, max: 2, gap: 0.1, pj: 0.02,
    build(k) {
      const r = k.room(0.6, 0.22, 0.8);
      r.click(0, 0.8, 3500, 0.003);
      r.noise({ t: 0, dur: 0.05, hp: 1800, gain: 0.8, drive: 3 });
      r.sub(0, 140, 45, 0.18, 0.8);
      r.metal(0.005, k.j(1850, 0.03), 0.55, 0.09, GLASS, undefined, 0.6);
      r.tone({ t: 0.005, dur: 0.4, f: [4200, 3300], gain: 0.05, vib: { rate: 38, depth: 30 } });
    },
  },
  rail_charge: {
    ...gun, dur: 1.25, level: -22, variants: 1, max: 1, gap: 0.15, pj: 0.005,
    build(k) {
      k.tone({ t: 0, dur: 1.2, f: [300, 2600], type: 'sawtooth', bp: [500, 3000], q: 5, gain: 0.25, shape: 'swell', vib: { rate: 14, depth: 20 } });
      k.tone({ t: 0, dur: 1.2, f: [75, 110], type: 'square', lp: 500, gain: 0.15, shape: 'swell' });
      k.impulses({ t: 0.3, dur: 0.9, rate: 150, hp: 4000, gain: 0.25, shape: 'rise' });
    },
  },
  rail_beam: {
    ...gun, dur: 1.3, level: -12, variants: 2, max: 1, gap: 0.2, pj: 0.01, priority: 4, duck: { db: -5, hold: 0.2, release: 0.5 },
    build(k) {
      const r = k.room(1.0, 0.25, 0.7);
      r.click(0, 0.9, 2500, 0.005);
      r.noise({ t: 0, dur: 0.1, hp: 900, gain: 1.0, drive: 4 });
      r.sub(0, 110, 30, 0.4, 1.0);
      r.noise({ t: 0.02, dur: 0.7, bp: [5000, 2500], q: 1.2, gain: 0.35, shape: 'sus', trem: { rate: 40, depth: 0.3 } });
      r.tone({ t: 0.02, dur: 0.7, f: [880, 660], type: 'sawtooth', lp: 3000, gain: 0.08, shape: 'sus' });
      r.metal(0.01, 1240, 0.9, 0.07, GLASS);
    },
  },
  launcher_fire: {
    ...gun, dur: 0.6, level: -17, variants: 3, max: 2, gap: 0.12, pj: 0.03,
    build(k) {
      const r = k.room(0.4, 0.18, 0.35);
      // hollow tube resonance
      r.noise({ t: 0, dur: 0.14, color: 'pink', bp: k.j(190, 0.05), q: 4, gain: 1.2 });
      r.tone({ t: 0, dur: 0.12, f: [210, 130], gain: 0.5 });
      r.click(0, 0.4, 1200, 0.008);
      r.noise({ t: 0.01, dur: 0.2, color: 'pink', lp: [1500, 300], gain: 0.3 });
      r.click(0.28, 0.25, 2200, 0.006); // breech clack
      r.metal(0.28, 600, 0.1, 0.04, PLATE);
    },
  },
  launcher_detonate: {
    ...gun, dur: 1.2, level: -12, variants: 3, max: 3, gap: 0.05, priority: 4, duck: { db: -5, hold: 0.12, release: 0.5 },
    build(k) {
      const r = k.room(0.8, 0.22, 0.45);
      r.click(0, 0.7, 1500, 0.008);
      r.sub(0, 110, 32, 0.45, 1.0);
      r.noise({ t: 0, dur: 0.5, color: 'pink', lp: [4500, 250], gain: 0.85, drive: 2.5 });
      r.noise({ t: 0.04, dur: 0.6, color: 'pink', lp: [400, 2000, 500], gain: 0.4, a: 0.08 }); // fire bloom
      r.impulses({ t: 0.02, dur: 0.95, rate: 320, bp: 3000, q: 0.5, gain: 0.55 });
    },
  },
  arc_fire: {
    ...gun, dur: 0.3, level: -20, variants: 4, max: 2, gap: 0.07, pj: 0.03,
    build(k) {
      // one chunk of the held beam: 90 Hz buzz with harmonics through a moving band + crackle
      k.tone({ t: 0, dur: 0.26, f: k.j(92, 0.04), type: 'sawtooth', drive: 5, bp: [k.j(1800), 2600], q: 1, lp: 4500, gain: 0.35, a: 0.015, shape: 'sus' });
      k.tone({ t: 0, dur: 0.26, f: 184, type: 'square', lp: 900, gain: 0.08, a: 0.015, shape: 'sus' });
      k.impulses({ t: 0, dur: 0.26, rate: 260, hp: 3000, lp: 7000, gain: 0.25, grain: [0.2, 1], shape: 'flat' });
    },
  },
  arc_mine: {
    ...gun, dur: 0.9, level: -18, variants: 2, max: 2, gap: 0.2,
    build(k) {
      const r = k.room(0.5, 0.2, 0.8);
      r.click(0, 0.5, 2500, 0.006);
      r.metal(0, 880, 0.2, 0.07, METAL);
      r.tone({ t: 0.1, dur: 0.05, f: 2200, type: 'square', lp: 4000, gain: 0.12 });
      r.tone({ t: 0.22, dur: 0.05, f: 2640, type: 'square', lp: 4000, gain: 0.12 });
      r.tone({ t: 0.05, dur: 0.75, f: 120, type: 'sawtooth', lp: 800, gain: 0.18, a: 0.1, trem: { rate: 30, depth: 0.5 } });
      r.impulses({ t: 0.05, dur: 0.75, rate: 60, hp: 3000, gain: 0.35, shape: 'flat' });
    },
  },
  shell_casing: {
    bus: 'sfx', dur: 0.22, level: -32, variants: 6, max: 3, gap: 0.04, pj: 0.08, priority: 0,
    build(k) {
      const f = k.r(3800, 5200);
      k.metal(0, f, 0.08, 0.1, GLASS);
      k.metal(k.r(0.06, 0.1), f * 1.03, 0.06, 0.05, GLASS);
    },
  },
  overheat: {
    ...gun, dur: 1.1, level: -15, variants: 1, max: 1, gap: 0.4, spatial: false, priority: 5,
    build(k) {
      // steam burst + falling warning dyad + sizzle: "you're locked"
      k.noise({ t: 0, dur: 0.7, hp: [2500, 1200], gain: 0.5, a: 0.01 });
      k.tone({ t: 0, dur: 0.5, f: [880, 440], type: 'square', bp: 1200, q: 1.2, gain: 0.25, shape: 'sus' });
      k.tone({ t: 0, dur: 0.5, f: [932, 466], type: 'square', bp: 1200, q: 1.2, gain: 0.2, shape: 'sus' });
      k.impulses({ t: 0.05, dur: 1.0, rate: 300, hp: 4000, gain: 0.3 });
      k.sub(0, 120, 60, 0.15, 0.5);
    },
  },
  vent: {
    ...gun, dur: 0.8, level: -20, variants: 2, max: 1, gap: 0.2, spatial: false,
    build(k) {
      k.click(0, 0.4, 1800, 0.006);
      k.metal(0, 520, 0.12, 0.05, PLATE);
      k.noise({ t: 0.03, dur: 0.6, hp: [3500, 1500], gain: 0.4, a: 0.02 });
    },
  },
  vent_perfect: {
    ...gun, dur: 1.0, level: -16, variants: 1, max: 1, gap: 0.2, spatial: false, priority: 4,
    build(k) {
      const r = k.room(0.8, 0.3, 0.9);
      r.click(0, 0.5, 3000, 0.004);
      r.noise({ t: 0.02, dur: 0.35, hp: [5000, 2500], gain: 0.3 });
      r.chime(0.02, mtof(86), 0.8, 0.25);
      r.chime(0.07, mtof(93), 0.7, 0.2);
      r.tone({ t: 0.02, dur: 0.4, f: [300, 900], type: 'sawtooth', lp: 2500, gain: 0.06 });
    },
  },
  ash_core_ability: {
    ...gun, dur: 1.8, level: -12, variants: 1, max: 1, gap: 0.4, spatial: false, priority: 5, stereo: true, duck: { db: -7, hold: 0.5, release: 0.8 },
    build(k) {
      const r = k.room(1.5, 0.35, 0.6);
      r.noise({ t: 0, dur: 0.35, color: 'pink', bp: [300, 3000], q: 1, gain: 0.5, shape: 'swell' });
      r.sub(0.35, 90, 30, 0.7, 1.0);
      r.click(0.35, 0.6, 1500, 0.008);
      r.noise({ t: 0.35, dur: 0.8, color: 'pink', lp: [5000, 400], gain: 0.7, drive: 2.5 });
      for (const m of [50, 57, 62, 69]) r.tone({ t: 0.35, dur: 1.3, f: mtof(m), type: 'sawtooth', lp: [3000, 600], gain: 0.05, detune: m % 2 ? 8 : -8 });
      r.impulses({ t: 0.35, dur: 1.3, rate: 260, bp: 3200, gain: 0.5 });
    },
  },
  melee_breaker: {
    ...gun, dur: 0.6, level: -16, variants: 3, max: 2, gap: 0.08,
    build(k) {
      const r = k.room(0.4, 0.18, 0.6);
      r.whoosh({ t: 0, dur: 0.2, f: [700, 3800, 1500], q: 1.2, gain: 0.8, peakAt: 0.5, pan: [-0.4, 0.4] });
      r.metal(0.08, k.j(2300, 0.05), 0.3, 0.06, GLASS);
      r.sub(0.08, 130, 50, 0.16, 0.6);
      r.impulses({ t: 0.08, dur: 0.4, rate: 160, bp: 3000, gain: 0.4 });
    },
  },
  bullet_flyby: {
    bus: 'sfx', dur: 0.3, level: -24, variants: 4, max: 3, gap: 0.05, pj: 0.06, priority: 1,
    build(k, v) {
      const p = v % 2 ? [-0.7, 0.7] : [0.7, -0.7];
      k.whoosh({ t: 0, dur: 0.2, f: [3500, 1500], q: 3, gain: 0.6, peakAt: 0.45, pan: p });
      k.tone({ t: 0, dur: 0.18, f: [1700, 1100], gain: 0.04, a: 0.06 });
    },
  },
  bullet_impact_metal: {
    bus: 'sfx', dur: 0.4, level: -21, variants: 5, max: 3, gap: 0.035, pj: 0.06, priority: 1,
    build(k) {
      k.click(0, 0.5, 3500, 0.003);
      k.metal(0, k.r(1500, 2600), 0.25, 0.07, METAL, undefined, 0.6);
      if (k.r() < 0.5) k.tone({ t: 0.01, dur: 0.22, f: [k.r(3000, 4200), 2200], gain: 0.05 }); // ricochet
    },
  },
  bullet_impact_stone: {
    bus: 'sfx', dur: 0.3, level: -22, variants: 5, max: 3, gap: 0.035, pj: 0.06, priority: 1,
    build(k) {
      k.click(0, 0.5, 1500, 0.004);
      k.impulses({ t: 0, dur: 0.08, rate: 1200, grain: [1, 4], bp: k.r(1500, 2500), q: 0.6, gain: 0.7 });
      k.noise({ t: 0.01, dur: 0.2, color: 'pink', lp: [1500, 400], gain: 0.15 });
    },
  },
  // ------------------------------------------------------------------ travel
  dropship_launch: {
    bus: 'sfx', dur: 4.0, level: -14, variants: 1, max: 1, gap: 2, pj: 0, spatial: false, priority: 6, stereo: true, duck: { db: -8, hold: 2.5, release: 1.2 },
    build(k) {
      const r = k.room(2.0, 0.3, 0.4);
      r.click(0, 0.4, 1500, 0.01); // clamps release
      r.metal(0, 220, 0.6, 0.08, PLATE);
      r.noise({ t: 0.2, dur: 3.6, color: 'brown', lp: [120, 700, 200], gain: 0.9, a: 0.8 });
      r.noise({ t: 0.4, dur: 3.4, color: 'white', bp: [400, 2500, 600], q: 0.7, gain: 0.35, a: 0.9, pan: [0, -0.4] });
      r.tone({ t: 0.3, dur: 3.5, f: [55, 90, 70], type: 'sawtooth', lp: [300, 900, 300], gain: 0.2, a: 1.0, drive: 2 });
    },
  },
  dropship_land: {
    bus: 'sfx', dur: 3.4, level: -14, variants: 1, max: 1, gap: 2, pj: 0, spatial: false, priority: 6, stereo: true, duck: { db: -8, hold: 1.8, release: 1.2 },
    build(k) {
      const r = k.room(1.8, 0.3, 0.4);
      r.noise({ t: 0, dur: 2.0, color: 'brown', lp: [700, 150], gain: 0.8, a: 0.2 });
      r.tone({ t: 0, dur: 2.0, f: [90, 45], type: 'sawtooth', lp: [900, 200], gain: 0.2, a: 0.2, drive: 2 });
      r.sub(1.9, 80, 28, 0.6, 1.0);
      r.click(1.9, 0.6, 1200, 0.012);
      r.metal(1.92, 180, 0.8, 0.1, PLATE);
      r.noise({ t: 2.1, dur: 1.0, hp: [3000, 1200], gain: 0.4 }); // hydraulics hiss
    },
  },
  gate_open: {
    bus: 'sfx', dur: 3.5, level: -14, variants: 1, max: 1, gap: 2, pj: 0, priority: 6, stereo: true, duck: { db: -8, hold: 1.5, release: 1.2 },
    build(k) {
      const r = k.room(2.6, 0.45, 0.6);
      // Circuit gate: rising mains hum, cyan zap, ancient chord bloom
      r.tone({ t: 0, dur: 1.6, f: [55, 110], type: 'sawtooth', lp: [200, 1500], gain: 0.25, shape: 'swell', trem: { rate: [4, 20], depth: 0.5 } });
      r.noise({ t: 0, dur: 1.6, hp: [600, 4000], gain: 0.3, shape: 'swell' });
      r.click(1.6, 0.7, 3000, 0.004);
      r.sub(1.6, 120, 35, 0.6, 0.9);
      r.impulses({ t: 1.6, dur: 0.8, rate: 300, hp: 3500, gain: 0.45 });
      [50, 57, 64, 69, 74].forEach((m, i) => r.tone({ t: 1.6 + i * 0.04, dur: 1.8, f: mtof(m), type: 'triangle', lp: 2500, gain: 0.08, a: 0.05 }));
    },
  },
};
