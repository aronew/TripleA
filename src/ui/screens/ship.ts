/** Ship-deck screens: Bridge star chart, Hangar deploy, Engineering upgrade tree, Medbay (core tree + memories), Training. */
import { RAMPS, SEMANTIC } from '@/art/core/palette';
import type { PlanetId } from '@/shared/types';
import { drawText, drawWrapped, measureText, wrapText } from '../font';
import { drawIcon } from '../icons';
import { Screen } from '../manager';
import type { Ctx2D, Device, HangarView, HearthNode, MedbayView, PlanetView, StarChartView, TrainingView, UINav, UpgradeTreeView } from '../types';
import {
  COL, SCREEN_H, SCREEN_W, ScrollList, button, canAfford, costLine, cutRect, cutStroke, diamond, divider, ease, fill, hit, hline,
  itemSlot, listRow, panel, screenChrome, scrollbar, sectionLabel, tabs, vline, walletRow, brackets, veil, type Rect, RARITY_LABEL,
} from '../widgets';
import { footer, navList } from './common';

const R = RAMPS;

// ---------------------------------------------------------------- planets (procedural pixel discs)

const PLANET_LOOK: Record<PlanetId, { base: string[]; band: string; ring?: string; glow: string }> = {
  ashkar: { base: [R.ember[1], R.ember[2], R.ember[3], R.ember[4]], band: R.ink[2], glow: R.ember[5] },
  ulun: { base: [R.teal[0], R.teal[2], R.teal[4], R.cyan[3]], band: R.teal[1], glow: R.cyan[4] },
  verge: { base: [R.void[0], R.void[1], R.crimson[2], R.crimson[3]], band: R.ink[1], ring: R.crimson[4], glow: R.crimson[4] },
};

export function drawPlanet(ctx: Ctx2D, id: PlanetId, cx: number, cy: number, r: number, t: number, locked = false) {
  const L = PLANET_LOOK[id];
  const rot = t * 3;
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d > r) continue;
      // light from upper-left
      const lit = (-(x) * 0.6 - y * 0.8) / r + 0.5 - d / r * 0.5;
      let idx = Math.max(0, Math.min(3, Math.floor((lit + 0.6) * 2.5)));
      const band = Math.sin((y / r) * (r > 30 ? 3 : 5) + Math.sin((x + rot) * (r > 30 ? 0.06 : 0.15))) > 0.8;
      let col = band ? L.band : L.base[idx];
      if (id === 'ashkar' && ((x * 7 + y * 13 + Math.floor(rot)) % 23 === 0) && idx < 2) col = R.ember[5];
      if (d > r - 1) col = idx >= 2 ? L.base[3] : R.ink[0];
      if (locked) col = [R.ink[1], R.ink[2], R.ink[3], R.ink[4]][Math.min(3, idx)];
      fill(ctx, cx + x, cy + y, 1, 1, col);
      void idx;
      idx = 0;
    }
  if (L.ring && !locked) {
    for (let a = 0; a < 360; a += 2) {
      const ar = (a * Math.PI) / 180;
      const x = Math.round(cx + Math.cos(ar) * r * 1.7), y = Math.round(cy + Math.sin(ar) * r * 0.45);
      const behind = Math.sin(ar) < 0 && Math.hypot(x - cx, y - cy) < r;
      if (!behind) fill(ctx, x, y, 1, 1, a % 8 < 4 ? L.ring : R.crimson[2]);
    }
  }
}

// ---------------------------------------------------------------- bridge star chart

const ORBITS: Record<PlanetId, { a: number; b: number; ph: number; r: number }> = {
  ashkar: { a: 80, b: 30, ph: 2.4, r: 14 }, ulun: { a: 130, b: 50, ph: 0.6, r: 17 }, verge: { a: 178, b: 74, ph: 4.2, r: 15 },
};

