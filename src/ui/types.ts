/**
 * ASH CIRCUIT — UI view models, input shape and actions.
 * Owned by the UI agent. The game layer builds these view models and feeds them to drawHUD / screens.
 * Screens never mutate game state: they emit UIAction objects that the game layer handles.
 */
import type { ItemSlot, PlanetId, Rarity, RoomKind, StatusId, WeaponArchetype } from '@/shared/types';

export type Device = 'kbm' | 'pad';
export type Ctx2D = CanvasRenderingContext2D;

// ---------------------------------------------------------------- input

export interface UIMouse {
  /** logical 640×360 coordinates */
  x: number; y: number;
  /** left button held */
  down: boolean;
  /** left button pressed this frame */
  clicked: boolean;
  /** right button pressed this frame (optional; used as "back" / secondary in some screens) */
  rightClicked?: boolean;
  /** wheel delta this frame, + = scroll down (optional) */
  wheel?: number;
  /** true if the mouse moved this frame (lets hover steal focus only when the mouse is actually used) */
  moved?: boolean;
}

/**
 * One frame of menu input. All booleans are "pressed this frame" edges; the engine (or NavRepeater)
 * should emit auto-repeat edges for held directions. Map: kbm = WASD/arrows, Enter/Space/E = confirm,
 * Esc/Backspace = back, Q/E or PageUp/PageDown = tabL/tabR; pad = D-pad/LS, A confirm, B back, LB/RB tabs.
 */
export interface UINav {
  up: boolean; down: boolean; left: boolean; right: boolean;
  confirm: boolean; back: boolean;
  tabL: boolean; tabR: boolean;
  mouse: UIMouse;
  device: Device;
  /** secondary action (pad X / key F): sell, salvage, compare-toggle, etc. Optional. */
  alt?: boolean;
  /** Rebinding capture: KeyboardEvent.code (or 'Mouse0'/'Mouse2') pressed this frame. */
  rawKey?: string | null;
  /** Rebinding capture: pad button name pressed this frame (see PAD_BUTTONS in keymap.ts). */
  rawPad?: string | null;
}

export function emptyNav(device: Device = 'kbm'): UINav {
  return {
    up: false, down: false, left: false, right: false, confirm: false, back: false, tabL: false, tabR: false,
    mouse: { x: -1, y: -1, down: false, clicked: false }, device,
  };
}

// ---------------------------------------------------------------- shared bits

export type PathId = 'cinder' | 'arc' | 'rend' | 'gravity' | 'bulwark';
export type CurrencyId = 'scrap' | 'ash' | 'core';
export type BindAction =
  | 'moveUp' | 'moveDown' | 'moveLeft' | 'moveRight'
  | 'fire' | 'altFire' | 'dash' | 'ability' | 'melee' | 'vent' | 'interact' | 'inventory' | 'map' | 'pause';

export interface Cost { scrap?: number; ash?: number; core?: number }

// ---------------------------------------------------------------- items

export interface StatLine {
  /** stable key used to compare items (e.g. 'damage', 'critChance') */
  key: string;
  label: string;
  value: number;
  /** int: 12 · pct: 0.12 → 12% · x: 1.5 → ×1.50 · s: 0.4 → 0.4s · f1: one decimal */
  fmt?: 'int' | 'pct' | 'x' | 's' | 'f1';
  /** which direction is good; default 'higher' */
  better?: 'higher' | 'lower';
}

export interface ModLine {
  /** may contain colour tags, e.g. 'Hits apply {burn}Burn{/}' */
  text: string;
  /** optional path association (draws the path emblem) */
  path?: PathId;
  /** 1..3 roll quality pips */
  tier?: number;
}

export interface ItemView {
  uid: string;
  name: string;
  slot: ItemSlot;
  rarity: Rarity;
  level: number; // upgrade level 0..5
  maxLevel?: number; // default 5
  archetype?: WeaponArchetype; // weapons only
  stats: StatLine[];
  mods: ModLine[];
  flavor?: string;
  /** shown in shop / sell lists */
  price?: number;
  sellPrice?: number;
  isNew?: boolean;
  /** optional large render (32–48 px) from art; shown as the card hero image when present */
  render?: HTMLCanvasElement | null;
}

// ---------------------------------------------------------------- HUD

export interface StatusView {
  id: StatusId | 'shield' | 'haste' | 'damage' | 'regen' | string;
  /** buffs draw with a cyan/teal frame, debuffs with a crimson cut frame */
  kind: 'buff' | 'debuff';
  stacks?: number;
  /** seconds left / total; omit for indefinite */
  remaining?: number;
  duration?: number;
}

