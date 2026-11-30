/**
 * Integration screens (callback-driven) built on the UI kit (Screen, panel, button, drawText). Used where the UI agent
 * has no dedicated screen yet: station menus, dialogue, augment/loot choices, KEPT-vs-LOST summary.
 */
import { Screen, drawText, drawWrapped } from '../../ui';
import type { Ctx2D, UINav } from '../../ui';
import { panel, button, veil, fill, COL } from '../../ui/widgets';
import { RAMPS as R } from '../../art/core/palette';
import type { RunSummary } from '../../systems/types';

export interface ListItem { label: string; detail?: string; right?: string; disabled?: boolean; color?: string }
export interface ListSpec { title: string; subtitle?: string; items: ListItem[]; onPick: (i: number, s: ListScreen) => void; onBack?: () => void; footer?: string; width?: number }

function mouseRow(nav: UINav, x: number, y0: number, w: number, rh: number, n: number): number {
  const m = nav.mouse; if (m.x < x || m.x > x + w || m.y < y0) return -1;
  const i = Math.floor((m.y - y0) / rh); return i >= 0 && i < n ? i : -1;
}

export class ListScreen extends Screen<ListSpec> {
  readonly id = 'pause' as const; // generic modal id (manager only uses it for close actions)
  index = 0;
  constructor(v: ListSpec) { super(v); this.index = Math.max(0, v.items.findIndex((i) => !i.disabled)); }
  override update(_dt: number, nav: UINav) {
    const its = this.view.items, n = its.length;
    if (nav.up) this.index = (this.index + n - 1) % Math.max(1, n);
    if (nav.down) this.index = (this.index + 1) % Math.max(1, n);
    const w = this.view.width ?? 360, x = 320 - w / 2;
    const mr = mouseRow(nav, x + 8, this.y0(), w - 16, 18, n);
    if (mr >= 0 && (nav.mouse as any).moved) this.index = mr;
    if (nav.confirm || (nav.mouse.clicked && mr >= 0)) {
      const it = its[this.index];
      if (!it || it.disabled) { this.sfx('ui_error'); return; }
      this.sfx('ui_select'); this.view.onPick(this.index, this);
    } else if (nav.back) { this.sfx('ui_back'); this.manager?.remove(this); this.view.onBack?.(); }
  }
  y0() { return 180 - Math.min(9, this.view.items.length) * 9 + 18; }
  draw(ctx: Ctx2D) {
    const v = this.view, w = v.width ?? 360, x = 320 - w / 2, k = this.enter();
    veil(ctx, 0.55 * k);
    const y0 = this.y0(), h = v.items.length * 18 + 44 + (v.subtitle ? 10 : 0);
    panel(ctx, x, y0 - 34 - (v.subtitle ? 10 : 0), w, h + 10);
    drawText(ctx, v.title.toUpperCase(), 320, y0 - 28 - (v.subtitle ? 10 : 0), { align: 'center', font: 'head', color: R.ember[4] });
    if (v.subtitle) drawText(ctx, v.subtitle, 320, y0 - 16, { align: 'center', color: COL.dim });
    v.items.forEach((it, i) => {
      const y = y0 + i * 18;
      button(ctx, x + 8, y, w - 16, 16, '', { focused: i === this.index, disabled: it.disabled, t: this.t });
      drawText(ctx, it.label, x + 16, y + 4, { color: it.color ?? (it.disabled ? R.ink[5] : COL.text) });
      if (it.right) drawText(ctx, it.right, x + w - 16, y + 4, { align: 'right', color: COL.textMid });
    });
    const d = v.items[this.index]?.detail;
    const fy = y0 + v.items.length * 18 + 4;
    if (d) drawText(ctx, d, 320, fy, { align: 'center', color: COL.dim });
    drawText(ctx, v.footer ?? 'Enter select   Esc back', 320, Math.min(348, fy + 14), { align: 'center', color: R.ink[5] });
  }
}

