/** Pre-render an SFX design into an AudioBuffer (OfflineAudioContext) + loudness normalisation. */
import { Kit } from '../dsp/kit';
import { makeRng, hashStr, mix32 } from '../rng';
import { measure, dcBlockInPlace, limitInPlace, dbToLin } from '../dsp/analyze';
import type { SfxDef } from './types';

export const SFX_CEILING = dbToLin(-2.3); // sample ceiling; leaves headroom so TRUE peak stays ≤ -1 dBFS

export async function renderSfx(id: string, def: SfxDef, variant: number, sr = 48000): Promise<AudioBuffer> {
  const chs = def.stereo ? 2 : 1;
  const len = Math.ceil(def.dur * sr);
  const ctx = new OfflineAudioContext(chs, len, sr);
  const k = new Kit(ctx, ctx.destination, makeRng(mix32(hashStr(id), variant + 1)));
  def.build(k, variant);
  const buf = await ctx.startRendering();
  const ch = Array.from({ length: chs }, (_, i) => buf.getChannelData(i));
  dcBlockInPlace(ch, sr);
  const m = measure(ch, sr);
  if (m.peak > 0) {
    let g = dbToLin((def.levels?.[variant] ?? def.level) - m.peakLoud);
    const pk = m.peak * g;
    if (pk / SFX_CEILING > 2) g *= (2 * SFX_CEILING) / pk; // at most 6 dB of limiting
    for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= g;
    if (m.peak * g > SFX_CEILING) limitInPlace(ch, sr, SFX_CEILING);
  }
  // true-peak guard: 4x Catmull-Rom estimate of inter-sample peaks, keep ≤ -1.9 (est.)
  const tp = truePeak(ch);
  if (tp > dbToLin(-1.9)) { const s = dbToLin(-1.9) / tp; for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= s; }
  // trim trailing silence (< -72 dBFS), 4 ms fade-out
  const thr = dbToLin(-72);
  let end = len;
  while (end > 1 && ch.every((c) => Math.abs(c[end - 1]) < thr)) end--;
  end = Math.min(len, end + Math.floor(sr * 0.01));
  const out = new AudioBuffer({ length: Math.max(1, end), numberOfChannels: chs, sampleRate: sr });
  const fade = Math.floor(sr * 0.004);
  for (let c = 0; c < chs; c++) {
    const d = ch[c].subarray(0, end);
    for (let i = 0; i < fade && i < end; i++) d[end - 1 - i] *= i / fade;
    out.copyToChannel(d, c);
  }
  return out;
}

export function truePeak(ch: Float32Array[]): number {
  let pk = 0;
  for (const c of ch) for (let i = 1; i + 2 < c.length; i++) {
    const p0 = c[i - 1], p1 = c[i], p2 = c[i + 1], p3 = c[i + 2];
    for (let k = 0; k < 4; k++) {
      const t = k / 4, t2 = t * t, t3 = t2 * t;
      const v = 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
      const a = v < 0 ? -v : v; if (a > pk) pk = a;
    }
  }
  return pk;
}
