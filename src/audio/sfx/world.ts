import type { SfxTable } from './types';
import { METAL, PLATE, GLASS } from '../dsp/kit';
import { mtof } from '../dsp/kit';

/** Rewards: bright arpeggiated chimes in D (the Last Ember key), richer chords for higher rarity. */
const PENTA = [74, 76, 78, 81, 83]; // D E F# A B (D major pentatonic)
const RARITY_CHORDS = [
  [74, 81], // common: open fifth
  [74, 78, 81], // uncommon: major triad
  [74, 78, 81, 85], // rare: maj7
  [69, 74, 78, 81, 85, 88], // epic: maj9 spread
  [62, 69, 74, 78, 81, 85, 88, 93], // legendary: full spread add9 + octave
];

export const WORLD_SFX: SfxTable = {
  door_seal: {
    bus: 'sfx', dur: 1.3, level: -16, variants: 2, max: 2, gap: 0.2, priority: 4, stereo: true, duck: { db: -4, hold: 0.2, release: 0.5 },
    build(k) {
      const r = k.room(1.0, 0.3, 0.35);
      // grinding descent then slam + clank
      r.noise({ t: 0, dur: 0.4, color: 'pink', bp: [500, 250], q: 2, gain: 0.5, a: 0.05, trem: { rate: 35, depth: 0.6 } });
      r.impulses({ t: 0, dur: 0.4, rate: 400, grain: [1, 5], bp: 900, gain: 0.4 });
      const ts = 0.38;
      r.sub(ts, 90, 30, 0.5, 1.0);
      r.click(ts, 0.6, 1200, 0.01);
      r.noise({ t: ts, dur: 0.5, color: 'brown', lp: [1500, 100], gain: 0.7 });
      r.metal(ts + 0.02, 260, 0.6, 0.12, PLATE);
    },
  },
  door_open: {
    bus: 'sfx', dur: 1.2, level: -18, variants: 2, max: 2, gap: 0.2, priority: 3, stereo: true,
    build(k) {
      const r = k.room(0.9, 0.3, 0.4);
      r.click(0, 0.4, 2000, 0.006);
      r.metal(0, 520, 0.25, 0.08, PLATE);
      // pneumatic release hiss
      r.noise({ t: 0.05, dur: 0.45, hp: [3000, 1500], gain: 0.35, a: 0.01 });
      // grinding ascent
      r.noise({ t: 0.12, dur: 0.75, color: 'pink', bp: [250, 600], q: 2, gain: 0.45, a: 0.08, trem: { rate: 28, depth: 0.5 }, shape: 'sus' });
      r.sub(0.85, 80, 45, 0.2, 0.5);
    },
  },
  chest_open: {
    bus: 'sfx', dur: 1.3, level: -17, variants: 2, max: 2, gap: 0.2, priority: 3,
    build(k) {
      const r = k.room(1.0, 0.3, 0.7);
      // creak (FM-ish slow saw through resonant band) + latch + sparkle arpeggio
      r.tone({ t: 0, dur: 0.3, f: [180, 260, 210], type: 'sawtooth', bp: 900, q: 6, gain: 0.25, trem: { rate: 45, depth: 0.7 } });
      r.click(0.28, 0.5, 2500, 0.005);
      r.metal(0.28, 700, 0.2, 0.06, PLATE);
      [74, 78, 81, 86].forEach((m, i) => r.chime(0.34 + i * 0.07, mtof(m), 0.8, 0.18));
      r.impulses({ t: 0.34, dur: 0.6, rate: 40, tonal: 0.9, grain: [10, 30], hp: 3000, gain: 0.2 });
    },
  },
  pickup_scrap: {
    bus: 'sfx', dur: 0.3, level: -25, variants: 5, max: 4, gap: 0.035, pj: 0, rr: 'sequence', resetMs: 900, spatial: false, priority: 1,
    build(k, v) {
      // small bright metal tick + single pentatonic chime: a burst of pickups climbs as an arpeggio
      k.click(0, 0.3, 5000, 0.002);
      k.metal(0, 2400 + v * 120, 0.05, 0.05, METAL);
      k.chime(0.003, mtof(PENTA[v % PENTA.length] + 12), 0.25, 0.25);
    },
  },
  pickup_ash: {
    bus: 'sfx', dur: 0.8, level: -23, variants: 3, max: 3, gap: 0.05, pj: 0, rr: 'sequence', resetMs: 1200, spatial: false, priority: 1,
    build(k, v) {
      const r = k.room(0.6, 0.3, 0.6);
      // soft breath of ash + warm low chime
      r.noise({ t: 0, dur: 0.4, color: 'pink', bp: [600, 2200], q: 0.8, gain: 0.25, a: 0.1 });
      const m = [62, 66, 69][v % 3];
      r.chime(0.05, mtof(m + 12), 0.65, 0.25);
      r.chime(0.05, mtof(m + 19), 0.45, 0.1);
    },
  },
  pickup_item: {
    bus: 'sfx', dur: 2.2, level: -18, levels: [-22, -21, -19.5, -18, -16], variants: 5, explicit: true, max: 2, gap: 0.08, pj: 0, spatial: false, priority: 3, stereo: true,
    build(k, v) {
      const rar = Math.max(0, Math.min(4, v));
      const r = k.room(1.0 + rar * 0.3, 0.3 + rar * 0.05, 0.75);
      const notes = RARITY_CHORDS[rar];
      const step = 0.06 - rar * 0.006;
      notes.forEach((m, i) => {
        const pan = ((i / Math.max(1, notes.length - 1)) * 2 - 1) * 0.5;
        const p = k.panner(pan, 0, 2, r.out);
        r.to(p).chime(i * step, mtof(m), 0.9 + rar * 0.2, 0.2);
      });
      r.click(0, 0.3, 5000, 0.003);
      if (rar >= 2) {
        // pad bloom under the arpeggio
        for (const m of notes.slice(0, 3)) r.tone({ t: 0.05, dur: 1.2 + rar * 0.2, f: mtof(m - 12), type: 'triangle', lp: 1800, gain: 0.05, a: 0.25, shape: 'exp' });
      }
      if (rar >= 3) {
        r.bell(0.0, mtof(notes[0]), 1.6, 0.08);
        r.sub(0, 110, 55, 0.3, 0.25);
        r.impulses({ t: 0.1, dur: 1.2, rate: 50, tonal: 0.9, grain: [10, 30], hp: 3000, gain: 0.2 });
      }
      if (rar >= 4) {
        // legendary: choir-ish shimmer + low fifth
        r.noise({ t: 0, dur: 1.6, color: 'pink', bp: [800, 3000], q: 3, gain: 0.08, a: 0.4 });
        r.tone({ t: 0, dur: 1.8, f: mtof(50), type: 'sawtooth', lp: 900, gain: 0.05, a: 0.3 });
        r.tone({ t: 0, dur: 1.8, f: mtof(57), type: 'sawtooth', lp: 900, gain: 0.04, a: 0.3, detune: 8 });
      }
    },
  },
  augment_offer: {
    bus: 'sfx', dur: 2.2, level: -17, variants: 1, max: 1, gap: 0.5, pj: 0, spatial: false, priority: 4, stereo: true, duck: { db: -6, hold: 1.2, release: 0.8 },
    build(k) {
      const r = k.room(1.8, 0.4, 0.7);
      // reverse-cymbal swell into a bell and a Dmaj9 bloom
      r.noise({ t: 0, dur: 1.0, color: 'white', hp: [800, 4000], gain: 0.35, shape: 'swell', pan: [-0.4, 0.4] });
      [50, 57, 62, 66, 69, 76].forEach((m, i) => r.tone({ t: 0.2 + i * 0.05, dur: 1.4, f: mtof(m), type: i < 2 ? 'sawtooth' : 'triangle', lp: [500, 2400], gain: 0.07, a: 0.7, shape: 'exp', detune: (i % 2 ? 6 : -6) }));
      r.bell(1.0, mtof(81), 1.1, 0.12);
      r.chime(1.0, mtof(86), 0.9, 0.12);
    },
  },
  augment_choose: {
    bus: 'sfx', dur: 1.4, level: -16, variants: 1, max: 1, gap: 0.2, pj: 0, spatial: false, priority: 4, stereo: true,
    build(k) {
      const r = k.room(1.2, 0.35, 0.8);
      r.click(0, 0.5, 4000, 0.004);
      for (const m of [62, 69, 74, 78, 81]) r.tone({ t: 0, dur: 0.9, f: mtof(m), type: 'sawtooth', lp: [4000, 800], gain: 0.07, a: 0.004, shape: 'exp' });
      r.bell(0, mtof(86), 1.0, 0.1);
      r.whoosh({ t: 0, dur: 0.5, f: [800, 5000], q: 0.7, gain: 0.25, peakAt: 0.3 });
      r.sub(0, 120, 60, 0.25, 0.4);
    },
  },
  floor_transition: {
    bus: 'sfx', dur: 2.6, level: -16, variants: 1, max: 1, gap: 1, pj: 0, spatial: false, priority: 5, stereo: true, duck: { db: -8, hold: 1.0, release: 1.2 },
    build(k) {
      const r = k.room(2.2, 0.45, 0.4);
      r.whoosh({ t: 0, dur: 1.4, f: [3000, 200], q: 0.6, gain: 0.6, peakAt: 0.5, pan: [0.5, -0.5] });
      r.tone({ t: 0, dur: 1.8, f: [220, 55], type: 'sawtooth', lp: [2000, 200], gain: 0.15, a: 0.3 });
      r.sub(1.0, 70, 28, 1.0, 0.8);
      r.noise({ t: 0.9, dur: 1.4, color: 'brown', lp: [700, 80], gain: 0.4, a: 0.1 });
    },
  },
  teleport: {
    bus: 'sfx', dur: 1.4, level: -17, variants: 2, max: 2, gap: 0.3, priority: 4, stereo: true,
    build(k) {
      const r = k.room(1.0, 0.35, 0.8);
      r.noise({ t: 0, dur: 0.7, bp: [400, 6000], q: 2, gain: 0.45, shape: 'swell' });
      r.tone({ t: 0, dur: 0.7, f: [300, 2400], type: 'sawtooth', lp: 5000, gain: 0.08, shape: 'swell', vib: { rate: 18, depth: 40 } });
      r.click(0.7, 0.6, 3000, 0.004);
      r.sub(0.7, 150, 50, 0.25, 0.6);
      r.impulses({ t: 0.7, dur: 0.5, rate: 250, hp: 3000, gain: 0.45 });
      r.chime(0.7, mtof(93), 0.6, 0.1);
    },
  },
  secret_found: {
    bus: 'sfx', dur: 2.0, level: -17, variants: 1, max: 1, gap: 1, pj: 0, spatial: false, priority: 4, stereo: true,
    build(k) {
      const r = k.room(1.6, 0.4, 0.7);
      // a small discovery phrase in D dorian quoting the Last Ember motif's opening (D F E ... A)
      const phrase: Array<[number, number]> = [[62, 0], [65, 0.14], [64, 0.28], [69, 0.42], [74, 0.62]];
      for (const [m, t] of phrase) {
        r.bell(t, mtof(m + 12), 1.2, 0.08);
        r.chime(t, mtof(m + 12), 0.8, 0.12);
      }
      r.tone({ t: 0.6, dur: 1.2, f: mtof(50), type: 'triangle', gain: 0.12, a: 0.2 });
    },
  },
  lava_burst: {
    bus: 'sfx', dur: 1.0, level: -19, variants: 3, max: 3, gap: 0.1, priority: 2,
    build(k) {
      const r = k.room(0.6, 0.2, 0.3);
      // viscous bubble pops + eruption whoosh + sizzle
      for (let i = 0; i < 4; i++) {
        const t = k.r(0, 0.25);
        r.tone({ t, dur: 0.08, f: [k.r(90, 180), k.r(300, 500)], gain: 0.35, a: 0.003 });
      }
      r.noise({ t: 0.15, dur: 0.6, color: 'pink', lp: [300, 1600, 400], gain: 0.7, a: 0.05, drive: 2 });
      r.sub(0.15, 80, 40, 0.3, 0.6);
      r.impulses({ t: 0.2, dur: 0.75, rate: 250, hp: 3000, gain: 0.35 });
    },
  },
  vent_flame: {
    bus: 'sfx', dur: 1.2, level: -18, variants: 2, max: 3, gap: 0.1, priority: 2,
    build(k) {
      // gas jet roar with flutter
      k.click(0, 0.3, 1500, 0.01);
      k.noise({ t: 0, dur: 1.1, color: 'white', bp: [700, 1400, 900], q: 0.6, gain: 0.5, a: 0.06, drive: 1.5, trem: { rate: 18, depth: 0.35 }, shape: 'sus' });
      k.noise({ t: 0, dur: 1.1, color: 'brown', lp: 400, gain: 0.5, a: 0.05, shape: 'sus' });
      k.impulses({ t: 0.05, dur: 1.0, rate: 160, bp: 3000, gain: 0.35, shape: 'flat' });
    },
  },
};

