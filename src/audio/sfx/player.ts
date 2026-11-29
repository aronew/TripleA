import type { SfxTable } from './types';

export const PLAYER_SFX: SfxTable = {
  step: {
    bus: 'sfx', dur: 0.14, level: -31, variants: 4, max: 3, gap: 0.06, pj: 0.06, priority: 0,
    build(k) {
      const t = k.r(0, 0.004);
      k.sub(t, k.j(170, 0.1), 70, 0.07, 0.5);
      k.noise({ t, dur: 0.06, color: 'pink', gain: 0.35, lp: k.j(1400, 0.2), a: 0.002 });
      k.impulses({ t: t + 0.004, dur: 0.05, rate: 300, grain: [0.5, 2.5], bp: k.j(2600, 0.2), q: 0.7, gain: 0.25 });
    },
  },
  dash: {
    bus: 'sfx', dur: 0.32, level: -22, variants: 3, max: 2, gap: 0.05,
    build(k) {
      k.whoosh({ t: 0, dur: 0.22, f: [700, k.j(3200), 1800], q: 1.1, gain: 0.6, peakAt: 0.3 });
      k.whoosh({ t: 0.01, dur: 0.18, f: [250, 700], q: 0.8, gain: 0.35, peakAt: 0.25, color: 'pink' });
      // cloth flutter
      k.noise({ t: 0, dur: 0.16, color: 'pink', bp: 1200, q: 1.5, gain: 0.18, trem: { rate: 38, depth: 0.9 } });
      k.impulses({ t: 0.03, dur: 0.25, rate: 70, bp: 3500, gain: 0.25 });
    },
  },
  dash_recharge: {
    bus: 'sfx', dur: 0.25, level: -31, variants: 1, max: 2, spatial: false, pj: 0.01, priority: 0,
    build(k) {
      k.click(0, 0.2, 5000, 0.003);
      k.chime(0.004, 1975, 0.2, 0.25);
    },
  },
  perfect_dodge: {
    bus: 'sfx', dur: 0.9, level: -18, variants: 2, max: 1, priority: 3, duck: { db: -5, hold: 0.25, release: 0.5 },
    build(k) {
      const r = k.room(0.9, 0.5, 0.8);
      r.noise({ t: 0, dur: 0.16, color: 'white', hp: [1500, 6000], gain: 0.3, shape: 'swell' });
      // glassy time-slow ring: perfect fifth + octave, slight beating
      r.tone({ t: 0.14, dur: 0.7, f: 1567.98, gain: 0.3, a: 0.003 });
      r.tone({ t: 0.14, dur: 0.6, f: 2349.3, gain: 0.2, a: 0.003, detune: 6 });
      r.tone({ t: 0.14, dur: 0.5, f: 3135.9, gain: 0.12, a: 0.002, detune: -5 });
      r.tone({ t: 0.14, dur: 0.45, f: [420, 210], type: 'triangle', gain: 0.25, a: 0.01 });
      r.click(0.14, 0.4, 4000);
    },
  },
  player_hurt: {
    bus: 'sfx', dur: 0.55, level: -14, variants: 3, max: 2, gap: 0.08, priority: 4, spatial: false,
    duck: { db: -7, hold: 0.15, release: 0.45 },
    build(k) {
      k.click(0, 0.6, 1800, 0.008);
      k.sub(0, 140, 45, 0.25, 0.8);
      k.noise({ t: 0, dur: 0.14, color: 'pink', lp: [2500, 400], gain: 0.6, drive: 3 });
      // dissonant "pain" dyad, descending — unmistakably the player's
      k.tone({ t: 0.01, dur: 0.32, f: [520, 380], type: 'sawtooth', lp: 1800, gain: 0.18, a: 0.005 });
      k.tone({ t: 0.01, dur: 0.32, f: [554, 402], type: 'sawtooth', lp: 1800, gain: 0.16, a: 0.005 });
      // brief ear-ring
      k.tone({ t: 0.03, dur: 0.45, f: 3520, gain: 0.04, a: 0.02 });
    },
  },
  player_death: {
    bus: 'sfx', dur: 2.8, level: -14, variants: 1, max: 1, priority: 6, spatial: false, stereo: true,
    duck: { db: -14, hold: 1.2, release: 1.5 },
    build(k) {
      const r = k.room(2.4, 0.55, 0.4);
      r.sub(0, 110, 28, 1.1, 0.9);
      r.noise({ t: 0, dur: 0.5, color: 'brown', lp: [1800, 120], gain: 0.8, drive: 2 });
      r.click(0, 0.5, 1500, 0.01);
      // descending minor triad: the light going out
      [62, 65, 69].forEach((m, i) => {
        const f = 440 * Math.pow(2, (m - 69) / 12);
        r.tone({ t: 0.08 + i * 0.03, dur: 2.2, f: [f, f * 0.5], type: 'triangle', gain: 0.18, lp: 2000, a: 0.02 });
      });
      // last heartbeat
      r.sub(1.2, 70, 40, 0.18, 0.45);
      r.sub(1.45, 60, 35, 0.2, 0.3);
    },
  },
  low_hp: {
    bus: 'sfx', dur: 0.75, level: -21, variants: 1, max: 1, gap: 0.5, spatial: false, pj: 0.005, tj: 0,
    build(k) {
      // lub-dub heartbeat
      for (const [t, f, g] of [[0, 68, 0.9], [0.2, 58, 0.65]] as const) {
        k.sub(t, f * 1.6, f, 0.16, g);
        k.noise({ t, dur: 0.08, color: 'brown', lp: 220, gain: g * 0.6 });
      }
    },
  },
  heal: {
    bus: 'sfx', dur: 1.2, level: -21, variants: 1, max: 2, spatial: false, pj: 0.01,
    build(k) {
      const r = k.room(1.0, 0.4, 0.7);
      // warm rising D major arpeggio
      [62, 66, 69, 74].forEach((m, i) => r.chime(i * 0.07, 440 * Math.pow(2, (m - 69) / 12), 0.8, 0.22));
      r.noise({ t: 0, dur: 0.6, color: 'pink', bp: [400, 2400], q: 0.6, gain: 0.12, a: 0.25 });
      r.tone({ t: 0, dur: 1.0, f: [146.8, 293.6], type: 'triangle', lp: 900, gain: 0.15, a: 0.3 });
    },
  },
  ember_full: {
    bus: 'sfx', dur: 0.9, level: -20, variants: 1, max: 1, spatial: false, pj: 0.01,
    build(k) {
      const r = k.room(0.8, 0.35, 0.7);
      r.noise({ t: 0, dur: 0.3, color: 'pink', lp: [600, 3000], gain: 0.35, a: 0.12, drive: 1.5 });
      r.impulses({ t: 0.05, dur: 0.6, rate: 140, bp: 3000, gain: 0.35, shape: 'decay' });
      // fiery fifths ping (A5 + E6)
      r.bell(0.2, 880, 0.7, 0.18);
      r.tone({ t: 0.2, dur: 0.6, f: 1318.5, gain: 0.12, a: 0.002 });
    },
  },
};
