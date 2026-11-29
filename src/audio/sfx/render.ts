/** Pre-render an SFX design into an AudioBuffer (OfflineAudioContext) + loudness normalisation. */
import { Kit } from '../dsp/kit';
import { makeRng, hashStr, mix32 } from '../rng';
import { measure, dcBlockInPlace, limitInPlace, dbToLin } from '../dsp/analyze';
import type { SfxDef } from './types';

export const SFX_CEILING = dbToLin(-1.5);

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
    let g = dbToLin(def.level - m.peakLoud);
    const pk = m.peak * g;
    if (pk / SFX_CEILING > 2) g *= (2 * SFX_CEILING) / pk; // at most 6 dB of limiting
    for (const c of ch) for (let i = 0; i < c.length; i++) c[i] *= g;
    if (m.peak * g > SFX_CEILING) limitInPlace(ch, sr, SFX_CEILING);
  }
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
