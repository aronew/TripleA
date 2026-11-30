/**
 * Biome / hub-deck ambience beds: looping filtered noise layers + slow LFOs + scheduled random events.
 * Events are generated with a seeded RNG through the same synthesis kit.
 */
import { Kit } from './dsp/kit';
import { makeRng } from './rng';

interface Bed { color: 'white' | 'pink' | 'brown'; type: BiquadFilterType; f: number; q?: number; gain: number; lfo?: [number, number] }
interface Ev { rate: number; play(k: Kit, t: number): void }
interface AmbDef { beds: Bed[]; hum?: Array<[number, number]>; events: Ev[]; gain: number }

const crackle: Ev = { rate: 9, play: (k, t) => k.impulses({ t, dur: 0.25, rate: 40, bp: 2500, gain: 0.35, grain: [0.3, 1.5] }) };
const machinery: Ev = { rate: 0.12, play: (k, t) => { k.click(t, 0.15, 1200, 0.01); k.metal(t, k.r(200, 500), 0.4, 0.03); } };
const hiss: Ev = { rate: 0.06, play: (k, t) => k.noise({ t, dur: k.r(0.8, 1.6), hp: 2500, gain: 0.12, a: 0.1 }) };
const beep: Ev = { rate: 0.1, play: (k, t) => { const f = k.pick([1760, 2093, 2349]); k.tone({ t, dur: 0.06, f, gain: 0.05 }); k.tone({ t: t + 0.1, dur: 0.06, f: f * 1.25, gain: 0.04 }); } };
const SHIP_HUM: Array<[number, number]> = [[50, 0.05], [100, 0.025], [150, 0.01]];

const AMB: Record<string, AmbDef> = {
  ashkar: {
    gain: 1, hum: [[38, 0.04]],
    beds: [{ color: 'brown', type: 'lowpass', f: 160, gain: 0.5, lfo: [0.07, 60] }, { color: 'pink', type: 'bandpass', f: 900, q: 0.8, gain: 0.05, lfo: [0.11, 300] }],
    events: [
      { rate: 1.6, play: (k, t) => { const f = k.r(80, 200); k.tone({ t, dur: 0.1, f: [f, f * 2.8], gain: 0.18, a: 0.004 }); k.noise({ t, dur: 0.12, color: 'brown', lp: 500, gain: 0.12 }); } }, // lava bubble
      { rate: 0.08, play: (k, t) => k.noise({ t, dur: 1.5, color: 'pink', lp: [300, 1200, 300], gain: 0.15, a: 0.3 }) },
      crackle,
    ],
  },
  ulun: {
    gain: 1, beds: [{ color: 'brown', type: 'lowpass', f: 260, gain: 0.35, lfo: [0.05, 80] }, { color: 'pink', type: 'bandpass', f: 500, q: 3, gain: 0.06, lfo: [0.09, 200] }],
    events: [
      { rate: 1.2, play: (k, t) => { const f = k.r(900, 2200); k.tone({ t, dur: 0.12, f: [f * 0.7, f * 1.3], gain: 0.1, a: 0.002 }); } }, // drip
      { rate: 0.05, play: (k, t) => k.to(k.filter('lowpass', 700, 0.5, t, 4, k.out)).bell(t, k.r(180, 300), 4, 0.04) }, // distant muffled bell
      { rate: 0.15, play: (k, t) => k.noise({ t, dur: 0.6, color: 'brown', lp: 400, gain: 0.15, trem: { rate: 14, depth: 0.8 } }) }, // gurgle
    ],
  },
  verge: {
    gain: 2.4, hum: [[55, 0.03], [55.7, 0.03]],
    beds: [{ color: 'pink', type: 'bandpass', f: 400, q: 1.5, gain: 0.12, lfo: [0.04, 250] }, { color: 'white', type: 'bandpass', f: 2500, q: 4, gain: 0.02, lfo: [0.06, 1500] }],
    events: [
      { rate: 0.1, play: (k, t) => k.noise({ t, dur: 3, color: 'pink', bp: [300, 1200], q: 4, gain: 0.12, shape: 'swell' }) }, // void swell
      { rate: 0.12, play: (k, t) => k.tone({ t, dur: 1.2, f: k.r(2500, 4000), gain: 0.012, a: 0.4 }) }, // glint
    ],
  },
  ruins: { gain: 1, beds: [{ color: 'pink', type: 'bandpass', f: 600, q: 1, gain: 0.2, lfo: [0.06, 400] }], events: [{ rate: 0.2, play: (k, t) => k.impulses({ t, dur: 0.4, rate: 50, grain: [2, 6], lp: 1500, gain: 0.2 }) }] },
  title: { gain: 0.8, beds: [{ color: 'pink', type: 'bandpass', f: 500, q: 1.2, gain: 0.18, lfo: [0.05, 300] }], events: [] },
  hub: { gain: 1, hum: SHIP_HUM, beds: [{ color: 'brown', type: 'lowpass', f: 300, gain: 0.25 }, { color: 'pink', type: 'bandpass', f: 1800, q: 1, gain: 0.03 }], events: [crackle, machinery] },
  lab: { gain: 1.5, hum: SHIP_HUM, beds: [{ color: 'pink', type: 'bandpass', f: 700, q: 0.7, gain: 0.08 }], events: [machinery, beep] },
  bridge: { gain: 2.4, hum: [[60, 0.03], [120, 0.015]], beds: [{ color: 'pink', type: 'lowpass', f: 500, gain: 0.08 }], events: [beep, { rate: 0.15, play: (k, t) => k.tone({ t, dur: 0.3, f: [600, 900], type: 'triangle', gain: 0.03 }) }] },
  hangar: { gain: 1, hum: SHIP_HUM, beds: [{ color: 'brown', type: 'lowpass', f: 220, gain: 0.35, lfo: [0.05, 60] }, { color: 'white', type: 'bandpass', f: 900, q: 0.6, gain: 0.05 }], events: [machinery, hiss, { rate: 0.06, play: (k, t) => k.metal(t, k.r(120, 220), 1.6, 0.05) }] },
  forge: { gain: 1, hum: [[45, 0.03]], beds: [{ color: 'brown', type: 'lowpass', f: 200, gain: 0.3, lfo: [0.08, 60] }], events: [crackle, { rate: 0.35, play: (k, t) => { k.metal(t, k.r(600, 900), 0.9, 0.06); k.click(t, 0.2, 3000, 0.004); } }, hiss] },
  engineering: { gain: 1.3, hum: [[50, 0.06], [100, 0.03], [200, 0.012], [87, 0.01]], beds: [{ color: 'pink', type: 'bandpass', f: 400, q: 1, gain: 0.15, lfo: [0.3, 80] }], events: [machinery, hiss, { rate: 0.3, play: (k, t) => k.impulses({ t, dur: 0.3, rate: 200, hp: 3000, gain: 0.12 }) }] },
  quarters: { gain: 2.2, hum: [[50, 0.025]], beds: [{ color: 'brown', type: 'lowpass', f: 250, gain: 0.15 }], events: [crackle, { rate: 0.05, play: (k, t) => k.click(t, 0.1, 1500, 0.01) }] },
  medbay: { gain: 2.6, hum: [[60, 0.02]], beds: [{ color: 'pink', type: 'highpass', f: 3000, gain: 0.02 }], events: [{ rate: 0.9, play: (k, t) => k.tone({ t, dur: 0.08, f: 1318.5, gain: 0.035 }) }, hiss] },
  training: { gain: 1.5, hum: SHIP_HUM, beds: [{ color: 'pink', type: 'bandpass', f: 700, q: 0.7, gain: 0.08 }], events: [machinery, beep] },
};

