/** Shared helpers for screens: menu navigation with mouse hover, footer hints. */
import { RAMPS } from '@/art/core/palette';
import { drawHintRow, MENU_GLYPH } from '../glyphs';
import type { Ctx2D, Device, UINav } from '../types';
import { FOOTER_Y, hit, type Rect, ScrollList } from '../widgets';
import type { Screen } from '../manager';

export type Hint = [keyof typeof MENU_GLYPH | string, string];

export function footer(ctx: Ctx2D, device: Device, hints: Hint[], right = 632) {
  const mapped = hints.map(([k, l]) => [(MENU_GLYPH as Record<string, Record<Device, string>>)[k]?.[device] ?? k, l] as [string, string]);
  drawHintRow(ctx, mapped, right, FOOTER_Y - 1, device, RAMPS.bone[4]);
}

/**
 * Vertical (or grid) list nav: arrows move, mouse hover focuses (only when moved), click = confirm.
 * Returns 'confirm' | 'back' | 'move' | null.
 */
export function navList(s: Screen, list: ScrollList, nav: UINav, rects: Rect[], opts: { cols?: number; wrap?: boolean } = {}): 'confirm' | 'back' | 'move' | null {
  const cols = opts.cols ?? 1;
  let moved = false;
  if (nav.up) moved = list.move(-cols, opts.wrap ?? cols === 1) || moved;
  if (nav.down) moved = list.move(cols, opts.wrap ?? cols === 1) || moved;
  if (cols > 1) {
    if (nav.left) moved = list.move(-1, false) || moved;
    if (nav.right) moved = list.move(1, false) || moved;
  }
  const m = nav.mouse;
  let clickedItem = false;
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (!r || !hit(r, m.x, m.y)) continue;
    if (m.moved !== false && list.set(i)) moved = true;
    if (m.clicked) { list.set(i); clickedItem = true; }
  }
  if (moved) s.sfx('ui_move');
  if (nav.confirm || clickedItem) return 'confirm';
  if (nav.back || m.rightClicked) return 'back';
  return moved ? 'move' : null;
}

export function fmtTime(sec: number) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
