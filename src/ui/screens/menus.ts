/** Title, Pause, Confirm modal and Settings screens. */
import { RAMPS } from '@/art/core/palette';
import { drawText, measureText, drawWrapped } from '../font';
import { drawBinding, bindingWidth } from '../glyphs';
import { ACTION_LABEL, BIND_ACTIONS, PAD_FIXED, RESERVED_KEYS, actionsUsing, findConflicts, rebind } from '../keymap';
import { Screen } from '../manager';
import { AUDIO_BUSES, settings } from '../settings';
import type { BindAction, Ctx2D, Device, PauseView, TitleView, UINav } from '../types';
import {
  COL, SCREEN_H, SCREEN_W, ScrollList, button, cutRect, diamond, divider, ease, fill, hline, listRow, panel, picker, qa,
  scrollbar, screenChrome, slider, tabs, toggle, veil, vline, type Rect, hit, clamp01,
} from '../widgets';
import { footer, fmtTime, navList } from './common';

const R = RAMPS;

// ---------------------------------------------------------------- title

/** Draws the ASH CIRCUIT lockup: monumental letters with a molten core seam and a circuit ring. */
export function drawLogo(ctx: Ctx2D, cx: number, cy: number, t: number) {
  // circuit ring behind the lockup
  const rx = 150, ry = 46;
  for (let a = 0; a < 360; a += 1) {
    const r = (a * Math.PI) / 180;
    const x = Math.round(cx + Math.cos(r) * rx), y = Math.round(cy + 6 + Math.sin(r) * ry);
    const lit = ((a + t * 40) % 360) < 40;
    fill(ctx, x, y, 1, 1, lit ? R.ember[5] : a % 12 < 6 ? R.teal[2] : R.ink[4]);
  }
  for (let i = 0; i < 8; i++) {
    const r = (i / 8) * Math.PI * 2 + 0.2;
    const x = Math.round(cx + Math.cos(r) * rx), y = Math.round(cy + 6 + Math.sin(r) * ry);
    diamond(ctx, x, y, R.ink[0], 3);
    diamond(ctx, x, y, i % 2 ? R.teal[4] : R.ember[4], 2);
  }
  // ASH (ember, carved) over CIRCUIT (bone, spaced)
  const ash = 'ASH';
  const s = 3;
  const aw = measureText(ash, 'head', s, 1);
  drawText(ctx, ash, cx - aw / 2 + 3, cy - 30 + 3, { font: 'head', scale: s, tracking: 1, color: R.ink[0], bevel: false });
  drawText(ctx, ash, cx - aw / 2, cy - 30, { font: 'head', scale: s, tracking: 1, color: R.ember[4], bevel: { hi: R.ember[6], lo: R.ember[2] } });
  // molten seam through the letters
  const seamY = cy - 30 + 17;
  for (let x = Math.round(cx - aw / 2); x < cx + aw / 2; x++) {
    const flick = Math.sin(x * 0.7 + t * 4) > 0.2;
    fill(ctx, x, seamY, 1, 1, flick ? R.ember[7] : R.ember[6]);
  }
  const cir = 'CIRCUIT';
  const cw = measureText(cir, 'head', 2, 3);
  drawText(ctx, cir, cx - cw / 2 + 2, cy + 10 + 2, { font: 'head', scale: 2, tracking: 3, color: R.ink[0], bevel: false });
  drawText(ctx, cir, cx - cw / 2, cy + 10, { font: 'head', scale: 2, tracking: 3, color: R.bone[4], bevel: { hi: R.bone[5], lo: R.bone[2] } });
  hline(ctx, cx - cw / 2, cy + 38, cw, R.teal[3]);
  diamond(ctx, cx, cy + 38, R.ember[5], 2);
}

