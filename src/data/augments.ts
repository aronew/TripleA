/**
 * Run augments: 5 build paths × 8 (incl. a vent slot) + 8 duo augments.
 *
 * Categories `light | heavy | special | dash | vent` are exclusive SLOTS: a run holds at most one augment per slot
 * (across all paths). `passive`, `capstone` and `duo` are unslotted.
 * Each level fully describes the augment at that level (levels do not stack; the owned level replaces).
 * TriggerEffect params are documented in docs/agents/systems.md ("TriggerEffect executor params").
 */
import type { PathId, StatChange, TriggerEffect } from '../systems/types';

export type AugmentCategory = 'light' | 'heavy' | 'special' | 'dash' | 'vent' | 'passive' | 'capstone' | 'duo';
export const SLOT_CATEGORIES: readonly AugmentCategory[] = ['light', 'heavy', 'special', 'dash', 'vent'];
export type AugmentRarity = 'common' | 'rare' | 'relic';

/** Trigger as authored (params may contain undefined from literal unions; stripped by collectTriggers). */
export type AugmentTrigger = Omit<TriggerEffect, 'params'> & { params: Record<string, number | string | undefined> };

export interface AugmentLevel {
  text: string;
  stats: StatChange[];
  triggers: AugmentTrigger[];
}

export interface AugmentRequirement {
  /** min distinct augments owned in this augment's own path */
  pathCount?: number;
  /** min distinct augments owned in EACH listed path (duos) */
  paths?: PathId[];
  /** owns at least one of these augment ids */
  anyOf?: string[];
}

export interface AugmentDef {
  id: string;
  name: string;
  /** primary path (duos: first path) */
  path: PathId;
  /** all paths this counts toward (duos: two) */
  paths: PathId[];
  category: AugmentCategory;
  rarity: AugmentRarity;
  flavor: string;
  levels: AugmentLevel[];
  requires?: AugmentRequirement;
}

export const PATH_INFO: Record<PathId, { name: string; status: string; color: string; blurb: string }> = {
  cinder: { name: 'Cinder', status: 'burn', color: '#ff8a3d', blurb: 'Stack Burn, then make it spread and detonate.' },
  arc: { name: 'Arc', status: 'shock', color: '#5fe6ff', blurb: 'Build Shock, stun, and chain lightning through crowds.' },
  rend: { name: 'Rend', status: 'rend', color: '#e0324a', blurb: 'Crit, open wounds, and execute the marked.' },
  gravity: { name: 'Gravity', status: 'slow', color: '#9a6bff', blurb: 'Slow, pull and crush enemies into one place.' },
  bulwark: { name: 'Bulwark', status: 'shield', color: '#e8d27a', blurb: 'Shield up, take the hit, and punish it.' },
};

type L = 1 | 2 | 3;
const by = <T>(l: L, a: T, b: T, c: T): T => (l === 1 ? a : l === 2 ? b : c);
const pct = (v: number) => `${Math.round(v * 100)}%`;

function aug(
  id: string, name: string, path: PathId, category: AugmentCategory, rarity: AugmentRarity, flavor: string,
  level: (l: L) => AugmentLevel, opts: { maxLevel?: number; requires?: AugmentRequirement; paths?: PathId[] } = {},
): AugmentDef {
  const max = opts.maxLevel ?? 3;
  const levels: AugmentLevel[] = [];
  for (let i = 1; i <= max; i++) levels.push(level(i as L));
  return { id, name, path, paths: opts.paths ?? [path], category, rarity, flavor, levels, requires: opts.requires };
}

const ANY_PATH = (n: number): AugmentRequirement => ({ pathCount: n });

