/** Dialogue (crew quarters), Augment choice, Death/Return summary, Journal, Full map. */
import { RAMPS, SEMANTIC } from '@/art/core/palette';
import { drawText, drawWrapped, measureText, stripTags, wrapText } from '../font';
import { drawMapRooms } from '../hud';
import { PATH_COLOR, PATH_NAME, drawIcon } from '../icons';
import { Screen } from '../manager';
import { settings } from '../settings';
import { portraitFrame } from '../artBridge';
import type { AugmentChoiceView, Ctx2D, Device, DialogueView, FullMapView, JournalView, SummaryView, UINav } from '../types';
import {
  COL, SCREEN_H, SCREEN_W, ScrollList, brackets, button, cutRect, diamond, divider, ease, fill, hit, hline, listRow, panel,
  rarityFrame, rarityPips, screenChrome, scrollbar, sectionLabel, tabs, veil, vline, type Rect, RARITY_LABEL, RARITY_DARK, qa,
} from '../widgets';
import { footer, fmtTime, navList } from './common';
import { drawPlanet } from './ship';

const R = RAMPS;

// ---------------------------------------------------------------- dialogue

export class DialogueScreen extends Screen<DialogueView> {
  readonly id = 'dialogue' as const;
  override dimBelow = false;
  chars = 0;
  list = new ScrollList(0, 4);
  rects: Rect[] = [];
  device: Device = 'kbm';
  override setView(v: DialogueView) { this.view = v; this.chars = 0; this.list.index = 0; }
  total() { return stripTags(this.view.text).length; }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    const done = this.chars >= this.total();
    this.chars = Math.min(this.total(), this.chars + dt * (this.view.cps ?? 48));
    const ch = this.view.choices ?? [];
    if (!done) { if (nav.confirm || nav.mouse.clicked) this.chars = this.total(); return; }
    if (ch.length) {
      this.list.setCount(ch.length);
      const r = navList(this, this.list, nav, this.rects);
      if (r === 'confirm') {
        const c = ch[this.list.index];
        if (c.disabled) { this.sfx('ui_error'); return; }
        this.sfx('ui_select'); this.emit({ type: 'dialogue.choose', id: c.id, index: this.list.index });
      }
    } else if (nav.confirm || nav.mouse.clicked) { this.sfx('ui_select'); this.emit({ type: 'dialogue.advance' }); }
    else if (nav.back) this.emit({ type: 'dialogue.advance' });
  }
  draw(ctx: Ctx2D) {
    const k = this.enter(0.2);
    const ts = settings.get().textScale;
    const v = this.view;
    const h = ts === 2 ? 118 : 86;
    const y = SCREEN_H - h - 8 + Math.round((1 - k) * 20);
    const x = 64, w = 512;
    veil(ctx, 0.5 * k, R.ink[0], { x: 0, y: y - 20, w: SCREEN_W, h: SCREEN_H - y + 20 });
    panel(ctx, x, y, w, h, { ornament: true });
    // portrait
    const ps = 52;
    cutRect(ctx, x + 6, y - 14, ps + 4, ps + 4, 3, COL.edge);
    cutRect(ctx, x + 7, y - 13, ps + 2, ps + 2, 2, R.ink[2]);
    const typing = this.chars < this.total();
    const pf = v.portrait ?? (v.portraitId ? portraitFrame(v.portraitId, typing ? 'talk' : (v.mood ?? 'neutral'), this.t) : null);
    if (pf) ctx.drawImage(pf, x + 8 + Math.floor((ps - pf.width) / 2), y - 12 + Math.floor((ps - pf.height) / 2));
    else if (v.portrait) ctx.drawImage(v.portrait, x + 8 + Math.floor((ps - v.portrait.width) / 2), y - 12 + Math.floor((ps - v.portrait.height) / 2));
    else {
      // hooded placeholder silhouette
      const cx = x + 8 + ps / 2, by = y - 12 + ps;
      fill(ctx, cx - 14, by - 22, 28, 22, R.ink[4]); fill(ctx, cx - 9, by - 40, 18, 22, R.ink[4]); fill(ctx, cx - 6, by - 34, 12, 10, R.ink[1]);
      fill(ctx, cx - 3, by - 30, 6, 1, R.cyan[3]);
    }
    // name plate
    const nx = x + ps + 18;
    const nw = drawText(ctx, v.speaker.toUpperCase(), nx, y - 9, { font: 'head', color: R.bone[5], shadow: true });
    if (v.role) drawText(ctx, v.role, nx + nw + 8, y - 5, { color: R.ember[5] });
    hline(ctx, nx, y + 4, w - ps - 24, R.teal[2]);
    // typewriter text
    const tw = w - ps - 30;
    drawWrapped(ctx, v.text, nx, y + 9, tw, { scale: ts, maxChars: Math.floor(this.chars), color: R.bone[5] });
    const done = this.chars >= this.total();
    const ch = v.choices ?? [];
    this.rects = [];
    if (done && ch.length) {
      const rh = ts === 2 ? 20 : 13;
      const cy = y - 12 - ch.length * (rh + 1);
      const cwid = Math.max(...ch.map((c) => measureText(c.label, 'body', ts))) + 40;
      const cx = x + w - cwid;
      panel(ctx, cx - 4, cy - 4, cwid + 4, ch.length * (rh + 1) + 6, {});
      ch.forEach((c, i) => {
        const r = { x: cx, y: cy + i * (rh + 1), w: cwid - 4, h: rh };
        this.rects[i] = r;
        listRow(ctx, r.x, r.y, r.w, r.h, c.label, { focused: i === this.list.index, ft: 1, disabled: c.disabled, scale: ts, right: c.hint });
      });
    } else if (done) {
      const bob = Math.floor(this.t * 3) % 2;
      drawText(ctx, '▼', x + w - 12, y + h - 12 + bob, { color: R.cyan[3] });
    }
  }
}

