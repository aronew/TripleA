/** Lookahead-scheduled track player. Works on any BaseAudioContext (live or offline). */
import { StepClock } from '../clock';
import { Kit } from '../dsp/kit';
import { makeRng, mix32 } from '../rng';
import { playNote } from './instruments';
import { smoothstep } from './theory';
import { TRACKS, chordForBar, type TrackDef, type LayerDef, type NoteEv } from './tracks';

export interface MusicFx { reverb: AudioNode; echo: AudioNode }

export function layerWeight(l: LayerDef, i: number): number {
  let w = 1;
  if (l.on) w *= smoothstep(l.on[0], l.on[1], i);
  if (l.off) w *= 1 - smoothstep(l.off[0], l.off[1], i);
  return w;
}

interface LiveLayer { def: LayerDef; input: GainNode; weight: GainNode; target: number }

export class TrackPlayer {
  readonly out: GainNode;
  readonly clock: StepClock;
  readonly def: TrackDef;
  private layers: LiveLayer[] = [];
  private nextBar = 0;
  private queue: Array<{ t: number; ev: NoteEv; l: LiveLayer }> = [];
  private kit: Kit;
  stopped = false;
  endTime = Infinity;

  constructor(private ctx: BaseAudioContext, dest: AudioNode, fx: MusicFx, id: string, start: number, intensity: number, fadeIn = 0) {
    const def = TRACKS[id];
    this.def = def;
    this.clock = new StepClock(def.bpm, 4, start);
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(fadeIn > 0 ? 0 : def.gain, start);
    if (fadeIn > 0) this.out.gain.linearRampToValueAtTime(def.gain, start + fadeIn);
    this.out.connect(dest);
    this.kit = new Kit(ctx, this.out, makeRng(def.seed));
    for (const l of def.layers) {
      const input = ctx.createGain();
      const weight = ctx.createGain();
      const w = layerWeight(l, intensity);
      weight.gain.value = w * l.gain;
      let node: AudioNode = input;
      if (l.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = l.lp; input.connect(f); node = f; }
      node.connect(weight).connect(this.out);
      if (l.send) { const s = ctx.createGain(); s.gain.value = l.send; weight.connect(s).connect(fx.reverb); }
      if (l.echo) { const s = ctx.createGain(); s.gain.value = l.echo; weight.connect(s).connect(fx.echo); }
      this.layers.push({ def: l, input, weight, target: w });
    }
    if (!def.loop) this.endTime = this.clock.timeOfBar(def.lengthBars ?? 2) + 5;
  }

  setIntensity(i: number, now: number, ramp = 1.2): void {
    for (const l of this.layers) {
      l.target = layerWeight(l.def, i);
      l.weight.gain.setTargetAtTime(l.target * l.def.gain, now, ramp / 3);
    }
  }

  scheduleUntil(tEnd: number): void {
    if (this.stopped) return;
    const lastBar = this.def.loop ? Infinity : (this.def.lengthBars ?? 2);
    while (this.nextBar < lastBar && this.clock.timeOfBar(this.nextBar) < tEnd) {
      const bar = this.nextBar++;
      const { d, chord } = chordForBar(this.def, bar);
      const rng = makeRng(mix32(this.def.seed, bar));
      for (const l of this.layers) {
        const evs = l.def.bar({ bar, key: this.def.key, chordDeg: d, chord, spb: 16, spbeat: 4, rng });
        for (const ev of evs) this.queue.push({ t: this.clock.timeOfStep(bar * 16 + ev.s), ev, l });
      }
      this.queue.sort((a, b) => a.t - b.t);
    }
    while (this.queue.length && this.queue[0].t < tEnd) {
      const q = this.queue.shift()!;
      if (q.l.target < 0.005 && q.l.weight.gain.value < 0.005) continue; // silent layer: skip work
      const dur = q.ev.d * this.clock.stepDur;
      playNote(this.kit, q.ev.i, q.t, q.ev.m, dur, q.ev.v, q.l.input, q.ev.o);
    }
  }

  stop(now: number, fade: number): void {
    this.stopped = true;
    this.queue = [];
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fade);
    setTimeout?.(() => { try { this.out.disconnect(); } catch { /* */ } }, (fade + 6) * 1000);
  }
}
