/**
 * HUD — corners only; the centre of the screen stays clear for combat.
 *   bottom-left : weapon/special frame, HP bar (lag chunk, heal flash, low-HP pulse), Ember meter, dash pips, statuses
 *   top-left    : objective tracker
 *   top-centre  : boss bar (name, title, phase pips + threshold notches)
 *   top-right   : minimap, currencies below
 *   bottom-centre: interaction prompt · bottom-right: pickup toasts · banners: room cleared (top), floor title card
 * drawHUD is stateless for the caller; delayed-damage / flash state is tracked internally from hud.time.
 */
import { RAMPS, SEMANTIC } from '@/art/core/palette';
import type { Rarity } from '@/shared/types';
import { drawText, measureText, wrapText } from './font';
import { bindingFor, drawBinding, bindingWidth, GLYPH_H } from './glyphs';
import { drawIcon, iconSize, iconCanvas } from './icons';
import { settings } from './settings';
import type { BannerView, BossBarView, Ctx2D, DamageNumberOpts, HudView, IconId, MinimapView, PromptView, StatusView, ToastView } from './types';
import { COL, cutRect, cutStroke, diamond, ease, fill, hline, qa, vline, veil, rarityFrame, RARITY_DARK, divider, clamp01, SCREEN_W, SCREEN_H } from './widgets';

const R = RAMPS;
export const TOAST_LIFE = 3.2;
export const DAMAGE_NUMBER_LIFE = 0.8;

// ---------------------------------------------------------------- internal tracker (lag chunk, flashes)

interface BarTrack { last: number; lag: number; hold: number; healT: number; hurtT: number }
function newTrack(v: number): BarTrack { return { last: v, lag: v, hold: 0, healT: 99, hurtT: 99 }; }

class HudTracker {
  time = -1;
  hp: BarTrack | null = null;
  boss: BarTrack | null = null;
  bossName = '';
  promptKey = '';
  promptT = 0;
  emberReadyT = 99;
  wasReady = false;
  objective = '';
  objectiveT = 0;

  step(h: HudView): number {
    const dt = this.time < 0 ? 0 : clampDt(h.time - this.time);
    this.time = h.time;
    this.hp = stepBar(this.hp, h.hp, dt, h.lagHp);
    if (h.boss) {
      if (h.boss.name !== this.bossName) { this.boss = null; this.bossName = h.boss.name; }
      this.boss = stepBar(this.boss, h.boss.hp, dt, h.boss.lagHp);
    } else { this.boss = null; this.bossName = ''; }
    const pk = h.prompt ? h.prompt.action + h.prompt.label : '';
    if (pk !== this.promptKey) { this.promptKey = pk; this.promptT = 0; } else this.promptT += dt;
    const ready = h.ember >= specialCost(h);
    if (ready && !this.wasReady) this.emberReadyT = 0; else this.emberReadyT += dt;
    this.wasReady = ready;
    const ob = h.objective ?? '';
    if (ob !== this.objective) { this.objective = ob; this.objectiveT = 0; } else this.objectiveT += dt;
    return dt;
  }
}
function clampDt(d: number) { return d < 0 || d > 0.25 ? 0.016 : d; }

function stepBar(t: BarTrack | null, v: number, dt: number, ext?: number): BarTrack {
  if (!t) t = newTrack(v);
  if (v < t.last) { t.hurtT = 0; t.hold = 0.45; if (t.lag < t.last) t.lag = Math.max(t.lag, t.last); }
  else if (v > t.last + 0.001) { t.healT = 0; }
  t.healT += dt; t.hurtT += dt;
  if (t.hold > 0) t.hold -= dt;
  else if (t.lag > v) t.lag = Math.max(v, t.lag - Math.max(8, (t.lag - v) * 4) * dt);
  if (t.lag < v) t.lag = v;
  if (ext !== undefined) t.lag = Math.max(v, ext);
  t.last = v;
  return t;
}

const tracker = new HudTracker();
/** Reset HUD animation state (e.g. on scene change). */
export function resetHud() { Object.assign(tracker, new HudTracker()); }

function specialCost(h: HudView) { return h.specialCost ?? h.emberMax; }

// ---------------------------------------------------------------- main

export function drawHUD(ctx: Ctx2D, hud: HudView): void {
  ctx.imageSmoothingEnabled = false;
  tracker.step(hud);
  const reduce = settings.get().reduceFlashes;
  const low = hud.hp / Math.max(1, hud.maxHp) <= 0.3 && hud.hp > 0;
  if (low) lowHpEdge(ctx, hud.time, reduce);
  drawVitals(ctx, hud, reduce, low);
  drawStatuses(ctx, hud.statuses, 44, 302);
  if (hud.objective) drawObjective(ctx, hud.objective, tracker.objectiveT, hud.boss ? 50 : 8);
  if (hud.boss) drawBossBar(ctx, hud.boss, hud.time, reduce);
  let ry = 8;
  if (hud.minimap) { drawMinimap(ctx, hud.minimap, SCREEN_W - 8 - 108, 8, 108, 68, hud.time); ry = 80; }
  drawCurrencies(ctx, hud, SCREEN_W - 8, ry);
  if (hud.prompt) drawPrompt(ctx, hud.prompt, hud.device, tracker.promptT);
  drawGun(ctx, hud, reduce);
  if (hud.toasts?.length) drawToasts(ctx, hud.toasts);
  if (hud.banner) drawBanner(ctx, hud.banner);
}