// ---------------------------------------------------------------- CINDER (burn)
const CINDER: AugmentDef[] = [
  aug('cinder_light', 'Kindled Edge', 'cinder', 'light', 'common', 'Every cut leaves a coal behind.', (l) => {
    const c = by(l, 0.35, 0.5, 0.65);
    return { text: `Primary hits have ${pct(c)} chance to apply 1 Burn.`, stats: [],
      triggers: [{ on: 'light', effect: 'applyStatus', chance: c, params: { status: 'burn', stacks: 1, target: 'target' } }] };
  }),
  aug('cinder_heavy', 'Crucible Swing', 'cinder', 'heavy', 'common', 'Swing like you are pouring molten steel.', (l) => {
    const s = by(l, 2, 3, 3);
    const d = by(l, 0.1, 0.15, 0.25);
    return { text: `Alt-fire hits apply ${s} Burn. +${pct(d)} Alt-Fire Damage.`,
      stats: [{ stat: 'heavyMult', op: 'inc', value: d }],
      triggers: [{ on: 'heavy', effect: 'applyStatus', params: { status: 'burn', stacks: s, target: 'target' } }] };
  }),
  aug('cinder_special', 'Pyre Wave', 'cinder', 'special', 'common', 'The wave remembers every fire it has touched.', (l) => {
    const d = by(l, 0.6, 0.8, 1.0);
    return { text: `Core abilities explode on impact for ${pct(d)} damage, applying 2 Burn.`, stats: [],
      triggers: [{ on: 'special', effect: 'explode',
        params: { damage: d, radius: 48, damageType: 'fire', at: 'target', status: 'burn', stacks: 2 } }] };
  }),
  aug('cinder_dash', 'Ash Trail', 'cinder', 'dash', 'common', 'Leave the floor burning behind you.', (l) => {
    const s = by(l, 1, 2, 3);
    return { text: `Dashing through enemies applies ${s} Burn.`, stats: [],
      triggers: [{ on: 'dash', effect: 'applyStatus', params: { status: 'burn', stacks: s, target: 'path' } }] };
  }),
  aug('cinder_banked', 'Banked Coals', 'cinder', 'passive', 'common', 'A slow fire is still a fire.', (l) => {
    const c = by(l, 0.08, 0.12, 0.16);
    const p = by(l, 0.1, 0.15, 0.2);
    return { text: `+${pct(c)} Burn Chance. +${pct(p)} Status Potency.`, triggers: [],
      stats: [{ stat: 'statusChance.burn', op: 'flat', value: c }, { stat: 'statusPower', op: 'inc', value: p }] };
  }),
  aug('cinder_wildfire', 'Wildfire', 'cinder', 'passive', 'rare', 'Ashkar burned for a thousand years. It learned how.', (l) => {
    const s = by(l, 2, 3, 4);
    return { text: `Killing a Burning enemy spreads ${s} Burn to foes nearby.`, stats: [],
      triggers: [{ on: 'kill', effect: 'applyStatus',
        params: { status: 'burn', stacks: s, target: 'area', radius: 64, requireStatus: 'burn' } }] };
  }, { requires: ANY_PATH(1) }),
  aug('cinder_capstone', 'Heart of the Pyre', 'cinder', 'capstone', 'relic', 'You are the foundry now.', (l) => {
    const d = by(l, 0.25, 0.32, 0.4);
    return { text: `Alt-fire hits detonate Burn: ${pct(d)} damage per stack around the target. +20% Status Potency.`,
      stats: [{ stat: 'statusPower', op: 'inc', value: 0.2 }],
      triggers: [{ on: 'heavy', effect: 'detonateStatus',
        params: { status: 'burn', damagePerStack: d, radius: 44, consume: 1, damageType: 'fire' } }] };
  }, { maxLevel: 2, requires: ANY_PATH(3) }),
];