export class TitleScreen extends Screen<TitleView> {
  readonly id = 'title' as const;
  override opaque = true;
  list = new ScrollList(4, 4);
  rects: Rect[] = [];
  items() { return [{ k: 'continue', l: 'Continue', d: !this.view.canContinue }, { k: 'new', l: 'New Expedition' }, { k: 'settings', l: 'Settings' }, { k: 'quit', l: 'Quit' }]; }
  override onEnter() { this.list.index = this.view.canContinue ? 0 : 1; }
  device: Device = 'kbm';
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.focusT += dt;
    const its = this.items();
    const r = navList(this, this.list, nav, this.rects);
    if (its[this.list.index].d && (nav.up || nav.down)) this.list.move(nav.up ? -1 : 1);
    if (r === 'confirm') {
      const it = its[this.list.index];
      if (it.d) { this.sfx('ui_error'); return; }
      this.sfx('ui_select');
      this.emit({ type: `title.${it.k}` as 'title.new' });
    }
  }
  draw(ctx: Ctx2D) {
    const t = this.t;
    // backdrop: deep space with a dead planet limb and drifting ash
    fill(ctx, 0, 0, SCREEN_W, SCREEN_H, R.ink[0]);
    for (let i = 0; i < 140; i++) {
      const x = (i * 97) % SCREEN_W, y = (i * 57 + (i % 7) * 13) % SCREEN_H;
      fill(ctx, x, y, 1, 1, i % 11 === 0 ? R.steel[2] : R.ink[4]);
    }
    const pcx = 320, pcy = 640, pr = 360;
    for (let y = 270; y < SCREEN_H; y++) for (let x = 0; x < SCREEN_W; x += 1) {
      const d = Math.hypot(x - pcx, y - pcy);
      if (d > pr) continue;
      const edge = pr - d;
      const col = edge < 2 ? R.ember[4] : edge < 5 ? R.ember[2] : edge < 12 ? R.ink[3] : R.ink[2];
      if (edge >= 12 && ((x + y) & 3) === 0 && edge < 20) fill(ctx, x, y, 1, 1, R.ink[3]);
      else fill(ctx, x, y, 1, 1, col);
    }
    for (let i = 0; i < 40; i++) {
      const x = Math.round((i * 53 + t * (6 + (i % 5))) % SCREEN_W);
      const y = Math.round(SCREEN_H - ((i * 31 + t * (10 + (i % 4) * 3)) % SCREEN_H));
      fill(ctx, x, y, 1, 1, i % 3 ? R.ember[2] : R.ember[4]);
    }
    const k = ease.out(t / 0.8);
    drawLogo(ctx, SCREEN_W / 2, 92 - Math.round((1 - k) * 10), t);
    drawText(ctx, 'THE GATES ARE WAKING', SCREEN_W / 2, 146, { align: 'center', color: R.steel[3], tracking: 2 });
    // menu
    const its = this.items();
    const mw = 150, mx = Math.round(SCREEN_W / 2 - mw / 2), my = 178;
    this.rects = [];
    its.forEach((it, i) => {
      const r = { x: mx, y: my + i * 20, w: mw, h: 16 };
      this.rects.push(r);
      button(ctx, r.x, r.y, r.w, r.h, it.l, { focused: i === this.list.index, disabled: it.d, primary: i === (this.view.canContinue ? 0 : 1), t });
    });
    if (this.view.canContinue && this.view.continueDetail && this.list.index === 0) drawText(ctx, this.view.continueDetail, SCREEN_W / 2, my + 84, { align: 'center', color: R.steel[3] });
    drawText(ctx, this.view.version ?? 'v0.2', 8, SCREEN_H - 12, { color: R.ink[5] });
    footer(ctx, this.device, [['confirm', 'Select']]);
  }
}

// ---------------------------------------------------------------- pause