export interface BossBarView {
  name: string;
  title?: string; // e.g. 'Warden of Ashkar'
  hp: number; maxHp: number;
  lagHp?: number; // optional; tracked internally if omitted
  phase: number; // 1-based current phase
  phases: number; // total phases
  /** hp fractions where phases change, e.g. [0.5] for 2 phases. Drawn as notches on the bar. */
  thresholds?: number[];
  /** seconds since the boss bar first appeared (drives the intro fill); omit for no intro */
  introT?: number;
}

export interface MapRoomView {
  /** tile-space bounds */
  x: number; y: number; w: number; h: number;
  kind: RoomKind;
  visited: boolean;
  /** known but not visited (seen through a door, revealed by a map item) */
  revealed?: boolean;
  current?: boolean;
  /** cleared encounter (combat rooms) */
  cleared?: boolean;
}

export interface MinimapView {
  rooms: MapRoomView[];
  /** pairs of room indices (into rooms[]) that connect; drawn as corridors between centres */
  links?: Array<[number, number]>;
  /** door markers in tile space */
  doors?: Array<{ x: number; y: number; locked?: boolean }>;
  /** player position in tile space */
  player: { x: number; y: number };
  /** px per tile on the minimap (default 0.5) */
  scale?: number;
}

export interface PromptView {
  action: BindAction;
  label: string; // 'Talk', 'Open', 'Descend'
  /** optional secondary text (e.g. item name) */
  detail?: string;
  /** optional screen position (logical px) to anchor above; default bottom-centre */
  x?: number; y?: number;
}

export interface BannerView {
  kind: 'roomCleared' | 'floor' | 'secret' | 'custom';
  title: string; // 'ASHKAR — STRATUM I'
  subtitle?: string; // 'The Pyre Foundry'
  /** seconds since the banner was triggered (the HUD animates in/out from this) */
  t: number;
  /** total display time in seconds; default 2.2 (roomCleared) / 3.2 (floor) */
  duration?: number;
}

export interface ToastView {
  text: string; // 'Ember Sabre'
  prefix?: string; // '+'
  rarity?: Rarity;
  icon?: IconId;
  /** seconds since the toast was created */
  age: number;
}

export interface HudView {
  hp: number; maxHp: number;
  /** optional externally tracked delayed-damage value; omitted = tracked internally */
  lagHp?: number;
  /** current shield points drawn as a cyan overlay over the HP bar */
  shield?: number;
  /** Ash Core ability meter (field names kept for compatibility) */
  ember: number; emberMax: number;
  /** ember needed for one special; default = emberMax / 2 when segments === 2, else emberMax */
  specialCost?: number;
  /** number of segments drawn (default 4) */
  emberSegments?: number;
  /** gun heat 0..1; overheated = forced vent in progress */
  heat?: number;
  overheated?: boolean;
  /** vent sweet-spot window as fractions of the vent bar [start, end] (shown while venting) */
  ventWindow?: [number, number];
  /** 0..1 progress through an active/forced vent (null = not venting) */
  vent?: number | null;
  /** seconds left on the perfect-vent damage buff */
  perfectVentT?: number;
  /** gun display name and alt-fire label, e.g. 'Ash Carbine', 'Burst' */
  /** optional 32–48 px weapon render for the HUD weapon stack (falls back to a 3× icon) */
  gunRender?: HTMLCanvasElement | null;
  gunName?: string;
  altName?: string;
  /** 0..1 alt-fire cooldown remaining (0 = ready) */
  altCooldown?: number;
  dashCharges: number; dashMax: number;
  /** 0..1 progress of the recharging charge */
  dashRecharge: number;
  statuses: StatusView[];
  scrap: number; ash: number;
  cores?: number;
  weapon?: WeaponArchetype;
  boss?: BossBarView | null;
  minimap?: MinimapView | null;
  prompt?: PromptView | null;
  objective?: string | null;
  banner?: BannerView | null;
  toasts?: ToastView[];
  device: Device;
  /** game time in seconds (animations: pulses, flashes) */
  time: number;
}

export interface DamageNumberOpts {
  crit?: boolean;
  status?: StatusId | null;
  heal?: boolean;
  /** player taking damage (crimson) */
  player?: boolean;
  /** enemy is immune / blocked */
  blocked?: boolean;
}

// ---------------------------------------------------------------- icons

export type IconId =
  | `slot.${ItemSlot}` | `weapon.${WeaponArchetype}` | `status.${StatusId}` | `buff.${'shield' | 'haste' | 'damage' | 'regen'}`
  | `cur.${CurrencyId}` | `path.${PathId}` | `room.${'boss' | 'exit' | 'treasure' | 'shop' | 'rest' | 'event' | 'secret' | 'elite' | 'start'}`
  | 'misc.lock' | 'misc.check' | 'misc.skull' | 'misc.quest' | 'misc.codex' | 'misc.star' | 'misc.hearth' | 'misc.heart';

// ---------------------------------------------------------------- screens

