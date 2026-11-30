/** Armory loadout (inventory), Quartermaster shop, Forge (upgrade / reforge / salvage). */
import { RAMPS, SEMANTIC } from '@/art/core/palette';
import type { ItemSlot } from '@/shared/types';
import { drawText, drawWrapped } from '../font';
import { Screen } from '../manager';
import { settings } from '../settings';
import type { Cost, Ctx2D, Device, InventoryView, ItemView, ShopView, SmithView, UINav } from '../types';
import {
  COL, ScrollList, canAfford, costLine, divider, fill, hit, hline, itemCard, itemSlot, listRow, panel, placeTooltip,
  rarityPips, screenChrome, sectionLabel, tabs, walletRow, type Rect, itemIcon, RARITY_LABEL,
} from '../widgets';
import { drawIcon } from '../icons';
import { footer, navList } from './common';

const R = RAMPS;
const SLOTS: ItemSlot[] = ['weapon', 'armor', 'charm'];
const SLOT_NAME: Record<ItemSlot, string> = { weapon: 'Gun', armor: 'Armor', charm: 'Charm' };

/** Draws Rook's paper-doll silhouette (hood, cloak, plates) with the equipped gun/armor tinted by rarity — the visible-gear preview. */
/** Art can install the real layered Rook render: setRookRenderer((armor, weapon) => canvas). Feet are anchored at (cx, by). */
let rookRenderer: ((armor: ItemView | null, weapon: ItemView | null) => HTMLCanvasElement | null) | null = null;
export function setRookRenderer(fn: typeof rookRenderer) { rookRenderer = fn; }
export function drawRookPreview(ctx: Ctx2D, cx: number, by: number, armor: ItemView | null, weapon: ItemView | null, t: number, k = 2) {
  const cv = rookRenderer?.(armor, weapon);
  if (cv) { const w = cv.width * k, h = cv.height * k; ctx.imageSmoothingEnabled = false; ctx.drawImage(cv, Math.round(cx - w / 2), by - h + 4 * k, w, h); return; }
  const P = (x: number, y: number, w: number, h: number, c: string) => fill(ctx, cx + x, by + y, w, h, c);
  // shadow
  P(-12, -2, 24, 3, R.ink[0]);
  // cloak (deep crimson, never pulses)
  P(-9, -34, 18, 30, R.ink[0]); P(-8, -33, 16, 28, R.crimson[1]); P(-8, -33, 3, 28, R.crimson[2]);
  // legs
  P(-5, -6, 4, 5, R.ink[2]); P(1, -6, 4, 5, R.ink[2]);
  // body armour (charcoal) + ceramic plates
  P(-6, -26, 12, 18, R.ink[3]);
  const plate = armor ? SEMANTIC.rarity[armor.rarity] : R.bone[4];
  P(-5, -24, 10, 6, R.bone[4]); P(-5, -24, 10, 1, R.bone[5]);
  if (armor) { P(-9, -27, 5, 4, plate); P(4, -27, 5, 4, plate); P(-9, -27, 5, 1, R.bone[5]); P(4, -27, 5, 1, R.bone[5]); }
  P(-1, -17, 2, 2, R.cyan[4]); // core
  // hood
  P(-6, -38, 12, 12, R.ink[0]); P(-5, -37, 10, 10, R.crimson[2]); P(-3, -33, 6, 5, R.ink[1]);
  P(-2, -31, 4, 1, R.cyan[5]); // visor glint
  // gun
  if (weapon) {
    const g = SEMANTIC.rarity[weapon.rarity];
    P(4, -18, 16, 4, R.ink[0]); P(5, -17, 14, 2, R.steel[2]); P(18, -17, 2, 2, Math.sin(t * 4) > 0 ? R.cyan[5] : R.cyan[4]);
    P(6, -15, 3, 4, R.ink[2]); P(5, -18, 10, 1, g);
  }
}

// ---------------------------------------------------------------- inventory / loadout

export class InventoryScreen extends Screen<InventoryView> {
  readonly id = 'inventory' as const;
  override opaque = true;
  /** 0..2 equipped, 3..14 pack */
  list = new ScrollList(15, 15);
  rects: Rect[] = [];
  device: Device = 'kbm';