export class PauseScreen extends Screen<PauseView> {
  readonly id = 'pause' as const;
  list = new ScrollList(0, 8);
  rects: Rect[] = [];
  device: Device = 'kbm';
  items() {
    const a: Array<{ k: string; l: string; danger?: boolean }> = [{ k: 'resume', l: 'Resume' }, { k: 'inventory', l: 'Loadout' }, { k: 'map', l: 'Map' }, { k: 'journal', l: 'Journal' }, { k: 'settings', l: 'Settings' }];
    if (this.view.inRun) a.push({ k: 'abandon', l: 'Abandon Expedition', danger: true });
    a.push({ k: 'quitToTitle', l: 'Quit to Title', danger: true });
    return a;
  }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.setCount(this.items().length);
    this.list.focusT += dt;
    const r = navList(this, this.list, nav, this.rects);
    if (r === 'confirm') { this.sfx('ui_select'); this.emit({ type: `pause.${this.items()[this.list.index].k}` as 'pause.resume' }); }
    else if (r === 'back') { this.sfx('ui_close'); this.emit({ type: 'pause.resume' }); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, 'PAUSED', k, { subtitle: this.view.location });
    const its = this.items();
    const w = 190, h = its.length * 16 + 32, x = 40 - Math.round((1 - k) * 30), y = 60;
    const c = panel(ctx, x, y, w, h, { title: 'Expedition', titleRight: this.view.runTime !== undefined ? fmtTime(this.view.runTime) : undefined });
    this.rects = its.map((it, i) => {
      const r = { x: c.x - 2, y: c.y + i * 16, w: c.w + 4, h: 14 };
      listRow(ctx, r.x, r.y, r.w, r.h, it.l, { focused: i === this.list.index, ft: this.list.focusT, color: it.danger ? R.crimson[5] : undefined });
      return r;
    });
    if (this.view.objective) {
      const p = panel(ctx, 250, 60, 220, 50, { title: 'Objective' });
      drawWrapped(ctx, this.view.objective, p.x, p.y, p.w);
    }
    footer(ctx, this.device, [['confirm', 'Select'], ['back', 'Resume']]);
  }
}

// ---------------------------------------------------------------- confirm modal

export interface ConfirmView { tag: string; title: string; body: string; yes?: string; no?: string; danger?: boolean }
export class ConfirmScreen extends Screen<ConfirmView> {
  readonly id = 'confirm' as const;
  focus = 1;
  rects: Rect[] = [];
  device: Device = 'kbm';
  override update(_dt: number, nav: UINav) {
    this.device = nav.device;
    if (nav.left || nav.right || nav.up || nav.down) { this.focus = 1 - this.focus; this.sfx('ui_move'); }
    this.rects.forEach((r, i) => { if (hit(r, nav.mouse.x, nav.mouse.y)) { if (nav.mouse.moved !== false) this.focus = i; if (nav.mouse.clicked) nav = { ...nav, confirm: true }; } });
    const yes = () => { this.sfx('ui_select'); this.close(); this.emit({ type: 'confirm.yes', tag: this.view.tag }); };
    const no = () => { this.sfx('ui_back'); this.close(); this.emit({ type: 'confirm.no', tag: this.view.tag }); };
    if (nav.confirm) (this.focus === 0 ? yes : no)();
    else if (nav.back) no();
  }
  draw(ctx: Ctx2D) {
    const k = this.enter(0.14);
    veil(ctx, 0.6 * k);
    const w = 260, x = (SCREEN_W - w) / 2;
    const bodyH = drawWrappedMeasure(this.view.body, w - 24);
    const h = 40 + bodyH + 30, y = Math.round((SCREEN_H - h) / 2) + Math.round((1 - k) * 8);
    const c = panel(ctx, x, y, w, h, { title: this.view.title, edge: this.view.danger ? R.crimson[3] : undefined });
    drawWrapped(ctx, this.view.body, c.x + 6, c.y + 2, c.w - 12, { color: R.bone[4] });
    const by = y + h - 24, bw = 100;
    this.rects = [{ x: x + w / 2 - bw - 6, y: by, w: bw, h: 16 }, { x: x + w / 2 + 6, y: by, w: bw, h: 16 }];
    button(ctx, this.rects[0].x, by, bw, 16, this.view.yes ?? 'Confirm', { focused: this.focus === 0, danger: this.view.danger, primary: !this.view.danger, t: this.t });
    button(ctx, this.rects[1].x, by, bw, 16, this.view.no ?? 'Cancel', { focused: this.focus === 1, t: this.t });
  }
}
function drawWrappedMeasure(t: string, w: number) { return Math.max(9, Math.ceil(measureText(t) / w) * 9 + 9); }

