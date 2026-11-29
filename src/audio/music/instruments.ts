/**
 * Live music instruments. Each plays one note into `dest` at absolute time t.
 * Built from the same synthesis kit as SFX (oscillators, noise, filters, envelopes).
 */
import { Kit, mtof, METAL, PLATE } from '../dsp/kit';

export type InstName =
  | 'pad' | 'choir' | 'bell' | 'mbell' | 'pluck' | 'harp' | 'bass' | 'subbass' | 'drone' | 'brass' | 'organ' | 'strings'
  | 'trem' | 'drip' | 'pulse' | 'kick' | 'snare' | 'msnare' | 'hat' | 'tom' | 'taiko' | 'anvil' | 'hammer' | 'rumble'
  | 'swell' | 'boom' | 'harpsi' | 'lead' | 'shaker';

export interface NoteOpt {
  /** formant vowel for choir */
  vowel?: 'a' | 'o' | 'u';
  bright?: number;
  detune?: number;
  attack?: number;
  release?: number;
  pan?: number;
}

/** ADSR-ish gain: attack a, sustain to t+dur, release r (setTarget). */
function adsr(k: Kit, t: number, dur: number, a: number, r: number, peak: number, dest: AudioNode, sus = 1): GainNode {
  const g = k.ctx.createGain();
  const p = g.gain;
  p.setValueAtTime(0, t);
  p.linearRampToValueAtTime(peak, t + a);
  if (sus !== 1) p.setTargetAtTime(peak * sus, t + a, Math.max(0.01, (dur - a) / 3));
  const end = t + Math.max(dur, a);
  p.setTargetAtTime(0, end, Math.max(0.005, r / 6));
  g.connect(dest);
  return g;
}

function osc(k: Kit, type: OscillatorType, f: number, t: number, stop: number, dest: AudioNode, detune = 0): OscillatorNode {
  const o = k.ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  o.detune.value = detune;
  o.connect(dest);
  o.start(t);
  o.stop(stop);
  return o;
}

function lpf(k: Kit, f: number, q: number, dest: AudioNode): BiquadFilterNode {
  const b = k.ctx.createBiquadFilter();
  b.type = 'lowpass';
  b.frequency.value = f;
  b.Q.value = q;
  b.connect(dest);
  return b;
}

function panTo(k: Kit, p: number | undefined, dest: AudioNode): AudioNode {
  if (p === undefined || !(k.ctx as any).createStereoPanner) return dest;
  const sp = k.ctx.createStereoPanner();
  sp.pan.value = p;
  sp.connect(dest);
  return sp;
}

const FORMANTS = {
  a: [[800, 1], [1150, 0.5], [2900, 0.15]],
  o: [[450, 1], [800, 0.4], [2830, 0.08]],
  u: [[325, 1], [700, 0.25], [2530, 0.05]],
} as const;