  cell(): ItemView | null {
    const i = this.list.index;
    return i < 3 ? this.view.equipped[SLOTS[i]] : this.view.pack[i - 3] ?? null;
  }

  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.focusT += dt;
    const i = this.list.index;
    // grid nav: equipped column (0..2) left of a 4×3 pack grid
    let ni = i;
    if (i < 3) {
      if (nav.up) ni = Math.max(0, i - 1);
      if (nav.down) ni = Math.min(2, i + 1);
      if (nav.right) ni = 3 + i * 4;
    } else {
      const p = i - 3, row = Math.floor(p / 4), col = p % 4;
      if (nav.up && row > 0) ni = i - 4;
      if (nav.down && row < 2) ni = i + 4;
      if (nav.right && col < 3) ni = i + 1;
      if (nav.left) ni = col > 0 ? i - 1 : row;
    }
    if (ni !== i) { this.list.set(ni); this.sfx('ui_move'); }
    const r = navList(this, this.list, { ...nav, up: false, down: false, left: false, right: false }, this.rects);
    const it = this.cell();
    if (r === 'confirm' && it) {
      if (this.list.index < 3) { this.emit({ type: 'inventory.unequip', slot: SLOTS[this.list.index] }); this.sfx('ui_equip'); }
      else { this.emit({ type: 'inventory.equip', uid: it.uid }); this.sfx('ui_equip'); }
    } else if (r === 'confirm') this.sfx('ui_error');
    else if (r === 'back') { this.sfx('ui_close'); this.close(); }
    if (nav.alt && it && this.list.index >= 3) { this.emit({ type: 'inventory.discard', uid: it.uid }); this.sfx('ui_back'); }
  }

  draw(ctx: Ctx2D) {
    const k = this.enter();
    const v = this.view;
    screenChrome(ctx, 'ARMORY', k, { subtitle: v.inRun ? 'Field loadout' : 'The Last Ember · Armory & Forge' });
    walletRow(ctx, 628, 11, { scrap: v.scrap, ash: v.ash, core: v.cores });
    this.rects = [];
    // left: equipped + Rook preview
    const lp = panel(ctx, 12, 40, 150, 210, { title: 'Equipped' });
    const fit = this.list.index >= 3 ? this.cell() : null;
    if (fit && (fit.slot === 'weapon' || fit.slot === 'armor')) {
      drawRookPreview(ctx, lp.x + 66, lp.y + 150, v.equipped.armor, v.equipped.weapon, this.t, 1);
      drawRookPreview(ctx, lp.x + 112, lp.y + 150, fit.slot === 'armor' ? fit : v.equipped.armor, fit.slot === 'weapon' ? fit : v.equipped.weapon, this.t, 1);
      drawText(ctx, 'NOW', lp.x + 66, lp.y + 156, { align: 'center', color: R.steel[3], tracking: 1 });
      drawText(ctx, 'WITH', lp.x + 112, lp.y + 156, { align: 'center', color: R.cyan[4], tracking: 1 });
    } else drawRookPreview(ctx, lp.x + 98, lp.y + 150, v.equipped.armor, v.equipped.weapon, this.t);
    SLOTS.forEach((s, i) => {
      const x = lp.x, y = lp.y + 4 + i * 48;
      const it = v.equipped[s];
      itemSlot(ctx, x, y, it, { focused: this.list.index === i, t: this.t, slotHint: s }, 28);
      this.rects[i] = { x, y, w: 28, h: 28 };
      drawText(ctx, SLOT_NAME[s].toUpperCase(), x, y + 31, { color: R.steel[3], tracking: 1 });
      if (it) drawText(ctx, `+${it.level}`, x + 31, y + 2, { color: R.ember[5] });
    });
    // centre: pack grid
    const gp = panel(ctx, 170, 40, 148, 152, { title: 'Pack', titleRight: `${v.pack.filter(Boolean).length}/12` });
    for (let p = 0; p < 12; p++) {
      const x = gp.x + 4 + (p % 4) * 34, y = gp.y + 4 + Math.floor(p / 4) * 34;
      const it = v.pack[p] ?? null;
      itemSlot(ctx, x, y, it, { focused: this.list.index === p + 3, t: this.t }, 28);
      this.rects[p + 3] = { x, y, w: 28, h: 28 };
    }
    if (v.inRun) {
      const wp = panel(ctx, 170, 198, 148, 52, { fill: R.crimson[0], edge: R.crimson[2] });
      drawWrapped(ctx, '{bad}On death:{/} pack items and Scrap are lost. Equipped gear is kept.', wp.x, wp.y - 1, wp.w, { color: R.bone[4] });
    }
    // stat sheet
    const sp = panel(ctx, 12, 256, 306, 80, { title: 'Rook' });
    v.stats.forEach((s, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      if (row > 5) return;
      const x = sp.x + col * 150, y = sp.y + row * 9;
      drawText(ctx, s.label, x, y, { color: R.steel[3] });
      drawText(ctx, s.value, x + 140, y, { color: R.bone[5], align: 'right' });
    });
    // right: tooltip / comparison for the focused item
    const it = this.cell();
    const ts = settings.get().textScale;
    if (it) {
      const cmp = this.list.index >= 3 ? v.equipped[it.slot] : undefined;
      const w = ts === 2 ? 300 : 210;
      const h = itemCard(null, it, 0, 0, w, { compare: cmp, scale: ts });
      const pos = placeTooltip({ x: 322, y: 40, w: 0, h: 0 }, w, h);
      itemCard(ctx, it, pos.x, pos.y, w, { compare: cmp, badge: this.list.index < 3 ? 'EQUIPPED' : undefined, t: this.t, scale: ts });
      if (cmp) {
        // compare-against chip
        const cy = Math.min(332, pos.y + h + 6);
        drawText(ctx, 'vs equipped', pos.x, cy, { color: R.steel[2] });
        drawIcon(ctx, itemIcon(cmp), pos.x + 52, cy - 3);
        drawText(ctx, cmp.name, pos.x + 66, cy, { color: SEMANTIC.rarity[cmp.rarity] });
      }
    } else {
      const ep = panel(ctx, 326, 40, 200, 40, {});
      drawText(ctx, 'Empty slot', ep.x, ep.y + 4, { color: R.steel[2] });
    }
    const hints: Array<[string, string]> = [['confirm', this.list.index < 3 ? 'Unequip' : 'Equip']];
    if (this.list.index >= 3 && it) hints.push(['alt', 'Discard']);
    hints.push(['back', 'Close']);
    footer(ctx, this.device, hints);
  }
}