// ---------------------------------------------------------------- vitals

const BX = 44; // bars left
const HP_Y = 322;
const HP_W = 132;

function drawVitals(ctx: Ctx2D, h: HudView, reduce: boolean, low: boolean) {
  const ready = h.ember >= specialCost(h);
  // backing plate (dithered so the world shows through a little)
  veil(ctx, 0.55, R.ink[0], { x: 4, y: 316, w: 210, h: 40 });
  // weapon / special frame
  const fx = 8, fy = 322, fs = 28;
  cutRect(ctx, fx + 1, fy + 2, fs, fs, 3, R.ink[0]);
  cutRect(ctx, fx, fy, fs, fs, 3, ready ? R.ember[4] : COL.edge);
  cutRect(ctx, fx + 1, fy + 1, fs - 2, fs - 2, 2, ready ? R.ember[1] : R.ink[2]);
  if (ready) {
    const pulse = reduce ? 1 : 0.5 + 0.5 * Math.sin(h.time * 5);
    if (pulse > 0.5) cutStroke(ctx, fx + 2, fy + 2, fs - 4, fs - 4, 1, R.ember[3]);
    // pop ring when it becomes ready
    const rt = tracker.emberReadyT;
    if (rt < 0.3 && !reduce) cutStroke(ctx, fx - 2 - Math.round(rt * 10), fy - 2 - Math.round(rt * 10), fs + 4 + Math.round(rt * 20), fs + 4 + Math.round(rt * 20), 3, R.ember[6]);
  }
  const wid: IconId = 'misc.hearth';
  const isz = iconSize(wid);
  drawIcon(ctx, wid, fx + Math.floor((fs - isz.w) / 2), fy + Math.floor((fs - isz.h) / 2), { dim: !ready });
  // special binding glyph on the frame corner when ready
  if (ready) {
    const b = bindingFor('ability', h.device);
    const bw = bindingWidth(b, h.device);
    drawBinding(ctx, b, fx + fs - bw + 3, fy - 5, h.device);
  }

  // ---- HP
  const t = tracker.hp!;
  const max = Math.max(1, h.maxHp);
  const bh = 9;
  fill(ctx, BX + 1, HP_Y + 1, HP_W, bh, R.ink[0]);
  cutRect(ctx, BX - 1, HP_Y - 1, HP_W + 2, bh + 2, 1, low ? R.crimson[2] : R.ink[0]);
  fill(ctx, BX, HP_Y, HP_W, bh, R.ink[2]);
  const inner = HP_W - 2;
  const hpW = Math.round((inner * clamp01(h.hp / max)));
  const lagW = Math.round((inner * clamp01(t.lag / max)));
  // lag chunk
  if (lagW > hpW) {
    fill(ctx, BX + 1 + hpW, HP_Y + 1, lagW - hpW, bh - 2, t.hold > 0 ? R.bone[5] : R.bone[3]);
  }
  const healing = t.healT < 0.35;
  let base: string = low ? R.crimson[3] : R.teal[4];
  let hi: string = low ? R.crimson[5] : R.teal[6];
  if (healing && !reduce) { base = t.healT < 0.12 ? R.bone[5] : R.teal[6]; hi = R.bone[5]; }
  else if (healing) { base = R.teal[5]; }
  fill(ctx, BX + 1, HP_Y + 1, hpW, bh - 2, base);
  hline(ctx, BX + 1, HP_Y + 1, hpW, hi);
  hline(ctx, BX + 1, HP_Y + bh - 2, hpW, low ? R.crimson[2] : R.teal[2]);
  // low-HP pulse: travelling bright band (motion cue) — static when reduceFlashes
  if (low && hpW > 2) {
    if (!reduce) {
      const p = (Math.sin(h.time * 7) + 1) / 2;
      if (p > 0.6) fill(ctx, BX + 1, HP_Y + 2, hpW, bh - 4, R.crimson[4]);
    }
  }
  // 25-hp ticks
  const tickEvery = max > 300 ? 100 : max > 120 ? 50 : 25;
  for (let v = tickEvery; v < max; v += tickEvery) {
    const tx = BX + 1 + Math.round((inner * v) / max);
    vline(ctx, tx, HP_Y + bh - 3, 2, R.ink[1]);
  }
  // shield overlay (cyan hatched cap on the right end of the hp fill)
  if (h.shield && h.shield > 0) {
    const sw = Math.round(inner * clamp01(h.shield / max));
    const sx = BX + 1 + Math.min(inner - sw, hpW);
    for (let i = 0; i < sw; i++) {
      fill(ctx, sx + i, HP_Y + 1, 1, bh - 2, (i & 1) === 0 ? R.cyan[3] : R.cyan[2]);
    }
    hline(ctx, sx, HP_Y, sw, R.cyan[5]);
  }
  // numbers
  const hpTxt = `${Math.ceil(h.hp)}`;
  const nx = BX + HP_W + 5;
  const nw = drawText(ctx, hpTxt, nx, HP_Y + 1, { color: low ? R.crimson[5] : R.bone[5], shadow: true });
  drawText(ctx, `/${h.maxHp}`, nx + nw + 1, HP_Y + 1, { color: R.steel[3], shadow: true });

  // ---- Ember meter
  const segs = h.emberSegments ?? 4;
  const ey = HP_Y + 14;
  const segW = 22, gap = 2;
  const emax = Math.max(1, h.emberMax);
  const per = emax / segs;
  for (let i = 0; i < segs; i++) {
    const sx = BX + i * (segW + gap);
    const f = clamp01((h.ember - i * per) / per);
    cutRect(ctx, sx - 1, ey - 1, segW + 2, 7, 1, R.ink[0]);
    fill(ctx, sx, ey, segW, 5, R.ink[2]);
    // slanted segment ends (ancient-tech chevrons)
    const fw = Math.round(segW * f);
    if (fw > 0) {
      const full = f >= 1;
      const glow = ready && !reduce ? (Math.sin(h.time * 6 - i * 0.7) > 0 ? R.ember[6] : R.ember[5]) : ready ? R.ember[6] : R.ember[5];
      fill(ctx, sx, ey, fw, 5, full ? R.ember[4] : R.ember[2]);
      hline(ctx, sx, ey, fw, full ? glow : R.ember[3]);
      if (!full) vline(ctx, sx + fw - 1, ey, 5, R.ember[4]);
    }
    fill(ctx, sx + segW - 1, ey, 1, 1, R.ink[0]);
    fill(ctx, sx, ey + 4, 1, 1, R.ink[0]);
  }
  // special-cost marker if partial cost
  if (specialCost(h) < emax) {
    const mx = BX + Math.round((specialCost(h) / emax) * (segs * (segW + gap))) - 2;
    fill(ctx, mx, ey - 3, 1, 2, R.ember[6]);
  }

  // ---- dash pips
  const dx0 = vitalsLayout(segs).dashX;
  for (let i = 0; i < h.dashMax; i++) {
    const cx = dx0 + i * 9 + 3, cy = ey + 2;
    diamond(ctx, cx, cy, R.ink[0], 4);
    diamond(ctx, cx, cy, R.ink[3], 3);
    if (i < h.dashCharges) {
      diamond(ctx, cx, cy, R.cyan[3], 3);
      diamond(ctx, cx, cy - 1, R.cyan[4], 1);
    } else if (i === h.dashCharges) {
      // recharge fills bottom-up
      const rows = Math.round(clamp01(h.dashRecharge) * 7);
      for (let j = 0; j < rows; j++) {
        const yy = cy + 3 - j;
        const ww = 3 - Math.abs(yy - cy);
        if (ww >= 0) fill(ctx, cx - ww, yy, ww * 2 + 1, 1, R.cyan[1]);
      }
    }
  }
  // label row
  drawText(ctx, 'ASH CORE', BX, ey + 8, { color: ready ? R.ember[5] : R.steel[2], tracking: 1 });
  drawText(ctx, 'DASH', dx0 - 1, ey + 8, { color: R.steel[2], tracking: 1 });
}