export function playNote(k: Kit, inst: InstName, t: number, midi: number, dur: number, vel: number, dest: AudioNode, o: NoteOpt = {}): void {
  const f = mtof(midi);
  const out = panTo(k, o.pan, dest);
  switch (inst) {
    case 'pad': {
      const a = o.attack ?? Math.min(1.5, dur * 0.35);
      const r = o.release ?? 1.2;
      const g = adsr(k, t, dur, a, r, 0.11 * vel, out);
      const lp = k.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.6;
      const b = o.bright ?? 0.5;
      lp.frequency.setValueAtTime(300 + 600 * b, t);
      lp.frequency.linearRampToValueAtTime(500 + 2200 * b, t + a);
      lp.frequency.setTargetAtTime(400 + 1200 * b, t + a, dur / 2 + 0.1);
      lp.connect(g);
      const stop = t + dur + r + 0.1;
      const dt = o.detune ?? 9;
      osc(k, 'sawtooth', f, t, stop, lp, -dt);
      osc(k, 'sawtooth', f, t, stop, lp, dt);
      osc(k, 'triangle', f / 2, t, stop, lp, 0);
      return;
    }
    case 'choir': {
      const a = o.attack ?? Math.min(1.8, dur * 0.4);
      const r = o.release ?? 1.5;
      const g = adsr(k, t, dur, a, r, 0.16 * vel, out);
      const mix = k.ctx.createGain();
      for (const [ff, amp] of FORMANTS[o.vowel ?? 'a']) {
        const bp = k.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = ff;
        bp.Q.value = 5;
        const ga = k.ctx.createGain();
        ga.gain.value = amp * 2.2;
        mix.connect(bp).connect(ga).connect(g);
      }
      const stop = t + dur + r + 0.1;
      const dt = o.detune ?? 10;
      for (const d of [-dt, 0, dt]) {
        const ov = osc(k, 'sawtooth', f, t, stop, mix, d);
        const lfo = k.ctx.createOscillator();
        lfo.frequency.value = 4.6 + k.r(-0.6, 0.6);
        const lg = k.ctx.createGain();
        lg.gain.value = 12;
        lfo.connect(lg).connect(ov.detune);
        lfo.start(t);
        lfo.stop(stop);
      }
      return;
    }
    case 'bell':
      k.to(out).bell(t, f, Math.max(1.5, dur), 0.1 * vel, undefined, o.bright ?? 1);
      return;
    case 'mbell': {
      // muffled bell (Ulun / distance)
      const lp = lpf(k, 900, 0.5, out);
      k.to(lp).bell(t, f, Math.max(2, dur), 0.16 * vel, undefined, 0.6);
      return;
    }
    case 'pluck': {
      const g = k.env(t, Math.max(0.25, dur), 0.16 * vel, 0.003, 0, out);
      const lp = k.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2;
      lp.frequency.setValueAtTime(800 + 3500 * (o.bright ?? 0.6), t);
      lp.frequency.exponentialRampToValueAtTime(300, t + Math.max(0.2, dur));
      lp.connect(g);
      osc(k, 'sawtooth', f, t, t + dur + 0.1, lp, -4);
      osc(k, 'square', f, t, t + dur + 0.1, lp, 4);
      return;
    }
    case 'harp': {
      const d = Math.max(0.8, dur);
      const g = k.env(t, d, 0.14 * vel, 0.004, 0, out);
      const lp = lpf(k, 2200 * (o.bright ?? 1), 0.5, g);
      osc(k, 'triangle', f, t, t + d + 0.1, lp);
      const g2 = k.env(t, d * 0.4, 0.05 * vel, 0.002, 0, out);
      osc(k, 'sine', f * 2, t, t + d + 0.1, g2);
      return;
    }
    case 'harpsi': {
      const d = Math.max(0.3, dur);
      const g = k.env(t, d, 0.1 * vel, 0.001, 0, out);
      const hp = k.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 300;
      hp.connect(g);
      osc(k, 'sawtooth', f, t, t + d + 0.1, hp, -3);
      osc(k, 'square', f * 2, t, t + d + 0.1, hp, 3);
      return;
    }
    case 'lead': {
      const g = adsr(k, t, dur, 0.03, 0.25, 0.09 * vel, out, 0.8);
      const lp = lpf(k, 1800 + 1500 * (o.bright ?? 0.5), 1, g);
      const s = osc(k, 'sawtooth', f, t, t + dur + 0.4, lp, 0);
      const s2 = osc(k, 'square', f, t, t + dur + 0.4, lp, 7);
      const lfo = k.ctx.createOscillator();
      lfo.frequency.value = 5.2;
      const lg = k.ctx.createGain();
      lg.gain.setValueAtTime(0, t);
      lg.gain.linearRampToValueAtTime(14, t + Math.min(0.6, dur));
      lfo.connect(lg);
      lg.connect(s.detune);
      lg.connect(s2.detune);
      lfo.start(t);
      lfo.stop(t + dur + 0.4);
      return;
    }
    case 'bass': {
      const g = adsr(k, t, dur, 0.005, 0.08, 0.22 * vel, out, 0.6);
      const lp = k.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 3;
      const b = o.bright ?? 0.4;
      lp.frequency.setValueAtTime(200 + 1800 * b, t);
      lp.frequency.exponentialRampToValueAtTime(150 + 300 * b, t + Math.max(0.08, dur * 0.8));
      lp.connect(g);
      osc(k, 'sawtooth', f, t, t + dur + 0.2, lp);
      osc(k, 'square', f / 2, t, t + dur + 0.2, lp);
      return;
    }
    case 'subbass': {
      const g = adsr(k, t, dur, 0.02, 0.3, 0.3 * vel, out);
      osc(k, 'sine', f, t, t + dur + 0.5, g);
      const g2 = adsr(k, t, dur, 0.02, 0.3, 0.05 * vel, out);
      osc(k, 'triangle', f * 2, t, t + dur + 0.5, g2);
      return;
    }
    case 'drone': {
      const a = o.attack ?? 2;
      const r = o.release ?? 2;
      const g = adsr(k, t, dur, a, r, 0.12 * vel, out);
      const lp = k.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2;
      lp.frequency.value = 220 + 500 * (o.bright ?? 0.4);
      const lfo = k.ctx.createOscillator();
      lfo.frequency.value = 0.09 + k.r(0, 0.05);
      const lg = k.ctx.createGain();
      lg.gain.value = 140 * (o.bright ?? 0.4) + 40;
      lfo.connect(lg).connect(lp.frequency);
      const stop = t + dur + r + 0.2;
      lfo.start(t);
      lfo.stop(stop);
      lp.connect(g);
      osc(k, 'sawtooth', f, t, stop, lp, -7);
      osc(k, 'sawtooth', f * 1.5, t, stop, lp, 6);
      osc(k, 'sine', f / 2, t, stop, g);
      return;
    }
    case 'brass': {
      const g = adsr(k, t, dur, 0.04, 0.18, 0.1 * vel, out, 0.7);
      const lp = k.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.2;
      lp.frequency.setValueAtTime(300, t);
      lp.frequency.linearRampToValueAtTime(1400 + 2000 * (o.bright ?? 0.5), t + 0.06);
      lp.frequency.setTargetAtTime(900, t + 0.06, 0.25);
      const ws = k.drive(1.6, lp);
      lp.connect(g);
      for (const d of [-8, 0, 8]) osc(k, 'sawtooth', f, t, t + dur + 0.3, ws, d);
      return;
    }
    case 'organ': {
      const g = adsr(k, t, dur, o.attack ?? 0.06, o.release ?? 0.4, 0.07 * vel, out);
      const bars: Array<[number, number]> = [[0.5, 0.6], [1, 1], [2, 0.6], [3, 0.35], [4, 0.3], [6, 0.15], [8, 0.12]];
      for (const [h, a] of bars) {
        const ga = k.ctx.createGain();
        ga.gain.value = a;
        ga.connect(g);
        osc(k, 'sine', f * h, t, t + dur + 0.6, ga);
      }
      return;
    }
    case 'strings': {
      const a = o.attack ?? 0.4;
      const g = adsr(k, t, dur, a, o.release ?? 0.6, 0.06 * vel, out);
      const lp = lpf(k, 1600 + 2000 * (o.bright ?? 0.4), 0.7, g);
      for (const d of [-12, -4, 5, 11]) {
        const s = osc(k, 'sawtooth', f, t, t + dur + 0.8, lp, d);
        const lfo = k.ctx.createOscillator();
        lfo.frequency.value = 5 + k.r(-0.5, 0.5);
        const lg = k.ctx.createGain();
        lg.gain.value = 9;
        lfo.connect(lg).connect(s.detune);
        lfo.start(t);
        lfo.stop(t + dur + 0.8);
      }
      return;
    }
    case 'trem': {
      // tremolo strings (16th-rate amplitude)
      const g = adsr(k, t, dur, 0.05, 0.2, 0.07 * vel, out);
      const tg = k.ctx.createGain();
      tg.gain.value = 0.5;
      const lfo = k.ctx.createOscillator();
      lfo.type = 'square';
      lfo.frequency.value = 12;
      const lg = k.ctx.createGain();
      lg.gain.value = 0.5;
      lfo.connect(lg).connect(tg.gain);
      lfo.start(t);
      lfo.stop(t + dur + 0.3);
      const lp = lpf(k, 2400, 0.7, tg);
      tg.connect(g);
      for (const d of [-9, 0, 9]) osc(k, 'sawtooth', f, t, t + dur + 0.3, lp, d);
      return;
    }
    case 'drip': {
      // underwater droplet: short sine with an upward "bloop" glide
      const d = 0.18;
      const g = k.env(t, d, 0.18 * vel, 0.002, 0, out);
      const s = k.ctx.createOscillator();
      s.frequency.setValueAtTime(f * 0.7, t);
      s.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.06);
      s.connect(g);
      s.start(t);
      s.stop(t + d + 0.05);
      return;
    }
    case 'pulse': {
      const g = k.env(t, Math.max(0.08, dur), 0.14 * vel, 0.002, 0, out);
      const lp = k.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 6;
      lp.frequency.setValueAtTime(400 + 2600 * (o.bright ?? 0.4), t);
      lp.frequency.exponentialRampToValueAtTime(180, t + Math.max(0.08, dur));
      lp.connect(g);
      osc(k, 'square', f, t, t + dur + 0.1, lp);
      return;
    }
    case 'kick':
      k.to(out).tone({ t, dur: 0.32, f: [150, 46], gain: 0.55 * vel, a: 0.002 });
      k.to(out).click(t, 0.12 * vel, 2500, 0.003);
      return;
    case 'snare':
      k.to(out).noise({ t, dur: 0.18, bp: 1900, q: 0.7, gain: 0.35 * vel, a: 0.001 });
      k.to(out).tone({ t, dur: 0.09, f: [220, 170], type: 'triangle', gain: 0.25 * vel, a: 0.001 });
      return;
    case 'msnare':
      // industrial metal snare
      k.to(out).noise({ t, dur: 0.16, bp: 2500, q: 0.8, gain: 0.3 * vel, a: 0.001, drive: 2 });
      k.to(out).metal(t, 520, 0.16, 0.06 * vel, PLATE);
      k.to(out).tone({ t, dur: 0.08, f: [200, 150], type: 'triangle', gain: 0.2 * vel });
      return;
    case 'hat':
      k.to(out).noise({ t, dur: dur > 0.2 ? 0.16 : 0.045, hp: 7000, gain: 0.12 * vel, a: 0.001 });
      return;
    case 'shaker':
      k.to(out).noise({ t, dur: 0.07, bp: 5500, q: 1, gain: 0.1 * vel, a: 0.012 });
      return;
    case 'tom':
      k.to(out).tone({ t, dur: 0.4, f: [f * 1.6, f], gain: 0.4 * vel, a: 0.002 });
      k.to(out).noise({ t, dur: 0.06, color: 'pink', lp: 1500, gain: 0.08 * vel });
      return;
    case 'taiko':
      k.to(out).tone({ t, dur: 0.7, f: [f * 1.5, f * 0.9], gain: 0.55 * vel, a: 0.003 });
      k.to(out).noise({ t, dur: 0.25, color: 'pink', lp: [1800, 300], gain: 0.2 * vel });
      k.to(out).click(t, 0.1 * vel, 1200, 0.006);
      return;
    case 'anvil':
      k.to(out).click(t, 0.15 * vel, 4000, 0.003);
      k.to(out).metal(t, f, Math.max(0.8, dur), 0.08 * vel, METAL, undefined, 0.75);
      return;
    case 'hammer': {
      // distant forge hammer: dull thud + short clank, lowpassed
      const lp = lpf(k, 1600, 0.6, out);
      k.to(lp).tone({ t, dur: 0.25, f: [110, 55], gain: 0.45 * vel });
      k.to(lp).metal(t + 0.005, f, 0.35, 0.05 * vel, PLATE);
      return;
    }
    case 'rumble':
      k.to(out).noise({ t, dur, color: 'brown', lp: 140 + 120 * (o.bright ?? 0.4), gain: 0.45 * vel, a: dur * 0.4, shape: 'lin' });
      return;
    case 'swell':
      k.to(out).noise({ t, dur, color: 'pink', bp: [f * 0.5, f * 2], q: 3, gain: 0.35 * vel, shape: 'swell' });
      return;
    case 'boom':
      k.to(out).tone({ t, dur: Math.max(1, dur), f: [f * 2, f * 0.7], gain: 0.6 * vel, a: 0.004 });
      k.to(out).noise({ t, dur: 0.6, color: 'brown', lp: [600, 80], gain: 0.4 * vel });
      return;
  }
}
