/**
 * Item bases. `ItemInstance.baseId` keys into ITEM_BASES.
 * Weapons: `damage` and `speed` are relative to the archetype's baseline (1.0) and fold into
 * StatBlock.damageMult / attackSpeed as 'more' multipliers. The archetype decides the moveset.
 */
import type { ItemSlot, StatChange, WeaponArchetype } from '../systems/types';

export type ArmorWeight = 'light' | 'medium' | 'heavy';
export type CharmFocus = 'status' | 'crit' | 'dash' | 'ember';

export interface ItemBase {
  id: string;
  name: string;
  slot: ItemSlot;
  flavor: string;
  /** implicit stat changes, always present; positive values scale with ilvl and upgrade level */
  implicits: StatChange[];
  /** relative drop weight among bases of the same slot */
  dropWeight: number;
  /** meta unlock key required before this base can drop / be sold, e.g. 'weapon:glaive' */
  unlock?: string;
  // weapons
  archetype?: WeaponArchetype;
  damage?: number;
  speed?: number;
  gun?: GunProfile;
  /** visual tier 1..3 for the art layer (attachments / plate silhouette) */
  visualTier?: 1 | 2 | 3;
  // armor
  weight?: ArmorWeight;
  // charms
  focus?: CharmFocus;
}

/** Gun base values the combat engine reads via weaponInfo(); StatBlock firearm stats multiply these. */
export interface GunProfile {
  /** shots per second (primary) */
  fireRate: number;
  /** heat per primary shot */
  heatPerShot: number;
  /** spread half-angle in degrees */
  spread: number;
  /** projectile speed px/s (0 = hitscan beam) */
  projectileSpeed: number;
  /** pellets per shot */
  pellets: number;
  pierce: number;
}

const W = (
  id: string, name: string, archetype: WeaponArchetype, damage: number, speed: number,
  gun: GunProfile, implicits: StatChange[], flavor: string, tier: 1 | 2 | 3, dropWeight = 10,
): ItemBase => ({
  id, name, slot: 'weapon', archetype, damage, speed, gun, implicits, flavor, dropWeight, visualTier: tier,
  unlock: archetype === 'carbine' ? undefined : `weapon:${archetype}`,
});

const G = (fireRate: number, heatPerShot: number, spread: number, projectileSpeed: number, pellets = 1, pierce = 0): GunProfile =>
  ({ fireRate, heatPerShot, spread, projectileSpeed, pellets, pierce });