export interface DialogueSpec { speaker: string; role?: string; lines: string[]; onDone?: () => void; accent?: string }
export class DialogueScreen extends Screen<DialogueSpec> {
  readonly id = 'pause' as const;
  override dimBelow = false;
  line = 0; chars = 0;
  override update(dt: number, nav: UINav) {
    const L = this.view.lines[this.line] ?? '';
    this.chars = Math.min(L.length, this.chars + dt * 70);
    if (nav.confirm || nav.mouse.clicked || nav.back) {
      if (this.chars < L.length && !nav.back) { this.chars = L.length; return; }
      this.line++; this.chars = 0; this.sfx('ui_move');
      if (this.line >= this.view.lines.length || nav.back) { this.manager?.remove(this); this.view.onDone?.(); }
    }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    const y = 360 - 86 + Math.round((1 - k) * 20);
    panel(ctx, 60, y, 520, 74);
    fill(ctx, 60, y, 3, 74, this.view.accent ?? R.ember[3]);
    drawText(ctx, this.view.speaker.toUpperCase(), 74, y + 8, { font: 'head', color: this.view.accent ?? R.ember[4] });
    if (this.view.role) drawText(ctx, this.view.role, 566, y + 9, { align: 'right', color: COL.dim });
    const L = this.view.lines[this.line] ?? '';
    drawWrapped(ctx, L, 74, y + 26, 492, { maxChars: Math.floor(this.chars) } as any);
    drawText(ctx, `${this.line + 1}/${this.view.lines.length}  Enter`, 566, y + 62, { align: 'right', color: R.ink[5] });
  }
}

export class SummaryScreen extends Screen<{ summary: RunSummary; onDone: () => void; planetName: string }> {
  readonly id = 'pause' as const;
  override opaque = true;
  override update(_dt: number, nav: UINav) {
    if (this.t > 0.8 && (nav.confirm || nav.mouse.clicked)) { this.sfx('ui_select'); this.manager?.remove(this); this.view.onDone(); }
  }
  draw(ctx: Ctx2D) {
    const s = this.view.summary, died = s.outcome === 'died';
    fill(ctx, 0, 0, 640, 360, R.ink[0]);
    drawText(ctx, died ? 'SIGNAL LOST' : 'EXTRACTION COMPLETE', 320, 20, { align: 'center', font: 'head', scale: 2, color: died ? R.crimson[4] : R.cyan[4] });
    drawText(ctx, `${this.view.planetName} · stratum ${s.stats.floor + 1} · ${s.stats.kills} kills · ${s.stats.roomsCleared} rooms · ${Math.round(s.stats.time)}s`, 320, 50, { align: 'center', color: COL.dim });
    drawText(ctx, died ? 'The dropship recovered Rook. Equipped gear and Ash came home; everything else is ash.' : 'Everything carried came home.', 320, 62, { align: 'center', color: COL.textMid });
    const col = (title: string, lines: RunSummary['kept'], x: number, c: string) => {
      panel(ctx, x, 80, 190, 250);
      drawText(ctx, title, x + 95, 86, { align: 'center', font: 'head', color: c });
      lines.slice(0, 18).forEach((l, i) => drawText(ctx, `${l.label}${l.amount != null ? '  ' + l.amount : ''}`, x + 8, 104 + i * 12, { color: COL.text }));
      if (!lines.length) drawText(ctx, '—', x + 95, 104, { align: 'center', color: R.ink[5] });
      if (lines.length > 18) drawText(ctx, `+${lines.length - 18} more`, x + 8, 104 + 18 * 12, { color: COL.dim });
    };
    col('KEPT', s.kept, 20, R.cyan[4]);
    col('LOST', s.lost, 225, R.crimson[4]);
    col('RUN ENDED', s.ended, 430, R.steel[4]);
    if (this.t > 0.8) drawText(ctx, 'Enter: back to the Hangar', 320, 340, { align: 'center', color: R.ember[4] });
  }
}