export const BOSS_SFX: SfxTable = {
  boss_intro: {
    bus: 'sfx', dur: 3.6, level: -11, variants: 1, max: 1, gap: 1, pj: 0, spatial: false, priority: 6, stereo: true, duck: { db: -12, hold: 2.2, release: 1.2 },
    build(k) {
      const r = k.room(3.0, 0.45, 0.4);
      // low brass-like stab swelling (C minor with ♭2), gong + sub boom
      r.sub(0, 70, 30, 1.5, 1.0);
      r.metal(0, 98, 3.2, 0.12, PLATE, undefined, 0.85);
      for (const m of [36, 43, 48, 49, 55]) r.tone({ t: 0, dur: 3.0, f: mtof(m), type: 'sawtooth', lp: [300, 1800, 400], gain: 0.08, a: 0.25, detune: m % 2 ? 9 : -9, drive: 1.2 });
      r.noise({ t: 0, dur: 1.6, color: 'brown', lp: [900, 100], gain: 0.5 });
      r.click(0, 0.6, 1000, 0.012);
    },
  },
  boss_roar: {
    bus: 'sfx', dur: 2.0, level: -10, variants: 2, max: 1, gap: 0.5, pj: 0.04, priority: 6, stereo: true, duck: { db: -10, hold: 0.9, release: 0.8 },
    build(k) {
      const r = k.room(1.4, 0.3, 0.35);
      // formant roar: distorted saws + noise through vowel bands ("aah" → "ooh"), pitch sagging, vibrato
      const f0 = k.j(72, 0.08);
      const roar = r.gain(1);
      const f1 = k.filter('bandpass', [700, 500], 3, 0, 1.6, roar);
      const f2 = k.filter('bandpass', [1150, 800], 4, 0, 1.6, roar);
      const f3 = k.filter('lowpass', 300, 0.7, 0, 1.6, roar);
      const mixIn = k.ctx.createGain();
      mixIn.connect(f1); mixIn.connect(f2); mixIn.connect(f3);
      const ds = k.drive(4, mixIn);
      k.tone({ t: 0, dur: 1.6, f: [f0, f0 * 1.15, f0 * 0.8], type: 'sawtooth', gain: 0.6, a: 0.12, vib: { rate: 6, depth: 35 }, dest: ds });
      k.tone({ t: 0, dur: 1.6, f: [f0 * 1.5, f0 * 1.7, f0 * 1.2], type: 'sawtooth', gain: 0.35, a: 0.15, vib: { rate: 7.3, depth: 40 }, dest: ds });
      k.noise({ t: 0, dur: 1.6, color: 'pink', gain: 0.5, a: 0.1, trem: { rate: 23, depth: 0.5 }, dest: ds });
      r.sub(0, 60, 35, 1.2, 0.5);
    },
  },
  boss_phase: {
    bus: 'sfx', dur: 3.0, level: -12, variants: 1, max: 1, gap: 1, pj: 0, spatial: false, priority: 6, stereo: true, duck: { db: -10, hold: 1.0, release: 1.0 },
    build(k) {
      const r = k.room(2.5, 0.4, 0.5);
      r.noise({ t: 0, dur: 0.9, color: 'white', hp: [500, 3000], gain: 0.4, shape: 'swell', pan: [-0.5, 0.5] });
      r.tone({ t: 0, dur: 0.9, f: [80, 160], type: 'sawtooth', lp: [300, 2000], gain: 0.2, shape: 'swell', drive: 2 });
      const ti = 0.9;
      r.click(ti, 0.7, 1200, 0.01);
      r.sub(ti, 90, 28, 0.9, 1.0);
      r.metal(ti, 147, 2.0, 0.15, PLATE, undefined, 0.85);
      r.noise({ t: ti, dur: 1.2, color: 'brown', lp: [1500, 100], gain: 0.6 });
    },
  },
  boss_slam: {
    bus: 'sfx', dur: 1.8, level: -10, variants: 3, max: 2, gap: 0.1, priority: 5, stereo: true, duck: { db: -8, hold: 0.25, release: 0.7 },
    build(k) {
      const r = k.room(1.4, 0.28, 0.35);
      r.click(0, 0.8, 900, 0.015);
      r.sub(0, 70, 24, 0.8, 1.0);
      r.noise({ t: 0, dur: 0.35, color: 'pink', lp: [3500, 200], gain: 0.9, drive: 3 });
      r.impulses({ t: 0, dur: 0.5, rate: 1400, grain: [2, 14], bp: [1200, 400], q: 0.5, gain: 0.8, pan: [-0.4, 0.4] });
      r.noise({ t: 0.02, dur: 1.4, color: 'brown', lp: [800, 60], gain: 0.7 });
      r.impulses({ t: 0.2, dur: 1.2, rate: 40, grain: [3, 14], lp: 2500, gain: 0.3, pan: [0.5, -0.5] });
    },
  },
  boss_death: {
    bus: 'sfx', dur: 4.5, level: -10, variants: 1, max: 1, gap: 2, pj: 0, spatial: false, priority: 7, stereo: true, duck: { db: -16, hold: 2.5, release: 1.5 },
    build(k) {
      const r = k.room(3.5, 0.45, 0.4);
      r.click(0, 0.8, 1000, 0.015);
      r.sub(0, 80, 20, 2.0, 1.0);
      r.noise({ t: 0, dur: 1.5, color: 'pink', lp: [5000, 120], gain: 0.9, drive: 3 });
      // descending death-groan
      r.tone({ t: 0.05, dur: 2.5, f: [140, 40], type: 'sawtooth', lp: [2000, 150], gain: 0.25, vib: { rate: 5, depth: 50 }, drive: 2 });
      r.impulses({ t: 0.1, dur: 3.5, rate: 300, bp: 2800, q: 0.5, gain: 0.5 });
      r.impulses({ t: 0.6, dur: 3.0, rate: 15, grain: [4, 16], lp: 2000, gain: 0.35, pan: [-0.6, 0.6] });
      // second collapse
      r.sub(1.4, 60, 25, 1.0, 0.7);
      r.noise({ t: 1.4, dur: 2.5, color: 'brown', lp: [900, 60], gain: 0.6 });
      r.metal(1.4, 110, 2.8, 0.1, PLATE);
    },
  },
};