export type ScreenId =
  | 'title' | 'pause' | 'settings' | 'inventory' | 'shop' | 'smith' | 'hearth' | 'starchart'
  | 'augment' | 'dialogue' | 'summary' | 'journal' | 'map' | 'confirm' | 'hangar' | 'engineering' | 'medbay' | 'training';

export interface TitleView {
  canContinue: boolean;
  /** e.g. 'Hunter · 3 expeditions · Ashkar cleared' */
  continueDetail?: string;
  version?: string;
}

export interface PauseView {
  /** 'ASHKAR — STRATUM II' */
  location?: string;
  runTime?: number; // seconds
  inRun: boolean; // shows "Abandon Expedition" when true
  objective?: string;
}

export interface InventoryView {
  equipped: { weapon: ItemView | null; armor: ItemView | null; charm: ItemView | null };
  /** exactly 12 slots (null = empty) */
  pack: Array<ItemView | null>;
  /** stat sheet lines (current computed stats) */
  stats: Array<{ label: string; value: string; key?: string }>;
  scrap: number; ash: number; cores?: number;
  inRun: boolean;
}

export interface ShopEntry { item: ItemView; price: number; currency: CurrencyId; soldOut?: boolean }
export interface ShopView {
  merchant: string; // 'Maren Vey'
  greeting?: string;
  stock: ShopEntry[];
  /** items the player can sell (use item.sellPrice) */
  sellables: ItemView[];
  /** equipped items for comparison, keyed by slot */
  equipped?: Partial<Record<ItemSlot, ItemView | null>>;
  scrap: number; ash: number; cores?: number;
}

export interface SmithEntry {
  item: ItemView;
  equipped?: boolean;
  /** null = max level */
  upgrade?: { cost: Cost; next: ItemView } | null;
  reforge?: { cost: Cost } | null;
  salvage?: { yield: Cost } | null;
}
export interface SmithView {
  smith: string; // 'Old Cinder'
  entries: SmithEntry[];
  scrap: number; ash: number; cores?: number;
}

export interface HearthNode {
  id: string;
  name: string;
  desc: string;
  /** column 0..4, tier 0 = bottom (nearest the reactor) */
  col: number; tier: number;
  cost: Cost;
  state: 'locked' | 'available' | 'owned';
  requires?: string[];
  rank?: number; maxRank?: number;
  icon?: IconId;
}
export interface HearthView {
  nodes: HearthNode[];
  ash: number; cores: number;
  /** 0..1 how warm the hearth is (drives glow) */
  warmth?: number;
}

export interface PlanetView {
  id: PlanetId;
  name: string; // 'Ashkar'
  subtitle: string; // 'The Pyre Foundry'
  unlocked: boolean;
  lockHint?: string; // 'Defeat the Crucible Saint'
  threat: number; // 1..5
  boss: string; // 'The Crucible Saint'
  bossDefeated?: boolean;
  rewards: Array<{ icon: IconId; label: string }>;
  expeditions?: number;
}
export interface DistressSignal { id: string; planet: PlanetId; title: string; desc: string; reward?: string; urgent?: boolean }
export interface StarChartView {
  planets: PlanetView[];
  selected?: PlanetId;
  /** optional distress signals / side missions, listed under their planet */
  signals?: DistressSignal[];
  /** 'Circuit gates restored 2/9' */
  status?: string;
}

/** Hangar deploy confirmation (loadout summary before the drop). */
export interface HangarView {
  planet: string; // 'Ashkar'
  mission: string; // 'Recover the Foundry gate core'
  signal?: string | null;
  loadout: { weapon: ItemView | null; armor: ItemView | null; charm: ItemView | null };
  coreAbility: string; // 'Ash Pulse'
  warnings?: string[]; // 'Armor below recommended tier'
  threat: number;
  cargo?: Array<{ icon: IconId; label: string; amount?: string }>; // recovered cargo from last run
}

/** Engineering (ship repairs, reactor upgrades, region unlocks) and Medbay core upgrades share the tree view. */
export interface UpgradeTreeView extends HearthView {
  title?: string; // 'ENGINEERING'
  keeper?: string; // 'Juno'
  /** tree branch labels per column */
  columns?: string[];
}

export interface MemoryFragment { id: string; title: string; source: string; body: string; read?: boolean; locked?: boolean }
export interface MedbayView {
  core: UpgradeTreeView;
  memories: MemoryFragment[];
  /** 0..1 Ash Core integrity / sync shown on the core diagram */
  sync?: number;
}

export interface TrainingView {
  weapons: ItemView[];
  sims: Array<{ id: string; name: string; desc: string; best?: string; locked?: boolean }>;
}