/** Pure layout for the bottom-left vitals: the dash block starts after whichever is wider, the Ember bar or its label. */
export function vitalsLayout(segs: number) {
  const barEnd = BX + segs * (22 + 2) - 2;
  const labelEnd = BX + measureText('ASH CORE', 'body', 1, 1);
  return { barEnd, labelEnd, dashX: Math.max(barEnd, labelEnd) + 12 };
}

// ---------------------------------------------------------------- low HP edge

function lowHpEdge(ctx: Ctx2D, t: number, reduce: boolean) {
  const amt = reduce ? 0.35 : 0.3 + 0.25 * (Math.sin(t * 5) * 0.5 + 0.5);
  const d = 10;
  veil(ctx, amt, R.crimson[1], { x: 0, y: 0, w: SCREEN_W, h: d });
  veil(ctx, amt, R.crimson[1], { x: 0, y: SCREEN_H - d, w: SCREEN_W, h: d });
  veil(ctx, amt, R.crimson[1], { x: 0, y: d, w: d, h: SCREEN_H - 2 * d });
  veil(ctx, amt, R.crimson[1], { x: SCREEN_W - d, y: d, w: d, h: SCREEN_H - 2 * d });
  veil(ctx, amt * 0.6, R.crimson[1], { x: 0, y: 0, w: SCREEN_W, h: 4 });
  veil(ctx, amt * 0.6, R.crimson[1], { x: 0, y: SCREEN_H - 4, w: SCREEN_W, h: 4 });
}

// ---------------------------------------------------------------- statuses

const STATUS_ICON: Record<string, IconId> = {
  burn: 'status.burn', shock: 'status.shock', rend: 'status.rend', slow: 'status.slow',
  shield: 'buff.shield', haste: 'buff.haste', damage: 'buff.damage', regen: 'buff.regen',
};