// ---------------------------------------------------------------- shop

export class ShopScreen extends Screen<ShopView> {
  readonly id = 'shop' as const;
  override opaque = true;
  tab = 0;
  list = new ScrollList(0, 9);
  rects: Rect[] = [];
  tabRects: Rect[] = [];
  device: Device = 'kbm';
  denyT = 99;
  get wallet(): Cost { return { scrap: this.view.scrap, ash: this.view.ash, core: this.view.cores }; }
  entries() {
    return this.tab === 0
      ? this.view.stock.map((e) => ({ item: e.item, price: e.price, cur: e.currency, sold: !!e.soldOut }))
      : this.view.sellables.map((i) => ({ item: i, price: i.sellPrice ?? 0, cur: 'scrap' as const, sold: false }));
  }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.denyT += dt;
    this.list.focusT += dt;
    if (nav.tabL || nav.tabR) { this.tab = 1 - this.tab; this.list.index = 0; this.sfx('ui_move'); }
    this.tabRects.forEach((r, i) => { if (nav.mouse.clicked && hit(r, nav.mouse.x, nav.mouse.y)) { this.tab = i; this.list.index = 0; } });
    const es = this.entries();
    this.list.setCount(es.length);
    const r = navList(this, this.list, nav, this.rects);
    const e = es[this.list.index];
    if (r === 'confirm' && e) {
      if (this.tab === 0) {
        if (e.sold || !canAfford({ [e.cur]: e.price }, this.wallet)) { this.sfx('ui_error'); this.denyT = 0; return; }
        this.emit({ type: 'shop.buy', uid: e.item.uid, price: e.price, currency: e.cur }); this.sfx('ui_buy');
      } else { this.emit({ type: 'shop.sell', uid: e.item.uid, price: e.price }); this.sfx('ui_buy'); }
    } else if (r === 'back') { this.sfx('ui_close'); this.close(); }
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    const v = this.view;
    screenChrome(ctx, 'QUARTERMASTER', k, { subtitle: v.merchant });
    walletRow(ctx, 628, 11, this.wallet);
    this.tabRects = tabs(ctx, 12, 38, ["Buy", "Sell"], this.tab).rects;
    const lp = panel(ctx, 12, 53, 300, 252, {});
    if (v.greeting) { drawWrapped(ctx, `{dim}${v.merchant}:{/} “${v.greeting}”`, lp.x, lp.y, lp.w, { color: R.bone[4] }); }
    const es = this.entries();
    const top = lp.y + 22;
    this.list.visible = 9;
    this.list.ensure();
    const [a, b] = this.list.range();
    this.rects = [];
    divider(ctx, lp.x, top - 4, lp.w);
    if (!es.length) drawText(ctx, this.tab === 0 ? 'Sold out. Come back after the next drop.' : 'Nothing to sell.', lp.x + 4, top + 6, { color: R.steel[2] });
    for (let i = a; i < b; i++) {
      const e = es[i];
      const y = top + (i - a) * 24;
      const r = { x: lp.x - 2, y, w: lp.w + 4, h: 22 };
      this.rects[i] = r;
      const f = i === this.list.index;
      listRow(ctx, r.x, r.y, r.w, r.h, '', { focused: f, ft: this.list.focusT });
      itemSlot(ctx, r.x + 10, y + 1, e.item, { t: this.t, dim: e.sold }, 20);
      drawText(ctx, e.item.name, r.x + 36, y + 3, { color: e.sold ? R.steel[1] : SEMANTIC.rarity[e.item.rarity] });
      rarityPips(ctx, r.x + 36, y + 13, e.item.rarity);
      drawText(ctx, RARITY_LABEL[e.item.rarity], r.x + 58, y + 12, { color: R.steel[2] });
      if (e.sold) drawText(ctx, 'SOLD', r.x + r.w - 8, y + 7, { align: 'right', color: R.steel[2], tracking: 1 });
      else costLine(ctx, r.x + r.w - 8, y + 7, { [e.cur]: e.price }, this.tab === 0 ? this.wallet : { scrap: 1e9, ash: 1e9, core: 1e9 }, 'right');
    }
    const e = es[this.list.index];
    if (e) {
      const eq = v.equipped?.[e.item.slot] ?? null;
      const affordable = this.tab === 1 || canAfford({ [e.cur]: e.price }, this.wallet);
      const w = 220;
      const h = itemCard(null, e.item, 0, 0, w, { compare: eq, price: { amount: e.price, currency: e.cur, affordable } });
      itemCard(ctx, e.item, 324, Math.min(53, 340 - h), w, { compare: eq, t: this.t, price: { amount: e.price, currency: e.cur, affordable, label: this.tab === 0 ? 'PRICE' : 'SELLS FOR' } });
      if (!affordable && this.tab === 0) {
        const need = e.price - ((this.wallet as Record<string, number>)[e.cur] ?? 0);
        drawText(ctx, `Need ${need} more`, 324 + w - 6, Math.min(53, 340 - h) + h + 4, { align: 'right', color: this.denyT < 0.4 && Math.floor(this.denyT * 16) % 2 ? R.bone[5] : COL.bad });
      }
    }
    footer(ctx, this.device, [['tabL', ''], ['tabR', 'Buy/Sell'], ['confirm', this.tab === 0 ? 'Buy' : 'Sell'], ['back', 'Leave']]);
    void hline; void sectionLabel;
  }
}