export interface AugmentOffer {
  id: string;
  name: string;
  path: PathId;
  /** for duo augments, the second path */
  path2?: PathId;
  rarity: Rarity;
  desc: string; // rich text
  /** upgrade of an owned augment: shows "Rank 2" */
  rank?: number;
  /** e.g. 'Overload — take any Arc augment' */
  duoHint?: string | null;
  isNew?: boolean;
}
export interface AugmentChoiceView {
  title?: string; // 'CHOOSE AN AUGMENT'
  source?: string; // 'Cinder Shrine'
  offers: AugmentOffer[];
  /** counts of owned augments per path (drawn as path tally) */
  owned?: Partial<Record<PathId, number>>;
  rerolls?: number;
}

export interface DialogueChoice { id: string; label: string; disabled?: boolean; hint?: string }
export interface DialogueView {
  speaker: string;
  role?: string; // 'Quartermaster'
  /** a pre-baked portrait canvas (≈48×48) from art; null draws a hooded placeholder */
  portrait?: HTMLCanvasElement | null;
  /** portrait id from art (rook, maren, cinder, ilo, okoro, juno, survivor_a..c); animates 'talk' while typing */
  portraitId?: string;
  mood?: 'neutral' | 'happy' | 'angry' | 'sad';
  text: string;
  choices?: DialogueChoice[];
  /** typewriter speed chars/s (default 48) */
  cps?: number;
}

export interface SummaryEntry { icon?: IconId; label: string; amount?: string; rarity?: Rarity }
export interface SummaryView {
  outcome: 'death' | 'return' | 'victory';
  /** planet id for the hero render (defaults from `planet` name) */
  planetId?: PlanetId;
  /** a memorable moment of the run, e.g. 'Perfect-vented 23 times' / 'Felled the Forge Brute at 4 HP' */
  moment?: string;
  /** closing lore line (memory fragment / Rook's thought) */
  lore?: string;
  planet: string; // 'Ashkar'
  depth: string; // 'Stratum II'
  cause?: string; // 'Slain by a Forge Brute'
  time: number; // seconds
  stats: Array<{ label: string; value: string }>;
  kept: SummaryEntry[];
  lost: SummaryEntry[];
}

export interface QuestView {
  id: string;
  title: string;
  giver: string;
  state: 'active' | 'done' | 'new';
  steps: Array<{ text: string; done: boolean }>;
  reward?: string;
  tracked?: boolean;
}
export interface CodexEntry { id: string; category: string; title: string; body: string; discovered: boolean }
export interface JournalView { quests: QuestView[]; codex: CodexEntry[] }

export interface FullMapView extends MinimapView {
  title: string; // 'ASHKAR — STRATUM I'
  subtitle?: string;
}

// ---------------------------------------------------------------- actions

export type UIAction =
  | { type: 'title.new' } | { type: 'title.continue' } | { type: 'title.settings' } | { type: 'title.quit' }
  | { type: 'pause.resume' } | { type: 'pause.settings' } | { type: 'pause.journal' } | { type: 'pause.inventory' }
  | { type: 'pause.map' } | { type: 'pause.abandon' } | { type: 'pause.quitToTitle' }
  | { type: 'settings.changed'; key: string }
  | { type: 'inventory.equip'; uid: string } | { type: 'inventory.unequip'; slot: ItemSlot }
  | { type: 'inventory.discard'; uid: string }
  | { type: 'shop.buy'; uid: string; price: number; currency: CurrencyId } | { type: 'shop.sell'; uid: string; price: number }
  | { type: 'smith.upgrade'; uid: string } | { type: 'smith.reforge'; uid: string } | { type: 'smith.salvage'; uid: string }
  | { type: 'hearth.unlock'; id: string }
  | { type: 'starchart.depart'; planet: PlanetId }
  | { type: 'augment.choose'; id: string; index: number } | { type: 'augment.reroll' }
  | { type: 'dialogue.advance' } | { type: 'dialogue.choose'; id: string; index: number }
  | { type: 'summary.continue' }
  | { type: 'starchart.signal'; id: string }
  | { type: 'hangar.deploy' } | { type: 'hangar.loadout' }
  | { type: 'engineering.unlock'; id: string } | { type: 'medbay.unlock'; id: string } | { type: 'medbay.read'; id: string }
  | { type: 'training.weapon'; uid: string } | { type: 'training.sim'; id: string }
  | { type: 'journal.track'; questId: string }
  | { type: 'confirm.yes'; tag: string } | { type: 'confirm.no'; tag: string }
  /** a screen asked to be closed (it has already been popped by the manager) */
  | { type: 'close'; screen: ScreenId };

/** UI sound ids from the audio contract (src/audio). The manager calls the sfx hook with these. */
export type UISfx = 'ui_move' | 'ui_select' | 'ui_back' | 'ui_error' | 'ui_buy' | 'ui_equip' | 'ui_open' | 'ui_close';