export const WEAPON_BASES: ItemBase[] = [
  // carbine — steady auto rifle (starter, always unlocked)
  W('carbine_ash', 'Ash Carbine', 'carbine', 1.0, 1.0, G(8, 6, 3, 420),
    [{ stat: 'heatCapacity', op: 'inc', value: 0.1 }],
    'Corporate recovery issue. The serial has been filed off, and so has the conscience.', 1, 12),
  W('carbine_gatewright', "Gatewright's Carbine", 'carbine', 1.08, 0.94, G(7, 6, 2, 460),
    [{ stat: 'lightMult', op: 'inc', value: 0.1 }],
    'Built by the crews who maintained the Circuit gates. It still hums at their frequency.', 2),
  W('carbine_tally', 'Tally Rifle', 'carbine', 0.92, 1.1, G(9.5, 5, 4, 420),
    [{ stat: 'critChance', op: 'flat', value: 0.04 }],
    'Someone notched every kill into the stock. There is no room left for more.', 3),
  // scatter — wide spread, knockback
  W('scatter_breach', 'Breach Scattergun', 'scatter', 1.0, 1.0, G(1.6, 18, 18, 360, 7),
    [{ stat: 'heavyMult', op: 'inc', value: 0.1 }],
    'Designed to open sealed transit doors. Works on most other things too.', 1),
  W('scatter_undertow', 'Undertow Scatter', 'scatter', 1.08, 0.92, G(1.4, 20, 22, 340, 8),
    [{ stat: 'statusChance.slow', op: 'flat', value: 0.08 }],
    'Fires weighted shot salvaged from Ulun\'s flooded pump-halls.', 2),
  W('scatter_choke', 'Chokebore', 'scatter', 0.95, 1.06, G(1.8, 16, 11, 400, 6),
    [{ stat: 'spread', op: 'inc', value: -0.15 }],
    'A tight pattern for those who still believe in aiming.', 3),
  // rail — slow semi-auto, high damage
  W('rail_lance', 'Lance Rail', 'rail', 1.0, 1.0, G(1.2, 22, 0.5, 0, 1, 1),
    [{ stat: 'critMult', op: 'flat', value: 0.15 }],
    'Patient. Accurate. Utterly without mercy.', 1),
  W('rail_longspine', 'Longspine', 'rail', 1.15, 0.88, G(1.0, 26, 0.3, 0, 1, 2),
    [{ stat: 'bossDamage', op: 'inc', value: 0.15 }],
    'Pulled from a gate-core defence turret. It wants something enormous in its sights.', 2),
  W('rail_needle', 'Needle Rail', 'rail', 0.9, 1.15, G(1.6, 18, 0.8, 0, 1, 1),
    [{ stat: 'pierce', op: 'flat', value: 1 }],
    'Fine enough to pass through three hearts and leave no mark.', 3),
  // launcher — arcing grenades that ignite
  W('launcher_cinder', 'Cinder Launcher', 'launcher', 1.0, 1.0, G(1.5, 20, 4, 220),
    [{ stat: 'statusChance.burn', op: 'flat', value: 0.1 }],
    'Lobs foundry slag wrapped in a prayer and a fuse.', 1),
  W('launcher_pyrebell', 'Pyrebell', 'launcher', 1.12, 0.9, G(1.2, 24, 5, 200),
    [{ stat: 'heavyMult', op: 'inc', value: 0.15 }],
    'Each shell rings once on the way out. The second ring is the explosion.', 2),
  W('launcher_mortar', 'Hearth Mortar', 'launcher', 0.95, 1.05, G(1.7, 18, 6, 240),
    [{ stat: 'statusPower', op: 'inc', value: 0.1 }],
    'Ship\'s-issue, from a time when the Last Ember had a full crew.', 3),
  // arc — chaining shock beam
  W('arc_projector', 'Arc Projector', 'arc', 1.0, 1.0, G(10, 4, 0, 0),
    [{ stat: 'statusChance.shock', op: 'flat', value: 0.08 }],
    'It hums a single note between bursts, the last word of a dead language.', 1),
  W('arc_choirwire', 'Choirwire Projector', 'arc', 0.9, 1.12, G(12, 3.5, 0, 0),
    [{ stat: 'coolRate', op: 'inc', value: 0.15 }],
    'Strung with filament pulled from the Choir Engine\'s outer voices.', 2),
  W('arc_relay', 'Gate Relay', 'arc', 1.1, 0.94, G(9, 5, 0, 0),
    [{ stat: 'emberGain', op: 'inc', value: 0.12 }],
    'A Circuit relay coil torn from its cradle. It still tries to route you somewhere.', 3),
  // blade — the melee Breaker (always carried; not a drop)
  W('breaker_sabre', 'Breaker Sabre', 'blade', 1.0, 1.0, G(0, 0, 0, 0),
    [{ stat: 'meleeMult', op: 'inc', value: 0.1 }],
    'Rook\'s close-quarters edge. The Ash Core warms it until it glows.', 1, 0),
];

const A = (
  id: string, name: string, weight: ArmorWeight, implicits: StatChange[], flavor: string, dropWeight = 10,
): ItemBase => ({ id, name, slot: 'armor', weight, implicits, flavor, dropWeight,
  visualTier: weight === 'light' ? 1 : weight === 'medium' ? 2 : 3 });