// ---------------------------------------------------------------- augment choice

export class AugmentScreen extends Screen<AugmentChoiceView> {
  readonly id = 'augment' as const;
  list = new ScrollList(3, 3);
  rects: Rect[] = [];
  device: Device = 'kbm';
  chosen = -1;
  chosenT = 0;
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    if (this.chosen >= 0) { this.chosenT += dt; if (this.chosenT > 0.45) { const o = this.view.offers[this.chosen]; this.emit({ type: 'augment.choose', id: o.id, index: this.chosen }); this.chosen = -2; } return; }
    if (this.chosen === -2) return;
    this.list.setCount(this.view.offers.length);
    const r = navList(this, this.list, { ...nav, up: nav.left, down: nav.right, left: false, right: false }, this.rects, { wrap: false });
    if (r === 'confirm' && this.t > 0.4) { this.chosen = this.list.index; this.chosenT = 0; this.sfx('ui_select'); }
    if (nav.alt && (this.view.rerolls ?? 0) > 0) { this.emit({ type: 'augment.reroll' }); this.sfx('ui_select'); }
  }
  draw(ctx: Ctx2D) {
    const v = this.view;
    const k = this.enter(0.3);
    veil(ctx, 0.88 * k);
    const ts = settings.get().textScale;
    drawText(ctx, v.title ?? 'CHOOSE AN AUGMENT', SCREEN_W / 2, 22, { font: 'head', align: 'center', color: R.bone[5], shadow: true });
    if (v.source) drawText(ctx, v.source.toUpperCase(), SCREEN_W / 2, 38, { align: 'center', color: R.ember[5], tracking: 2 });
    divider(ctx, SCREEN_W / 2 - 120, 49, 240);
    const n = v.offers.length;
    const cw = 176, gap = 14;
    const x0 = Math.round((SCREEN_W - n * cw - (n - 1) * gap) / 2);
    this.rects = [];
    v.offers.forEach((o, i) => {
      const delay = i * 0.08;
      const ki = ease.out((this.t - delay) / 0.3);
      if (ki <= 0) return;
      const f = i === this.list.index;
      const x = x0 + i * (cw + gap);
      let y = 62 + Math.round((1 - ki) * 30) - (f ? 4 : 0);
      const h = 196;
      if (this.chosen >= 0 && i !== this.chosen) { if (qa(1 - this.chosenT / 0.3, 3) <= 0) return; y += Math.round(this.chosenT * 40); }
      const r = { x, y, w: cw, h };
      this.rects[i] = r;
      const pc = PATH_COLOR[o.path];
      // card
      cutRect(ctx, x + 3, y + 3, cw, h, 5, R.ink[0]);
      cutRect(ctx, x, y, cw, h, 5, f ? pc.hi : pc.rim);
      cutRect(ctx, x + 1, y + 1, cw - 2, h - 2, 4, R.ink[1]);
      // path-tinted header field with emblem
      fill(ctx, x + 5, y + 2, cw - 10, 54, pc.lo);
      for (let yy = 0; yy < 54; yy += 2) for (let xx = (yy / 2) % 2; xx < cw - 10; xx += 2) if (yy > 30) fill(ctx, x + 5 + xx, y + 2 + yy, 1, 1, R.ink[1]);
      drawIcon(ctx, `path.${o.path}`, x + cw / 2 - 16, y + 10, { size: 32 });
      if (o.path2) drawIcon(ctx, `path.${o.path2}`, x + cw / 2 + 8, y + 30, { size: 16 });
      if (this.chosen === i) { const fl = Math.max(0, 1 - this.chosenT / 0.3); if (fl > 0.4 && !settings.get().reduceFlashes) cutRect(ctx, x + 1, y + 1, cw - 2, h - 2, 4, pc.hi); }
      let ty = y + 62;
      drawText(ctx, (o.path2 ? `${PATH_NAME[o.path]} + ${PATH_NAME[o.path2]}` : PATH_NAME[o.path]).toUpperCase(), x + cw / 2, ty, { align: 'center', color: pc.glyph, tracking: 2 });
      ty += 12;
      const nl = wrapText(o.name, cw - 16, 'head');
      nl.forEach((l) => { drawText(ctx, l, x + cw / 2, ty, { font: 'head', align: 'center', color: R.bone[5], shadow: true }); ty += 14; });
      const rl = RARITY_LABEL[o.rarity] + (o.rank ? ` · Rank ${o.rank}` : '');
      const rw = measureText(rl) + 24;
      rarityPips(ctx, x + cw / 2 - rw / 2, ty + 2, o.rarity);
      drawText(ctx, rl, x + cw / 2 - rw / 2 + 22, ty, { color: SEMANTIC.rarity[o.rarity] });
      ty += 12;
      hline(ctx, x + 10, ty, cw - 20, R.ink[4]);
      ty += 5;
      drawWrapped(ctx, o.desc, x + 9, ty, cw - 18, { color: R.bone[4], scale: ts });
      if (o.duoHint) {
        const hy = y + h - 34;
        fill(ctx, x + 5, hy, cw - 10, 30, R.ink[2]);
        hline(ctx, x + 5, hy, cw - 10, R.void[3]);
        drawText(ctx, 'DUO', x + 9, hy + 3, { color: R.void[5], tracking: 1 });
        drawWrapped(ctx, o.duoHint, x + 9, hy + 12, cw - 18, { color: R.steel[3] });
      }
      if (o.isNew) { drawText(ctx, 'NEW', x + cw - 8, y + 6, { align: 'right', color: R.ember[6], tracking: 1, shadow: true }); }
      rarityFrame(ctx, x + 4, y + 4, cw - 8, 50, o.rarity, this.t);
      if (f && this.chosen < 0) brackets(ctx, r, pc.hi, this.t, 6);
    });
    // owned path tally
    if (v.owned) {
      let tx = 16;
      drawText(ctx, 'BUILD', tx, 284, { color: R.steel[3], tracking: 1 }); tx += 34;
      for (const p of Object.keys(PATH_COLOR) as Array<keyof typeof PATH_COLOR>) {
        const c = v.owned[p] ?? 0;
        drawIcon(ctx, `path.${p}`, tx, 280, { dim: c === 0 });
        drawText(ctx, `${c}`, tx + 18, 284, { color: c ? R.bone[5] : R.steel[1] });
        tx += 32;
      }
    }
    fill(ctx, 0, SCREEN_H - 20, SCREEN_W, 20, R.ink[1]); hline(ctx, 0, SCREEN_H - 20, SCREEN_W, COL.edge);
    const hints: Array<[string, string]> = [['confirm', 'Take']];
    if ((v.rerolls ?? 0) > 0) hints.unshift(['alt', `Reroll (${v.rerolls})`]);
    footer(ctx, this.device, hints);
  }
}