// ---------------------------------------------------------------- ARC (shock)
const ARC: AugmentDef[] = [
  aug('arc_light', 'Static Lash', 'arc', 'light', 'common', 'Each strike leaves the air tasting of copper.', (l) => {
    const c = by(l, 0.3, 0.45, 0.6);
    return { text: `Primary hits have ${pct(c)} chance to apply Shock.`, stats: [],
      triggers: [{ on: 'light', effect: 'applyStatus', chance: c, params: { status: 'shock', stacks: 1, target: 'target' } }] };
  }),
  aug('arc_heavy', 'Thunderhead', 'arc', 'heavy', 'common', 'The heavy blow is only the first note.', (l) => {
    const j = by(l, 2, 3, 4);
    return { text: `Alt-fire hits chain lightning to ${j} enemies for 35% damage.`, stats: [],
      triggers: [{ on: 'heavy', effect: 'chain',
        params: { jumps: j, damage: 0.35, range: 80, damageType: 'arc', status: 'shock' } }] };
  }),
  aug('arc_special', 'Storm Sigil', 'arc', 'special', 'common', 'Draw the sigil once. The storm does the rest.', (l) => {
    const d = by(l, 0.5, 0.7, 0.9);
    return { text: `Core abilities release a shockwave for ${pct(d)} damage that Shocks.`, stats: [],
      triggers: [{ on: 'special', effect: 'shockwave',
        params: { damage: d, radius: 72, knockback: 80, damageType: 'arc', status: 'shock', stacks: 2 } }] };
  }),
  aug('arc_dash', 'Ion Slip', 'arc', 'dash', 'common', 'Step through the gap between two sparks.', (l) => {
    const j = by(l, 2, 3, 4);
    return { text: `Ending a dash fires lightning at ${j} nearby enemies.`, stats: [],
      triggers: [{ on: 'dashEnd', effect: 'chain', cooldown: 0.5,
        params: { jumps: j, damage: 0.3, range: 96, damageType: 'arc', status: 'shock', from: 'self' } }] };
  }),
  aug('arc_lattice', 'Conductive Lattice', 'arc', 'passive', 'common', 'Your nerves are wired a little differently now.', (l) => {
    const c = by(l, 0.08, 0.12, 0.16);
    const a = by(l, 0.04, 0.06, 0.08);
    return { text: `+${pct(c)} Shock Chance. +${pct(a)} Attack Speed.`, triggers: [],
      stats: [{ stat: 'statusChance.shock', op: 'flat', value: c }, { stat: 'attackSpeed', op: 'inc', value: a }] };
  }),
  aug('arc_overcurrent', 'Overcurrent', 'arc', 'passive', 'rare', 'Surplus current has to go somewhere.', (l) => {
    const e = by(l, 4, 6, 8);
    return { text: `Shocking an enemy grants ${e} Ember.`, stats: [],
      triggers: [{ on: 'statusApplied', effect: 'gainEmber', cooldown: 0.2, params: { amount: e, ifApplied: 'shock' } }] };
  }, { requires: ANY_PATH(1) }),
  aug('arc_capstone', 'Choir of Wires', 'arc', 'capstone', 'relic', 'The Choir Engine sang like this, once.', (l) => {
    const c = by(l, 0.25, 0.35, 0.35);
    return { text: `Hits on Shocked enemies have ${pct(c)} chance to chain to 3 foes.`,
      stats: [{ stat: 'statusChance.shock', op: 'flat', value: 0.1 }],
      triggers: [{ on: 'hit', effect: 'chain', chance: c,
        params: { jumps: 3, damage: 0.35, range: 80, damageType: 'arc', requireStatus: 'shock' } }] };
  }, { maxLevel: 2, requires: ANY_PATH(3) }),
];