export const ARMOR_BASES: ItemBase[] = [
  A('coat_drifter', "Drifter's Mantle", 'light', [
    { stat: 'moveSpeed', op: 'inc', value: 0.08 },
    { stat: 'armor', op: 'flat', value: 0.02 },
  ], 'Patched from a hundred dead men\'s coats. Light enough to outrun all of them.', 12),
  A('coat_ashveil', 'Ashveil Wrap', 'light', [
    { stat: 'moveSpeed', op: 'inc', value: 0.06 },
    { stat: 'dashCooldown', op: 'inc', value: -0.08 },
  ], 'Woven from cinder-silk. It flickers out of the way before you do.'),
  A('coat_longcoat', "Hunter's Longcoat", 'medium', [
    { stat: 'armor', op: 'flat', value: 0.06 },
    { stat: 'maxHp', op: 'flat', value: 10 },
  ], 'The standard issue of a guild that no longer exists.'),
  A('coat_pyrepilgrim', 'Pyre-Pilgrim Coat', 'medium', [
    { stat: 'armor', op: 'flat', value: 0.05 },
    { stat: 'maxHp', op: 'flat', value: 5 },
    { stat: 'statusPower', op: 'inc', value: 0.06 },
  ], 'Pilgrims walked into the foundry fires wearing these. Some walked out.'),
  A('plate_foundry', 'Foundry Plating', 'heavy', [
    { stat: 'armor', op: 'flat', value: 0.12 },
    { stat: 'maxHp', op: 'flat', value: 20 },
    { stat: 'moveSpeed', op: 'inc', value: -0.08 },
  ], 'Riveted gate-steel. You will hear it before you feel anything.'),
  A('plate_reliquary', 'Reliquary Shell', 'heavy', [
    { stat: 'armor', op: 'flat', value: 0.15 },
    { stat: 'maxHp', op: 'flat', value: 10 },
    { stat: 'moveSpeed', op: 'inc', value: -0.1 },
    { stat: 'dashCooldown', op: 'inc', value: 0.08 },
  ], 'A saint\'s coffin, reshaped to hold the living. It does not approve.'),
];

const C = (
  id: string, name: string, focus: CharmFocus, implicits: StatChange[], flavor: string, dropWeight = 10,
): ItemBase => ({ id, name, slot: 'charm', focus, implicits, flavor, dropWeight });

export const CHARM_BASES: ItemBase[] = [
  C('charm_kindling', 'Kindling Locket', 'status', [{ stat: 'statusPower', op: 'inc', value: 0.12 }],
    'Inside: a single coal that has burned for nine hundred years.'),
  C('charm_hexknot', 'Hexknot', 'status', [
    { stat: 'statusChance.burn', op: 'flat', value: 0.03 },
    { stat: 'statusChance.shock', op: 'flat', value: 0.03 },
    { stat: 'statusChance.rend', op: 'flat', value: 0.03 },
    { stat: 'statusChance.slow', op: 'flat', value: 0.03 },
  ], 'Four cords, four curses, one very patient knot.'),
  C('charm_hawkeye', 'Hawk-Eye Lens', 'crit', [{ stat: 'critChance', op: 'flat', value: 0.05 }],
    'Ground from the eye of an orbital sentinel. It still looks for weak points.'),
  C('charm_redthread', 'Red Thread', 'crit', [{ stat: 'critMult', op: 'flat', value: 0.25 }],
    'Tie it around the wrist. Pull it tight when you mean it.'),
  C('charm_ashfeather', 'Ashfeather', 'dash', [{ stat: 'dashCooldown', op: 'inc', value: -0.12 }],
    'From a bird no one has seen alive. It falls upward, slowly.'),
  C('charm_cometbead', 'Comet Bead', 'dash', [
    { stat: 'moveSpeed', op: 'inc', value: 0.05 },
    { stat: 'dashCooldown', op: 'inc', value: -0.06 },
  ], 'A glass bead with a tail of light trapped inside.'),
  C('charm_heartcoal', 'Heartcoal', 'ember', [{ stat: 'emberGain', op: 'inc', value: 0.15 }],
    'Warm in the palm. Warmer near the dying.'),
  C('charm_censer', 'Little Censer', 'ember', [{ stat: 'emberMax', op: 'flat', value: 20 }],
    'A pilgrim\'s toy censer. The smoke inside never runs out.'),
];

