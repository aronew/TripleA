/** Pan + distance attenuation + air absorption from world px (pure, tested). */
export function spatialize(x: number, y: number, lx: number, ly: number): { pan: number; gain: number; cutoff: number } {
  const dx = x - lx, dy = y - ly;
  const d = Math.hypot(dx, dy);
  const pan = Math.max(-1, Math.min(1, dx / 360)) * 0.75;
  // full level inside 140 px; ~-6 dB at 400 px; ~-14 dB at 760; culled beyond 1000 px
  const gain = d > 1000 ? 0 : d <= 140 ? 1 : 1 / (1 + (d - 140) / 260);
  const cutoff = d <= 200 ? 18000 : Math.max(2500, 18000 - (d - 200) * 22);
  return { pan, gain, cutoff };
}