// ---------------------------------------------------------------- REND (crit / bleed)
const REND: AugmentDef[] = [
  aug('rend_light', 'Thousand Cuts', 'rend', 'light', 'common', 'None of them fatal. All of them together.', (l) => {
    const s = by(l, 1, 1, 2);
    const c = by(l, 0.02, 0.04, 0.05);
    return { text: `Primary crits apply ${s} Rend. +${pct(c)} Crit Chance.`,
      stats: [{ stat: 'critChance', op: 'flat', value: c }],
      triggers: [{ on: 'crit', effect: 'applyStatus', params: { status: 'rend', stacks: s, target: 'target', attack: 'light' } }] };
  }),
  aug('rend_heavy', 'Opening Wound', 'rend', 'heavy', 'common', 'Find the seam. Widen it.', (l) => {
    const s = by(l, 2, 2, 3);
    const m = by(l, 0.15, 0.25, 0.35);
    return { text: `Alt-fire hits apply ${s} Rend. +${pct(m)} Crit Damage.`,
      stats: [{ stat: 'critMult', op: 'flat', value: m }],
      triggers: [{ on: 'heavy', effect: 'applyStatus', params: { status: 'rend', stacks: s, target: 'target' } }] };
  }),
  aug('rend_special', 'Red Rite', 'rend', 'special', 'common', 'A ritual older than the station.', (l) => {
    const c = by(l, 0.25, 0.35, 0.5);
    return { text: `Core abilities grant +${pct(c)} Crit Chance for 3s.`, stats: [],
      triggers: [{ on: 'special', effect: 'damageBuff', params: { stat: 'critChance', mult: c, duration: 3 } }] };
  }),
  aug('rend_dash', "Hunter's Feint", 'rend', 'dash', 'common', 'They see you leave. They never see you return.', (l) => {
    const m = by(l, 0.3, 0.45, 0.6);
    return { text: `Your first hit within 1s of a dash deals +${pct(m)} damage and always crits.`, stats: [],
      triggers: [{ on: 'dash', effect: 'damageBuff',
        params: { stat: 'all', mult: m, duration: 1, charges: 1, forceCrit: 1 } }] };
  }),
  aug('rend_keen', 'Keen Eye', 'rend', 'passive', 'common', 'Every armour has a flaw. You were born seeing them.', (l) => {
    const c = by(l, 0.04, 0.06, 0.08);
    const m = by(l, 0.1, 0.15, 0.2);
    return { text: `+${pct(c)} Crit Chance. +${pct(m)} Crit Damage.`, triggers: [],
      stats: [{ stat: 'critChance', op: 'flat', value: c }, { stat: 'critMult', op: 'flat', value: m }] };
  }),
  aug('rend_bloodletting', 'Bloodletting', 'rend', 'passive', 'rare', 'Take back what the dark took from you.', (l) => {
    const h = by(l, 1, 2, 3);
    return { text: `Critical hits heal ${h} HP (0.5s cooldown).`, stats: [],
      triggers: [{ on: 'crit', effect: 'heal', cooldown: 0.5, params: { amount: h } }] };
  }, { requires: ANY_PATH(1) }),
  aug('rend_capstone', 'Crimson Verdict', 'rend', 'capstone', 'relic', 'Judgement, delivered in the only language left.', (l) => {
    const d = by(l, 0.4, 0.55, 0.55);
    return { text: `Crits detonate Rend: ${pct(d)} damage per stack in a small burst.`,
      stats: [{ stat: 'critMult', op: 'flat', value: 0.15 }],
      triggers: [{ on: 'crit', effect: 'detonateStatus',
        params: { status: 'rend', damagePerStack: d, radius: 32, consume: 1, damageType: 'physical' } }] };
  }, { maxLevel: 2, requires: ANY_PATH(3) }),
];

// ---------------------------------------------------------------- GRAVITY (slow / pull)
const GRAVITY: AugmentDef[] = [
  aug('gravity_light', 'Weighted Strikes', 'gravity', 'light', 'common', 'Each blow carries the mass of a dead star.', (l) => {
    const c = by(l, 0.3, 0.45, 0.6);
    return { text: `Primary hits have ${pct(c)} chance to apply Slow.`, stats: [],
      triggers: [{ on: 'light', effect: 'applyStatus', chance: c, params: { status: 'slow', stacks: 1, target: 'target' } }] };
  }),
  aug('gravity_heavy', 'Collapse', 'gravity', 'heavy', 'common', 'Everything falls toward you eventually.', (l) => {
    const r = by(l, 64, 80, 96);
    return { text: `Alt-fire hits pull enemies within ${r}px toward the target and Slow them.`, stats: [],
      triggers: [{ on: 'heavy', effect: 'shockwave', cooldown: 0.4,
        params: { damage: 0.2, radius: r, knockback: -200, at: 'target', status: 'slow', stacks: 1 } }] };
  }),
  aug('gravity_special', 'Singularity', 'gravity', 'special', 'common', 'A pinhole in the world, briefly.', (l) => {
    const d = by(l, 0.4, 0.6, 0.8);
    return { text: `Core abilities create a gravity well that pulls, Slows and deals ${pct(d)} damage.`, stats: [],
      triggers: [{ on: 'special', effect: 'shockwave',
        params: { damage: d, radius: 96, knockback: -260, at: 'target', status: 'slow', stacks: 2, duration: 1.5 } }] };
  }),
  aug('gravity_dash', 'Event Step', 'gravity', 'dash', 'common', 'Where you land, the floor sags.', (l) => {
    const s = by(l, 1, 2, 2);
    const r = by(l, 56, 64, 80);
    return { text: `Ending a dash Slows enemies within ${r}px (${s} stacks).`, stats: [],
      triggers: [{ on: 'dashEnd', effect: 'applyStatus', params: { status: 'slow', stacks: s, target: 'area', radius: r } }] };
  }),
  aug('gravity_dense', 'Dense Core', 'gravity', 'passive', 'common', 'Heavier inside than out.', (l) => {
    const c = by(l, 0.08, 0.12, 0.16);
    const a = by(l, 0.02, 0.03, 0.05);
    return { text: `+${pct(c)} Slow Chance. +${pct(a)} Armor.`, triggers: [],
      stats: [{ stat: 'statusChance.slow', op: 'flat', value: c }, { stat: 'armor', op: 'flat', value: a }] };
  }),
  aug('gravity_tidallock', 'Tidal Lock', 'gravity', 'passive', 'rare', 'Once caught, nothing turns away.', (l) => {
    const m = by(l, 0.15, 0.22, 0.3);
    return { text: `Hits against Slowed enemies deal +${pct(m)} damage.`, stats: [],
      triggers: [{ on: 'hit', effect: 'damageBuff', params: { stat: 'all', mult: m, duration: 0, requireStatus: 'slow' } }] };
  }, { requires: ANY_PATH(1) }),
  aug('gravity_capstone', 'Gravemind Orbit', 'gravity', 'capstone', 'relic', 'You become a small, hungry moon.', (l) => {
    const d = by(l, 0.6, 0.85, 0.85);
    return { text: `Killing a Slowed enemy implodes it, pulling foes in for ${pct(d)} damage.`,
      stats: [{ stat: 'statusPower', op: 'inc', value: 0.15 }],
      triggers: [{ on: 'kill', effect: 'shockwave',
        params: { damage: d, radius: 88, knockback: -240, status: 'slow', stacks: 2, requireStatus: 'slow' } }] };
  }, { maxLevel: 2, requires: ANY_PATH(3) }),
];