// ---------------------------------------------------------------- death / return summary

/** Max rows per KEPT/LOST column (fits 120..~300 above the footer note at 640×360). */
export const SUMMARY_ROWS = 10;

/**
 * Collapse a long KEPT/LOST list: keep the most notable entries (currencies/with amount first, then by rarity),
 * fold the rest into one "+N more items" row. Never returns more than `max` rows.
 */
export function collapseEntries(list: SummaryView['kept'], max = SUMMARY_ROWS): SummaryView['kept'] {
  if (list.length <= max) return list;
  const rank = (e: SummaryView['kept'][number]) => (e.amount ? 10 : 0) + (e.rarity ? ['common', 'uncommon', 'rare', 'relic', 'ascendant'].indexOf(e.rarity) + 1 : 0);
  const order = list.map((e, i) => ({ e, i })).sort((a, b) => rank(b.e) - rank(a.e) || a.i - b.i);
  const shown = order.slice(0, max - 1).sort((a, b) => a.i - b.i).map((o) => o.e);
  const rest = list.length - shown.length;
  return [...shown, { label: `+${rest} more item${rest === 1 ? '' : 's'}` }];
}

export class SummaryScreen extends Screen<SummaryView> {
  readonly id = 'summary' as const;
  override opaque = true;
  device: Device = 'kbm';
  override update(_dt: number, nav: UINav) {
    this.device = nav.device;
    if (this.t > 1.2 && (nav.confirm || nav.mouse.clicked)) { this.sfx('ui_select'); this.emit({ type: 'summary.continue' }); }
  }
  draw(ctx: Ctx2D) {
    const v = this.view;
    const death = v.outcome === 'death';
    const accent = death ? R.crimson[4] : R.teal[6];
    fill(ctx, 0, 0, SCREEN_W, SCREEN_H, R.ink[0]);
    // hero: the planet looming behind the header, stars, dithered horizon glow
    for (let i = 0; i < 90; i++) fill(ctx, (i * 131) % SCREEN_W, (i * 53) % 110, 1, 1, i % 9 ? R.ink[3] : R.steel[1]);
    const pid = v.planetId ?? ((['ashkar', 'ulun', 'verge'] as const).find((p) => v.planet.toLowerCase().includes(p)) ?? 'ashkar');
    drawPlanet(ctx, pid, 86, 70, 52, this.t, false);
    for (let y = 104; y < 118; y++) for (let x = 0; x < SCREEN_W; x++) { const th = ((x & 3) + (y & 3) * 4) / 16; if ((118 - y) / 14 * 0.6 > th) fill(ctx, x, y, 1, 1, death ? R.crimson[0] : R.teal[0]); }
    hline(ctx, 0, 118, SCREEN_W, death ? R.crimson[2] : R.teal[3]);
    const title = death ? 'SIGNAL LOST' : v.outcome === 'victory' ? 'GATE SECURED' : 'EXTRACTED';
    const k = ease.out(this.t / 0.6);
    const hx = 380;
    drawText(ctx, title, hx, 18 - Math.round((1 - k) * 8), { font: 'head', scale: 2, align: 'center', color: accent, shadow: true });
    drawText(ctx, `${v.planet.toUpperCase()} · ${v.depth.toUpperCase()} · ${fmtTime(v.time)}`, hx, 50, { align: 'center', color: R.steel[3], tracking: 1 });
    if (v.cause) { drawIcon(ctx, death ? 'misc.skull' : 'misc.check', hx - measureText(v.cause) / 2 - 12, 61); drawText(ctx, v.cause, hx, 62, { align: 'center', color: R.bone[5] }); }
    if (v.moment) drawText(ctx, `★ ${v.moment}`, hx, 76, { align: 'center', color: R.ember[5] });
    // stat tiles
    const n = Math.min(6, v.stats.length), tw = 88, gap = 4;
    const sx0 = Math.round(hx - (n * tw + (n - 1) * gap) / 2);
    v.stats.slice(0, n).forEach((st, i) => {
      const x = sx0 + i * (tw + gap), y = 88;
      cutRect(ctx, x, y, tw, 26, 2, R.ink[3]); cutRect(ctx, x + 1, y + 1, tw - 2, 24, 1, R.ink[1]);
      drawText(ctx, st.value, x + tw / 2, y + 3, { font: 'head', align: 'center', color: R.bone[5] });
      drawText(ctx, st.label.toUpperCase(), x + tw / 2, y + 16, { align: 'center', color: R.steel[3], tracking: 1 });
      if (this.t < 0.5 + i * 0.08) veil(ctx, 0.7, R.ink[0], { x, y, w: tw, h: 26 });
    });
    // KEPT vs LOST — fixed height columns filling the lower half
    const kept = collapseEntries(v.kept, SUMMARY_ROWS), lost = collapseEntries(v.lost, SUMMARY_ROWS);
    const py = 128, ph = SUMMARY_ROWS * 13 + 30;
    const col = (x: number, title: string, list: SummaryView['kept'], good: boolean, delay: number) => {
      const p = panel(ctx, x, py, 296, ph, { title, edge: good ? R.teal[3] : R.crimson[3], titleColor: good ? COL.good : R.crimson[5], titleRight: good ? 'SAFE IN THE LAST EMBER' : death ? 'LEFT ON ' + v.planet.toUpperCase() : '' });
      if (!list.length) drawText(ctx, good ? 'Nothing.' : 'Nothing — everything carried is kept.', p.x, p.y, { color: R.steel[3] });
      list.forEach((e, i) => {
        if (this.t < delay + i * 0.04) return;
        const y = p.y + i * 13;
        drawText(ctx, good ? '✓' : '×', p.x, y, { color: good ? COL.good : R.crimson[5] });
        if (e.icon) drawIcon(ctx, e.icon, p.x + 8, y - 1, { dim: !good });
        drawText(ctx, e.label, p.x + 24, y, { color: e.rarity ? SEMANTIC.rarity[e.rarity] : good ? R.bone[5] : R.steel[3] });
        if (!good) hline(ctx, p.x + 24, y + 3, measureText(e.label), R.crimson[2]);
        if (e.amount) drawText(ctx, e.amount, p.x + p.w, y, { align: 'right', color: good ? R.ember[5] : R.steel[2] });
      });
    };
    col(16, 'Kept', kept, true, 0.5);
    col(328, 'Lost', lost, false, 0.7);
    let ly = py + ph + 6;
    if (v.lore) { ly += drawWrapped(ctx, `“${v.lore}”`, 40, ly, 560, { color: R.bone[4] }) + 2; }
    drawWrapped(ctx, death ? 'Equipped gear, Ash, Cores and unlocks are always kept. Pack items, Scrap and augments are lost.' : 'Successful extraction keeps everything you carried.', 40, ly, 560, { color: R.steel[2] });
    fill(ctx, 0, SCREEN_H - 20, SCREEN_W, 20, R.ink[1]); hline(ctx, 0, SCREEN_H - 20, SCREEN_W, COL.edge);
    if (this.t > 1.2) footer(ctx, this.device, [['confirm', 'Return to The Last Ember']]);
  }
}

