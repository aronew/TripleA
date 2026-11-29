/**
 * Synthesis kit: thin helpers over native WebAudio nodes that work on any BaseAudioContext
 * (OfflineAudioContext for SFX pre-rendering, AudioContext for live music/ambience).
 * Everything is synthesised: oscillators, noise buffers, filters, envelopes, waveshapers,
 * JS-generated impulse/grain buffers and convolution with synthesised impulse responses.
 * All times are absolute context times.
 */
import { makeRng, type Rng } from '../rng';

export type Sweep = number | readonly number[];
export type Color = 'white' | 'pink' | 'brown';

const noiseCache = new WeakMap<BaseAudioContext, Partial<Record<Color, AudioBuffer>>>();
const curveCache = new Map<number, Float32Array>();
const irCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export function noiseBuffer(ctx: BaseAudioContext, color: Color): AudioBuffer {
  let m = noiseCache.get(ctx);
  if (!m) noiseCache.set(ctx, (m = {}));
  const hit = m[color];
  if (hit) return hit;
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * 3);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  const r = makeRng(color === 'white' ? 11 : color === 'pink' ? 23 : 37);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    if (color === 'white') d[i] = w * 0.7;
    else if (color === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.2;
    }
  }
  // remove DC + crossfade the loop seam
  let mean = 0;
  for (let i = 0; i < n; i++) mean += d[i];
  mean /= n;
  for (let i = 0; i < n; i++) d[i] -= mean;
  const xf = Math.floor(sr * 0.05);
  for (let i = 0; i < xf; i++) {
    const a = i / xf;
    d[i] = d[i] * a + d[n - xf + i] * (1 - a);
  }
  m[color] = buf;
  return buf;
}

export function driveCurve(amount: number): Float32Array {
  const key = Math.round(amount * 100);
  const hit = curveCache.get(key);
  if (hit) return hit;
  const n = 2048;
  const c = new Float32Array(n);
  const k = Math.max(0.01, amount);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / norm;
  }
  curveCache.set(key, c);
  return c;
}

/** Synthesised room impulse response: early taps + exponentially decaying noise that darkens over time. */
export function impulseResponse(ctx: BaseAudioContext, decay: number, bright = 0.5, stereo = true, seed = 7): AudioBuffer {
  const key = `${decay.toFixed(2)}|${bright.toFixed(2)}|${stereo}|${seed}`;
  let m = irCache.get(ctx);
  if (!m) irCache.set(ctx, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const sr = ctx.sampleRate;
  const len = Math.max(64, Math.floor(sr * decay));
  const chs = stereo ? 2 : 1;
  const buf = ctx.createBuffer(chs, len, sr);
  for (let ch = 0; ch < chs; ch++) {
    const d = buf.getChannelData(ch);
    const r = makeRng(seed * 31 + ch * 977);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp((-6.9 * t) / decay);
      // filter coefficient: bright at start, darker later
      const cut = (0.08 + 0.85 * bright) * Math.exp((-2.2 * t) / decay) + 0.02;
      lp += (r() * 2 - 1 - lp) * cut;
      // fade-in over 6 ms to avoid a hard initial click
      const fin = Math.min(1, t / 0.006);
      d[i] = lp * env * fin * (0.6 + 0.4 * bright);
    }
    // early reflections
    for (let k = 0; k < 6; k++) {
      const pos = Math.floor(sr * (0.008 + r() * 0.045));
      if (pos < len) d[pos] += (r() * 2 - 1) * 0.45 * Math.exp(-k * 0.3);
    }
  }
  m.set(key, buf);
  return buf;
}

export interface ToneOpts {
  t: number;
  dur: number;
  f: Sweep;
  type?: OscillatorType;
  gain?: number;
  a?: number;
  h?: number;
  /** 'exp' (default) decays exponentially to silence at t+dur; 'lin' linear; 'sus' holds then quick release */
  shape?: 'exp' | 'lin' | 'sus' | 'swell';
  lp?: Sweep;
  hp?: Sweep;
  bp?: Sweep;
  q?: number;
  drive?: number;
  pan?: Sweep;
  detune?: number;
  vib?: { rate: number; depth: number };
  trem?: { rate: Sweep; depth: number };
  fm?: { ratio: number; index: Sweep };
  dest?: AudioNode;
}