// ---------------------------------------------------------------- BULWARK (shields / counter)
const BULWARK: AugmentDef[] = [
  aug('bulwark_light', 'Riposte Rhythm', 'bulwark', 'light', 'common', 'Strike, and let the strike defend you.', (l) => {
    const a = by(l, 3, 4, 5);
    return { text: `Primary hits grant ${a} Shield (max ${a * 5}).`, stats: [],
      triggers: [{ on: 'light', effect: 'shield', cooldown: 0.3, params: { amount: a, duration: 5, max: a * 5 } }] };
  }),
  aug('bulwark_heavy', 'Bastion Blow', 'bulwark', 'heavy', 'common', 'The best wall is one that hits back.', (l) => {
    const a = by(l, 8, 12, 16);
    return { text: `Alt-fire hits grant ${a} Shield and knock enemies back.`, stats: [],
      triggers: [{ on: 'heavy', effect: 'shield', cooldown: 0.5, params: { amount: a, duration: 6, max: a * 3 } }] };
  }),
  aug('bulwark_special', 'Aegis Pulse', 'bulwark', 'special', 'common', 'The station\'s old shield-tech, bound to your wrist.', (l) => {
    const a = by(l, 15, 22, 30);
    return { text: `Core abilities grant ${a} Shield and repel nearby enemies.`, stats: [],
      triggers: [
        { on: 'special', effect: 'shield', params: { amount: a, duration: 6, max: a * 2 } },
        { on: 'special', effect: 'shockwave', params: { damage: 0.2, radius: 56, knockback: 220 } },
      ] };
  }),
  aug('bulwark_dash', 'Parry Step', 'bulwark', 'dash', 'common', 'Meet the blow. Then be somewhere else.', (l) => {
    const d = by(l, 0.6, 0.9, 1.2);
    return { text: `Perfect dodges release a counter-shockwave for ${pct(d)} damage and grant 10 Shield.`, stats: [],
      triggers: [
        { on: 'perfectDodge', effect: 'shockwave', params: { damage: d, radius: 64, knockback: 200 } },
        { on: 'perfectDodge', effect: 'shield', params: { amount: 10, duration: 5, max: 30 } },
      ] };
  }),
  aug('bulwark_plated', 'Plated Soul', 'bulwark', 'passive', 'common', 'Rivets where the heart used to flutter.', (l) => {
    const h = by(l, 15, 25, 35);
    const a = by(l, 0.03, 0.04, 0.06);
    return { text: `+${h} Max HP. +${pct(a)} Armor.`, triggers: [],
      stats: [{ stat: 'maxHp', op: 'flat', value: h }, { stat: 'armor', op: 'flat', value: a }] };
  }),
  aug('bulwark_retribution', 'Retribution', 'bulwark', 'passive', 'rare', 'Every wound is owed back, with interest.', (l) => {
    const d = by(l, 0.5, 0.75, 1.0);
    return { text: `Taking damage releases a shockwave for ${pct(d)} damage (3s cooldown).`, stats: [],
      triggers: [{ on: 'damaged', effect: 'shockwave', cooldown: 3, params: { damage: d, radius: 64, knockback: 180 } }] };
  }, { requires: ANY_PATH(1) }),
  aug('bulwark_capstone', 'Unbroken Vow', 'bulwark', 'capstone', 'relic', 'You swore you would come home. You will.', (l) => {
    const m = by(l, 0.25, 0.35, 0.35);
    return { text: `While Shielded, deal +${pct(m)} damage. Clearing a room grants 25 Shield.`,
      stats: [{ stat: 'maxHp', op: 'flat', value: 10 }],
      triggers: [
        { on: 'hit', effect: 'damageBuff', params: { stat: 'all', mult: m, duration: 0, requireShield: 1 } },
        { on: 'roomClear', effect: 'shield', params: { amount: 25, duration: 20, max: 50 } },
      ] };
  }, { maxLevel: 2, requires: ANY_PATH(3) }),
];


