/**
 * Augment offers: 3 choices weighted toward the paths the player already invests in,
 * honouring slot exclusivity, prerequisites (passive2/capstone/duo), no duplicates, and rerolls.
 */
import {
  AUGMENT_DEFS, AUGMENTS, SLOT_CATEGORIES, type AugmentDef, type AugmentRarity,
} from '../data/augments';
import { weightedPick, type Rng } from './rng';
import type { AugmentInstance, PathId, RunState } from './types';
import { PATHS } from './types';

export type OfferSource = 'room' | 'elite' | 'boss' | 'shrine' | 'start';

export interface AugmentOffer {
  augmentId: string;
  kind: 'new' | 'upgrade';
  /** level the augment will be at after choosing */
  level: number;
  /** current owned level (0 for new) */
  fromLevel: number;
  name: string;
  text: string;
  path: PathId;
  paths: PathId[];
  category: AugmentDef['category'];
  rarity: AugmentRarity;
}

/** Minimal run shape the offer logic needs. */
export type AugmentHolder = Pick<RunState, 'augments'> & Partial<Pick<RunState, 'lastOffer' | 'rerolls'>>;

export const OFFER_COUNT = 3;
export const MAX_SAME_PATH = 2;
const RARITY_WEIGHT: Record<AugmentRarity, number> = { common: 10, rare: 6, relic: 4 };
const UPGRADE_WEIGHT = 5;
const PATH_AFFINITY = 1.5;

export function pathCounts(augments: readonly AugmentInstance[]): Record<PathId, number> {
  const c = Object.fromEntries(PATHS.map((p) => [p, 0])) as Record<PathId, number>;
  for (const a of augments) {
    const def = AUGMENT_DEFS[a.id];
    if (def) for (const p of def.paths) c[p]++;
  }
  return c;
}

export function occupiedSlots(augments: readonly AugmentInstance[]): Set<string> {
  const s = new Set<string>();
  for (const a of augments) {
    const def = AUGMENT_DEFS[a.id];
    if (def && SLOT_CATEGORIES.includes(def.category)) s.add(def.category);
  }
  return s;
}

/** Can `def` be offered as a NEW augment given what is owned? */
export function isEligible(def: AugmentDef, owned: readonly AugmentInstance[]): boolean {
  if (owned.some((a) => a.id === def.id)) return false;
  if (SLOT_CATEGORIES.includes(def.category) && occupiedSlots(owned).has(def.category)) return false;
  const req = def.requires;
  if (!req) return true;
  const counts = pathCounts(owned);
  if (req.pathCount !== undefined && counts[def.path] < req.pathCount) return false;
  if (req.paths && req.paths.some((p) => counts[p] < 1)) return false;
  if (req.anyOf && !req.anyOf.some((id) => owned.some((a) => a.id === id))) return false;
  return true;
}

function makeOffer(def: AugmentDef, fromLevel: number): AugmentOffer {
  const level = fromLevel + 1;
  return {
    augmentId: def.id,
    kind: fromLevel === 0 ? 'new' : 'upgrade',
    level,
    fromLevel,
    name: def.name,
    text: def.levels[level - 1].text,
    path: def.path,
    paths: def.paths,
    category: def.category,
    rarity: def.rarity,
  };
}

interface Candidate { def: AugmentDef; fromLevel: number; weight: number }

function candidates(holder: AugmentHolder, source: OfferSource): Candidate[] {
  const owned = holder.augments;
  const counts = pathCounts(owned);
  const out: Candidate[] = [];
  for (const def of AUGMENTS) {
    if (source === 'start' && !(SLOT_CATEGORIES.includes(def.category) && def.rarity === 'common')) continue;
    if (!isEligible(def, owned)) continue;
    let w = RARITY_WEIGHT[def.rarity];
    const invest = Math.max(...def.paths.map((p) => counts[p]));
    w *= 1 + PATH_AFFINITY * invest;
    if (def.category === 'duo') w *= 2.5;
    if (def.category === 'capstone') w *= 2;
    if (source === 'elite' && def.rarity !== 'common') w *= 2;
    if (source === 'boss' && def.rarity === 'common') w *= 0.25;
    out.push({ def, fromLevel: 0, weight: w });
  }
  if (source !== 'start') {
    for (const a of owned) {
      const def = AUGMENT_DEFS[a.id];
      if (!def || a.level >= def.levels.length) continue;
      const w = UPGRADE_WEIGHT * (source === 'shrine' ? 3 : 1);
      out.push({ def, fromLevel: a.level, weight: w });
    }
  }
  return out;
}