// ---------------------------------------------------------------- journal

export class JournalScreen extends Screen<JournalView> {
  readonly id = 'journal' as const;
  override opaque = true;
  tab = 0;
  list = new ScrollList(0, 15);
  rects: Rect[] = [];
  scroll = 0;
  device: Device = 'kbm';
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.focusT += dt;
    if (nav.tabL || nav.tabR) { this.tab = 1 - this.tab; this.list.index = 0; this.list.scroll = 0; this.scroll = 0; this.sfx('ui_move'); }
    const n = this.tab === 0 ? this.view.quests.length : this.view.codex.length;
    this.list.setCount(n);
    const prev = this.list.index;
    const r = navList(this, this.list, nav, this.rects);
    if (prev !== this.list.index) this.scroll = 0;
    if (nav.mouse.wheel) this.scroll = Math.max(0, this.scroll + nav.mouse.wheel);
    if (r === 'confirm' && this.tab === 0) { const q = this.view.quests[this.list.index]; if (q && q.state !== 'done') { this.emit({ type: 'journal.track', questId: q.id }); this.sfx('ui_select'); } }
    else if (r === 'back') { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, 'JOURNAL', k, { subtitle: 'Crew requests · Codex' });
    tabs(ctx, 12, 38, ['Requests', 'Codex'], this.tab);
    const lp = panel(ctx, 12, 53, 220, 281, {});
    this.rects = [];
    const [a, b] = this.list.range();
    if (this.tab === 0) {
      for (let i = a; i < b; i++) {
        const q = this.view.quests[i];
        const r = { x: lp.x - 2, y: lp.y + (i - a) * 16, w: lp.w + 4, h: 14 };
        this.rects[i] = r;
        listRow(ctx, r.x, r.y, r.w, r.h, q.title, { focused: i === this.list.index, ft: this.list.focusT, icon: q.state === 'done' ? 'misc.check' : 'misc.quest', color: q.state === 'done' ? R.steel[2] : undefined, right: q.tracked ? '◆' : q.state === 'new' ? 'NEW' : undefined, rightColor: R.ember[5] });
      }
      const q = this.view.quests[this.list.index];
      const rp = panel(ctx, 240, 53, 388, 281, { title: q?.title ?? '' });
      if (q) {
        drawText(ctx, `From {gold}${q.giver}{/}`, rp.x, rp.y, { color: R.steel[3] });
        let y = rp.y + 16;
        q.steps.forEach((s) => {
          cutRect(ctx, rp.x, y, 7, 7, 1, s.done ? R.teal[4] : R.ink[5]);
          if (s.done) drawText(ctx, '✓', rp.x + 1, y, { color: R.ink[0] });
          y += drawWrapped(ctx, s.text, rp.x + 12, y, rp.w - 12, { color: s.done ? R.steel[2] : R.bone[5] }) + 3;
        });
        if (q.reward) { y += 6; sectionLabel(ctx, 'Reward', rp.x, y, rp.w); drawWrapped(ctx, q.reward, rp.x, y + 11, rp.w, { color: R.ember[5] }); }
      }
      footer(ctx, this.device, [['tabL', ''], ['tabR', 'Tab'], ['confirm', 'Track'], ['back', 'Close']]);
    } else {
      for (let i = a; i < b; i++) {
        const c = this.view.codex[i];
        const r = { x: lp.x - 2, y: lp.y + (i - a) * 16, w: lp.w + 4, h: 14 };
        this.rects[i] = r;
        listRow(ctx, r.x, r.y, r.w, r.h, c.discovered ? c.title : '???', { focused: i === this.list.index, ft: this.list.focusT, disabled: !c.discovered, icon: c.discovered ? 'misc.codex' : 'misc.lock', right: c.category });
      }
      const c = this.view.codex[this.list.index];
      const rp = panel(ctx, 240, 53, 388, 281, { title: c?.discovered ? c.title : 'Undiscovered' });
      if (c?.discovered) {
        const ts = settings.get().textScale;
        const lines = wrapText(c.body, rp.w - 8, 'body', ts);
        const lh = 10 * ts;
        const vis = Math.floor((rp.h - 4) / lh);
        this.scroll = Math.min(this.scroll, Math.max(0, lines.length - vis));
        lines.slice(this.scroll, this.scroll + vis).forEach((l, i) => drawText(ctx, l, rp.x + 2, rp.y + i * lh, { color: R.bone[4], scale: ts }));
        scrollbar(ctx, rp.x + rp.w + 1, rp.y + 8, rp.h - 16, this.scroll, vis, lines.length);
      }
      footer(ctx, this.device, [['tabL', ''], ['tabR', 'Tab'], ['back', 'Close']]);
    }
    scrollbar(ctx, lp.x + lp.w + 1, lp.y + 8, lp.h - 16, this.list.scroll, this.list.visible, this.list.count);
  }
}

