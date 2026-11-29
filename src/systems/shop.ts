/**
 * Maren's shop (Hangar; banked Scrap, rerolled each visit) and the in-run wandering merchant (run Scrap).
 */
import { itemLevelFor } from '../data/modifiers';
import { rollItem } from './items';
import { rarityWeights } from './loot';
import { merchantSlotsFor, shopSlotsFor } from './meta';
import { unlockedPlanets } from './progression';
import { weightedPick, type Rng } from './rng';
import type { ItemInstance, PlanetId, Rarity, RunState, SaveData } from './types';
import { RARITIES, rarityIndex } from './types';

export const RARITY_PRICE: Record<Rarity, number> = { common: 30, uncommon: 60, rare: 120, relic: 260, ascendant: 600 };
export const MERCHANT_MARKUP = 1.2;
export const FLASK_PRICE = 45;
export const SHOP_REROLL_BASE = 15;

/** Scrap price for an item: rarity base × (1 + 12%/ilvl above 1) × (1 + 15%/upgrade level). */
export function itemPrice(item: ItemInstance, markup = 1): number {
  const ilvl = item.ilvl ?? 1;
  return Math.round(RARITY_PRICE[item.rarity] * (1 + 0.12 * (ilvl - 1)) * (1 + 0.15 * item.level) * markup);
}

export interface ShopOffer {
  id: string;
  kind: 'item' | 'flask';
  item?: ItemInstance;
  price: number;
  sold: boolean;
}

export interface ShopStock {
  offers: ShopOffer[];
  rerollCost: number;
  rerolls: number;
}

function rollStockItem(rng: Rng, planet: PlanetId, floor: number, unlocks: readonly string[], minRarity: Rarity, luck = 0): ItemInstance {
  const w = rarityWeights({ planet, floor, luck }, { minRarity, source: 'shop' });
  w.ascendant = 0; // never sold
  const r = weightedPick(rng, RARITIES, (x) => w[x]) ?? minRarity;
  return rollItem(rng, { ilvl: itemLevelFor(planet, floor, 'shop'), rarity: r, unlocks });
}

/** Maren's stock: one guaranteed weapon, rarities rise with the deepest unlocked planet. */
export function rollShopStock(save: SaveData, rng: Rng): ShopStock {
  const planets = unlockedPlanets(save);
  const planet = planets[planets.length - 1];
  const n = shopSlotsFor(save.meta);
  const offers: ShopOffer[] = [];
  for (let i = 0; i < n; i++) {
    const item = rollStockItem(rng, planet, 1, save.unlocks, 'uncommon');
    if (i === 0 && item.slot !== 'weapon') {
      const w = rollItem(rng, { ilvl: item.ilvl ?? 1, rarity: item.rarity, slot: 'weapon', unlocks: save.unlocks });
      offers.push({ id: `s${i}`, kind: 'item', item: w, price: itemPrice(w), sold: false });
      continue;
    }
    offers.push({ id: `s${i}`, kind: 'item', item, price: itemPrice(item), sold: false });
  }
  return { offers, rerollCost: SHOP_REROLL_BASE, rerolls: 0 };
}

/** Wandering merchant in a shop room: items + a flask, priced in run Scrap with a markup. */
export function rollMerchantStock(run: RunState, meta: Record<string, number>, unlocks: readonly string[], rng: Rng): ShopStock {
  const n = merchantSlotsFor(meta);
  const offers: ShopOffer[] = [];
  for (let i = 0; i < n; i++) {
    const item = rollStockItem(rng, run.planet, run.floor, unlocks, i === 0 ? 'rare' : 'uncommon');
    offers.push({ id: `m${i}`, kind: 'item', item, price: itemPrice(item, MERCHANT_MARKUP), sold: false });
  }
  offers.push({ id: 'flask', kind: 'flask', price: FLASK_PRICE, sold: false });
  return { offers, rerollCost: SHOP_REROLL_BASE, rerolls: 0 };
}

export type PurchaseError = 'sold' | 'cantAfford' | 'unknown';

/** Generic purchase against a scrap balance. Caller places the item (pack/stash) or adds the flask. */
export function purchase(stock: ShopStock, offerId: string, scrap: number):
  | { ok: true; stock: ShopStock; scrap: number; offer: ShopOffer }
  | { ok: false; error: PurchaseError } {
  const o = stock.offers.find((x) => x.id === offerId);
  if (!o) return { ok: false, error: 'unknown' };
  if (o.sold) return { ok: false, error: 'sold' };
  if (scrap < o.price) return { ok: false, error: 'cantAfford' };
  return {
    ok: true, scrap: scrap - o.price, offer: o,
    stock: { ...stock, offers: stock.offers.map((x) => (x.id === offerId ? { ...x, sold: true } : x)) },
  };
}

/** Reroll unsold Maren stock; cost grows +10 per reroll this visit. */
export function rerollShop(save: SaveData, stock: ShopStock, rng: Rng):
  | { ok: true; save: SaveData; stock: ShopStock } | { ok: false; error: 'cantAfford' } {
  if (save.wallet.scrap < stock.rerollCost) return { ok: false, error: 'cantAfford' };
  const fresh = rollShopStock(save, rng);
  return {
    ok: true,
    save: { ...save, wallet: { ...save.wallet, scrap: save.wallet.scrap - stock.rerollCost } },
    stock: { ...fresh, rerolls: stock.rerolls + 1, rerollCost: stock.rerollCost + 10 },
  };
}

export { rarityIndex };