/**
 * Offer up to `count` (default 3) augments. Guarantees:
 *  - no augment appears twice; owned augments only appear as upgrades
 *  - slot categories (light/heavy/special/dash) already filled are not offered as new
 *  - prerequisites met (rare passives need 1 in path, capstones 3, duos 1 in each path)
 *  - at most 2 choices share a primary path (relaxed only if the pool is too small)
 *  - 'start' offers 3 slot augments from 3 different paths
 *  - 'boss' includes at least one relic-rarity choice when any is eligible
 *  - `exclude` ids are avoided when enough alternatives exist (used by reroll)
 */
export function offerAugments(
  run: AugmentHolder, rng: Rng, source: OfferSource = 'room',
  opts: { count?: number; exclude?: readonly string[] } = {},
): AugmentOffer[] {
  const count = opts.count ?? OFFER_COUNT;
  let pool = candidates(run, source);
  const excl = new Set(opts.exclude ?? []);
  if (excl.size) {
    const filtered = pool.filter((c) => !excl.has(c.def.id));
    if (new Set(filtered.map((c) => c.def.id)).size >= count) pool = filtered;
  }
  const chosen: Candidate[] = [];
  const maxSame = source === 'start' ? 1 : MAX_SAME_PATH;

  if (source === 'boss') {
    const relics = pool.filter((c) => c.def.rarity === 'relic');
    const r = weightedPick(rng, relics, (c) => c.weight);
    if (r) chosen.push(r);
  }

  const pickOne = (strict: boolean): boolean => {
    const taken = new Set(chosen.map((c) => c.def.id));
    const perPath: Record<string, number> = {};
    for (const c of chosen) perPath[c.def.path] = (perPath[c.def.path] ?? 0) + 1;
    const avail = pool.filter((c) => !taken.has(c.def.id) && (!strict || (perPath[c.def.path] ?? 0) < maxSame));
    const c = weightedPick(rng, avail, (x) => x.weight);
    if (!c) return false;
    chosen.push(c);
    return true;
  };
  while (chosen.length < count && pickOne(true));
  while (chosen.length < count && pickOne(false));
  return chosen.map((c) => makeOffer(c.def, c.fromLevel));
}

/** Apply a chosen offer. Returns a new augments array (pure). */
export function applyAugment(augments: readonly AugmentInstance[], offer: Pick<AugmentOffer, 'augmentId' | 'level'>): AugmentInstance[] {
  const i = augments.findIndex((a) => a.id === offer.augmentId);
  if (i >= 0) return augments.map((a, j) => (j === i ? { ...a, level: offer.level } : a));
  return [...augments, { id: offer.augmentId, level: offer.level }];
}

/** Choose an offer on a run (pure; clears lastOffer). */
export function chooseAugment<T extends AugmentHolder>(run: T, offer: AugmentOffer): T {
  return { ...run, augments: applyAugment(run.augments, offer), lastOffer: undefined };
}

/** Make an offer and remember it on the run (so a reroll can avoid repeating it). */
export function presentOffer<T extends AugmentHolder>(run: T, rng: Rng, source: OfferSource = 'room'): { run: T; offers: AugmentOffer[] } {
  const offers = offerAugments(run, rng, source);
  return { run: { ...run, lastOffer: offers.map((o) => o.augmentId) }, offers };
}

/** Spend a reroll: new offer avoiding the last one. Returns null when no rerolls remain. */
export function rerollAugments<T extends AugmentHolder>(
  run: T, rng: Rng, source: OfferSource = 'room',
): { run: T; offers: AugmentOffer[] } | null {
  if ((run.rerolls ?? 0) <= 0) return null;
  const offers = offerAugments(run, rng, source, { exclude: run.lastOffer });
  return { run: { ...run, rerolls: (run.rerolls ?? 0) - 1, lastOffer: offers.map((o) => o.augmentId) }, offers };
}

/** Which duo augments are currently unlocked by path investment (UI hint). */
export function availableDuos(augments: readonly AugmentInstance[]): AugmentDef[] {
  return AUGMENTS.filter((d) => d.category === 'duo' && isEligible(d, augments));
}

/** Path investment summary for the HUD/build screen. */
export function buildSummary(augments: readonly AugmentInstance[]): Array<{ path: PathId; count: number }> {
  const c = pathCounts(augments);
  return PATHS.map((p) => ({ path: p, count: c[p] })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
}