export class StarChartScreen extends Screen<StarChartView> {
  readonly id = 'starchart' as const;
  override opaque = true;
  list = new ScrollList(3, 3);
  rects: Rect[] = [];
  device: Device = 'kbm';
  sig = -1; // focused signal row (-1 = depart button)
  override onEnter() {
    const i = this.view.planets.findIndex((p) => p.id === this.view.selected);
    if (i >= 0) this.list.index = i;
  }
  planet(): PlanetView { return this.view.planets[this.list.index]; }
  signals() { return (this.view.signals ?? []).filter((s) => s.planet === this.planet().id); }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.setCount(this.view.planets.length);
    if (nav.left || nav.tabL) { if (this.list.move(-1)) { this.sig = -1; this.sfx('ui_move'); } }
    if (nav.right || nav.tabR) { if (this.list.move(1)) { this.sig = -1; this.sfx('ui_move'); } }
    const sigs = this.signals();
    if (nav.down && this.sig < sigs.length - 1) { this.sig++; this.sfx('ui_move'); }
    if (nav.up && this.sig > -1) { this.sig--; this.sfx('ui_move'); }
    this.rects.forEach((r, i) => { if (r && nav.mouse.clicked && hit(r, nav.mouse.x, nav.mouse.y)) { this.list.set(i); this.sig = -1; } });
    const p = this.planet();
    if (nav.confirm) {
      if (!p.unlocked) { this.sfx('ui_error'); return; }
      this.sfx('ui_select');
      if (this.sig >= 0) this.emit({ type: 'starchart.signal', id: sigs[this.sig].id });
      else this.emit({ type: 'starchart.depart', planet: p.id });
    } else if (nav.back) { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const t = this.t;
    const k = this.enter(0.3);
    fill(ctx, 0, 0, SCREEN_W, SCREEN_H, R.ink[0]);
    // nebula band (dithered, two tones) + three parallax star layers
    for (let y = 40; y < 340; y++) for (let x = 0; x < 400; x++) {
      const n = Math.sin(x * 0.02 + y * 0.035) + Math.sin(x * 0.051 - y * 0.017 + 1.3) * 0.7;
      const b = ((x & 3) + (y & 3) * 4) / 16;
      if (n > 0.9 + b * 0.6) fill(ctx, x, y, 1, 1, R.void[0]);
      else if (n > 0.6 + b * 0.6) fill(ctx, x, y, 1, 1, R.ink[1]);
    }
    for (let l = 0; l < 3; l++) for (let i = 0; i < 70; i++) {
      const sp = (l + 1) * 1.5;
      const x = Math.round((i * 131 + l * 47 + t * sp) % SCREEN_W), y = (i * 71 + l * 29 + (i % 5) * 17) % SCREEN_H;
      fill(ctx, x, y, 1, 1, l === 2 ? (i % 7 ? R.steel[2] : R.bone[4]) : l === 1 ? R.ink[5] : R.ink[3]);
    }
    // ship-bridge window frame silhouette
    fill(ctx, 0, 28, 400, 6, R.ink[1]); fill(ctx, 0, 334, 400, 6, R.ink[1]);
    for (const fx of [0, 132, 264, 396]) { fill(ctx, fx, 28, 4, 312, R.ink[1]); fill(ctx, fx + 4, 34, 1, 300, R.ink[3]); }
    // holo grid
    for (let x = 0; x < 400; x += 20) for (let y = 40; y < 340; y += 2) if (y % 20 === 0 || x % 20 === 0) fill(ctx, x, y, 1, 1, R.ink[2]);
    const cx = 186, cy = 186;
    // dead star
    for (let r = 14; r > 0; r--) { const col = r > 11 ? R.ember[1] : r > 8 ? R.ember[3] : r > 4 ? R.ember[5] : R.ember[7]; for (let a = 0; a < 360; a += 3) fill(ctx, Math.round(cx + Math.cos(a / 57.3) * r), Math.round(cy + Math.sin(a / 57.3) * r), 1, 1, col); }
    // orbits + Circuit gate links
    const pos: Record<string, { x: number; y: number }> = {};
    this.view.planets.forEach((p) => {
      const o = ORBITS[p.id];
      const sel = p.id === this.planet().id;
      for (let a = 0; a < 360; a += 1.2) {
        const ar = (a * Math.PI) / 180;
        if (Math.floor(a / 1.2) % (sel ? 1 : 2) !== 0) continue;
        fill(ctx, Math.round(cx + Math.cos(ar) * o.a * k), Math.round(cy + Math.sin(ar) * o.b * k), 1, 1, sel ? R.teal[4] : p.unlocked ? R.steel[2] : R.void[3]);
      }
      const ang = o.ph + t * 0.05;
      pos[p.id] = { x: Math.round(cx + Math.cos(ang) * o.a * k), y: Math.round(cy + Math.sin(ang) * o.b * k) };
    });
    // circuit links between unlocked planets
    const ul = this.view.planets.filter((p) => p.unlocked);
    for (let i = 0; i + 1 < ul.length; i++) {
      const a = pos[ul[i].id], b = pos[ul[i + 1].id];
      const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      for (let j = 0; j < n; j += 3) { const f = j / n; fill(ctx, Math.round(a.x + (b.x - a.x) * f), Math.round(a.y + (b.y - a.y) * f), 1, 1, ((j + Math.floor(t * 20)) % 12) < 3 ? R.cyan[4] : R.cyan[1]); }
    }
    this.rects = [];
    this.view.planets.forEach((p, i) => {
      const o = ORBITS[p.id], q = pos[p.id];
      // atmosphere glow: dithered halo rings in the planet's glow colour
      const gc = p.unlocked ? PLANET_LOOK[p.id].glow : R.ink[4];
      for (let gy = -o.r - 6; gy <= o.r + 6; gy++) for (let gx = -o.r - 6; gx <= o.r + 6; gx++) {
        const d = Math.hypot(gx + 0.5, gy + 0.5) - o.r;
        if (d <= 0 || d > 6) continue;
        const th = ((gx & 3) + (gy & 3) * 4) / 16;
        if ((1 - d / 6) * (i === this.list.index ? 0.8 : 0.45) > th + 0.1) fill(ctx, q.x + gx, q.y + gy, 1, 1, d < 2 ? gc : PLANET_LOOK[p.id].base[1]);
      }
      drawPlanet(ctx, p.id, q.x, q.y, o.r, t, !p.unlocked);
      const r = { x: q.x - o.r - 4, y: q.y - o.r - 4, w: o.r * 2 + 8, h: o.r * 2 + 8 };
      this.rects[i] = r;
      if (i === this.list.index) brackets(ctx, r, COL.focus, t, 5);
      drawText(ctx, p.name.toUpperCase(), q.x, q.y + o.r + 6, { align: 'center', color: p.unlocked ? R.bone[5] : R.steel[1], tracking: 1, shadow: true });
      if (!p.unlocked) drawIcon(ctx, 'misc.lock', q.x - 4, q.y - 4);
      if (p.bossDefeated) drawIcon(ctx, 'misc.check', q.x + o.r - 2, q.y - o.r - 2);
      if ((this.view.signals ?? []).some((s) => s.planet === p.id)) {
        const blink = Math.floor(t * 2) % 2 === 0;
        diamond(ctx, q.x - o.r - 2, q.y - o.r, R.ink[0], 3);
        diamond(ctx, q.x - o.r - 2, q.y - o.r, blink ? R.ember[6] : R.ember[4], 2);
      }
    });
    // the ship marker
    const sx = cx + 40, sy = cy + 100;
    fill(ctx, sx - 3, sy, 7, 1, R.cyan[4]); fill(ctx, sx, sy - 2, 1, 5, R.cyan[4]);
    drawText(ctx, 'THE LAST EMBER', sx + 6, sy - 3, { color: R.cyan[3] });
    // header
    fill(ctx, 0, 0, SCREEN_W, 28, R.ink[1]); hline(ctx, 0, 28, SCREEN_W, COL.edge);
    drawText(ctx, 'BRIDGE — STAR CHART', 16, 8, { font: 'head', color: R.bone[5], shadow: true });
    if (this.view.status) drawText(ctx, this.view.status, 624, 11, { align: 'right', color: R.cyan[3] });
    // info panel
    const p = this.planet();
    const px = 404 + Math.round((1 - k) * 40);
    const ip = panel(ctx, px, 38, 228, 280, { title: p.name, titleRight: p.unlocked ? '' : 'LOCKED' });
    if (p.unlocked) { drawText(ctx, 'THREAT', px + 228 - 46, 42, { align: 'right', color: R.steel[3], tracking: 1 }); for (let i = 0; i < 5; i++) diamond(ctx, px + 228 - 40 + i * 6, 45, i < p.threat ? R.crimson[4] : R.ink[1], 2); }
    let y = ip.y;
    drawText(ctx, p.subtitle, ip.x, y, { color: R.ember[5] }); y += 13;
    sectionLabel(ctx, 'Gate warden', ip.x, y, ip.w); y += 10;
    drawIcon(ctx, 'misc.skull', ip.x, y - 1);
    drawText(ctx, p.unlocked ? p.boss : '???', ip.x + 11, y, { color: p.bossDefeated ? R.steel[3] : R.bone[5] });
    if (p.bossDefeated) drawText(ctx, 'DEFEATED', ip.x + ip.w, y, { align: 'right', color: COL.good, tracking: 1 });
    y += 14;
    sectionLabel(ctx, 'Recovered on success', ip.x, y, ip.w); y += 11;
    for (const rw of p.rewards) { drawIcon(ctx, rw.icon, ip.x, y - 1, { dim: !p.unlocked }); drawText(ctx, rw.label, ip.x + 11, y, { color: p.unlocked ? R.bone[4] : R.steel[1] }); y += 10; }
    y += 4;
    const sigs = this.signals();
    sectionLabel(ctx, 'Distress signals', ip.x, y, ip.w); y += 11;
    if (!sigs.length) { drawText(ctx, 'No signals.', ip.x, y, { color: R.steel[1] }); y += 10; }
    sigs.forEach((s, i) => {
      const f = this.sig === i;
      const lines = wrapText(s.desc, ip.w - 12);
      listRow(ctx, ip.x - 2, y - 2, ip.w + 4, 11, s.title, { focused: f, ft: 1, color: s.urgent ? R.ember[5] : undefined, right: s.reward });
      y += 12;
      if (f) { lines.slice(0, 2).forEach((l, j) => drawText(ctx, l, ip.x + 8, y + j * 9, { color: R.steel[3] })); y += Math.min(2, lines.length) * 9 + 2; }
    });
    if (!p.unlocked && p.lockHint) { y += 4; drawIcon(ctx, 'misc.lock', ip.x, y - 1); drawWrapped(ctx, p.lockHint, ip.x + 11, y, ip.w - 11, { color: R.steel[3] }); }
    button(ctx, px + 14, 290, 200, 18, this.sig >= 0 ? 'Plot signal course' : `Set course: ${p.name}`, { focused: p.unlocked, disabled: !p.unlocked, primary: true, t });
    fill(ctx, 0, SCREEN_H - 20, SCREEN_W, 20, R.ink[1]); hline(ctx, 0, SCREEN_H - 20, SCREEN_W, COL.edge);
    footer(ctx, this.device, [['tabL', ''], ['tabR', 'Planet'], ['confirm', 'Plot course'], ['back', 'Leave bridge']]);
  }
}

