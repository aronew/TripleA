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
  // armor
  weight?: ArmorWeight;
  // charms
  focus?: CharmFocus;
}

const W = (
  id: string, name: string, archetype: WeaponArchetype, damage: number, speed: number,
  implicits: StatChange[], flavor: string, dropWeight = 10,
): ItemBase => ({
  id, name, slot: 'weapon', archetype, damage, speed, implicits, flavor, dropWeight,
  unlock: archetype === 'blade' ? undefined : `weapon:${archetype}`,
});

export const WEAPON_BASES: ItemBase[] = [
  // blade — balanced
  W('sabre_ember', 'Ember Sabre', 'blade', 1.0, 1.0,
    [{ stat: 'specialMult', op: 'inc', value: 0.08 }],
    'A hunter\'s first blade. The edge still remembers the forge that birthed it.', 12),
  W('sabre_ashwake', 'Ashwake Sabre', 'blade', 1.1, 0.92,
    [{ stat: 'heavyMult', op: 'inc', value: 0.1 }],
    'Heavier at the tip, where the foundry-priests poured their last prayer.'),
  W('sabre_pilgrim', "Pilgrim's Edge", 'blade', 0.92, 1.1,
    [{ stat: 'critChance', op: 'flat', value: 0.04 }],
    'Thin as a vow and twice as easy to break. It never has.'),
  // glaive — reach
  W('glaive_tide', 'Tide Glaive', 'glaive', 1.0, 1.0,
    [{ stat: 'specialMult', op: 'inc', value: 0.1 }],
    'Its haft is cold even in Ashkar. Water remembers being an ocean.'),
  W('glaive_undertow', 'Undertow Glaive', 'glaive', 1.08, 0.94,
    [{ stat: 'statusChance.slow', op: 'flat', value: 0.08 }],
    'Every sweep drags a little of the world along behind it.'),
  W('glaive_lantern', 'Lanternreach', 'glaive', 0.95, 1.06,
    [{ stat: 'emberGain', op: 'inc', value: 0.1 }],
    'A drowned archivist hung a lamp from it to read the deep shelves.'),
  // maul — slow & heavy
  W('maul_star', 'Star Maul', 'maul', 1.0, 1.0,
    [{ stat: 'armor', op: 'flat', value: 0.04 }],
    'Forged around a fallen satellite\'s heart. It is still trying to fall.'),
  W('maul_anvil', 'Anvil of Kesh', 'maul', 1.15, 0.88,
    [{ stat: 'heavyMult', op: 'inc', value: 0.15 }],
    'Kesh the smith wanted to be buried with it. The ground refused.'),
  W('maul_cometfall', 'Cometfall', 'maul', 0.95, 1.0,
    [{ stat: 'bossDamage', op: 'inc', value: 0.15 }],
    'Built for one purpose: to bring something enormous down.'),
  // coil — ranged
  W('coil_repeater', 'Coil Repeater', 'coil', 1.0, 1.0,
    [{ stat: 'statusChance.shock', op: 'flat', value: 0.08 }],
    'It hums a single note between shots, the last word of a dead language.'),
  W('coil_choir', 'Choirwire Repeater', 'coil', 0.9, 1.12,
    [{ stat: 'lightMult', op: 'inc', value: 0.1 }],
    'Strung with filament pulled from the Choir Engine\'s outer voices.'),
  W('coil_longspine', 'Longspine Rail', 'coil', 1.12, 0.9,
    [{ stat: 'critMult', op: 'flat', value: 0.15 }],
    'Patient. Accurate. Utterly without mercy.'),
  // fangs — fast crits
  W('fangs_twin', 'Twin Fangs', 'fangs', 1.0, 1.0,
    [{ stat: 'critChance', op: 'flat', value: 0.05 }],
    'Two blades that have never once agreed on anything but the target.'),
  W('fangs_hollow', 'Hollow Fangs', 'fangs', 0.95, 1.08,
    [{ stat: 'statusChance.rend', op: 'flat', value: 0.1 }],
    'Grooved down the spine so that what they open stays open.'),
  W('fangs_gravetooth', 'Gravetooth Pair', 'fangs', 1.1, 0.95,
    [{ stat: 'lifeOnKill', op: 'flat', value: 3 }],
    'Pried from the jaw of a Verge sentinel. They are still hungry.'),
];

const A = (
  id: string, name: string, weight: ArmorWeight, implicits: StatChange[], flavor: string, dropWeight = 10,
): ItemBase => ({ id, name, slot: 'armor', weight, implicits, flavor, dropWeight });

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
  ], 'Riveted crucible-steel. You will hear it before you feel anything.'),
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
export const STARTER_KIT = { weapon: 'sabre_ember', armor: 'coat_drifter', charm: null as string | null };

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
    { id: 'bp_pilgrim_edge', name: "Pilgrim's Edge Schematic", baseId: 'sabre_pilgrim', rarity: 'rare',
      cost: { ash: 60, materials: { slag: 8, filament: 3 } }, flavor: 'Ilo found it pressed between two burnt hymnals.' },
    { id: 'bp_foundry_plating', name: 'Foundry Plating Pattern', baseId: 'plate_foundry', rarity: 'rare',
      cost: { ash: 50, materials: { slag: 12, filament: 2 } }, flavor: 'Stamped with the Saint\'s own seal.' },
    { id: 'bp_heartcoal', name: 'Heartcoal Setting', baseId: 'charm_heartcoal', rarity: 'rare',
      cost: { ash: 45, materials: { slag: 6, filament: 3 } }, flavor: 'How to cage a coal so it thanks you.' },
    { id: 'bp_anvil_kesh', name: 'Anvil of Kesh Mould', baseId: 'maul_anvil', rarity: 'relic',
      cost: { ash: 120, cores: 1, materials: { filament: 4, emberglass: 2 } }, flavor: 'The mould is heavier than the maul.' },
    { id: 'bp_undertow', name: 'Undertow Glaive Draft', baseId: 'glaive_undertow', rarity: 'rare',
      cost: { ash: 80, materials: { slag: 6, filament: 5 } }, flavor: 'Drawn in ink that is still wet, centuries on.' },
    { id: 'bp_choirwire', name: 'Choirwire Winding', baseId: 'coil_choir', rarity: 'relic',
      cost: { ash: 140, cores: 1, materials: { filament: 6, emberglass: 2 } }, flavor: 'Hum while you wind it. It helps.' },
    { id: 'bp_reliquary', name: 'Reliquary Shell Rite', baseId: 'plate_reliquary', rarity: 'relic',
      cost: { ash: 150, cores: 1, materials: { slag: 10, emberglass: 3 } }, flavor: 'Part blueprint, part funeral rite.' },
    { id: 'bp_gravetooth', name: 'Gravetooth Fitting', baseId: 'fangs_gravetooth', rarity: 'relic',
      cost: { ash: 160, cores: 2, materials: { filament: 6, emberglass: 3 } }, flavor: 'Mind your fingers.' },
  ] as Blueprint[]).map((b) => [b.id, b]),
);