export class AmbiencePlayer {
  readonly out: GainNode;
  private kit: Kit;
  private next: number[];
  private srcs: AudioScheduledSourceNode[] = [];
  constructor(private ctx: BaseAudioContext, dest: AudioNode, readonly id: string, start: number, fadeIn = 2) {
    const def = AMB[id];
    this.def = def;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(0, start);
    this.out.gain.linearRampToValueAtTime(def.gain * 0.7, start + fadeIn); // -3 dB: beds sit under the score (measured)
    this.out.connect(dest);
    this.kit = new Kit(ctx, this.out, makeRng(id.length * 977 + 13));
    for (const b of def.beds) {
      const src = this.kit.ctx.createBufferSource();
      src.buffer = noiseFor(ctx, b.color);
      src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = b.type; f.frequency.value = b.f; f.Q.value = b.q ?? 0.7;
      const g = ctx.createGain(); g.gain.value = b.gain;
      src.connect(f).connect(g).connect(this.out);
      if (b.lfo) { const l = ctx.createOscillator(); l.frequency.value = b.lfo[0]; const lg = ctx.createGain(); lg.gain.value = b.lfo[1]; l.connect(lg).connect(f.frequency); l.start(start); this.srcs.push(l); }
      src.start(start, this.kit.r(0, 2)); this.srcs.push(src);
    }
    for (const [hz, a] of def.hum ?? []) { const o = ctx.createOscillator(); o.frequency.value = hz; const g = ctx.createGain(); g.gain.value = a; o.connect(g).connect(this.out); o.start(start); this.srcs.push(o); }
    this.next = def.events.map((e) => start + this.kit.r(0.2, 1) / e.rate);
  }
  private def: AmbDef;
  scheduleUntil(t: number): void {
    this.def.events.forEach((e, i) => {
      while (this.next[i] < t) {
        e.play(this.kit, this.next[i]);
        this.next[i] += -Math.log(1 - this.kit.r(0, 0.98)) / e.rate;
      }
    });
  }
  stop(now: number, fade = 1.5): void {
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fade);
    for (const s of this.srcs) try { s.stop(now + fade + 0.1); } catch { /* */ }
    this.def = { ...this.def, events: [] };
  }
}

import { noiseBuffer } from './dsp/kit';
function noiseFor(ctx: BaseAudioContext, c: 'white' | 'pink' | 'brown') { return noiseBuffer(ctx, c); }
export const AMBIENCE_DEFS = AMB;