export const ITEM_BASES: Record<string, ItemBase> = Object.fromEntries(
  [...WEAPON_BASES, ...ARMOR_BASES, ...CHARM_BASES].map((b) => [b.id, b]),
);

export const BASES_BY_SLOT: Record<ItemSlot, ItemBase[]> = {
  weapon: WEAPON_BASES,
  armor: ARMOR_BASES,
  charm: CHARM_BASES,
};

/** Starting kit for a fresh save. */
export const STARTER_KIT = { weapon: 'carbine_ash', armor: 'coat_drifter', charm: null as string | null };

export function getBase(id: string): ItemBase {
  const b = ITEM_BASES[id];
  if (!b) throw new Error(`unknown item base: ${id}`);
  return b;
}

// ---------------------------------------------------------------- blueprints (Old Cinder crafting)

export interface Blueprint {
  id: string;
  name: string;
  baseId: string;
  /** rarity the crafted item is rolled at */
  rarity: 'uncommon' | 'rare' | 'relic';
  cost: { ash: number; scrap?: number; cores?: number; materials: { slag?: number; filament?: number; emberglass?: number } };
  flavor: string;
}

export const BLUEPRINTS: Record<string, Blueprint> = Object.fromEntries(
  ([
    { id: 'bp_pilgrim_edge', name: "Tally Rifle Schematic", baseId: 'carbine_tally', rarity: 'rare',
      cost: { ash: 60, materials: { slag: 8, filament: 3 } }, flavor: 'Ilo found it pressed between two burnt hymnals.' },
    { id: 'bp_foundry_plating', name: 'Foundry Plating Pattern', baseId: 'plate_foundry', rarity: 'rare',
      cost: { ash: 50, materials: { slag: 12, filament: 2 } }, flavor: 'Stamped with the Saint\'s own seal.' },
    { id: 'bp_heartcoal', name: 'Heartcoal Setting', baseId: 'charm_heartcoal', rarity: 'rare',
      cost: { ash: 45, materials: { slag: 6, filament: 3 } }, flavor: 'How to cage a coal so it thanks you.' },
    { id: 'bp_anvil_kesh', name: 'Pyrebell Mould', baseId: 'launcher_pyrebell', rarity: 'relic',
      cost: { ash: 120, cores: 1, materials: { filament: 4, emberglass: 2 } }, flavor: 'The mould is heavier than the maul.' },
    { id: 'bp_undertow', name: 'Undertow Scatter Draft', baseId: 'scatter_undertow', rarity: 'rare',
      cost: { ash: 80, materials: { slag: 6, filament: 5 } }, flavor: 'Drawn in ink that is still wet, centuries on.' },
    { id: 'bp_choirwire', name: 'Choirwire Winding', baseId: 'arc_choirwire', rarity: 'relic',
      cost: { ash: 140, cores: 1, materials: { filament: 6, emberglass: 2 } }, flavor: 'Hum while you wind it. It helps.' },
    { id: 'bp_reliquary', name: 'Reliquary Shell Rite', baseId: 'plate_reliquary', rarity: 'relic',
      cost: { ash: 150, cores: 1, materials: { slag: 10, emberglass: 3 } }, flavor: 'Part blueprint, part funeral rite.' },
    { id: 'bp_gravetooth', name: 'Longspine Fitting', baseId: 'rail_longspine', rarity: 'relic',
      cost: { ash: 160, cores: 2, materials: { filament: 6, emberglass: 3 } }, flavor: 'Mind your fingers.' },
  ] as Blueprint[]).map((b) => [b.id, b]),
);