export function drawStatuses(ctx: Ctx2D, list: StatusView[], x: number, y: number) {
  let cx = x;
  for (const s of list.slice(0, 10)) {
    const id = STATUS_ICON[s.id] ?? 'misc.star';
    const buff = s.kind === 'buff';
    // frame: buffs square-cut teal, debuffs crimson with a notch (shape cue)
    cutRect(ctx, cx, y, 12, 12, buff ? 1 : 3, buff ? R.teal[2] : R.crimson[2]);
    fill(ctx, cx + 1, y + 1, 10, 10, R.ink[1]);
    drawIcon(ctx, id, cx + 2, y + 2);
    if (s.remaining !== undefined && s.duration) {
      const f = clamp01(s.remaining / s.duration);
      const w = Math.round(10 * f);
      fill(ctx, cx + 1, y + 13, 10, 1, R.ink[0]);
      fill(ctx, cx + 1, y + 13, w, 1, buff ? R.teal[5] : R.crimson[4]);
      // blink in the last second
      if (s.remaining < 1 && Math.floor(s.remaining * 8) % 2 === 0) fill(ctx, cx + 1, y + 13, w, 1, R.bone[5]);
    }
    if (s.stacks && s.stacks > 1) {
      const txt = `${s.stacks}`;
      const tw = measureText(txt, 'num');
      drawText(ctx, txt, cx + 15 - tw, y + 8, { font: 'num', color: R.bone[5], outline: true });
    }
    cx += 17;
  }
}

// ---------------------------------------------------------------- objective

function drawObjective(ctx: Ctx2D, text: string, t: number, y = 8) {
  const k = ease.out(t / 0.3);
  const x = 8 - Math.round((1 - k) * 12);
  const lines = wrapText(text, y > 8 ? 150 : 240);
  const w = Math.max(...lines.map((l) => measureText(l))) + 22;
  veil(ctx, 0.6 * k, R.ink[0], { x: x - 2, y: y - 2, w: w + 4, h: lines.length * 9 + 15 });
  vline(ctx, x, y, lines.length * 9 + 10, R.ember[4]);
  drawText(ctx, 'OBJECTIVE', x + 5, y, { color: R.ember[5], tracking: 1, shadow: true });
  drawIcon(ctx, 'misc.quest', x + 5 + measureText('OBJECTIVE', 'body', 1, 1) + 3, y - 1);
  lines.forEach((l, i) => drawText(ctx, l, x + 5, y + 10 + i * 9, { color: R.bone[5], shadow: true }));
  // new-objective flash underline
  if (t < 0.6) hline(ctx, x + 5, y + 8, Math.round(measureText('OBJECTIVE', 'body', 1, 1) * (t / 0.6)), R.ember[6]);
}

// ---------------------------------------------------------------- boss bar

function drawBossBar(ctx: Ctx2D, b: BossBarView, time: number, reduce: boolean) {
  const w = 300, x = Math.round((SCREEN_W - w) / 2), y = 24;
  const intro = b.introT === undefined ? 1 : ease.out(b.introT / 1.2);
  const nameK = b.introT === undefined ? 1 : ease.out(b.introT / 0.5);
  const t = tracker.boss!;
  // name in heading face with ornaments
  const nw = measureText(b.name, 'head');
  const nameY = 7 - Math.round((1 - nameK) * 6);
  if (nameK > 0) {
    veil(ctx, 0.55 * nameK, R.ink[0], { x: x - 6, y: 3, w: w + 12, h: 38 });
    drawText(ctx, b.name, SCREEN_W / 2, nameY, { font: 'head', color: R.bone[5], align: 'center', shadow: true });
    const lx = Math.round(SCREEN_W / 2 - nw / 2) - 10;
    const rx = Math.round(SCREEN_W / 2 + nw / 2) + 9;
    hline(ctx, x, nameY + 6, lx - x - 4, R.crimson[2]);
    hline(ctx, rx + 5, nameY + 6, x + w - rx - 5, R.crimson[2]);
    diamond(ctx, lx, nameY + 6, R.crimson[4], 2);
    diamond(ctx, rx, nameY + 6, R.crimson[4], 2);
  }
  // bar
  const bh = 7;
  cutRect(ctx, x - 1, y - 1, w + 2, bh + 2, 1, R.ink[0]);
  fill(ctx, x, y, w, bh, R.crimson[0]);
  const inner = w - 2;
  const max = Math.max(1, b.maxHp);
  const hw = Math.round(inner * clamp01(b.hp / max) * intro);
  const lw = Math.round(inner * clamp01(t.lag / max) * intro);
  if (lw > hw) fill(ctx, x + 1 + hw, y + 1, lw - hw, bh - 2, t.hold > 0 ? R.bone[5] : R.bone[3]);
  fill(ctx, x + 1, y + 1, hw, bh - 2, R.crimson[3]);
  hline(ctx, x + 1, y + 1, hw, R.crimson[5]);
  hline(ctx, x + 1, y + bh - 2, hw, R.crimson[2]);
  if (t.hurtT < 0.08 && !reduce) fill(ctx, x + 1, y + 1, hw, bh - 2, R.crimson[5]);
  // phase thresholds (notches above and below — shape, not colour)
  for (const th of b.thresholds ?? []) {
    const tx = x + 1 + Math.round(inner * th);
    vline(ctx, tx, y - 2, bh + 4, R.bone[4]);
    fill(ctx, tx - 1, y - 3, 3, 1, R.bone[4]);
    fill(ctx, tx - 1, y + bh + 2, 3, 1, R.bone[4]);
  }
  // phase pips + title below
  const py = y + bh + 4;
  for (let i = 0; i < b.phases; i++) {
    const cx = x + w - 3 - (b.phases - 1 - i) * 8;
    const passed = i < b.phase - 1, cur = i === b.phase - 1;
    diamond(ctx, cx, py + 3, R.ink[0], 3);
    diamond(ctx, cx, py + 3, cur ? R.crimson[4] : passed ? R.crimson[2] : R.ink[4], 2);
    if (cur) fill(ctx, cx, py + 3, 1, 1, R.bone[5]);
  }
  if (b.title) drawText(ctx, b.title.toUpperCase(), x, py, { color: R.steel[3], tracking: 1, shadow: true });
  void time;
}