// ---------------------------------------------------------------- hangar

export class HangarScreen extends Screen<HangarView> {
  readonly id = 'hangar' as const;
  override opaque = true;
  focus = 0;
  rects: Rect[] = [];
  device: Device = 'kbm';
  override update(_dt: number, nav: UINav) {
    this.device = nav.device;
    if (nav.left || nav.right || nav.up || nav.down) { this.focus = 1 - this.focus; this.sfx('ui_move'); }
    this.rects.forEach((r, i) => { if (hit(r, nav.mouse.x, nav.mouse.y) && nav.mouse.moved !== false) this.focus = i; });
    if (nav.confirm || (nav.mouse.clicked && this.rects.some((r) => hit(r, nav.mouse.x, nav.mouse.y)))) {
      this.sfx('ui_select');
      this.emit(this.focus === 0 ? { type: 'hangar.deploy' } : { type: 'hangar.loadout' });
    } else if (nav.back) { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    const v = this.view;
    screenChrome(ctx, 'HANGAR', k, { subtitle: 'Dropship ready' });
    const mp = panel(ctx, 40, 44, 270, 130, { title: 'Mission', titleRight: v.planet.toUpperCase() });
    drawWrapped(ctx, v.mission, mp.x, mp.y, mp.w, { color: R.bone[5] });
    let y = mp.y + 24;
    if (v.signal) { drawText(ctx, `{gold}Signal:{/} ${v.signal}`, mp.x, y); y += 12; }
    drawText(ctx, 'THREAT', mp.x, y, { color: R.steel[3], tracking: 1 });
    for (let i = 0; i < 5; i++) diamond(ctx, mp.x + 46 + i * 7, y + 3, i < v.threat ? R.crimson[4] : R.ink[4], 2);
    y += 14;
    for (const w of v.warnings ?? []) { drawText(ctx, `▲ ${w}`, mp.x, y, { color: R.ember[5] }); y += 10; }
    const lp = panel(ctx, 330, 44, 270, 130, { title: 'Loadout' });
    (['weapon', 'armor', 'charm'] as const).forEach((s, i) => {
      const it = v.loadout[s];
      const yy = lp.y + i * 28;
      itemSlot(ctx, lp.x, yy, it, { slotHint: s, t: this.t }, 24);
      drawText(ctx, it ? it.name : 'Empty', lp.x + 30, yy + 4, { color: it ? SEMANTIC.rarity[it.rarity] : R.steel[1] });
      drawText(ctx, it ? `${RARITY_LABEL[it.rarity]} · +${it.level}` : s, lp.x + 30, yy + 13, { color: R.steel[3] });
    });
    drawText(ctx, `Ash Core: {gold}${v.coreAbility}{/}`, lp.x + 150, lp.y + 4, { color: R.bone[4] });
    if (v.cargo?.length) {
      const cp = panel(ctx, 40, 182, 270, 100, { title: 'Recovered cargo' });
      v.cargo.slice(0, 8).forEach((c, i) => { drawIcon(ctx, c.icon, cp.x, cp.y + i * 10 - 1); drawText(ctx, c.label, cp.x + 11, cp.y + i * 10, { color: R.bone[4] }); if (c.amount) drawText(ctx, c.amount, cp.x + cp.w, cp.y + i * 10, { align: 'right', color: R.ember[5] }); });
    }
    this.rects = [{ x: 330, y: 190, w: 270, h: 22 }, { x: 330, y: 218, w: 270, h: 16 }];
    button(ctx, 330, 190, 270, 22, 'Deploy', { focused: this.focus === 0, primary: true, t: this.t });
    button(ctx, 330, 218, 270, 16, 'Change loadout', { focused: this.focus === 1, t: this.t });
    footer(ctx, this.device, [['confirm', 'Select'], ['back', 'Back']]);
  }
}

// ---------------------------------------------------------------- upgrade tree (Engineering / Medbay core)

export function drawTree(ctx: Ctx2D, v: UpgradeTreeView, x: number, y: number, w: number, h: number, focusId: string | null, t: number, rects: Map<string, Rect>) {
  const cols = 5, tiers = Math.max(1, ...v.nodes.map((n) => n.tier + 1));
  const cw = w / cols, th = Math.min(72, (h - 30) / tiers);
  const baseY = Math.round(y + h / 2 + ((tiers - 1) * th) / 2);
  const at = (n: HearthNode) => ({ x: Math.round(x + n.col * cw + cw / 2), y: Math.round(baseY - n.tier * th) });
  const byId = new Map(v.nodes.map((n) => [n.id, n]));
  // reactor base glow
  const warm = v.warmth ?? 0.5;
  for (let i = 0; i < w; i += 2) fill(ctx, x + i, y + h - 1, 1, 1, i % 6 === 0 ? R.ember[3] : R.ember[1]);
  if (v.columns) v.columns.forEach((c, i) => drawText(ctx, c.toUpperCase(), x + i * cw + cw / 2, y + h + 3, { align: 'center', color: R.steel[2], tracking: 1 }));
  // links
  for (const n of v.nodes) for (const rq of n.requires ?? []) {
    const p = byId.get(rq); if (!p) continue;
    const a = at(n), b = at(p);
    const lit = p.state === 'owned';
    const col = lit ? (n.state === 'owned' ? R.ember[4] : R.ember[2]) : R.ink[4];
    const my = Math.round((a.y + b.y) / 2);
    vline(ctx, b.x, Math.min(b.y, my), Math.abs(my - b.y), col);
    hline(ctx, Math.min(a.x, b.x), my, Math.abs(a.x - b.x) + 1, col);
    vline(ctx, a.x, Math.min(a.y, my), Math.abs(a.y - my), col);
    if (lit && n.state !== 'owned') { const f = (t * 0.8) % 1; fill(ctx, b.x, Math.round(b.y + (my - b.y) * f), 1, 1, R.ember[6]); }
  }
  for (const n of v.nodes) {
    const p = at(n);
    const s = 18;
    const r = { x: p.x - s / 2, y: p.y - s / 2, w: s, h: s };
    rects.set(n.id, r);
    const owned = n.state === 'owned', avail = n.state === 'available';
    cutRect(ctx, r.x + 1, r.y + 2, s, s, 4, R.ink[0]);
    cutRect(ctx, r.x, r.y, s, s, 4, owned ? R.ember[4] : avail ? R.teal[4] : R.ink[4]);
    cutRect(ctx, r.x + 1, r.y + 1, s - 2, s - 2, 3, owned ? R.ember[1] : R.ink[2]);
    drawIcon(ctx, n.icon ?? 'misc.hearth', r.x + 5, r.y + 5, { dim: n.state === 'locked' });
    if (n.state === 'locked') drawIcon(ctx, 'misc.lock', r.x + s - 6, r.y + s - 6);
    if (n.maxRank && n.maxRank > 1) for (let i = 0; i < n.maxRank; i++) fill(ctx, r.x + 3 + i * 3, r.y + s + 1, 2, 2, i < (n.rank ?? 0) ? R.ember[5] : R.ink[4]);
    // label + cost under every node (truncated to the column width)
    const f = n.id === focusId;
    let lab = n.name;
    while (lab.length > 3 && measureText(lab) > cw - 6) lab = lab.slice(0, -2).trimEnd() + '…';
    const ly = r.y + s + (n.maxRank && n.maxRank > 1 ? 5 : 3);
    veil(ctx, 0.7, R.ink[0], { x: Math.round(p.x - measureText(lab) / 2) - 2, y: ly - 1, w: measureText(lab) + 4, h: 19 });
    drawText(ctx, lab, p.x, ly, { align: 'center', color: f ? R.bone[5] : n.state === 'locked' ? R.steel[1] : n.state === 'owned' ? R.ember[5] : R.bone[3] });
    if (n.state === 'owned') drawText(ctx, 'INSTALLED', p.x, ly + 9, { align: 'center', color: R.steel[2] });
    else costLine(ctx, p.x, ly + 9, n.cost, { ash: v.ash, core: v.cores }, 'center');
    if (f) brackets(ctx, r, COL.focus, t);
  }
  void warm;
}

export class UpgradeTreeScreen extends Screen<UpgradeTreeView> {
  readonly id: 'engineering' | 'hearth' = 'engineering';
  override opaque = true;
  focus = 0;
  rects = new Map<string, Rect>();
  device: Device = 'kbm';
  constructor(view: UpgradeTreeView, id: 'engineering' | 'hearth' = 'engineering') { super(view); this.id = id; }
  node() { return this.view.nodes[this.focus]; }
  override update(_dt: number, nav: UINav) {
    this.device = nav.device;
    const n = this.node();
    if (!n) return;
    const dir = nav.up ? [0, 1] : nav.down ? [0, -1] : nav.left ? [-1, 0] : nav.right ? [1, 0] : null;
    if (dir) {
      let best = -1, bd = 1e9;
      this.view.nodes.forEach((m, i) => {
        const dc = m.col - n.col, dt = m.tier - n.tier;
        if (dir[0] && Math.sign(dc) !== dir[0]) return;
        if (dir[1] && Math.sign(dt) !== dir[1]) return;
        const d = Math.abs(dc) * (dir[0] ? 1 : 3) + Math.abs(dt) * (dir[1] ? 1 : 3);
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0) { this.focus = best; this.sfx('ui_move'); }
    }
    this.view.nodes.forEach((m, i) => { const r = this.rects.get(m.id); if (r && hit(r, nav.mouse.x, nav.mouse.y)) { if (nav.mouse.moved !== false) this.focus = i; if (nav.mouse.clicked) nav = { ...nav, confirm: true }; } });
    if (nav.confirm) {
      const m = this.node();
      const ok = m.state === 'available' && canAfford(m.cost, { ash: this.view.ash, core: this.view.cores });
      if (!ok) { this.sfx('ui_error'); return; }
      this.sfx('ui_buy');
      this.emit(this.id === 'engineering' ? { type: 'engineering.unlock', id: m.id } : { type: 'hearth.unlock', id: m.id });
    } else if (nav.back) { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, this.view.title ?? 'ENGINEERING', k, { subtitle: this.view.keeper });
    walletRow(ctx, 628, 11, { ash: this.view.ash, core: this.view.cores });
    const tp = panel(ctx, 12, 38, 400, 296, {});
    drawTree(ctx, this.view, tp.x, tp.y, tp.w, tp.h - 12, this.node()?.id ?? null, this.t, this.rects);
    nodeDetail(ctx, this.node(), { ash: this.view.ash, core: this.view.cores });
    footer(ctx, this.device, [['confirm', 'Install'], ['back', 'Back']]);
  }
}

function nodeDetail(ctx: Ctx2D, n: HearthNode | undefined, have: { ash: number; core: number }) {
  if (!n) return;
  const dp = panel(ctx, 420, 38, 208, 100, { title: n.name, titleColor: n.state === 'owned' ? R.ember[5] : undefined });
  const st = n.state === 'owned' ? '{gold}INSTALLED{/}' : n.state === 'available' ? '{good}AVAILABLE{/}' : '{dim}LOCKED{/}';
  drawText(ctx, st + (n.maxRank && n.maxRank > 1 ? `   Rank ${n.rank ?? 0}/${n.maxRank}` : ''), dp.x, dp.y, { tracking: 1 });
  const h = drawWrapped(ctx, n.desc, dp.x, dp.y + 13, dp.w, { color: R.bone[4] });
  if (n.state !== 'owned') { drawText(ctx, 'COST', dp.x, dp.y + 18 + h, { color: R.steel[3], tracking: 1 }); costLine(ctx, dp.x + 30, dp.y + 18 + h, n.cost, have); }
  if (n.state === 'locked' && n.requires?.length) drawText(ctx, 'Requires the linked upgrade below.', dp.x, dp.y + 30 + h, { color: R.steel[2] });
}

// ---------------------------------------------------------------- medbay

export class MedbayScreen extends Screen<MedbayView> {
  readonly id = 'medbay' as const;
  override opaque = true;
  tab = 0;
  tree: UpgradeTreeScreen;
  list = new ScrollList(0, 12);
  rects: Rect[] = [];
  scroll = 0;
  device: Device = 'kbm';
  constructor(v: MedbayView) {
    super(v);
    this.tree = new UpgradeTreeScreen(v.core, 'hearth');
  }
  override setView(v: MedbayView) { this.view = v; this.tree.setView(v.core); }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    if (nav.tabL || nav.tabR) { this.tab = 1 - this.tab; this.sfx('ui_move'); return; }
    if (this.tab === 0) {
      const sub = { ...nav };
      this.tree.manager = { sfx: (i: string) => this.sfx(i as 'ui_move'), emit: (a: { type: string; id?: string }) => { if (a.type === 'hearth.unlock') this.emit({ type: 'medbay.unlock', id: a.id! }); }, remove: () => this.close() } as never;
      this.tree.t = this.t;
      this.tree.update(dt, sub);
      return;
    }
    const ms = this.view.memories;
    this.list.setCount(ms.length);
    const prev = this.list.index;
    const r = navList(this, this.list, nav, this.rects);
    if (this.list.index !== prev) this.scroll = 0;
    const m = ms[this.list.index];
    if (nav.mouse.wheel) this.scroll = Math.max(0, this.scroll + nav.mouse.wheel);
    if (r === 'confirm' && m && !m.locked) { this.emit({ type: 'medbay.read', id: m.id }); this.sfx('ui_select'); }
    else if (r === 'back') { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, 'MEDBAY', k, { subtitle: 'Dr. Sefa Okoro · Ash Core study' });
    walletRow(ctx, 628, 11, { ash: this.view.core.ash, core: this.view.core.cores });
    tabs(ctx, 12, 38, ['Ash Core', 'Memories'], this.tab);
    if (this.tab === 0) {
      const tp = panel(ctx, 12, 53, 400, 281, {});
      drawTree(ctx, this.view.core, tp.x, tp.y, tp.w, tp.h - 12, this.tree.node()?.id ?? null, this.t, this.tree.rects);
      nodeDetail(ctx, this.tree.node(), { ash: this.view.core.ash, core: this.view.core.cores });
      // core sync gauge
      const gp = panel(ctx, 420, 186, 208, 60, { title: 'Core sync' });
      const s = this.view.sync ?? 0.4;
      fill(ctx, gp.x, gp.y + 4, gp.w, 6, R.ink[0]);
      fill(ctx, gp.x + 1, gp.y + 5, Math.round((gp.w - 2) * s), 4, R.cyan[3]);
      drawText(ctx, `${Math.round(s * 100)}%`, gp.x + gp.w, gp.y + 14, { align: 'right', color: R.cyan[4] });
      footer(ctx, this.device, [['tabL', ''], ['tabR', 'Tab'], ['confirm', 'Install'], ['back', 'Back']]);
      return;
    }
    const lp = panel(ctx, 12, 53, 200, 281, {});
    const ms = this.view.memories;
    this.list.visible = 16;
    const [a, b] = this.list.range();
    this.rects = [];
    for (let i = a; i < b; i++) {
      const m = ms[i];
      const r = { x: lp.x - 2, y: lp.y + (i - a) * 16, w: lp.w + 4, h: 14 };
      this.rects[i] = r;
      listRow(ctx, r.x, r.y, r.w, r.h, m.locked ? '— unrecovered —' : m.title, { focused: i === this.list.index, ft: this.list.focusT, disabled: m.locked, icon: m.locked ? 'misc.lock' : 'misc.codex', right: m.read || m.locked ? undefined : 'NEW', rightColor: R.ember[5] });
    }
    scrollbar(ctx, lp.x + lp.w + 1, lp.y, lp.h - 4, this.list.scroll, this.list.visible, ms.length);
    const m = ms[this.list.index];
    const rp = panel(ctx, 220, 53, 408, 281, { title: m && !m.locked ? m.title : 'Memory fragment' });
    if (m && !m.locked) {
      drawText(ctx, `Recovered from: {gold}${m.source}{/}`, rp.x, rp.y, { color: R.steel[3] });
      divider(ctx, rp.x, rp.y + 12, rp.w);
      const lines = wrapText(m.body, rp.w - 8);
      const vis = Math.floor((rp.h - 22) / 10);
      this.scroll = Math.min(this.scroll, Math.max(0, lines.length - vis));
      lines.slice(this.scroll, this.scroll + vis).forEach((l, i) => drawText(ctx, l, rp.x + 2, rp.y + 18 + i * 10, { color: R.bone[4] }));
      scrollbar(ctx, rp.x + rp.w + 1, rp.y + 18, rp.h - 24, this.scroll, vis, lines.length);
    } else drawText(ctx, 'Defeat machines to absorb their memories.', rp.x, rp.y, { color: R.steel[2] });
    footer(ctx, this.device, [['tabL', ''], ['tabR', 'Tab'], ['confirm', 'Read'], ['back', 'Back']]);
  }
}

// ---------------------------------------------------------------- training deck

export class TrainingScreen extends Screen<TrainingView> {
  readonly id = 'training' as const;
  override opaque = true;
  list = new ScrollList(0, 12);
  rects: Rect[] = [];
  device: Device = 'kbm';
  rows() { return [...this.view.weapons.map((w) => ({ k: 'w' as const, w })), ...this.view.sims.map((s) => ({ k: 's' as const, s }))]; }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.focusT += dt;
    const rows = this.rows();
    this.list.setCount(rows.length);
    const r = navList(this, this.list, nav, this.rects);
    const row = rows[this.list.index];
    if (r === 'confirm' && row) {
      if (row.k === 's' && row.s.locked) { this.sfx('ui_error'); return; }
      this.sfx('ui_select');
      this.emit(row.k === 'w' ? { type: 'training.weapon', uid: row.w.uid } : { type: 'training.sim', id: row.s.id });
    } else if (r === 'back') { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, 'TRAINING DECK', k, { subtitle: 'Weapon testing · combat simulations' });
    const lp = panel(ctx, 12, 40, 280, 294, {});
    const rows = this.rows();
    this.rects = [];
    let y = lp.y;
    sectionLabel(ctx, 'Test a weapon', lp.x, y, lp.w); y += 11;
    rows.forEach((row, i) => {
      if (row.k === 's' && (i === 0 || rows[i - 1].k === 'w')) { y += 4; sectionLabel(ctx, 'Simulations', lp.x, y, lp.w); y += 11; }
      const r = { x: lp.x - 2, y, w: lp.w + 4, h: 14 };
      this.rects[i] = r;
      if (row.k === 'w') listRow(ctx, r.x, r.y, r.w, r.h, row.w.name, { focused: i === this.list.index, ft: this.list.focusT, color: SEMANTIC.rarity[row.w.rarity], icon: row.w.archetype ? `weapon.${row.w.archetype}` : 'slot.weapon' });
      else listRow(ctx, r.x, r.y, r.w, r.h, row.s.name, { focused: i === this.list.index, ft: this.list.focusT, disabled: row.s.locked, right: row.s.best ? `Best ${row.s.best}` : row.s.locked ? 'LOCKED' : undefined });
      y += 15;
    });
    const row = rows[this.list.index];
    const rp = panel(ctx, 300, 40, 328, 120, { title: row?.k === 'w' ? 'Weapon' : 'Simulation' });
    if (row?.k === 'w') { row.w.stats.slice(0, 6).forEach((s, i) => { drawText(ctx, s.label, rp.x, rp.y + i * 10, { color: R.steel[3] }); drawText(ctx, `${s.fmt === 'pct' ? Math.round(s.value * 100) + '%' : Math.round(s.value * 10) / 10}`, rp.x + 160, rp.y + i * 10, { align: 'right' }); }); }
    else if (row) drawWrapped(ctx, row.s.desc, rp.x, rp.y, rp.w, { color: R.bone[4] });
    footer(ctx, this.device, [['confirm', 'Start'], ['back', 'Back']]);
    void measureText; void cutStroke; void ease;
  }
}