// ---------------------------------------------------------------- forge

const FORGE_TABS = ['Upgrade', 'Reforge', 'Salvage'];
export class SmithScreen extends Screen<SmithView> {
  readonly id = 'smith' as const;
  override opaque = true;
  tab = 0;
  list = new ScrollList(0, 10);
  rects: Rect[] = [];
  device: Device = 'kbm';
  get wallet(): Cost { return { scrap: this.view.scrap, ash: this.view.ash, core: this.view.cores }; }
  override update(dt: number, nav: UINav) {
    this.device = nav.device;
    this.list.focusT += dt;
    if (nav.tabL || nav.tabR) { this.tab = (this.tab + (nav.tabR ? 1 : 2)) % 3; this.sfx('ui_move'); }
    this.list.setCount(this.view.entries.length);
    const r = navList(this, this.list, nav, this.rects);
    const e = this.view.entries[this.list.index];
    if (r === 'confirm' && e) {
      const op = this.op(e);
      if (!op || !op.ok) { this.sfx('ui_error'); return; }
      this.emit({ type: (['smith.upgrade', 'smith.reforge', 'smith.salvage'] as const)[this.tab], uid: e.item.uid });
      this.sfx('ui_buy');
    } else if (r === 'back') { this.sfx('ui_close'); this.close(); }
  }
  op(e: SmithView['entries'][number]): { cost?: Cost; gain?: Cost; ok: boolean; why?: string } | null {
    if (this.tab === 0) { if (!e.upgrade) return { ok: false, why: 'Max level' }; return { cost: e.upgrade.cost, ok: canAfford(e.upgrade.cost, this.wallet) }; }
    if (this.tab === 1) { if (!e.reforge) return { ok: false, why: 'Cannot reforge' }; return { cost: e.reforge.cost, ok: canAfford(e.reforge.cost, this.wallet) }; }
    if (!e.salvage || e.equipped) return { ok: false, why: e.equipped ? 'Unequip first' : 'Cannot salvage' };
    return { gain: e.salvage.yield, ok: true };
  }
  draw(ctx: Ctx2D) {
    const k = this.enter();
    const v = this.view;
    screenChrome(ctx, 'FORGE', k, { subtitle: v.smith });
    walletRow(ctx, 628, 11, this.wallet);
    tabs(ctx, 12, 38, FORGE_TABS, this.tab);
    const lp = panel(ctx, 12, 53, 220, 252, {});
    this.rects = [];
    const [a, b] = this.list.range();
    for (let i = a; i < b; i++) {
      const e = v.entries[i];
      const y = lp.y + (i - a) * 24;
      const r = { x: lp.x - 2, y, w: lp.w + 4, h: 22 };
      this.rects[i] = r;
      listRow(ctx, r.x, r.y, r.w, r.h, '', { focused: i === this.list.index, ft: this.list.focusT });
      itemSlot(ctx, r.x + 10, y + 1, e.item, { t: this.t, equipped: e.equipped }, 20);
      drawText(ctx, e.item.name, r.x + 36, y + 3, { color: SEMANTIC.rarity[e.item.rarity] });
      drawText(ctx, `+${e.item.level}`, r.x + 36, y + 12, { color: R.ember[5] });
      const op = this.op(e);
      if (op?.cost) costLine(ctx, r.x + r.w - 8, y + 12, op.cost, this.wallet, 'right');
      else if (op?.gain) costLine(ctx, r.x + r.w - 8, y + 12, op.gain, { scrap: 1e9, ash: 1e9, core: 1e9 }, 'right');
      else if (op?.why) drawText(ctx, op.why, r.x + r.w - 8, y + 12, { align: 'right', color: R.steel[2] });
    }
    const e = v.entries[this.list.index];
    if (!e) return;
    const op = this.op(e)!;
    // preview: before → after cards
    if (this.tab === 0 && e.upgrade) {
      const w = 190;
      itemCard(ctx, e.item, 240, 53, w, { badge: 'NOW', t: this.t });
      drawText(ctx, '▶', 434, 100, { color: R.ember[5] });
      itemCard(ctx, e.upgrade.next, 442, 53, w, { compare: e.item, badge: 'AFTER', t: this.t });
    } else {
      itemCard(ctx, e.item, 240, 53, 220, { t: this.t });
      const p = panel(ctx, 468, 53, 160, 70, { title: FORGE_TABS[this.tab] });
      const txt = this.tab === 1 ? 'Rerolls every modifier. Base stats and level are kept.' : 'Breaks the item down. {bad}This cannot be undone.{/}';
      drawWrapped(ctx, txt, p.x, p.y, p.w, { color: R.bone[4] });
    }
    const by = 312;
    if (op.cost) { drawText(ctx, 'COST', 240, by, { color: R.steel[3], tracking: 1 }); costLine(ctx, 270, by, op.cost, this.wallet); }
    if (op.gain) { drawText(ctx, 'YIELD', 240, by, { color: R.steel[3], tracking: 1 }); costLine(ctx, 274, by, op.gain, { scrap: 1e9, ash: 1e9, core: 1e9 }); }
    if (!op.ok) drawText(ctx, op.why ?? 'Not enough materials', 628, by, { align: 'right', color: COL.bad });
    footer(ctx, this.device, [['tabL', ''], ['tabR', 'Mode'], ['confirm', FORGE_TABS[this.tab]], ['back', 'Leave']]);
  }
}
