/** Hunter sheet — TEMP stub until the real rig lands. */
import type { BakedSheet } from '@/shared/types';
import { PixelCanvas } from '@/art/core/pixel';
import { c } from '@/art/core/palette';

export function bakeHunterSheet(): BakedSheet {
  const p = new PixelCanvas(48, 48);
  p.ellipse(24, 44, 7, 2, c('ink', 0));
  p.poly([[19, 22], [29, 22], [31, 43], [17, 43]], c('ink', 4));
  p.disc(24, 19, 5, c('ink', 3));
  p.px(25, 19, c('cyan', 4));
  p.outline(c('ink', 0));
  const a = { frames: [p.toCanvas()], durations: [200], ox: 24, oy: 44, loop: true };
  const keys = ['idle', 'run', 'dash', 'hit', 'death', 'spawn'];
  const anims: BakedSheet['anims'] = {};
  for (const k of keys) anims[k] = { down: a, side: a, up: a };
  return { name: 'hunter', anims };
}