export const UI_SFX: SfxTable = {
  ui_move: {
    bus: 'ui', dur: 0.06, level: -29, variants: 2, max: 2, gap: 0.025, pj: 0.01, tj: 0, spatial: false, priority: 1,
    build(k) {
      k.tone({ t: 0, dur: 0.03, f: 2093, type: 'triangle', gain: 0.4, a: 0.0008 });
      k.noise({ t: 0, dur: 0.008, hp: 5000, gain: 0.12 });
    },
  },
  ui_select: {
    bus: 'ui', dur: 0.2, level: -25, variants: 1, max: 2, gap: 0.04, pj: 0, tj: 0, spatial: false, priority: 2,
    build(k) {
      k.tone({ t: 0, dur: 0.07, f: 1318.5, type: 'triangle', gain: 0.35, a: 0.001 });
      k.tone({ t: 0.05, dur: 0.12, f: 1975.5, type: 'triangle', gain: 0.35, a: 0.001 });
      k.noise({ t: 0, dur: 0.008, hp: 5000, gain: 0.1 });
    },
  },
  ui_back: {
    bus: 'ui', dur: 0.2, level: -26, variants: 1, max: 2, gap: 0.04, pj: 0, tj: 0, spatial: false, priority: 2,
    build(k) {
      k.tone({ t: 0, dur: 0.07, f: 1568, type: 'triangle', gain: 0.35, a: 0.001 });
      k.tone({ t: 0.05, dur: 0.12, f: 1046.5, type: 'triangle', gain: 0.35, a: 0.001 });
    },
  },
  ui_error: {
    bus: 'ui', dur: 0.26, level: -24, variants: 1, max: 1, gap: 0.08, pj: 0, tj: 0, spatial: false, priority: 2,
    build(k) {
      for (const t of [0, 0.11]) {
        k.tone({ t, dur: 0.08, f: 196, type: 'square', lp: 1200, gain: 0.25, a: 0.002, shape: 'sus' });
        k.tone({ t, dur: 0.08, f: 207.6, type: 'square', lp: 1200, gain: 0.2, a: 0.002, shape: 'sus' });
      }
    },
  },
  ui_buy: {
    bus: 'ui', dur: 0.55, level: -22, variants: 1, max: 2, gap: 0.06, pj: 0, tj: 0, spatial: false, priority: 2,
    build(k) {
      k.click(0, 0.3, 4000, 0.003);
      k.metal(0, 2600, 0.1, 0.06, METAL);
      [81, 86, 90].forEach((m, i) => k.chime(0.02 + i * 0.06, mtof(m), 0.4, 0.2));
    },
  },
  ui_equip: {
    bus: 'ui', dur: 0.35, level: -22, variants: 1, max: 2, gap: 0.06, pj: 0, tj: 0, spatial: false, priority: 2,
    build(k) {
      k.click(0, 0.5, 2500, 0.004);
      k.metal(0.0, 640, 0.18, 0.1, PLATE);
      k.sub(0, 160, 90, 0.06, 0.4);
      k.click(0.07, 0.3, 3500, 0.003);
    },
  },
  ui_open: {
    bus: 'ui', dur: 0.3, level: -26, variants: 1, max: 2, gap: 0.06, pj: 0, tj: 0, spatial: false, priority: 1,
    build(k) {
      k.whoosh({ t: 0, dur: 0.16, f: [900, 3500], q: 1, gain: 0.35, peakAt: 0.7 });
      k.tone({ t: 0.12, dur: 0.12, f: 1760, type: 'triangle', gain: 0.25, a: 0.001 });
    },
  },
  ui_close: {
    bus: 'ui', dur: 0.26, level: -27, variants: 1, max: 2, gap: 0.06, pj: 0, tj: 0, spatial: false, priority: 1,
    build(k) {
      k.whoosh({ t: 0, dur: 0.14, f: [3200, 800], q: 1, gain: 0.35, peakAt: 0.3 });
      k.tone({ t: 0.08, dur: 0.1, f: 1174.7, type: 'triangle', gain: 0.22, a: 0.001 });
    },
  },
};

export { GLASS };