// ---------------------------------------------------------------- VENT slot (one per path): perfectVent / overheat hooks
const VENTS: AugmentDef[] = [
  aug('cinder_vent', 'Bellows Purge', 'cinder', 'vent', 'common', 'Open the valves. Let it all out at once.', (l) => {
    const s = by(l, 2, 3, 4);
    return { text: `Perfect vents blast a fire ring applying ${s} Burn. Overheating applies 1 Burn around you.`, stats: [],
      triggers: [
        { on: 'perfectVent', effect: 'shockwave', params: { damage: 0.4, radius: 64, knockback: 120, status: 'burn', stacks: s } },
        { on: 'overheat', effect: 'applyStatus', params: { status: 'burn', stacks: 1, target: 'area', radius: 56 } },
      ] };
  }),
  aug('arc_vent', 'Capacitor Dump', 'arc', 'vent', 'common', 'All that stored heat, converted to current.', (l) => {
    const j = by(l, 3, 4, 6);
    return { text: `Perfect vents discharge lightning into ${j} enemies.`, stats: [],
      triggers: [{ on: 'perfectVent', effect: 'chain', params: { jumps: j, damage: 0.5, range: 112, damageType: 'arc', status: 'shock', from: 'self' } }] };
  }),
  aug('rend_vent', 'Cold Focus', 'rend', 'vent', 'common', 'In the silence after the vent, every flaw is visible.', (l) => {
    const c = by(l, 0.2, 0.3, 0.4);
    return { text: `Perfect vents grant +${pct(c)} Crit Chance for 3s.`, stats: [],
      triggers: [{ on: 'perfectVent', effect: 'damageBuff', params: { stat: 'critChance', mult: c, duration: 3 } }] };
  }),
  aug('gravity_vent', 'Implosion Valve', 'gravity', 'vent', 'common', 'Vent inward, not outward.', (l) => {
    const r = by(l, 72, 88, 104);
    return { text: `Perfect vents pull enemies within ${r}px and Slow them.`, stats: [],
      triggers: [{ on: 'perfectVent', effect: 'shockwave', params: { damage: 0.2, radius: r, knockback: -220, status: 'slow', stacks: 2 } }] };
  }),
  aug('bulwark_vent', 'Heat Shield', 'bulwark', 'vent', 'common', 'Wear the waste heat like armour.', (l) => {
    const a = by(l, 12, 18, 25);
    return { text: `Perfect vents grant ${a} Shield. Overheating grants ${Math.round(a / 2)} Shield.`, stats: [],
      triggers: [
        { on: 'perfectVent', effect: 'shield', params: { amount: a, duration: 6, max: a * 2 } },
        { on: 'overheat', effect: 'shield', params: { amount: Math.round(a / 2), duration: 4, max: a * 2 } },
      ] };
  }),
];

// ---------------------------------------------------------------- DUOS
const duo = (
  id: string, name: string, a: PathId, b: PathId, flavor: string, level: (l: L) => AugmentLevel,
): AugmentDef => aug(id, name, a, 'duo', 'relic', flavor, level, { maxLevel: 2, paths: [a, b], requires: { paths: [a, b] } });

