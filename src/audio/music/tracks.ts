/**
 * Adaptive score. Each track = key + progression + layers; every layer has an intensity window
 * (`on` fades it in, `off` fades it out) so setIntensity() crossfades explore → combat stems.
 * Boss tracks: intensity 0..0.45 = phase 1, ~0.55 = phase 2, ≥0.85 = phase 3 (desperation).
 * The Last Ember motif (theory.ts) recurs in title, hub, lab, every planet, every boss P3, death and victory.
 */
import { MODES, deg, chordOf, LAST_EMBER_MOTIF, MOTIF_HEAD, type Key } from './theory';
import type { InstName, NoteOpt } from './instruments';
import type { Rng } from '../rng';

export interface NoteEv { s: number; d: number; m: number; v: number; i: InstName; o?: NoteOpt }
export interface BarCtx {
  bar: number;
  key: Key;
  chordDeg: number;
  chord: number[];
  spb: number;
  spbeat: number;
  rng: Rng;
}
export interface LayerDef {
  name: string;
  on?: [number, number];
  off?: [number, number];
  gain: number;
  send?: number;
  echo?: number;
  lp?: number;
  bar(c: BarCtx): NoteEv[];
}
export interface TrackDef {
  id: string;
  bpm: number;
  key: Key;
  prog: number[];
  chordBars: number;
  layers: LayerDef[];
  gain: number;
  loop: boolean;
  lengthBars?: number;
  seed: number;
}

// ---------------------------------------------------------------- pattern helpers
const VEL: Record<string, number> = { X: 1.15, x: 1, o: 0.65, '-': 0.38 };
function hits(pat: string, i: InstName, m = 60, v = 1, o?: NoteOpt, d = 1): NoteEv[] {
  const out: NoteEv[] = [];
  for (let s = 0; s < pat.length; s++) if (VEL[pat[s]]) out.push({ s, d, m, v: v * VEL[pat[s]], i, o });
  return out;
}
const sus = (c: BarCtx, notes: number[], i: InstName, bars: number, v = 1, o?: NoteOpt): NoteEv[] =>
  notes.map((m) => ({ s: 0, d: c.spb * bars, m, v, i, o }));
const every = (c: BarCtx, n: number, at = 0) => c.bar % n === at;

/** Events of a motif (scale degrees) starting at `startBar` of a `period`-bar cycle. */
function motif(c: BarCtx, period: number, startBar: number, i: InstName, oct: number, v: number, o?: NoteOpt, m = LAST_EMBER_MOTIF, key = c.key): NoteEv[] {
  const rel = (c.bar % period) - startBar;
  if (rel < 0) return [];
  const out: NoteEv[] = [];
  let beat = 0;
  for (const [dg, b] of m) {
    const st = beat * c.spbeat - rel * c.spb;
    if (st >= 0 && st < c.spb) out.push({ s: st, d: b * c.spbeat, m: deg(key, dg) + oct * 12, v, i, o });
    beat += b;
  }
  return out;
}
function arp(c: BarCtx, seq: number[], every: number, i: InstName, oct: number, v: number, d = every, o?: NoteOpt): NoteEv[] {
  const tones = [...c.chord, ...c.chord.map((x) => x + 12), c.chord[0] + 24];
  const out: NoteEv[] = [];
  for (let n = 0, s = 0; s < c.spb; s += every, n++) out.push({ s, d, m: tones[seq[n % seq.length]] + oct * 12, v: v * (n % 4 === 0 ? 1 : 0.8), i, o });
  return out;
}
const root = (c: BarCtx, oct: number) => c.chord[0] + oct * 12;

const K = (root: number, mode: keyof typeof MODES): Key => ({ root, mode: MODES[mode] });