// ---------------------------------------------------------------- minimap

const ROOM_ICON: Partial<Record<string, IconId>> = {
  boss: 'room.boss', exit: 'room.exit', treasure: 'room.treasure', shop: 'room.shop', rest: 'room.rest',
  event: 'room.event', secret: 'room.secret', elite: 'room.elite',
};

export function drawMapRooms(ctx: Ctx2D, m: MinimapView, ox: number, oy: number, s: number, time: number, opts: { icons?: boolean; full?: boolean } = {}) {
  const rc = (i: number) => {
    const r = m.rooms[i];
    return { x: ox + (r.x + r.w / 2) * s, y: oy + (r.y + r.h / 2) * s };
  };
  const known = (i: number) => m.rooms[i].visited || m.rooms[i].revealed;
  // corridors
  for (const [a, b] of m.links ?? []) {
    if (!known(a) || !known(b)) continue;
    const pa = rc(a), pb = rc(b);
    const both = m.rooms[a].visited && m.rooms[b].visited;
    const col = both ? R.teal[3] : R.ink[5];
    // L-shaped corridor
    const x0 = Math.round(pa.x), y0 = Math.round(pa.y), x1 = Math.round(pb.x), y1 = Math.round(pb.y);
    hline(ctx, Math.min(x0, x1), y0, Math.abs(x1 - x0) + 1, col);
    vline(ctx, x1, Math.min(y0, y1), Math.abs(y1 - y0) + 1, col);
  }
  // rooms
  m.rooms.forEach((r, i) => {
    if (!known(i) || r.kind === 'corridor') return;
    const x = Math.round(ox + r.x * s), y = Math.round(oy + r.y * s);
    const w = Math.max(3, Math.round(r.w * s)), h = Math.max(3, Math.round(r.h * s));
    if (r.current) {
      fill(ctx, x, y, w, h, R.teal[2]);
      const blink = Math.floor(time * 3) % 2 === 0;
      cutStroke(ctx, x, y, w, h, 1, blink ? R.cyan[4] : R.cyan[3]);
    } else if (r.visited) {
      fill(ctx, x, y, w, h, r.kind === 'boss' ? R.crimson[1] : R.ink[4]);
      cutStroke(ctx, x, y, w, h, 1, r.kind === 'boss' ? R.crimson[3] : R.steel[1]);
    } else {
      // revealed: dotted outline only
      for (let i2 = 0; i2 < w; i2 += 2) { fill(ctx, x + i2, y, 1, 1, R.steel[0]); fill(ctx, x + i2, y + h - 1, 1, 1, R.steel[0]); }
      for (let j = 0; j < h; j += 2) { fill(ctx, x, y + j, 1, 1, R.steel[0]); fill(ctx, x + w - 1, y + j, 1, 1, R.steel[0]); }
    }
  });
  if (opts.icons !== false) {
    m.rooms.forEach((r, i) => {
      if (!known(i)) return;
      const id = ROOM_ICON[r.kind];
      if (!id) return;
      const c = rc(i);
      const sz = iconSize(id);
      drawIcon(ctx, id, Math.round(c.x - sz.w / 2), Math.round(c.y - sz.h / 2), { dim: r.visited && r.kind === 'treasure' && r.cleared });
    });
  }
  for (const d of m.doors ?? []) {
    const x = Math.round(ox + d.x * s), y = Math.round(oy + d.y * s);
    fill(ctx, x, y, 1, 1, d.locked ? R.crimson[4] : R.teal[5]);
  }
  // player
  const px = Math.round(ox + m.player.x * s), py = Math.round(oy + m.player.y * s);
  fill(ctx, px - 2, py - 2, 5, 5, R.ink[0]);
  fill(ctx, px - 1, py - 1, 3, 3, R.cyan[4]);
  fill(ctx, px, py, 1, 1, R.cyan[5]);
}

export function drawMinimap(ctx: Ctx2D, m: MinimapView, x: number, y: number, w: number, h: number, time: number) {
  const s = m.scale ?? 0.75;
  cutRect(ctx, x + 2, y + 2, w, h, 3, R.ink[0]);
  cutRect(ctx, x, y, w, h, 3, COL.edge);
  cutRect(ctx, x + 1, y + 1, w - 2, h - 2, 2, R.ink[1]);
  // faint grid
  for (let gx = x + 4; gx < x + w - 2; gx += 8) for (let gy = y + 4; gy < y + h - 2; gy += 8) fill(ctx, gx, gy, 1, 1, R.ink[3]);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 2, y + 2, w - 4, h - 4);
  ctx.clip();
  const ox = Math.round(x + w / 2 - m.player.x * s);
  const oy = Math.round(y + h / 2 - m.player.y * s);
  drawMapRooms(ctx, m, ox, oy, s, time);
  ctx.restore();
  // compass tick + key hint
  fill(ctx, x + Math.floor(w / 2), y, 1, 2, COL.edgeHi);
}

// ---------------------------------------------------------------- currencies