export interface NoiseOpts extends Omit<ToneOpts, 'f' | 'type' | 'detune' | 'vib' | 'fm'> {
  color?: Color;
  rate?: number;
}

export interface ImpulseOpts {
  t: number;
  dur: number;
  /** events per second */
  rate: number;
  gain?: number;
  /** grain length range in ms */
  grain?: [number, number];
  shape?: 'decay' | 'rise' | 'flat' | 'bell';
  bp?: Sweep;
  lp?: Sweep;
  hp?: Sweep;
  q?: number;
  pan?: Sweep;
  dest?: AudioNode;
  /** 0 = noisy grains, 1 = sinus grains at random freq (glints) */
  tonal?: number;
}

export class Kit {
  constructor(
    public readonly ctx: BaseAudioContext,
    public out: AudioNode,
    public rng: Rng,
  ) {}

  // ---------------------------------------------------------------- random helpers
  r(a = 0, b = 1): number {
    return a + (b - a) * this.rng();
  }
  ri(n: number): number {
    return Math.floor(this.rng() * n);
  }
  pick<T>(arr: readonly T[]): T {
    return arr[this.ri(arr.length)];
  }
  /** x scaled by a random factor in [1-amt, 1+amt] */
  j(x: number, amt = 0.05): number {
    return x * (1 + (this.rng() * 2 - 1) * amt);
  }