export const TRACKS: Record<string, TrackDef> = {
  // ---------------------------------------------------------------- title: sparse, haunting
  title: {
    id: 'title', bpm: 54, key: K(62, 'aeolian'), prog: [0, 5, 3, 4], chordBars: 2, gain: 0.68, loop: true, seed: 1,
    layers: [
      { name: 'drone', gain: 0.9, send: 0.5, bar: (c) => (every(c, 4) ? [{ s: 0, d: c.spb * 4, m: 38, v: 1, i: 'drone', o: { bright: 0.25, attack: 3, release: 3 } }] : []) },
      { name: 'choir', gain: 0.85, send: 0.8, bar: (c) => (every(c, 2) ? sus(c, c.chord.map((m) => m - 12), 'choir', 2, 0.8, { vowel: 'o' }) : []) },
      { name: 'bell', gain: 0.55, send: 1.0, bar: (c) => [...motif(c, 16, 4, 'bell', 1, 0.55, { bright: 0.6 }), ...(every(c, 4, 2) ? [{ s: 0, d: 16, m: root(c, -1), v: 0.4, i: 'bell' as InstName }] : [])] },
      { name: 'air', on: [0.3, 0.8], gain: 0.5, send: 0.8, bar: (c) => (every(c, 2) ? sus(c, c.chord.map((m) => m + 12), 'choir', 2, 0.5, { vowel: 'u' }) : []) },
    ],
  },
  // ---------------------------------------------------------------- hub: The Last Ember (ship), warm + melancholic
  hub: {
    id: 'hub', bpm: 72, key: K(62, 'dorian'), prog: [0, 2, 6, 3], chordBars: 2, gain: 0.62, loop: true, seed: 2,
    layers: [
      { name: 'pad', gain: 0.75, send: 0.45, bar: (c) => (every(c, 2) ? sus(c, c.chord.map((m) => m - 12), 'pad', 2, 0.8, { bright: 0.3 }) : []) },
      { name: 'bass', gain: 0.7, bar: (c) => [{ s: 0, d: c.spb, m: root(c, -2), v: 0.8, i: 'subbass' }] },
      { name: 'arp', gain: 0.6, send: 0.35, bar: (c) => arp(c, [0, 1, 2, 3, 4, 3, 2, 1], 2, 'harp', -1, 0.7 + c.rng() * 0.2, 4) },
      { name: 'motif', gain: 0.6, send: 0.55, bar: (c) => motif(c, 8, 4, 'bell', 1, 0.55, { bright: 0.45 }) },
      { name: 'strings', on: [0.3, 0.8], gain: 0.5, send: 0.5, bar: (c) => (every(c, 2) ? sus(c, c.chord, 'strings', 2, 0.8) : []) },
      { name: 'heart', on: [0.5, 1], gain: 0.5, bar: () => [...hits('x..o............', 'tom', 38, 0.7)] },
    ],
  },
  // ---------------------------------------------------------------- lab / training deck: minimal pulse
  lab: {
    id: 'lab', bpm: 112, key: K(64, 'aeolian'), prog: [0, 0, 5, 6], chordBars: 2, gain: 1.6, loop: true, seed: 3,
    layers: [
      { name: 'pulse', gain: 0.6, send: 0.1, bar: (c) => Array.from({ length: 8 }, (_, n) => ({ s: n * 2, d: 1.5, m: root(c, -2) + (n % 4 === 3 ? 12 : 0), v: n % 2 ? 0.7 : 1, i: 'pulse' as InstName, o: { bright: 0.25 + 0.3 * c.rng() } })) },
      { name: 'ticks', gain: 0.4, bar: () => hits('x-o-x-o-x-o-x-oo', 'hat', 60, 0.6) },
      { name: 'drone', gain: 0.45, send: 0.4, bar: (c) => (every(c, 4) ? [{ s: 0, d: c.spb * 4, m: 40, v: 0.8, i: 'drone' as InstName }] : []) },
      { name: 'motif', off: [0.3, 0.6], gain: 0.5, send: 0.3, echo: 0.35, bar: (c) => motif(c, 16, 8, 'pluck', 0, 0.55, { bright: 0.4 }) },
      { name: 'beat', on: [0.2, 0.6], gain: 0.75, bar: () => [...hits('x...x...x...x...', 'kick'), ...hits('....x.......x...', 'snare', 60, 0.6)] },
      { name: 'stabs', on: [0.5, 1], gain: 0.5, send: 0.2, bar: (c) => c.chord.flatMap((m) => hits('..x...x...x..x.x', 'pluck', m, 0.6, { bright: 0.7 }, 1)) },
    ],
  },
  // ---------------------------------------------------------------- Ashkar: industrial foundry, C phrygian
  ashkar: {
    id: 'ashkar', bpm: 90, key: K(60, 'phrygian'), prog: [0, 1, 0, 6], chordBars: 2, gain: 1.0, loop: true, seed: 4,
    layers: [
      { name: 'drone', gain: 0.8, send: 0.3, bar: (c) => (every(c, 4) ? [{ s: 0, d: c.spb * 4, m: 36, v: 1, i: 'drone' as InstName, o: { bright: 0.5 } }] : []) },
      { name: 'rumble', gain: 0.6, bar: (c) => (every(c, 2) ? [{ s: 0, d: c.spb * 2, m: 30, v: 1, i: 'rumble' as InstName }] : []) },
      { name: 'hammer', off: [0.4, 0.8], gain: 0.5, send: 0.6, bar: (c) => hits('x.......x..x....', 'hammer', 55, 0.8).filter(() => c.rng() > 0.3) },
      { name: 'anvil', gain: 0.4, send: 0.6, bar: (c) => (c.bar % 2 ? [{ s: 8, d: 8, m: c.rng() > 0.5 ? 72 : 79, v: 0.6, i: 'anvil' as InstName }] : []) },
      { name: 'motif', off: [0.3, 0.6], gain: 0.5, send: 0.6, bar: (c) => motif(c, 16, 0, 'mbell', 0, 0.7) },
      { name: 'perc', on: [0.2, 0.6], gain: 0.8, send: 0.15, bar: (c) => [...hits('x..x..x...x.x...', 'kick'), ...hits('....x.......x...', 'msnare', 60, 0.8), ...(c.bar % 4 === 3 ? hits('............xoxo', 'tom', 45, 0.7) : [])] },
      { name: 'ostinato', on: [0.35, 0.75], gain: 0.55, bar: (c) => [0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 3, 2, 1, 0].map((p, s) => ({ s, d: 0.9, m: deg(c.key, c.chordDeg + p) - 24, v: s % 4 === 0 ? 1 : 0.65, i: 'bass' as InstName, o: { bright: 0.45 } })) },
      { name: 'brass', on: [0.65, 1], gain: 0.5, send: 0.3, bar: (c) => c.chord.flatMap((m) => hits('x.....x...x.....', 'brass', m - 12, 0.8, undefined, 2)) },
    ],
  },
  // ---------------------------------------------------------------- Ulun: drowned archive, submerged
  ulun: {
    id: 'ulun', bpm: 76, key: K(57, 'aeolian'), prog: [0, 3, 5, 4], chordBars: 2, gain: 0.55, loop: true, seed: 5,
    layers: [
      { name: 'chorus', gain: 0.8, send: 0.6, lp: 1500, bar: (c) => (every(c, 2) ? sus(c, c.chord, 'pad', 2, 0.9, { bright: 0.2, detune: 18 }) : []) },
      { name: 'sub', gain: 0.6, bar: (c) => (every(c, 2) ? [{ s: 0, d: c.spb * 2, m: root(c, -1), v: 0.8, i: 'subbass' as InstName }] : []) },
      { name: 'drips', gain: 0.5, echo: 0.6, send: 0.4, bar: (c) => { const pent = [0, 2, 4, 7, 9]; const out: NoteEv[] = []; for (let s = 0; s < 16; s++) if (c.rng() < 0.12) out.push({ s, d: 1, m: c.key.root + 24 + pent[Math.floor(c.rng() * 5)], v: 0.6, i: 'drip' }); return out; } },
      { name: 'arp', gain: 0.45, echo: 0.5, lp: 2500, bar: (c) => arp(c, [0, 1, 2, 3, 4, 3], 3, 'drip', 1, 0.7) },
      { name: 'bells', gain: 0.55, send: 0.8, bar: (c) => [...motif(c, 16, 8, 'mbell', 1, 0.7), ...(every(c, 4) ? [{ s: 0, d: 16, m: root(c, 0), v: 0.6, i: 'mbell' as InstName }] : [])] },
      { name: 'toms', on: [0.25, 0.65], gain: 0.7, send: 0.3, bar: () => [...hits('x.....x...x.....', 'tom', 40), ...hits('o-o-o-o-o-o-o-o-', 'shaker', 60, 0.7)] },
      { name: 'pulse', on: [0.4, 0.9], gain: 0.5, bar: (c) => Array.from({ length: 8 }, (_, n) => ({ s: n * 2, d: 1.6, m: root(c, -2), v: n % 2 ? 0.55 : 1, i: 'pulse' as InstName, o: { bright: 0.3 } })) },
      { name: 'choir', on: [0.65, 1], gain: 0.55, send: 0.7, bar: (c) => (every(c, 2) ? sus(c, c.chord.map((m) => m + 12), 'choir', 2, 0.8, { vowel: 'u' }) : []) },
    ],
  },
  // ---------------------------------------------------------------- Verge: vast crimson necropolis
  verge: {
    id: 'verge', bpm: 60, key: K(59, 'phrygian'), prog: [0, 1, 5, 0], chordBars: 2, gain: 0.85, loop: true, seed: 6,
    layers: [
      { name: 'choir', gain: 0.8, send: 0.9, bar: (c) => (every(c, 2) ? sus(c, c.chord.map((m) => m - 12), 'choir', 2, 0.85, { vowel: 'a', detune: 25 }) : []) },
      { name: 'drone', gain: 0.7, send: 0.4, bar: (c) => (every(c, 4) ? [{ s: 0, d: c.spb * 4, m: 35, v: 1, i: 'drone' as InstName, o: { bright: 0.2 } }] : []) },
      { name: 'void', gain: 0.5, send: 0.9, bar: (c) => (c.bar % 2 ? [{ s: 0, d: c.spb * 2, m: root(c, 1), v: 0.8, i: 'swell' as InstName }] : []) },
      { name: 'tension', gain: 0.3, send: 0.8, bar: (c) => (every(c, 4, 2) ? sus(c, [83, 84], 'strings', 2, 0.6, { attack: 1.5 }) : []) },
      { name: 'motif', off: [0.4, 0.7], gain: 0.5, send: 0.8, bar: (c) => [...motif(c, 16, 8, 'choir', 0, 0.7, { vowel: 'o', attack: 0.3 }), ...(every(c, 4) ? [{ s: 0, d: 16, m: 47, v: 0.6, i: 'bell' as InstName }] : [])] },
      { name: 'taiko', on: [0.2, 0.6], gain: 0.8, send: 0.35, bar: () => [...hits('x.......x..x....', 'taiko', 40), ...hits('....o.......o.o.', 'tom', 47, 0.6)] },
      { name: 'trem', on: [0.4, 0.9], gain: 0.55, send: 0.4, bar: (c) => sus(c, c.chord, 'trem', 1, 0.8) },
      { name: 'ostinato', on: [0.6, 1], gain: 0.55, bar: (c) => [0, 0, 1, 0, 2, 0, 3, 1].map((p, n) => ({ s: n * 2, d: 1.8, m: deg(c.key, c.chordDeg + p) - 24, v: 0.9, i: 'bass' as InstName })) },
    ],
  },
  // ---------------------------------------------------------------- bosses
  boss_ashkar: {
    id: 'boss_ashkar', bpm: 140, key: K(60, 'phrygian'), prog: [0, 0, 1, 0, 0, 0, 6, 1], chordBars: 1, gain: 0.95, loop: true, seed: 7,
    layers: [
      { name: 'drums', gain: 0.85, send: 0.12, bar: (c) => [...hits('x..x..x.x..x..x.', 'kick'), ...hits('....x.......x...', 'msnare'), ...hits('x.o.x.o.x.o.x.o.', 'hat', 60, 0.6), ...(c.bar % 4 === 3 ? hits('............xxxx', 'tom', 43, 0.8) : [])] },
      { name: 'gallop', gain: 0.6, bar: (c) => hits('x.xxx.xxx.xxx.xx', 'bass', root(c, -2), 0.9, { bright: 0.55 }, 0.9) },
      { name: 'drone', gain: 0.5, send: 0.3, bar: (c) => (every(c, 4) ? [{ s: 0, d: c.spb * 4, m: 36, v: 1, i: 'drone' as InstName, o: { bright: 0.6, attack: 0.5 } }] : []) },
      { name: 'p2_brass', on: [0.45, 0.6], gain: 0.55, send: 0.3, bar: (c) => c.chord.flatMap((m) => hits('x.....x.....x...', 'brass', m - 12, 0.85, undefined, 3)) },
      { name: 'p2_anvil', on: [0.45, 0.6], gain: 0.35, send: 0.4, bar: () => [...hits('....x.......x...', 'anvil', 84, 0.7), ...hits('-x-x-x-x-x-x-x-x', 'hat', 60, 0.5)] },
      { name: 'p3_choir', on: [0.8, 0.95], gain: 0.55, send: 0.6, bar: (c) => sus(c, c.chord, 'choir', 1, 0.85, { vowel: 'a', attack: 0.3 }) },
      { name: 'p3_motif', on: [0.8, 0.95], gain: 0.45, send: 0.3, bar: (c) => motif(c, 4, 0, 'lead', 1, 0.8, { bright: 0.7 }) },
    ],
  },
  boss_ulun: {
    id: 'boss_ulun', bpm: 124, key: K(57, 'harmonicMinor'), prog: [0, 5, 3, 4], chordBars: 2, gain: 0.82, loop: true, seed: 8,
    layers: [
      { name: 'organ', gain: 0.6, send: 0.6, bar: (c) => (every(c, 2) ? sus(c, c.chord, 'organ', 2, 0.9) : []) },
      { name: 'drums', gain: 0.8, send: 0.2, bar: () => [...hits('x.......x.......', 'kick'), ...hits('x..x..x.x..x..x.', 'tom', 38, 0.7)] },
      { name: 'slam', gain: 0.5, send: 0.7, bar: (c) => (every(c, 2) ? [{ s: 0, d: 16, m: root(c, -1), v: 0.9, i: 'mbell' as InstName }, { s: 0, d: 8, m: 33, v: 0.6, i: 'boom' as InstName }] : []) },
      { name: 'sub', gain: 0.55, bar: (c) => [{ s: 0, d: c.spb, m: root(c, -2), v: 0.8, i: 'subbass' }] },
      { name: 'p2_arp', on: [0.45, 0.6], gain: 0.4, send: 0.4, bar: (c) => arp(c, [0, 1, 2, 3, 2, 1, 4, 3], 1, 'organ', 0, 0.6, 0.8, { attack: 0.01, release: 0.1 }) },
      { name: 'p2_snare', on: [0.45, 0.6], gain: 0.6, bar: () => [...hits('....x.......x...', 'snare'), ...hits('x-x-x-x-x-x-x-x-', 'hat', 60, 0.5)] },
      { name: 'p3_choir', on: [0.8, 0.95], gain: 0.6, send: 0.7, bar: (c) => (every(c, 2) ? sus(c, c.chord.map((m) => m + 12), 'choir', 2, 0.8, { vowel: 'o' }) : []) },
      { name: 'p3_motif', on: [0.8, 0.95], gain: 0.5, send: 0.6, bar: (c) => motif(c, 8, 0, 'bell', 1, 0.8, { bright: 1 }) },
    ],
  },
  boss_verge: {
    id: 'boss_verge', bpm: 150, key: K(59, 'phrygian'), prog: [0, 0, 1, 1, 5, 5, 6, 1], chordBars: 1, gain: 0.8, loop: true, seed: 9,
    layers: [
      { name: 'harpsi', gain: 0.5, send: 0.3, bar: (c) => arp(c, [0, 1, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3, 4, 5], 1, 'harpsi', 0, 0.7, 0.9) },
      { name: 'taiko', gain: 0.8, send: 0.3, bar: () => [...hits('x..x..x...x.x...', 'taiko', 38), ...hits('o.o.o.o.o.o.o.o.', 'hat', 60, 0.5)] },
      { name: 'sub', gain: 0.55, bar: (c) => [{ s: 0, d: c.spb, m: root(c, -2), v: 0.8, i: 'subbass' }] },
      { name: 'p2_trem', on: [0.45, 0.6], gain: 0.5, send: 0.4, bar: (c) => sus(c, c.chord.map((m) => m - 12), 'trem', 1, 0.9) },
      { name: 'p2_hits', on: [0.45, 0.6], gain: 0.55, send: 0.3, bar: (c) => [...hits('....x.......x...', 'snare'), ...(every(c, 4) ? [{ s: 0, d: 8, m: 31, v: 0.8, i: 'boom' as InstName }] : []), ...c.chord.flatMap((m) => hits('x.........x.....', 'brass', m - 12, 0.7, undefined, 2))] },
      { name: 'p3_choir', on: [0.8, 0.95], gain: 0.55, send: 0.7, bar: (c) => sus(c, c.chord, 'choir', 1, 0.85, { vowel: 'a', detune: 22, attack: 0.3 }) },
      { name: 'p3_motif', on: [0.8, 0.95], gain: 0.45, send: 0.4, bar: (c) => [...motif(c, 4, 0, 'lead', 1, 0.8, { bright: 0.8 }), ...hits('x.x.x.x.x.x.x.x.', 'kick', 60, 0.8)] },
    ],
  },
  // ---------------------------------------------------------------- stings
  death: {
    id: 'death', bpm: 66, key: K(62, 'aeolian'), prog: [0], chordBars: 4, gain: 0.85, loop: false, lengthBars: 2, seed: 10,
    layers: [
      { name: 'boom', gain: 0.8, send: 0.6, bar: (c) => (c.bar === 0 ? [{ s: 0, d: 16, m: 26, v: 1, i: 'boom' }] : []) },
      { name: 'cluster', gain: 0.6, send: 0.8, bar: (c) => (c.bar === 0 ? sus(c, [50, 53, 57, 58], 'pad', 2, 0.8, { bright: 0.2, attack: 0.4, release: 3 }) : []) },
      { name: 'fall', gain: 0.6, send: 0.9, bar: (c) => (c.bar === 0 ? [[4, 2], [2, 6], [1, 10]] : [[0, 0], [-3, 8]]).map(([dg, s]) => ({ s, d: 12, m: deg(c.key, dg) + 12, v: 0.7, i: 'bell' as InstName, o: { bright: 0.5 } })) },
    ],
  },
  victory: {
    id: 'victory', bpm: 92, key: K(62, 'ionian'), prog: [0, 3, 4, 0], chordBars: 1, gain: 0.95, loop: false, lengthBars: 4, seed: 11,
    layers: [
      { name: 'rise', gain: 0.55, send: 0.4, bar: (c) => (c.bar === 0 ? Array.from({ length: 16 }, (_, n) => ({ s: n, d: 3, m: deg(c.key, n - 7), v: 0.6 + n * 0.02, i: 'harp' as InstName })) : []) },
      { name: 'drum', gain: 0.6, send: 0.5, bar: (c) => (c.bar === 0 || c.bar === 3 ? [{ s: 0, d: 4, m: 38, v: 1, i: 'taiko' as InstName }] : []) },
      { name: 'motif', gain: 0.6, send: 0.5, bar: (c) => (c.bar >= 1 && c.bar <= 2 ? motif({ ...c, bar: c.bar - 1 }, 99, 0, 'brass', 0, 0.8, undefined, MOTIF_HEAD) : []) },
      { name: 'bell', gain: 0.5, send: 0.7, bar: (c) => (c.bar >= 1 && c.bar <= 2 ? motif({ ...c, bar: c.bar - 1 }, 99, 0, 'bell', 1, 0.6, undefined, MOTIF_HEAD) : c.bar === 3 ? [{ s: 0, d: 32, m: 74, v: 0.8, i: 'bell' }] : []) },
      { name: 'final', gain: 0.6, send: 0.7, bar: (c) => (c.bar === 3 ? sus(c, [50, 57, 62, 66, 69, 76], 'pad', 3, 0.9, { bright: 0.6, attack: 0.1, release: 3 }) : []) },
    ],
  },
};

export function chordForBar(t: TrackDef, bar: number): { d: number; chord: number[] } {
  const d = t.prog[Math.floor(bar / t.chordBars) % t.prog.length];
  return { d, chord: chordOf(t.key, d) };
}