function drawCurrencies(ctx: Ctx2D, h: HudView, right: number, y: number) {
  const items: Array<[IconId, number, string]> = [['cur.scrap', h.scrap, R.bone[5]], ['cur.ash', h.ash, R.ember[5]]];
  if (h.cores !== undefined) items.push(['cur.core', h.cores, R.cyan[4]]);
  let x = right;
  for (let i = items.length - 1; i >= 0; i--) {
    const [id, v, col] = items[i];
    const txt = `${v}`;
    const tw = measureText(txt);
    const iw = iconSize(id).w;
    veil(ctx, 0.55, R.ink[0], { x: x - tw - iw - 5, y: y - 2, w: tw + iw + 7, h: 12 });
    drawText(ctx, txt, x, y + 1, { color: col, align: 'right', shadow: true });
    drawIcon(ctx, id, x - tw - iw - 2, y);
    x -= tw + iw + 10;
  }
}

// ---------------------------------------------------------------- prompt

export function drawPrompt(ctx: Ctx2D, p: PromptView, device: HudView['device'], t = 1) {
  const b = bindingFor(p.action, device);
  const gw = bindingWidth(b, device);
  const scale = settings.get().textScale;
  const lw = measureText(p.label, 'body', scale);
  const w = gw + 6 + lw + 12;
  const h = scale === 2 ? 22 : 17;
  const k = ease.out(t / 0.15);
  const cx = p.x ?? SCREEN_W / 2;
  const by = (p.y ?? 300) - Math.round((1 - k) * 4);
  const x = Math.round(cx - w / 2);
  if (k <= 0) return;
  if (p.detail) {
    const dw = measureText(p.detail);
    veil(ctx, 0.6, R.ink[0], { x: Math.round(cx - dw / 2) - 3, y: by - 12, w: dw + 6, h: 10 });
    drawText(ctx, p.detail, cx, by - 11, { color: R.bone[4], align: 'center', shadow: true });
  }
  cutRect(ctx, x + 1, by + 2, w, h, 3, R.ink[0]);
  cutRect(ctx, x, by, w, h, 3, R.teal[3]);
  cutRect(ctx, x + 1, by + 1, w - 2, h - 2, 2, R.ink[1]);
  hline(ctx, x + 4, by + 1, w - 8, R.ink[3]);
  drawBinding(ctx, b, x + 6, by + Math.floor((h - GLYPH_H) / 2), device);
  drawText(ctx, p.label, x + 6 + gw + 6, by + Math.floor((h - 7 * scale) / 2), { color: R.bone[5], scale });
}

// ---------------------------------------------------------------- toasts

function drawToasts(ctx: Ctx2D, list: ToastView[]) {
  let y = 262;
  const scale = settings.get().textScale;
  for (const t of list.slice(-5).reverse()) {
    if (t.age > TOAST_LIFE) continue;
    const kin = ease.out(t.age / 0.18);
    const kout = t.age > TOAST_LIFE - 0.4 ? (TOAST_LIFE - t.age) / 0.4 : 1;
    const text = `${t.prefix ?? '+'} ${t.text}`;
    const col = t.rarity ? SEMANTIC.rarity[t.rarity as Rarity] : R.bone[5];
    const iw = t.icon ? iconSize(t.icon).w + 4 : 0;
    const tw = measureText(text, 'body', scale);
    const w = tw + iw + 14;
    const h = scale === 2 ? 20 : 15;
    const x = SCREEN_W - 8 - w + Math.round((1 - kin) * (w + 10));
    if (kout < 1 && Math.round(kout * 4) / 4 < 0.5 && Math.floor(t.age * 12) % 2 === 0) { y -= h + 2; continue; }
    veil(ctx, 0.75 * qa(kout, 4), R.ink[0], { x, y, w, h });
    const edge = t.rarity ? RARITY_DARK[t.rarity] : R.teal[2];
    vline(ctx, x, y, h, col);
    vline(ctx, x + 1, y, h, edge);
    if (t.rarity) rarityFrame(ctx, x, y, w, h, t.rarity, t.age);
    let tx = x + 6;
    if (t.icon) { drawIcon(ctx, t.icon, tx, y + Math.floor((h - iconSize(t.icon).h) / 2)); tx += iw; }
    drawText(ctx, text, tx, y + Math.floor((h - 7 * scale) / 2), { color: col, shadow: true, scale });
    y -= h + 3;
  }
}

// ---------------------------------------------------------------- banners

