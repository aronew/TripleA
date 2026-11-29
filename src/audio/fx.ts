/** Shared graph pieces (live engine + offline renders use the same chain). */
import { impulseResponse } from './dsp/kit';
import type { MusicFx } from './music/player';

/** master: glue compressor → brickwall-ish limiter → soft safety clipper → destination */
export function buildMaster(ctx: BaseAudioContext, dest: AudioNode): GainNode {
  const input = ctx.createGain();
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -16; glue.knee.value = 8; glue.ratio.value = 2.5; glue.attack.value = 0.006; glue.release.value = 0.2;
  const trim = ctx.createGain();
  trim.gain.value = 0.62; // compensates Chromium's automatic makeup gain on the glue stage (measured)
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.09;
  const clip = ctx.createWaveShaper();
  const n = 2048, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; const a = Math.abs(x); c[i] = Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.2 * Math.tanh((a - 0.75) / 0.2)); }
  clip.curve = c; clip.oversample = '2x';
  input.connect(glue).connect(trim).connect(lim).connect(clip).connect(dest);
  return input;
}

export function buildMusicFx(ctx: BaseAudioContext, dest: AudioNode): MusicFx {
  const reverb = ctx.createConvolver();
  reverb.buffer = impulseResponse(ctx, 3.6, 0.45, true, 99);
  const rg = ctx.createGain(); rg.gain.value = 0.35;
  reverb.connect(rg).connect(dest);
  const echoIn = ctx.createGain();
  const dl = ctx.createDelay(2); dl.delayTime.value = 0.42;
  const fb = ctx.createGain(); fb.gain.value = 0.38;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
  echoIn.connect(dl); dl.connect(lp).connect(fb).connect(dl);
  const eg = ctx.createGain(); eg.gain.value = 0.5;
  lp.connect(eg); eg.connect(dest); eg.connect(reverb);
  return { reverb, echo: echoIn };
}