const DUOS: AugmentDef[] = [
  duo('duo_overload', 'Overload', 'cinder', 'arc', 'Fire and lightning were never meant to share a body.', (l) => {
    const d = by(l, 0.8, 1.1, 1.1);
    return { text: `Shocking a Burning enemy makes it explode for ${pct(d)} damage.`, stats: [],
      triggers: [{ on: 'statusApplied', effect: 'explode', cooldown: 0.3,
        params: { damage: d, radius: 52, damageType: 'fire', at: 'target', ifApplied: 'shock', requireStatus: 'burn' } }] };
  }),
  duo('duo_searing', 'Searing Wounds', 'cinder', 'rend', 'Cauterise nothing.', (l) => {
    const s = by(l, 2, 3, 3);
    return { text: `Critical hits apply ${s} Burn. +10% Status Potency.`,
      stats: [{ stat: 'statusPower', op: 'inc', value: 0.1 }],
      triggers: [{ on: 'crit', effect: 'applyStatus', params: { status: 'burn', stacks: s, target: 'target' } }] };
  }),
  duo('duo_fallenstar', 'Fallen Star', 'cinder', 'gravity', 'Pull them into the fire. Hold them there.', (l) => {
    const s = by(l, 1, 2, 2);
    return { text: `Applying Slow also applies ${s} Burn.`, stats: [],
      triggers: [{ on: 'statusApplied', effect: 'applyStatus',
        params: { status: 'burn', stacks: s, target: 'target', ifApplied: 'slow' } }] };
  }),
  duo('duo_hearthguard', 'Hearthguard', 'cinder', 'bulwark', 'The Last Ember keeps you warm. It keeps them burning.', (l) => {
    const s = by(l, 3, 4, 4);
    return { text: `While Shielded, enemies that hit you take ${s} Burn.`, stats: [],
      triggers: [{ on: 'damaged', effect: 'applyStatus',
        params: { status: 'burn', stacks: s, target: 'attacker', requireShield: 1 } }] };
  }),
  duo('duo_faraday', 'Faraday Aegis', 'arc', 'bulwark', 'A cage of current, inside out.', (l) => {
    const j = by(l, 3, 5, 5);
    return { text: `While Shielded, taking damage arcs lightning to ${j} enemies.`, stats: [],
      triggers: [{ on: 'damaged', effect: 'chain', cooldown: 1,
        params: { jumps: j, damage: 0.5, range: 96, damageType: 'arc', status: 'shock', from: 'self', requireShield: 1 } }] };
  }),
  duo('duo_splitsecond', 'Split Second', 'arc', 'rend', 'Faster than the nerve can carry pain.', (l) => {
    const j = by(l, 2, 3, 3);
    return { text: `Crits on Shocked enemies chain to ${j} foes and apply Rend.`, stats: [],
      triggers: [{ on: 'crit', effect: 'chain',
        params: { jumps: j, damage: 0.45, range: 80, damageType: 'arc', status: 'rend', requireStatus: 'shock' } }] };
  }),
  duo('duo_crushingdepths', 'Crushing Depths', 'gravity', 'rend', 'At this depth, every flaw gives way.', (l) => {
    const c = by(l, 0.2, 0.3, 0.3);
    return { text: `Hits on Slowed enemies gain +${pct(c)} Crit Chance.`, stats: [],
      triggers: [{ on: 'hit', effect: 'damageBuff', params: { stat: 'critChance', mult: c, duration: 0, requireStatus: 'slow' } }] };
  }),
  duo('duo_immovable', 'Immovable', 'gravity', 'bulwark', 'Let the world break against you.', (l) => {
    const a = by(l, 0.05, 0.08, 0.08);
    return { text: `+${pct(a)} Armor. Taking damage Slows enemies around you (2s cooldown).`,
      stats: [{ stat: 'armor', op: 'flat', value: a }],
      triggers: [{ on: 'damaged', effect: 'applyStatus', cooldown: 2,
        params: { status: 'slow', stacks: 2, target: 'area', radius: 72 } }] };
  }),
];

export const AUGMENTS: AugmentDef[] = [...CINDER, ...ARC, ...REND, ...GRAVITY, ...BULWARK, ...VENTS, ...DUOS];
export const AUGMENT_DEFS: Record<string, AugmentDef> = Object.fromEntries(AUGMENTS.map((a) => [a.id, a]));

export function getAugmentDef(id: string): AugmentDef {
  const a = AUGMENT_DEFS[id];
  if (!a) throw new Error(`unknown augment: ${id}`);
  return a;
}
