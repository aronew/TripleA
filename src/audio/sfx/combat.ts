import type { SfxTable } from './types';
import { METAL, PLATE, GLASS, BAR } from '../dsp/kit';

/**
 * Impacts communicate material; crit adds a glassy ring on top; kill is the reward punctuation (ember burst).
 * Enemy windups use a nasal, tremolo'd, RISING band-limited timbre (1–3 kHz presence) that no player sound uses.
 */
const impact = { bus: 'sfx' as const, max: 4, gap: 0.03, priority: 3, variants: 3 };

export const COMBAT_SFX: SfxTable = {
  // ------------------------------------------------------------------ impacts
  hit_flesh: {
    ...impact, dur: 0.4, level: -15,
    build(k) {
      const r = k.room(0.3, 0.15, 0.4);
      r.click(0, 0.5, 1500, 0.006);
      r.sub(0, k.j(190), 65, 0.11, 0.9);
      // wet smack
      r.noise({ t: 0, dur: 0.13, color: 'pink', lp: [k.j(2600), 500], q: 1.4, gain: 0.7, drive: 2.5 });
      r.noise({ t: 0.005, dur: 0.09, color: 'white', bp: k.j(900), q: 1.5, gain: 0.3 });
    },
  },
  hit_metal: {
    ...impact, dur: 0.6, level: -15,
    build(k) {
      const r = k.room(0.4, 0.2, 0.8);
      r.click(0, 0.6, 4000, 0.004);
      r.noise({ t: 0, dur: 0.06, hp: 2500, gain: 0.5 });
      r.metal(0, k.j(980, 0.06), 0.45, 0.18, METAL, undefined, 0.8);
      r.sub(0, 160, 70, 0.08, 0.5);
    },
  },
  hit_stone: {
    ...impact, dur: 0.55, level: -15,
    build(k) {
      const r = k.room(0.4, 0.15, 0.35);
      r.click(0, 0.5, 1200, 0.008);
      r.sub(0, 140, 55, 0.12, 0.8);
      r.impulses({ t: 0, dur: 0.14, rate: 1400, grain: [1.5, 7], bp: [k.j(1800), 800], q: 0.6, gain: 0.9 });
      // dust settle
      r.noise({ t: 0.02, dur: 0.35, color: 'pink', lp: [1500, 300], gain: 0.25, a: 0.02 });
      r.impulses({ t: 0.08, dur: 0.3, rate: 80, grain: [1, 4], lp: 3000, gain: 0.25 });
    },
  },
  hit_heavy: {
    ...impact, dur: 0.9, level: -12, max: 2, gap: 0.05, priority: 4, stereo: true, duck: { db: -6, hold: 0.12, release: 0.4 },
    build(k) {
      const r = k.room(0.7, 0.22, 0.35);
      r.click(0, 0.7, 1200, 0.01);
      r.sub(0, 95, 32, 0.45, 1.0);
      r.noise({ t: 0, dur: 0.2, color: 'pink', lp: [3000, 300], gain: 0.8, drive: 3 });
      r.impulses({ t: 0, dur: 0.2, rate: 900, grain: [2, 9], bp: 1200, q: 0.6, gain: 0.6, pan: [-0.3, 0.3] });
      r.noise({ t: 0.03, dur: 0.6, color: 'brown', lp: [600, 80], gain: 0.5 });
    },
  },
  crit: {
    bus: 'sfx', dur: 0.8, level: -16, variants: 3, max: 2, gap: 0.04, priority: 4,
    build(k) {
      const r = k.room(0.7, 0.3, 0.95);
      // high glassy ring (E7, B7, E8 with beating detune) over a sharp crack
      r.click(0, 0.6, 6000, 0.003);
      const base = k.pick([2637, 2793.8, 2489]);
      r.metal(0, base, 0.7, 0.13, GLASS, undefined, 0.65);
      r.tone({ t: 0, dur: 0.6, f: base * 1.5, gain: 0.08, detune: 7 });
      r.tone({ t: 0, dur: 0.45, f: base * 2, gain: 0.05, detune: -6 });
      r.noise({ t: 0, dur: 0.05, hp: 5000, gain: 0.35 });
    },
  },
  kill: {
    bus: 'sfx', dur: 1.0, level: -14, variants: 3, max: 3, gap: 0.04, priority: 4,
    build(k) {
      const r = k.room(0.8, 0.25, 0.6);
      // satisfying ember burst: pop + whump + bright crackle shower + rising sparkle
      r.click(0, 0.6, 2500, 0.005);
      r.sub(0, 140, 45, 0.28, 0.9);
      r.noise({ t: 0, dur: 0.3, color: 'pink', lp: [4000, 500], gain: 0.6, drive: 2 });
      r.impulses({ t: 0, dur: 0.75, rate: 420, bp: 3200, q: 0.5, gain: 0.8, grain: [0.3, 1.5] });
      r.impulses({ t: 0.05, dur: 0.6, rate: 30, tonal: 0.8, grain: [8, 25], hp: 2000, gain: 0.3 });
      r.tone({ t: 0.02, dur: 0.35, f: [500, 1100], type: 'triangle', gain: 0.07, a: 0.01 });
    },
  },
  shield_block: {
    ...impact, dur: 0.5, level: -16,
    build(k) {
      const r = k.room(0.35, 0.18, 0.5);
      // dull clang: plate partials, short decay + thud
      r.click(0, 0.6, 2500, 0.005);
      r.metal(0, k.j(420, 0.05), 0.28, 0.25, PLATE, undefined, 0.75);
      r.sub(0, 120, 60, 0.12, 0.7);
      r.noise({ t: 0, dur: 0.08, color: 'pink', lp: 2000, gain: 0.4 });
    },
  },
  parry: {
    bus: 'sfx', dur: 1.2, level: -13, variants: 2, max: 2, gap: 0.05, priority: 5, duck: { db: -6, hold: 0.2, release: 0.5 },
    build(k) {
      const r = k.room(1.0, 0.35, 0.9);
      r.noise({ t: 0, dur: 0.06, color: 'white', hp: 2000, gain: 0.5, shape: 'swell' });
      r.click(0.06, 0.8, 3500, 0.004);
      r.metal(0.06, k.j(1480, 0.03), 1.0, 0.2, BAR, undefined, 0.6);
      r.metal(0.06, 2217, 0.8, 0.08, GLASS);
      r.sub(0.06, 150, 60, 0.15, 0.5);
      r.whoosh({ t: 0.06, dur: 0.3, f: [5000, 2000], q: 0.8, gain: 0.25, peakAt: 0.1 });
    },
  },
  // ------------------------------------------------------------------ enemy
  enemy_windup: {
    bus: 'sfx', dur: 0.4, level: -17, variants: 2, max: 3, gap: 0.05, priority: 4, pj: 0.02,
    build(k) {
      // 350 ms rising nasal "danger" chirp with fast tremolo; ends at the strike moment
      k.tone({ t: 0, dur: 0.36, f: [480, 1150], type: 'square', bp: [1100, 2400], q: 3, gain: 0.5, a: 0.02, shape: 'sus', trem: { rate: 26, depth: 0.7 } });
      k.tone({ t: 0, dur: 0.36, f: [240, 575], type: 'sawtooth', lp: 1200, gain: 0.18, a: 0.03, shape: 'sus' });
      k.noise({ t: 0, dur: 0.36, bp: [1500, 4000], q: 2, gain: 0.12, shape: 'swell' });
      k.click(0.34, 0.25, 2500, 0.004);
    },
  },
  enemy_windup_heavy: {
    bus: 'sfx', dur: 0.78, level: -15, variants: 2, max: 2, gap: 0.08, priority: 5, pj: 0.015, duck: { db: -3, hold: 0.6, release: 0.3 },
    build(k) {
      // 700 ms: low growl + rising whine (the louder "big one is coming" telegraph)
      k.tone({ t: 0, dur: 0.72, f: [55, 95], type: 'sawtooth', lp: [400, 1400], gain: 0.45, a: 0.05, shape: 'sus', drive: 2.5, vib: { rate: 7, depth: 30 } });
      k.tone({ t: 0, dur: 0.72, f: [300, 1300], type: 'square', bp: [700, 2600], q: 3, gain: 0.35, a: 0.08, shape: 'sus', trem: { rate: [12, 30], depth: 0.6 } });
      k.noise({ t: 0, dur: 0.72, color: 'pink', bp: [400, 3000], q: 1.2, gain: 0.25, shape: 'swell' });
      k.click(0.7, 0.35, 2000, 0.005);
    },
  },
  enemy_swing: {
    bus: 'sfx', dur: 0.35, level: -21, variants: 3, max: 3, gap: 0.04, priority: 2,
    build(k) {
      k.whoosh({ t: 0, dur: 0.22, f: [300, k.j(1500), 600], q: 0.9, gain: 0.7, peakAt: 0.5, color: 'pink' });
      k.impulses({ t: 0.05, dur: 0.15, rate: 300, grain: [1, 4], bp: 1000, gain: 0.25 });
    },
  },
  enemy_shoot: {
    bus: 'sfx', dur: 0.3, level: -21, variants: 3, max: 4, gap: 0.04, priority: 2,
    build(k) {
      k.tone({ t: 0, dur: 0.14, f: [k.j(950), 280], type: 'sawtooth', lp: [3000, 800], gain: 0.4, drive: 1.5 });
      k.noise({ t: 0, dur: 0.1, color: 'pink', bp: 1400, q: 1.2, gain: 0.35 });
      k.click(0, 0.3, 2000, 0.004);
    },
  },
  enemy_lob: {
    bus: 'sfx', dur: 0.4, level: -21, variants: 3, max: 3, gap: 0.05, priority: 2,
    build(k) {
      // thick molten glob launch: low bloop + wet gurgle
      k.tone({ t: 0, dur: 0.2, f: [170, k.j(520)], type: 'sine', gain: 0.7, a: 0.005 });
      k.tone({ t: 0, dur: 0.15, f: [85, 260], type: 'triangle', gain: 0.3 });
      k.noise({ t: 0, dur: 0.25, color: 'brown', lp: [500, 1500], gain: 0.4, trem: { rate: 22, depth: 0.7 } });
    },
  },
  projectile_impact: {
    bus: 'sfx', dur: 0.45, level: -20, variants: 3, max: 4, gap: 0.03, priority: 2,
    build(k) {
      k.click(0, 0.4, 2000, 0.004);
      k.noise({ t: 0, dur: 0.1, bp: k.j(1300), q: 1.0, gain: 0.6 });
      k.sub(0, 160, 70, 0.08, 0.4);
      // sizzle tail
      k.impulses({ t: 0.02, dur: 0.38, rate: 400, hp: 3500, gain: 0.35, grain: [0.2, 0.8] });
    },
  },
  explosion_small: {
    bus: 'sfx', dur: 0.9, level: -13, variants: 3, max: 3, gap: 0.04, priority: 4, duck: { db: -4, hold: 0.1, release: 0.4 },
    build(k) {
      const r = k.room(0.6, 0.2, 0.5);
      r.click(0, 0.7, 1500, 0.008);
      r.sub(0, 130, 38, 0.32, 1.0);
      r.noise({ t: 0, dur: 0.45, color: 'pink', lp: [4000, 250], gain: 0.8, drive: 2.5 });
      r.impulses({ t: 0.02, dur: 0.6, rate: 300, bp: 2500, q: 0.5, gain: 0.5 });
    },
  },
  explosion_large: {
    bus: 'sfx', dur: 2.0, level: -10, variants: 2, max: 2, gap: 0.08, priority: 5, stereo: true, duck: { db: -9, hold: 0.3, release: 0.9 },
    build(k) {
      const r = k.room(1.6, 0.3, 0.4);
      r.click(0, 0.8, 1000, 0.012);
      r.sub(0, 85, 24, 0.9, 1.0);
      r.noise({ t: 0, dur: 1.0, color: 'pink', lp: [5000, 150], gain: 1.0, drive: 3 });
      r.noise({ t: 0, dur: 1.4, color: 'brown', lp: [900, 60], gain: 0.7 });
      r.impulses({ t: 0.05, dur: 1.5, rate: 200, grain: [1, 8], bp: 1800, q: 0.4, gain: 0.6, pan: [-0.5, 0.5] });
      r.impulses({ t: 0.2, dur: 1.4, rate: 25, grain: [5, 20], lp: 2500, gain: 0.35, pan: [0.5, -0.5] });
    },
  },
  shockwave: {
    bus: 'sfx', dur: 1.0, level: -13, variants: 2, max: 2, gap: 0.06, priority: 4, duck: { db: -5, hold: 0.15, release: 0.5 },
    build(k) {
      const r = k.room(0.8, 0.25, 0.4);
      r.sub(0, 75, 30, 0.45, 0.9);
      r.click(0, 0.5, 900, 0.01);
      // radial: low→high outward sweep
      r.whoosh({ t: 0, dur: 0.7, f: [150, 2200], q: 0.7, gain: 0.7, peakAt: 0.25 });
      r.noise({ t: 0, dur: 0.8, color: 'brown', lp: [700, 90], gain: 0.5 });
      r.impulses({ t: 0, dur: 0.3, rate: 700, grain: [2, 8], bp: 1100, gain: 0.4 });
    },
  },
  enemy_death: {
    bus: 'sfx', dur: 0.9, level: -18, variants: 3, max: 3, gap: 0.04, priority: 2,
    build(k) {
      const r = k.room(0.6, 0.2, 0.4);
      // body collapse: descending groan + crumble + dissolve
      r.tone({ t: 0, dur: 0.5, f: [k.j(380), 90], type: 'sawtooth', lp: [1500, 300], gain: 0.25, a: 0.01, vib: { rate: 11, depth: 40 } });
      r.impulses({ t: 0.05, dur: 0.45, rate: 600, grain: [1.5, 6], bp: [1500, 500], q: 0.6, gain: 0.5 });
      r.noise({ t: 0.05, dur: 0.6, color: 'pink', lp: [2000, 300], gain: 0.3 });
      r.sub(0.15, 100, 40, 0.18, 0.5);
    },
  },
  enemy_stagger: {
    bus: 'sfx', dur: 0.8, level: -15, variants: 2, max: 2, gap: 0.06, priority: 4,
    build(k) {
      const r = k.room(0.6, 0.25, 0.7);
      // poise break: glassy crack + wobbling pitch drop (rewarding "broken" cue)
      r.click(0, 0.7, 3000, 0.004);
      r.metal(0, 1250, 0.35, 0.12, GLASS);
      r.impulses({ t: 0, dur: 0.12, rate: 1500, grain: [0.5, 3], hp: 2000, gain: 0.6 });
      r.tone({ t: 0.02, dur: 0.55, f: [700, 180], type: 'triangle', gain: 0.3, vib: { rate: 9, depth: 80 } });
      r.sub(0, 120, 50, 0.15, 0.5);
    },
  },
  enemy_spawn: {
    bus: 'sfx', dur: 0.9, level: -20, variants: 2, max: 3, gap: 0.05, priority: 2,
    build(k) {
      const r = k.room(0.7, 0.3, 0.6);
      r.noise({ t: 0, dur: 0.55, color: 'pink', bp: [300, 3000], q: 1.2, gain: 0.5, shape: 'swell' });
      r.tone({ t: 0, dur: 0.55, f: [200, 620], type: 'sawtooth', lp: 1500, gain: 0.1, shape: 'swell', vib: { rate: 6, depth: 25 } });
      r.sub(0.55, 110, 50, 0.2, 0.6);
      r.impulses({ t: 0.55, dur: 0.3, rate: 300, bp: 2500, gain: 0.45 });
    },
  },
  mite_fuse: {
    bus: 'sfx', dur: 0.55, level: -17, variants: 2, max: 3, gap: 0.05, priority: 4, pj: 0.015,
    build(k) {
      // 500 ms accelerating ticks with rising pitch + sizzle: "it's going to blow"
      const times = [0, 0.15, 0.27, 0.36, 0.42, 0.46, 0.49];
      times.forEach((t, i) => {
        k.tone({ t, dur: 0.035, f: 1400 + i * 180, type: 'square', bp: 2200, q: 1.5, gain: 0.35, a: 0.001 });
      });
      k.impulses({ t: 0, dur: 0.5, rate: 500, hp: 3000, gain: 0.35, shape: 'rise' });
      k.tone({ t: 0, dur: 0.5, f: [600, 1800], type: 'sawtooth', bp: 1500, q: 2, gain: 0.07, shape: 'swell' });
    },
  },
  // ------------------------------------------------------------------ status
  burn_apply: {
    bus: 'sfx', dur: 0.55, level: -20, variants: 2, max: 2, gap: 0.08, priority: 2,
    build(k) {
      k.noise({ t: 0, dur: 0.35, color: 'pink', lp: [400, 2800, 900], gain: 0.6, a: 0.06, drive: 2 });
      k.impulses({ t: 0.02, dur: 0.5, rate: 220, bp: 3000, q: 0.6, gain: 0.5 });
    },
  },
  shock_apply: {
    bus: 'sfx', dur: 0.4, level: -20, variants: 2, max: 2, gap: 0.08, priority: 2,
    build(k) {
      k.tone({ t: 0, dur: 0.25, f: 110, type: 'sawtooth', drive: 6, bp: 2000, q: 0.8, gain: 0.3, trem: { rate: 60, depth: 0.8 } });
      k.impulses({ t: 0, dur: 0.35, rate: 400, hp: 3500, gain: 0.5, grain: [0.2, 1] });
      k.click(0, 0.4, 5000, 0.003);
    },
  },
  shock_chain: {
    bus: 'sfx', dur: 0.3, level: -20, variants: 3, max: 4, gap: 0.03, priority: 2,
    build(k) {
      k.click(0, 0.5, 4000, 0.003);
      k.tone({ t: 0, dur: 0.1, f: [k.j(4200), 1500], type: 'square', bp: 3000, q: 1, gain: 0.3 });
      k.noise({ t: 0, dur: 0.06, hp: 2500, gain: 0.5, drive: 3 });
      k.tone({ t: 0.02, dur: 0.22, f: 5600, gain: 0.05, vib: { rate: 50, depth: 50 } });
    },
  },
  rend_apply: {
    bus: 'sfx', dur: 0.45, level: -20, variants: 2, max: 2, gap: 0.08, priority: 2,
    build(k) {
      // ripping tear + crimson dissonant ring
      k.noise({ t: 0, dur: 0.18, bp: [1500, 3500], q: 1.5, gain: 0.6, trem: { rate: 70, depth: 0.9 } });
      k.sub(0, 120, 60, 0.1, 0.5);
      k.tone({ t: 0.02, dur: 0.35, f: 1244.5, gain: 0.07 });
      k.tone({ t: 0.02, dur: 0.35, f: 1318.5, gain: 0.06 });
    },
  },
  slow_apply: {
    bus: 'sfx', dur: 0.7, level: -21, variants: 2, max: 2, gap: 0.08, priority: 2,
    build(k) {
      const r = k.room(0.5, 0.25, 0.4);
      r.tone({ t: 0, dur: 0.55, f: [650, 230], type: 'triangle', gain: 0.35, detune: 0 });
      r.tone({ t: 0, dur: 0.55, f: [655, 232], type: 'triangle', gain: 0.25, detune: 12 });
      r.noise({ t: 0, dur: 0.5, color: 'pink', bp: [1800, 400], q: 2, gain: 0.25 });
    },
  },
  status_detonate: {
    bus: 'sfx', dur: 0.9, level: -15, variants: 2, max: 2, gap: 0.05, priority: 4, duck: { db: -4, hold: 0.1, release: 0.4 },
    build(k) {
      const r = k.room(0.7, 0.25, 0.7);
      r.click(0, 0.6, 2500, 0.005);
      r.sub(0, 140, 40, 0.3, 0.9);
      r.noise({ t: 0, dur: 0.3, lp: [6000, 600], gain: 0.6, drive: 2 });
      r.impulses({ t: 0, dur: 0.6, rate: 350, hp: 2500, gain: 0.5 });
      r.metal(0.01, 1600, 0.5, 0.06, GLASS);
    },
  },
};