function drawBanner(ctx: Ctx2D, b: BannerView) {
  const dur = b.duration ?? (b.kind === 'floor' ? 3.4 : 2.2);
  if (b.t > dur) return;
  const kin = ease.out(b.t / 0.35);
  const kout = b.t > dur - 0.5 ? clamp01((dur - b.t) / 0.5) : 1;
  const k = Math.min(kin, kout);
  if (b.kind === 'floor') {
    // title card: centred, sits above the player's head band so the hunter stays visible
    const cy = 112;
    veil(ctx, 0.7 * qa(k, 4), R.ink[0], { x: 0, y: cy - 22, w: SCREEN_W, h: 58 });
    const lineW = Math.max(Math.round(260 * ease.out(b.t / 0.6)), measureText(b.title, 'head') + 40);
    hline(ctx, SCREEN_W / 2 - lineW / 2, cy - 14, lineW, R.ember[3]);
    hline(ctx, SCREEN_W / 2 - lineW / 2, cy + 30, lineW, R.ember[3]);
    diamond(ctx, SCREEN_W / 2, cy - 14, R.ember[5], 2);
    diamond(ctx, SCREEN_W / 2, cy + 30, R.ember[5], 2);
    if (k > 0.2) {
      // full strings always (no partial reveal: a paused/hit-stopped clock must never leave a clipped title)
      const dy = Math.round((1 - kin) * 6);
      drawText(ctx, b.title, SCREEN_W / 2, cy - 6 + dy, { font: 'head', align: 'center', color: kin < 0.6 ? R.steel[3] : R.bone[5], shadow: true });
      if (b.subtitle && b.t > 0.25) drawText(ctx, b.subtitle.toUpperCase(), SCREEN_W / 2, cy + 14, { align: 'center', color: R.ember[5], tracking: 2, shadow: true });
    }
    return;
  }
  // room cleared / secret: top band below the boss bar zone
  const y = 54 - Math.round((1 - kin) * 8);
  const col = b.kind === 'secret' ? R.void[5] : R.teal[6];
  const tw = measureText(b.title, 'head');
  const w = tw + 60;
  const x = Math.round(SCREEN_W / 2 - w / 2);
  if (k <= 0.05) return;
  veil(ctx, 0.65 * qa(k, 4), R.ink[0], { x, y: y - 4, w, h: b.subtitle ? 32 : 22 });
  divider(ctx, x, y - 4, w, col);
  drawText(ctx, b.title, SCREEN_W / 2, y + 1, { font: 'head', align: 'center', color: k < 0.5 ? R.steel[3] : R.bone[5], shadow: true });
  if (b.subtitle) drawText(ctx, b.subtitle, SCREEN_W / 2, y + 16, { align: 'center', color: col, shadow: true });
  divider(ctx, x, y + (b.subtitle ? 27 : 17), w, col);
}

// ---------------------------------------------------------------- damage numbers

const STATUS_NUM_COL: Record<string, string> = { burn: R.ember[4], shock: R.cyan[4], rend: R.crimson[5], slow: R.void[5] };

/**
 * World-space damage number helper. (x,y) = logical screen px of the hit point; t = seconds since spawn.
 * Returns false once the number has expired (t > DAMAGE_NUMBER_LIFE) so callers can prune.
 * Honors settings.damageNumbers (returns false without drawing when disabled).
 */
export function drawDamageNumber(ctx: Ctx2D, n: number, x: number, y: number, t: number, o: DamageNumberOpts = {}): boolean {
  if (t > DAMAGE_NUMBER_LIFE) return false;
  if (!settings.get().damageNumbers) return false;
  ctx.imageSmoothingEnabled = false;
  const v = Math.max(0, Math.round(n));
  let txt = o.heal ? `+${v}` : `${v}`;
  if (o.crit) txt += '!';
  let col: string = R.bone[5];
  if (o.status) col = STATUS_NUM_COL[o.status] ?? col;
  if (o.crit) col = R.ember[6];
  if (o.heal) col = R.teal[6];
  if (o.player) col = R.crimson[4];
  if (o.blocked) { col = R.steel[3]; }
  const rise = Math.round(ease.out(t / 0.6) * (o.crit ? 18 : 13));
  const pop = t < 0.06 ? -2 : 0;
  const yy = Math.round(y - rise + pop - 8);
  const xx = Math.round(x);
  const fadeStart = DAMAGE_NUMBER_LIFE - 0.25;
  if (t > fadeStart) {
    // stepped blink-out instead of blurry alpha
    const k = (t - fadeStart) / 0.25;
    if (k > 0.66 || (k > 0.33 && Math.floor(t * 30) % 2 === 0)) return true;
  }
  if (o.crit && t < 0.12) {
    // spark ticks
    const w = measureText(txt, 'num');
    const sc = R.ember[7];
    fill(ctx, xx - w / 2 - 4, yy + 3, 2, 1, sc);
    fill(ctx, xx + w / 2 + 3, yy + 3, 2, 1, sc);
    fill(ctx, xx, yy - 4, 1, 2, sc);
  }
  drawText(ctx, txt, xx, yy, { font: 'num', color: col, align: 'center', outline: true });
  if (o.crit) { const w = measureText(txt, 'num'); hline(ctx, xx - Math.round(w / 2), yy + 9, w, R.ember[4]); }
  return true;
}

// ---------------------------------------------------------------- gun / heat / vent (bottom-right)

const big = new Map<string, HTMLCanvasElement>();
function fallbackRender(id: IconId): HTMLCanvasElement {
  let c = big.get(id);
  if (c) return c;
  const src = iconCanvas(id);
  c = document.createElement('canvas'); c.width = src.width * 3; c.height = src.height * 3;
  const x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, c.width, c.height);
  big.set(id, c);
  return c;
}

/** slanted (parallelogram) fill: rows shift left by 1 px every `k` rows going down */
function slant(ctx: Ctx2D, x: number, y: number, w: number, h: number, col: string, k = 2) {
  for (let j = 0; j < h; j++) fill(ctx, x + Math.floor((h - 1 - j) / k), y + j, w, 1, col);
}