// ---------------------------------------------------------------- settings

type Row =
  | { kind: 'slider'; label: string; get: () => number; set: (v: number) => void; key: string }
  | { kind: 'toggle'; label: string; get: () => boolean; set: (v: boolean) => void; key: string; note?: string }
  | { kind: 'pick'; label: string; options: string[]; get: () => number; set: (i: number) => void; key: string }
  | { kind: 'bind'; action: BindAction; device: Device }
  | { kind: 'reset'; device: Device };

const TABS = ['Audio', 'Gameplay', 'Accessibility', 'Keyboard', 'Gamepad'];
const BUS_LABEL: Record<string, string> = { master: 'Master', music: 'Music', sfx: 'Effects', ui: 'Interface', ambience: 'Ambience' };

export class SettingsScreen extends Screen<{ device?: Device } | null> {
  readonly id = 'settings' as const;
  override opaque = true;
  tab = 0;
  list = new ScrollList(0, 12);
  rects: Rect[] = [];
  tabRects: Rect[] = [];
  device: Device = 'kbm';
  capture: { action: BindAction; device: Device; t: number } | null = null;
  notice = '';
  noticeT = 99;

  rows(): Row[] {
    const s = settings.get();
    const set = settings.set.bind(settings);
    switch (this.tab) {
      case 0: return AUDIO_BUSES.map((b) => ({ kind: 'slider', label: BUS_LABEL[b], key: 'volumes.' + b, get: () => settings.get().volumes[b], set: (v: number) => set({ volumes: { [b]: v } }) }) as Row);
      case 1: return [
        { kind: 'toggle', label: 'Damage Numbers', key: 'damageNumbers', get: () => settings.get().damageNumbers, set: (v) => set({ damageNumbers: v }) },
        { kind: 'slider', label: 'Aim Assist (gamepad)', key: 'aimAssist', get: () => settings.get().aimAssist, set: (v) => set({ aimAssist: v }) },
      ];
      case 2: return [
        { kind: 'slider', label: 'Screen Shake', key: 'screenShake', get: () => settings.get().screenShake, set: (v) => set({ screenShake: v }) },
        { kind: 'toggle', label: 'Reduce Flashes', key: 'reduceFlashes', note: 'Removes white flashes and pulsing warnings.', get: () => settings.get().reduceFlashes, set: (v) => set({ reduceFlashes: v }) },
        { kind: 'pick', label: 'Text Size', key: 'textScale', options: ['1×', '2×'], get: () => settings.get().textScale - 1, set: (i) => set({ textScale: (i + 1) as 1 | 2 }) },
        { kind: 'toggle', label: 'High-Contrast Telegraphs', key: 'highContrastTelegraphs', note: 'Enemy attack zones gain bold hatching.', get: () => settings.get().highContrastTelegraphs, set: (v) => set({ highContrastTelegraphs: v }) },
      ];
      default: {
        const dev: Device = this.tab === 3 ? 'kbm' : 'pad';
        const acts = BIND_ACTIONS.filter((a) => !(dev === 'pad' && PAD_FIXED.includes(a)));
        void s;
        return [...acts.map((a) => ({ kind: 'bind', action: a, device: dev }) as Row), { kind: 'reset', device: dev }];
      }
    }
  }

  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.noticeT += dt;
    this.list.focusT += dt;
    if (this.capture) { this.updateCapture(dt, nav); return; }
    if (nav.tabL || nav.tabR) { this.tab = (this.tab + (nav.tabR ? 1 : TABS.length - 1)) % TABS.length; this.list.index = 0; this.list.scroll = 0; this.sfx('ui_move'); }
    this.tabRects.forEach((r, i) => { if (nav.mouse.clicked && hit(r, nav.mouse.x, nav.mouse.y) && i !== this.tab) { this.tab = i; this.list.index = 0; this.sfx('ui_move'); } });
    const rows = this.rows();
    this.list.setCount(rows.length);
    const row = rows[this.list.index];
    const step = (d: number) => {
      if (!row) return;
      if (row.kind === 'slider') { row.set(clamp01(Math.round((row.get() + d * 0.1) * 10) / 10)); this.sfx('ui_move'); this.emit({ type: 'settings.changed', key: row.key }); }
      else if (row.kind === 'pick') { row.set((row.get() + d + row.options.length) % row.options.length); this.sfx('ui_move'); this.emit({ type: 'settings.changed', key: row.key }); }
      else if (row.kind === 'toggle') { row.set(!row.get()); this.sfx('ui_select'); this.emit({ type: 'settings.changed', key: row.key }); }
    };
    if (nav.left) step(-1);
    if (nav.right) step(1);
    // mouse drag on sliders
    const mr = this.rects[this.list.index];
    if (row?.kind === 'slider' && nav.mouse.down && mr && hit(mr, nav.mouse.x, nav.mouse.y)) {
      const v = clamp01((nav.mouse.x - (mr.x + mr.w - 128)) / 120);
      if (nav.mouse.x > mr.x + mr.w - 132) { row.set(Math.round(v * 20) / 20); this.emit({ type: 'settings.changed', key: row.key }); }
    }
    const r = navList(this, this.list, { ...nav, left: false, right: false }, this.rects);
    if (r === 'confirm' && row) {
      if (row.kind === 'toggle' || row.kind === 'pick') step(1);
      else if (row.kind === 'bind') { this.capture = { action: row.action, device: row.device, t: 0 }; this.sfx('ui_select'); }
      else if (row.kind === 'reset') { settings.reset(row.device === 'kbm' ? 'keymap' : 'padmap'); this.flash('Defaults restored.'); this.sfx('ui_select'); this.emit({ type: 'settings.changed', key: row.device === 'kbm' ? 'keymap' : 'padmap' }); }
    } else if (r === 'back') { this.sfx('ui_back'); this.close(); }
  }

  private flash(s: string) { this.notice = s; this.noticeT = 0; }

  private updateCapture(dt: number, nav: UINav) {
    const c = this.capture!;
    c.t += dt;
    if (c.t < 0.15) return; // ignore the press that opened capture
    const raw = c.device === 'kbm' ? nav.rawKey : nav.rawPad;
    if (c.device === 'kbm' && raw === 'Escape') { this.capture = null; this.sfx('ui_back'); return; }
    if (c.device === 'pad' && raw === 'Start') { this.capture = null; this.sfx('ui_back'); return; }
    if (c.t > 6) { this.capture = null; this.flash('Rebind timed out.'); return; }
    if (!raw) return;
    if (c.device === 'kbm' && RESERVED_KEYS.includes(raw)) { this.sfx('ui_error'); return; }
    const key = c.device === 'kbm' ? 'keymap' : 'padmap';
    const map = settings.get()[key];
    const { map: next, swapped } = rebind(map, c.action, raw, 0);
    settings.set({ [key]: next });
    this.flash(swapped.length ? `Swapped with ${swapped.map((a) => ACTION_LABEL[a]).join(', ')}.` : `${ACTION_LABEL[c.action]} bound.`);
    this.sfx(swapped.length ? 'ui_error' : 'ui_select');
    this.emit({ type: 'settings.changed', key });
    this.capture = null;
  }

  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, 'SETTINGS', k);
    const x = 96, y = 44, w = 448;
    this.tabRects = tabs(ctx, x, y, TABS, this.tab).rects;
    const ph = Math.min(244, Math.max(110, this.rows().length * 16 + 34));
    const c = panel(ctx, x, y + 15, w, ph, { shadow: true, cut: 3 });
    const rows = this.rows();
    const rh = 16;
    this.list.visible = Math.floor((c.h - 14) / rh);
    this.list.ensure();
    const [a, b] = this.list.range();
    const conflicts = this.tab >= 3 ? findConflicts(settings.get()[this.tab === 3 ? 'keymap' : 'padmap']) : [];
    this.rects = [];
    for (let i = a; i < b; i++) {
      const row = rows[i];
      const ry = c.y + 2 + (i - a) * rh;
      const r = { x: c.x, y: ry, w: c.w - 6, h: rh - 2 };
      this.rects[i] = r;
      const f = i === this.list.index;
      const label = row.kind === 'bind' ? ACTION_LABEL[row.action] : row.kind === 'reset' ? 'Reset to Defaults' : row.label;
      listRow(ctx, r.x, r.y, r.w, r.h, label, { focused: f, ft: this.list.focusT, color: row.kind === 'reset' ? R.ember[5] : undefined });
      const vx = r.x + r.w - 140, vy = r.y + 3;
      if (row.kind === 'slider') { slider(ctx, vx - 4, vy, 104, row.get(), f, this.t); drawText(ctx, `${Math.round(row.get() * 100)}%`, r.x + r.w - 6, vy, { align: 'right', color: f ? R.bone[5] : R.bone[3] }); }
      else if (row.kind === 'toggle') toggle(ctx, r.x + r.w - 38, vy - 1, row.get(), f);
      else if (row.kind === 'pick') picker(ctx, r.x + r.w - 60, vy, 52, row.options[row.get()], f);
      else if (row.kind === 'bind') {
        const map = settings.get()[row.device === 'kbm' ? 'keymap' : 'padmap'];
        const capturing = this.capture?.action === row.action && this.capture.device === row.device;
        if (capturing) {
          const blink = Math.floor(this.t * 3) % 2 === 0;
          drawText(ctx, row.device === 'kbm' ? 'Press a key… (Esc cancels)' : 'Press a button… (Start cancels)', r.x + r.w - 6, vy, { align: 'right', color: blink ? R.cyan[4] : R.cyan[3] });
        } else {
          let bx = r.x + r.w - 6;
          for (const bnd of [...(map[row.action] ?? [])].reverse()) {
            const bw = bindingWidth(bnd, row.device);
            bx -= bw;
            drawBinding(ctx, bnd, bx, r.y + 1, row.device);
            bx -= 4;
          }
          if (conflicts.some((cf) => cf.actions.includes(row.action))) drawText(ctx, '! CONFLICT', bx - 2, vy, { align: 'right', color: R.crimson[5] });
        }
      }
    }
    scrollbar(ctx, c.x + c.w - 2, c.y + 4, c.h - 22, this.list.scroll, this.list.visible, rows.length);
    // description / notice line
    const row = rows[this.list.index];
    const note = this.noticeT < 2.5 ? this.notice : row && row.kind === 'toggle' ? row.note ?? '' : row?.kind === 'bind' ? 'Confirm to rebind. Bindings in use are swapped.' : '';
    if (note) { hline(ctx, c.x, c.y + c.h - 9, c.w, R.ink[4]); drawText(ctx, note, c.x + 2, c.y + c.h - 6, { color: this.noticeT < 2.5 ? R.ember[5] : R.steel[3] }); }
    footer(ctx, this.device, [['tabL', ''], ['tabR', 'Tab'], ['confirm', 'Change'], ['back', 'Back']]);
    void vline; void cutRect; void divider; void qa;
  }
}