  // ---------------------------------------------------------------- node helpers
  gain(v: number, dest: AudioNode = this.out): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = v;
    g.connect(dest);
    return g;
  }

  sweep(p: AudioParam, t: number, dur: number, s: Sweep, exp = true): void {
    if (typeof s === 'number') {
      p.setValueAtTime(s, t);
      return;
    }
    const pts = s as readonly number[];
    p.setValueAtTime(pts[0], t);
    const seg = dur / Math.max(1, pts.length - 1);
    for (let i = 1; i < pts.length; i++) {
      const v = pts[i];
      const tt = t + seg * i;
      if (exp && v > 0 && pts[i - 1] > 0) p.exponentialRampToValueAtTime(v, tt);
      else p.linearRampToValueAtTime(v, tt);
    }
  }

  /** Envelope gain: linear attack `a`, hold `h`, then decay to silence at t+dur. */
  env(t: number, dur: number, peak: number, a = 0.002, h = 0, dest: AudioNode = this.out, shape: ToneOpts['shape'] = 'exp'): GainNode {
    const g = this.ctx.createGain();
    const p = g.gain;
    const end = t + Math.max(dur, a + 0.002);
    p.setValueAtTime(0, t);
    if (shape === 'swell') {
      // slow exponential-ish rise to the end, then a fast cut (reverse-envelope feel)
      p.setValueAtTime(0.0001, t);
      p.exponentialRampToValueAtTime(peak, Math.max(t + 0.01, end - 0.03));
      p.linearRampToValueAtTime(0, end);
    } else {
      p.linearRampToValueAtTime(peak, t + a);
      if (h > 0) p.setValueAtTime(peak, t + a + h);
      if (shape === 'lin') p.linearRampToValueAtTime(0, end);
      else if (shape === 'sus') {
        const rel = Math.min(0.08, (end - t) * 0.25);
        p.setValueAtTime(peak, end - rel);
        p.linearRampToValueAtTime(0, end);
      } else {
        p.exponentialRampToValueAtTime(Math.max(1e-4, peak * 1e-4), end);
        p.linearRampToValueAtTime(0, end + 0.005);
      }
    }
    g.connect(dest);
    return g;
  }

  filter(type: BiquadFilterType, f: Sweep, q: number, t: number, dur: number, dest: AudioNode): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.Q.value = q;
    this.sweep(b.frequency, t, dur, f);
    b.connect(dest);
    return b;
  }

  drive(amount: number, dest: AudioNode): WaveShaperNode {
    const w = this.ctx.createWaveShaper();
    w.curve = driveCurve(amount) as Float32Array<ArrayBuffer>;
    w.oversample = '2x';
    w.connect(dest);
    return w;
  }

  panner(p: Sweep, t: number, dur: number, dest: AudioNode): AudioNode {
    if (!(this.ctx as any).createStereoPanner) return dest;
    const sp = this.ctx.createStereoPanner();
    this.sweep(sp.pan, t, dur, p, false);
    sp.connect(dest);
    return sp;
  }

  /** Builds the shared chain: [drive] → [filters] → env → [pan] → dest, returns the chain input. */
  private chain(o: ToneOpts | NoiseOpts): AudioNode {
    const dest = o.dest ?? this.out;
    let node: AudioNode = o.pan !== undefined ? this.panner(o.pan, o.t, o.dur, dest) : dest;
    if (o.trem) {
      const tg = this.ctx.createGain();
      tg.gain.value = 1 - o.trem.depth / 2;
      const lfo = this.ctx.createOscillator();
      this.sweep(lfo.frequency, o.t, o.dur, o.trem.rate);
      const lg = this.ctx.createGain();
      lg.gain.value = o.trem.depth / 2;
      lfo.connect(lg).connect(tg.gain);
      lfo.start(o.t);
      lfo.stop(o.t + o.dur + 0.05);
      tg.connect(node);
      node = tg;
    }
    node = this.env(o.t, o.dur, o.gain ?? 0.5, o.a ?? 0.002, o.h ?? 0, node, o.shape ?? 'exp');
    const q = o.q ?? 0.9;
    if (o.lp !== undefined) node = this.filter('lowpass', o.lp, q, o.t, o.dur, node);
    if (o.bp !== undefined) node = this.filter('bandpass', o.bp, q, o.t, o.dur, node);
    if (o.hp !== undefined) node = this.filter('highpass', o.hp, o.lp !== undefined || o.bp !== undefined ? 0.7 : q, o.t, o.dur, node);
    if (o.drive) node = this.drive(o.drive, node);
    return node;
  }

  tone(o: ToneOpts): OscillatorNode {
    const input = this.chain(o);
    const osc = this.ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    this.sweep(osc.frequency, o.t, o.dur, o.f);
    if (o.detune) osc.detune.value = o.detune;
    if (o.vib) {
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = o.vib.rate;
      const lg = this.ctx.createGain();
      lg.gain.value = o.vib.depth;
      lfo.connect(lg).connect(osc.detune);
      lfo.start(o.t);
      lfo.stop(o.t + o.dur + 0.05);
    }
    if (o.fm) {
      const mod = this.ctx.createOscillator();
      const base = typeof o.f === 'number' ? o.f : (o.f as number[])[0];
      const fmF = typeof o.f === 'number' ? o.f * o.fm.ratio : (o.f as number[]).map((x) => x * o.fm!.ratio);
      this.sweep(mod.frequency, o.t, o.dur, fmF);
      const mg = this.ctx.createGain();
      const idx = typeof o.fm.index === 'number' ? o.fm.index * base : (o.fm.index as number[]).map((x) => x * base);
      this.sweep(mg.gain, o.t, o.dur, idx, false);
      mod.connect(mg).connect(osc.frequency);
      mod.start(o.t);
      mod.stop(o.t + o.dur + 0.05);
    }
    osc.connect(input);
    osc.start(o.t);
    osc.stop(o.t + o.dur + 0.05);
    return osc;
  }

  noise(o: NoiseOpts): AudioBufferSourceNode {
    const input = this.chain(o);
    const src = this.ctx.createBufferSource();
    src.buffer = noiseBuffer(this.ctx, o.color ?? 'white');
    src.loop = true;
    if (o.rate) src.playbackRate.value = o.rate;
    src.connect(input);
    src.start(o.t, this.r(0, 2.5));
    src.stop(o.t + o.dur + 0.05);
    return src;
  }

  /** Short bright transient (2–6 ms). */
  click(t: number, gain = 0.5, f = 3500, dur = 0.006, dest?: AudioNode): void {
    this.noise({ t, dur, gain, hp: f, a: 0.0005, dest });
    this.tone({ t, dur: dur * 0.8, f: f * 0.6, type: 'triangle', gain: gain * 0.4, a: 0.0003, dest });
  }

  /** Sub thump: sine pitch drop. */
  sub(t: number, f0: number, f1: number, dur: number, gain = 0.6, dest?: AudioNode): void {
    this.tone({ t, dur, f: [f0, f1], type: 'sine', gain, a: 0.003, dest });
  }

  /** Inharmonic struck-metal partials. */
  metal(t: number, f: number, dur: number, gain = 0.3, ratios: readonly number[] = METAL, dest?: AudioNode, tilt = 0.7): void {
    ratios.forEach((ratio, i) => {
      const g = gain * Math.pow(tilt, i) * this.r(0.7, 1.1);
      this.tone({ t, dur: dur * Math.pow(0.82, i) * this.r(0.8, 1.1), f: f * ratio * this.r(0.995, 1.005), gain: g, a: 0.001, dest });
    });
  }

  /** Church-bell-like partial set (hum, prime, tierce, quint, nominal...). */
  bell(t: number, f: number, dur: number, gain = 0.3, dest?: AudioNode, bright = 1): void {
    const P: Array<[number, number, number]> = [
      [0.5, 0.5, 1.3], [1, 1, 1], [1.183, 0.45, 0.7], [1.506, 0.3, 0.6], [2, 0.5 * bright, 0.5], [2.514, 0.25 * bright, 0.35],
      [2.662, 0.2 * bright, 0.3], [3.011, 0.18 * bright, 0.25], [4.166, 0.12 * bright, 0.18],
    ];
    for (const [ratio, amp, dl] of P) this.tone({ t, dur: dur * dl, f: f * ratio, gain: gain * amp, a: 0.001, dest });
  }

  /** Soft glassy chime (sine + octave + slight detune beating). */
  chime(t: number, f: number, dur: number, gain = 0.3, dest?: AudioNode): void {
    this.tone({ t, dur, f, gain, a: 0.002, dest });
    this.tone({ t, dur: dur * 0.6, f: f * 2.0, gain: gain * 0.35, a: 0.002, dest, detune: 4 });
    this.tone({ t, dur: dur * 0.35, f: f * 3.0, gain: gain * 0.12, a: 0.001, dest });
    this.tone({ t, dur: dur * 0.9, f, gain: gain * 0.3, a: 0.004, dest, detune: 7 });
  }

  /** Band-passed noise whoosh with a bell-shaped amplitude curve. */
  whoosh(o: { t: number; dur: number; f: Sweep; q?: number; gain?: number; peakAt?: number; pan?: Sweep; color?: Color; dest?: AudioNode; hp?: number }): void {
    const dest = o.dest ?? this.out;
    const pk = o.peakAt ?? 0.4;
    const g = this.ctx.createGain();
    const p = g.gain;
    const peak = o.gain ?? 0.5;
    p.setValueAtTime(0, o.t);
    p.linearRampToValueAtTime(peak * 0.15, o.t + o.dur * pk * 0.4);
    p.linearRampToValueAtTime(peak, o.t + o.dur * pk);
    p.exponentialRampToValueAtTime(peak * 0.002, o.t + o.dur);
    p.linearRampToValueAtTime(0, o.t + o.dur + 0.005);
    const out = o.pan !== undefined ? this.panner(o.pan, o.t, o.dur, dest) : dest;
    g.connect(out);
    let input: AudioNode = this.filter('bandpass', o.f, o.q ?? 1.2, o.t, o.dur, g);
    if (o.hp) input = this.filter('highpass', o.hp, 0.7, o.t, o.dur, input);
    const src = this.ctx.createBufferSource();
    src.buffer = noiseBuffer(this.ctx, o.color ?? 'white');
    src.loop = true;
    src.connect(input);
    src.start(o.t, this.r(0, 2.5));
    src.stop(o.t + o.dur + 0.05);
  }

  /**
   * JS-generated sparse grains: crackle (short grains, high rate), gravel/crunch (longer grains),
   * glints (tonal grains). Filtered by optional bp/lp/hp.
   */
  impulses(o: ImpulseOpts): void {
    const sr = this.ctx.sampleRate;
    const n = Math.max(16, Math.floor(o.dur * sr) + Math.floor(sr * 0.03));
    const buf = this.ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    const [gmin, gmax] = o.grain ?? [0.4, 2];
    const shape = o.shape ?? 'decay';
    const density = (u: number) =>
      shape === 'decay' ? Math.exp(-3.5 * u) : shape === 'rise' ? Math.pow(u, 1.5) : shape === 'bell' ? Math.sin(Math.PI * u) : 1;
    let time = 0;
    const tonal = o.tonal ?? 0;
    // thinning (Lewis-Shedler) Poisson process
    while (true) {
      time += -Math.log(1 - this.rng() * 0.999) / Math.max(1, o.rate);
      if (time >= o.dur) break;
      const u = time / o.dur;
      if (this.rng() > density(u)) continue;
      const amp = Math.pow(this.rng(), 1.6) * (0.4 + 0.6 * density(u));
      const len = Math.floor(((gmin + (gmax - gmin) * this.rng()) / 1000) * sr);
      const start = Math.floor(time * sr);
      const sign = this.rng() < 0.5 ? -1 : 1;
      const fr = 1500 + this.rng() * 5000;
      for (let k = 0; k < len && start + k < n; k++) {
        const e = Math.exp((-5 * k) / len) * Math.min(1, k / 3);
        const nz = this.rng() * 2 - 1;
        const s = tonal ? Math.sin((2 * Math.PI * fr * k) / sr) : nz;
        d[start + k] += sign * amp * e * (tonal ? s * tonal + nz * (1 - tonal) : s);
      }
    }
    const dest = o.dest ?? this.out;
    let node: AudioNode = o.pan !== undefined ? this.panner(o.pan, o.t, o.dur, dest) : dest;
    node = this.gain(o.gain ?? 0.5, node);
    const q = o.q ?? 0.8;
    if (o.lp !== undefined) node = this.filter('lowpass', o.lp, 0.7, o.t, o.dur, node);
    if (o.bp !== undefined) node = this.filter('bandpass', o.bp, q, o.t, o.dur, node);
    if (o.hp !== undefined) node = this.filter('highpass', o.hp, 0.7, o.t, o.dur, node);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(node);
    src.start(o.t);
  }

  /** Child kit that sends into a dry/wet room (convolution with a synthesised IR). */
  room(decay: number, wet: number, bright = 0.5, dry = 1): Kit {
    const input = this.ctx.createGain();
    const d = this.gain(dry);
    input.connect(d);
    const conv = this.ctx.createConvolver();
    conv.normalize = true;
    conv.buffer = impulseResponse(this.ctx, decay, bright, this.out.channelCount > 1, 7 + Math.round(decay * 10));
    const w = this.gain(wet);
    input.connect(conv).connect(w);
    return new Kit(this.ctx, input, this.rng);
  }

  /** Child kit routed through a feedback delay (echo). */
  echo(time: number, feedback: number, wet: number, lp = 3000): Kit {
    const input = this.ctx.createGain();
    input.connect(this.out);
    const dl = this.ctx.createDelay(2);
    dl.delayTime.value = time;
    const fb = this.ctx.createGain();
    fb.gain.value = feedback;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    const w = this.gain(wet);
    input.connect(dl);
    dl.connect(f).connect(fb).connect(dl);
    f.connect(w);
    return new Kit(this.ctx, input, this.rng);
  }

  /** Child kit with a different output node. */
  to(dest: AudioNode): Kit {
    return new Kit(this.ctx, dest, this.rng);
  }
}

export const METAL = [1, 2.32, 3.17, 4.53, 5.97, 7.43];
export const PLATE = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.16, 3.5];
export const BAR = [1, 2.756, 5.404, 8.933];
export const GLASS = [1, 2.01, 3.03, 4.27];