function drawGun(ctx: Ctx2D, h: HudView, reduce: boolean) {
  if (h.heat === undefined && !h.gunName) return;
  const W = 196, H = 46, x = SCREEN_W - 8 - W, y = SCREEN_H - 8 - H;
  // slanted plate: ink shadow, edge, body, top highlight
  slant(ctx, x + 2, y + 2, W, H, R.ink[0], 3);
  slant(ctx, x, y, W, H, R.teal[3], 3);
  slant(ctx, x + 1, y + 1, W - 2, H - 2, R.ink[1], 3);
  slant(ctx, x + 2, y + 1, W - 4, 1, R.teal[5], 3);
  // weapon window (right): render or 3× icon fallback, dark well with rarity-free cyan floor
  const wx = x + W - 72, wy = y + 4, ww = 64, wh = 38;
  slant(ctx, wx, wy, ww, wh, R.ink[2], 3);
  for (let i = 0; i < ww; i += 3) fill(ctx, wx + i, wy + wh - 2, 2, 1, R.cyan[1]);
  const wid: IconId = h.weapon ? `weapon.${h.weapon}` : 'slot.weapon';
  const rnd = h.gunRender ?? fallbackRender(wid);
  const venting = h.vent !== undefined && h.vent !== null;
  ctx.drawImage(rnd, Math.round(wx + ww / 2 - rnd.width / 2 + 4), Math.round(wy + wh / 2 - rnd.height / 2));
  if (h.overheated && !reduce && Math.sin(h.time * 12) > 0) slant(ctx, wx, wy + wh - 1, ww, 1, R.ember[5], 3);
  // name / state
  const tx = x + 16;
  if (venting) drawText(ctx, h.overheated ? 'OVERHEAT' : 'VENTING', tx, y + 5, { color: h.overheated ? R.ember[5] : R.cyan[4], tracking: 1, shadow: true });
  else if (h.gunName) drawText(ctx, h.gunName.toUpperCase(), tx, y + 5, { color: R.bone[5], tracking: 1, shadow: true });
  // chunky slanted heat bar: 10 parallelogram cells
  const cells = 8, cw = 9, gap = 1, by = y + 16, bh = 8;
  const hv = clamp01(h.heat ?? 0);
  for (let i = 0; i < cells; i++) {
    const cx = tx + i * (cw + gap) - 2;
    slant(ctx, cx, by, cw, bh, R.ink[0], 2);
    slant(ctx, cx + 1, by + 1, cw - 2, bh - 2, R.ink[3], 2);
    const f = venting ? 0 : clamp01(hv * cells - i);
    if (f > 0) {
      const hot = i >= 6;
      const col = hot ? (hv > 0.75 && !reduce && Math.sin(h.time * 10) > 0 ? R.ember[6] : R.ember[5]) : i >= 3 ? R.ember[4] : R.ember[3];
      slant(ctx, cx + 1, by + 1, Math.max(1, Math.round((cw - 2) * f)), bh - 2, col, 2);
      slant(ctx, cx + 1, by + 1, Math.max(1, Math.round((cw - 2) * f)), 1, R.ember[7], 2);
    }
  }
  if (venting) {
    // vent bar over the cells: hatched sweet spot + cursor
    const bw = cells * (cw + gap) - 1, inner = bw - 2;
    const [a, b] = h.ventWindow ?? [0.55, 0.72];
    const sx = tx - 1 + Math.round(inner * a), sw = Math.max(2, Math.round(inner * (b - a)));
    for (let i = 0; i < sw; i++) slant(ctx, sx + i, by + 1, 1, bh - 2, (i & 1) ? R.teal[3] : R.teal[5], 2);
    vline(ctx, sx - 1, by - 2, bh + 4, R.bone[5]); vline(ctx, sx + sw + 2, by - 2, bh + 4, R.bone[5]);
    const cx = tx - 1 + Math.round(inner * clamp01(h.vent!));
    fill(ctx, cx - 1, by - 3, 3, bh + 6, R.ink[0]); vline(ctx, cx, by - 2, bh + 4, R.cyan[5]);
  }
  drawText(ctx, 'HEAT', tx + cells * (cw + gap) + 2, by + 1, { color: hv > 0.75 ? R.ember[5] : R.steel[2], tracking: 1 });
  // alt-fire row
  const ay = by + bh + 4;
  const ab = bindingFor('altFire', h.device);
  const gw = drawBinding(ctx, ab, tx - 4, ay, h.device);
  const ready = (h.altCooldown ?? 0) <= 0;
  drawText(ctx, h.altName ?? 'Alt-Fire', tx - 4 + gw + 3, ay + 2, { color: ready ? R.bone[4] : R.steel[1], shadow: true });
  if (!ready) { const cw2 = 24, cx = tx + 76; fill(ctx, cx, ay + 4, cw2, 3, R.ink[0]); fill(ctx, cx, ay + 4, Math.round(cw2 * (1 - clamp01(h.altCooldown!))), 3, R.steel[2]); }
  if (h.perfectVentT && h.perfectVentT > 0) drawText(ctx, 'PERFECT', wx - 4, ay + 2, { color: R.cyan[4], align: 'right', shadow: true });
  // vent prompt above the plate
  if (hv > 0.75 || venting) {
    const vb = bindingFor('vent', h.device);
    const px = x + 12, py = y - 14;
    veil(ctx, 0.7, R.ink[0], { x: px - 2, y: py - 1, w: 48, h: 13 });
    const vw = drawBinding(ctx, vb, px, py, h.device);
    drawText(ctx, 'VENT', px + vw + 4, py + 2, { color: venting ? R.cyan[4] : R.ember[5], tracking: 1 });
  }
}
