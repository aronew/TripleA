/** VFX registry — TEMP stub. getVfxSheet(name) never throws; unknown names return a tiny placeholder. */
import type { BakedSheet } from '@/shared/types';
import { PixelCanvas } from '@/art/core/pixel';
import { c } from '@/art/core/palette';

const cache = new Map<string, BakedSheet>();

export function getVfxSheet(name: string): BakedSheet {
  let s = cache.get(name);
  if (s) return s;
  const p = new PixelCanvas(8, 8);
  p.disc(4, 4, 3, c('ember', 5));
  const a = { frames: [p.toCanvas()], durations: [100], ox: 4, oy: 4, loop: false };
  s = { name: 'TEMP:' + name, anims: { play: { side: a } } };
  cache.set(name, s);
  return s;
}

export function listVfxSheets(): string[] { return []; }
