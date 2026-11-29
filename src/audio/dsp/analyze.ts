/**
 * Offline analysis on raw PCM (pure, used at prerender for loudness normalisation and by the measurement tool).
 * Loudness is ITU-R BS.1770 K-weighted; "peakLoud" is the max over a sliding window (default 150 ms, hop 10 ms),
 * a short-window variant that ranks very short SFX sensibly.
 */
function biquad(x: Float32Array, b: number[], a: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = x[i];
    const yi = b[0] * xi + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = yi;
    y[i] = yi;
  }
  return y;
}

export function kWeight(x: Float32Array, rate: number): Float32Array {
  let f0 = 1681.974450955533;
  const G = 3.999843853973347;
  let Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / rate);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const pb = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0];
  const pa = [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  f0 = 38.13547087602444;
  Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / rate);
  a0 = 1 + K / Q + K * K;
  const rb = [1, -2, 1];
  const ra = [1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  return biquad(biquad(x, pb, pa), rb, ra);
}

export interface Measure {
  peak: number; // linear
  peakDb: number;
  peakLoud: number; // LUFS-ish over `win`
  integrated: number; // ungated mean over the non-silent span, LUFS-ish
  dc: number; // mean
  duration: number;
}

export function measure(channels: Float32Array[], rate: number, win = 0.15): Measure {
  let peak = 0;
  let sum = 0;
  let n = 0;
  for (const c of channels) for (let i = 0; i < c.length; i++) {
    const v = c[i];
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
    sum += v;
    n++;
  }
  const len = channels[0]?.length ?? 0;
  const kw = channels.map((c) => kWeight(c, rate));
  const sq = new Float64Array(len + 1); // prefix sum of summed-channel power
  for (let i = 0; i < len; i++) {
    let p = 0;
    for (const k of kw) p += k[i] * k[i];
    sq[i + 1] = sq[i] + p;
  }
  const w = Math.max(1, Math.min(len, Math.round(win * rate)));
  const hop = Math.max(1, Math.round(0.01 * rate));
  let maxMs = 0;
  for (let s = 0; s + w <= len; s += hop) {
    const ms = (sq[s + w] - sq[s]) / w;
    if (ms > maxMs) maxMs = ms;
  }
  if (len > 0 && len < w + hop) maxMs = Math.max(maxMs, sq[len] / w);
  // integrated: over the span where the 400 ms window is within 40 dB of max (simple relative gate)
  const w4 = Math.max(1, Math.min(len, Math.round(0.4 * rate)));
  let accum = 0, cnt = 0, mx4 = 0;
  const blocks: number[] = [];
  for (let s = 0; s + w4 <= len; s += Math.round(0.1 * rate)) {
    const ms = (sq[s + w4] - sq[s]) / w4;
    blocks.push(ms);
    if (ms > mx4) mx4 = ms;
  }
  if (!blocks.length && len) blocks.push(sq[len] / len), (mx4 = blocks[0]);
  for (const b of blocks) if (b > mx4 * 1e-2 && b > 1e-7) { accum += b; cnt++; }
  const toL = (ms: number) => (ms > 0 ? -0.691 + 10 * Math.log10(ms) : -120);
  return {
    peak,
    peakDb: peak > 0 ? 20 * Math.log10(peak) : -120,
    peakLoud: toL(maxMs),
    integrated: cnt ? toL(accum / cnt) : -120,
    dc: n ? sum / n : 0,
    duration: len / rate,
  };
}

/** Simple feed-forward peak limiter for offline buffers (lookahead = attack). In place. */
export function limitInPlace(channels: Float32Array[], rate: number, ceiling: number, attackMs = 1.5, releaseMs = 60): number {
  const len = channels[0]?.length ?? 0;
  const la = Math.max(1, Math.round((attackMs / 1000) * rate));
  const rel = Math.exp(-1 / ((releaseMs / 1000) * rate));
  // required gain per sample
  const need = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    let a = 0;
    for (const c of channels) { const v = Math.abs(c[i]); if (v > a) a = v; }
    need[i] = a > ceiling ? ceiling / a : 1;
  }
  // lookahead min over window then smooth (instant attack via min, exponential release)
  let g = 1;
  let minGain = 1;
  const out = new Float32Array(len);
  // sliding min (naive window la; la is small)
  for (let i = 0; i < len; i++) {
    let m = 1;
    const end = Math.min(len - 1, i + la);
    for (let j = i; j <= end; j++) if (need[j] < m) m = need[j];
    g = m < g ? m : m + (g - m) * rel;
    out[i] = g;
    if (g < minGain) minGain = g;
  }
  for (const c of channels) for (let i = 0; i < len; i++) c[i] *= out[i];
  // hard safety
  for (const c of channels) for (let i = 0; i < len; i++) { if (c[i] > ceiling) c[i] = ceiling; else if (c[i] < -ceiling) c[i] = -ceiling; }
  return minGain;
}

/** Remove DC with a 12 Hz one-pole high-pass. In place. */
export function dcBlockInPlace(channels: Float32Array[], rate: number): void {
  const R = Math.exp((-2 * Math.PI * 12) / rate);
  for (const c of channels) {
    let x1 = 0, y1 = 0;
    for (let i = 0; i < c.length; i++) {
      const x = c[i];
      const y = x - x1 + R * y1;
      x1 = x; y1 = y;
      c[i] = y;
    }
  }
}

export const dbToLin = (db: number) => Math.pow(10, db / 20);
export const linToDb = (v: number) => (v > 0 ? 20 * Math.log10(v) : -120);