// ---------------------------------------------------------------- full map

export class MapScreen extends Screen<FullMapView> {
  readonly id = 'map' as const;
  override opaque = true;
  device: Device = 'kbm';
  zoom = 1; panX = 0; panY = 0;
  override update(_dt: number, nav: UINav) {
    this.device = nav.device;
    const st = 24 / this.zoom;
    if (nav.left) this.panX -= st; if (nav.right) this.panX += st; if (nav.up) this.panY -= st; if (nav.down) this.panY += st;
    if (nav.tabR || (nav.mouse.wheel ?? 0) < 0) this.zoom = Math.min(4, this.zoom * 2);
    if (nav.tabL || (nav.mouse.wheel ?? 0) > 0) { this.zoom = Math.max(1, this.zoom / 2); if (this.zoom === 1) { this.panX = 0; this.panY = 0; } }
    if (nav.alt) { this.zoom = 1; this.panX = 0; this.panY = 0; }
    if (nav.back || nav.confirm) { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    screenChrome(ctx, this.view.title, k, { subtitle: this.view.subtitle });
    const rooms = this.view.rooms.filter((r) => r.visited || r.revealed);
    const minX = Math.min(...rooms.map((r) => r.x)), maxX = Math.max(...rooms.map((r) => r.x + r.w));
    const minY = Math.min(...rooms.map((r) => r.y)), maxY = Math.max(...rooms.map((r) => r.y + r.h));
    const aw = 480, ah = 280;
    const s = Math.min(2, aw / Math.max(1, maxX - minX), ah / Math.max(1, maxY - minY)) * this.zoom;
    const p = panel(ctx, 12, 38, 500, 298, {});
    const ox = Math.round(p.x + (p.w - (maxX - minX) * s) / 2 - (minX + this.panX) * s), oy = Math.round(p.y + (p.h - (maxY - minY) * s) / 2 - (minY + this.panY) * s);
    ctx.save(); ctx.beginPath(); ctx.rect(p.x - 4, p.y - 2, p.w + 8, p.h + 4); ctx.clip();
    drawMapRooms(ctx, this.view, ox, oy, s, this.t);
    ctx.restore();
    drawText(ctx, `ZOOM ${this.zoom}×`, p.x + p.w, p.y + p.h - 8, { align: 'right', color: R.steel[3], tracking: 1 });
    const lg = panel(ctx, 520, 38, 108, 150, { title: 'Legend' });
    const leg: Array<[string, string]> = [['room.boss', 'Gate warden'], ['room.exit', 'Circuit gate'], ['room.treasure', 'Cache'], ['room.shop', 'Trader'], ['room.rest', 'Respite'], ['room.event', 'Event'], ['room.secret', 'Secret'], ['room.elite', 'Elite']];
    leg.forEach(([id, l], i) => { drawIcon(ctx, id as 'room.boss', lg.x, lg.y + i * 12 - 1); drawText(ctx, l, lg.x + 11, lg.y + i * 12, { color: R.bone[4] }); });
    footer(ctx, this.device, [['tabL', ''], ['tabR', 'Zoom'], ['alt', 'Reset'], ['back', 'Close']]);
    void diamond; void button; void hit; void RARITY_DARK; void sectionLabel;
  }
}
