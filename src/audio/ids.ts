/**
 * ASH CIRCUIT audio id catalog. Mirrors the AUDIO CONTRACT in docs/ROSTER.md (binding).
 * Pure data, safe to import anywhere (node tests included).
 */

export const WEAPONS = ['blade', 'glaive', 'maul', 'coil', 'fangs'] as const;
export type WeaponId = (typeof WEAPONS)[number];

const weaponIds = WEAPONS.flatMap((w) => [`${w}_light`, `${w}_heavy`, `${w}_charge`, `${w}_charge_full`, `${w}_special`]);

export const SFX_GROUPS = {
  player: ['step', 'dash', 'dash_recharge', 'perfect_dodge', 'player_hurt', 'player_death', 'low_hp', 'heal', 'ember_full'],
  weapons: [...weaponIds, 'coil_shot', 'coil_rail'],
  impacts: ['hit_flesh', 'hit_metal', 'hit_stone', 'hit_heavy', 'crit', 'kill', 'shield_block', 'parry'],
  enemy: [
    'enemy_windup', 'enemy_windup_heavy', 'enemy_swing', 'enemy_shoot', 'enemy_lob', 'projectile_impact',
    'explosion_small', 'explosion_large', 'shockwave', 'enemy_death', 'enemy_stagger', 'enemy_spawn', 'mite_fuse',
  ],
  status: ['burn_apply', 'shock_apply', 'shock_chain', 'rend_apply', 'slow_apply', 'status_detonate'],
  world: [
    'door_seal', 'door_open', 'chest_open', 'pickup_scrap', 'pickup_ash', 'pickup_item', 'augment_offer',
    'augment_choose', 'floor_transition', 'teleport', 'secret_found', 'lava_burst', 'vent_flame',
  ],
  boss: ['boss_intro', 'boss_roar', 'boss_phase', 'boss_slam', 'boss_death'],
  guns: [
    'carbine_fire', 'carbine_alt', 'scatter_fire', 'scatter_alt', 'rail_fire', 'rail_charge', 'rail_beam',
    'launcher_fire', 'launcher_detonate', 'arc_fire', 'arc_mine', 'shell_casing', 'overheat', 'vent', 'vent_perfect',
    'ash_core_ability', 'melee_breaker', 'bullet_flyby', 'bullet_impact_metal', 'bullet_impact_stone',
  ],
  travel: ['dropship_launch', 'dropship_land', 'gate_open'],
  ui: ['ui_move', 'ui_select', 'ui_back', 'ui_error', 'ui_buy', 'ui_equip', 'ui_open', 'ui_close'],
} as const;

export type SfxGroup = keyof typeof SFX_GROUPS;

/** Every SFX id in the ROSTER contract. */
export const SFX_IDS: readonly string[] = Object.values(SFX_GROUPS).flat();

/**
 * Optional extra ids (not in the contract, safe to ignore). `pickup_item` accepts `variant` = rarity 0..4;
 * these aliases make the rarity explicit for callers who prefer ids.
 */
export const EXTRA_SFX_IDS: readonly string[] = [
  'pickup_item_common', 'pickup_item_uncommon', 'pickup_item_rare', 'pickup_item_epic', 'pickup_item_legendary',
];

export const TRACK_IDS = [
  'title', 'hub', 'lab', 'ashkar', 'ulun', 'verge', 'boss_ashkar', 'boss_ulun', 'boss_verge', 'death', 'victory',
] as const;
export type TrackId = (typeof TRACK_IDS)[number];

export const BUS_IDS = ['master', 'music', 'sfx', 'ui', 'ambience'] as const;
export type BusId = (typeof BUS_IDS)[number];

/** Biomes with a dedicated ambience bed. Unknown biomes warn once and play nothing. */
export const HUB_DECKS = ['bridge', 'hangar', 'forge', 'engineering', 'quarters', 'medbay', 'training'] as const;
export const AMBIENCE_IDS = ['hub', 'lab', 'ashkar', 'ulun', 'verge', 'title', 'ruins', ...HUB_DECKS] as const;
export type AmbienceId = (typeof AMBIENCE_IDS)[number];

export function groupOf(id: string): SfxGroup | undefined {
  for (const g of Object.keys(SFX_GROUPS) as SfxGroup[]) if ((SFX_GROUPS[g] as readonly string[]).includes(id)) return g;
  return undefined;
}
