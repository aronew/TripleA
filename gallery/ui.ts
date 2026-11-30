/**
 * UI gallery: every screen + HUD with mock data over a gameplay-like floor.
 * URL: ?s=<screen>&z=2|3&text=1|2&dev=kbm|pad&pad=1  ·  keys: [ / ] prev/next screen, arrows/Enter/Esc drive the screen.
 */
import { RAMPS } from '@/art/core/palette';
import {
  AugmentScreen, ConfirmScreen, DialogueScreen, DomNavSource, HangarScreen, InventoryScreen, JournalScreen, MapScreen, MedbayScreen,
  PauseScreen, SettingsScreen, ShopScreen, SmithScreen, StarChartScreen, SummaryScreen, TitleScreen, TrainingScreen, UIManager,
  UpgradeTreeScreen, drawDamageNumber, drawHUD, drawText, drawIcon, ALL_ICONS, iconCanvas, drawBinding, settings,
  installArt, gunRender, type HudView, type ItemView, type MinimapView, type Screen, type UpgradeTreeView,
} from '@/ui';

const R = RAMPS;
const ART = new URLSearchParams(location.search).get('art') !== '0';
if (ART) installArt();
// stand-in hero render (3× icon) until art exports 32–48 px weapon renders
function bigRender(id: Parameters<typeof iconCanvas>[0]): HTMLCanvasElement {
  const src = iconCanvas(id); const c = document.createElement('canvas'); c.width = src.width * 3; c.height = src.height * 3;
  const x = c.getContext('2d')!; x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0, c.width, c.height); return c;
}
const q = new URLSearchParams(location.search);
const zoom = +(q.get('z') ?? 2);
settings.set({ textScale: q.get('text') === '2' ? 2 : 1 });
const device = (q.get('dev') ?? 'kbm') as 'kbm' | 'pad';

// ---------------------------------------------------------------- mock data
const carbine: ItemView = { uid: 'w1', name: 'Ash Carbine', slot: 'weapon', rarity: 'rare', level: 2, archetype: 'carbine',
  stats: [{ key: 'dmg', label: 'Damage', value: 14 }, { key: 'rof', label: 'Fire rate', value: 8.5, fmt: 'f1' }, { key: 'heat', label: 'Heat per shot', value: 0.06, fmt: 'pct', better: 'lower' }, { key: 'crit', label: 'Crit chance', value: 0.08, fmt: 'pct' }],
  mods: [{ text: 'Hits apply {burn}Burn{/} (15%)', path: 'cinder', tier: 2 }, { text: 'Perfect vents grant {good}+20%{/} damage for 4s', tier: 3 }], flavor: 'Its last owner hummed while reloading. The gun still does.', render: ART ? gunRender('carbine', 'rare') : bigRender('weapon.carbine') };
const rail: ItemView = { uid: 'w2', name: 'Lance Rail of the Choir', slot: 'weapon', rarity: 'relic', level: 0, archetype: 'rail', isNew: true,
  stats: [{ key: 'dmg', label: 'Damage', value: 42 }, { key: 'rof', label: 'Fire rate', value: 2.2, fmt: 'f1' }, { key: 'heat', label: 'Heat per shot', value: 0.18, fmt: 'pct', better: 'lower' }, { key: 'pierce', label: 'Pierce', value: 3 }],
  mods: [{ text: 'Charged beams {shock}Shock{/} and chain to 2 foes', path: 'arc', tier: 3 }, { text: '+15% damage to gate wardens', tier: 1 }], render: ART ? gunRender('rail', 'relic') : bigRender('weapon.rail') };
const scatter: ItemView = { uid: 'w3', name: 'Breach Scattergun', slot: 'weapon', rarity: 'uncommon', level: 1, archetype: 'scatter', stats: [{ key: 'dmg', label: 'Damage', value: 6 }, { key: 'rof', label: 'Fire rate', value: 1.6, fmt: 'f1' }, { key: 'heat', label: 'Heat per shot', value: 0.12, fmt: 'pct', better: 'lower' }], mods: [{ text: 'Knockback +30%' }] };
const launcher: ItemView = { uid: 'w4', name: 'Cinder Launcher', slot: 'weapon', rarity: 'ascendant', level: 4, archetype: 'launcher', stats: [{ key: 'dmg', label: 'Damage', value: 30 }, { key: 'rof', label: 'Fire rate', value: 1.2, fmt: 'f1' }], mods: [{ text: 'Grenades leave {burn}burning{/} slag', path: 'cinder', tier: 3 }] };
const arc: ItemView = { uid: 'w5', name: 'Arc Projector', slot: 'weapon', rarity: 'common', level: 0, archetype: 'arc', stats: [{ key: 'dmg', label: 'Damage', value: 5 }], mods: [] };
const armor: ItemView = { uid: 'a1', name: 'Ceramic Salvager Plate', slot: 'armor', rarity: 'uncommon', level: 1, stats: [{ key: 'armor', label: 'Armor', value: 0.12, fmt: 'pct' }, { key: 'hp', label: 'Max HP', value: 20 }], mods: [{ text: 'Dash through fire restores {good}3 HP{/}', path: 'bulwark' }] };
const armor2: ItemView = { uid: 'a2', name: 'Gatewright Carapace', slot: 'armor', rarity: 'rare', level: 0, stats: [{ key: 'armor', label: 'Armor', value: 0.18, fmt: 'pct' }, { key: 'hp', label: 'Max HP', value: 10 }, { key: 'speed', label: 'Move speed', value: -0.05, fmt: 'pct' }], mods: [] };
const charm: ItemView = { uid: 'c1', name: 'Choir Tuning Fork', slot: 'charm', rarity: 'rare', level: 0, stats: [{ key: 'core', label: 'Core gain', value: 0.15, fmt: 'pct' }], mods: [{ text: '{shock}Shock{/} procs refund 5 Core', path: 'arc' }] };

const rooms: MinimapView['rooms'] = [
  { x: 0, y: 20, w: 14, h: 12, kind: 'start', visited: true }, { x: 22, y: 18, w: 18, h: 16, kind: 'combat', visited: true, cleared: true },
  { x: 48, y: 20, w: 16, h: 14, kind: 'combat', visited: true, current: true }, { x: 26, y: 0, w: 12, h: 10, kind: 'treasure', visited: true },
  { x: 72, y: 16, w: 20, h: 20, kind: 'elite', visited: false, revealed: true }, { x: 50, y: 44, w: 12, h: 10, kind: 'shop', visited: false, revealed: true },
  { x: 100, y: 14, w: 28, h: 24, kind: 'boss', visited: false, revealed: true }, { x: 24, y: 44, w: 12, h: 10, kind: 'secret', visited: true },
  { x: 136, y: 20, w: 10, h: 10, kind: 'exit', visited: false },
];
const links: Array<[number, number]> = [[0, 1], [1, 2], [1, 3], [2, 4], [2, 5], [4, 6], [1, 7], [6, 8]];
const minimap: MinimapView = { rooms, links, player: { x: 55, y: 27 } };

function hud(t: number, variant: string): HudView {
  const low = variant === 'low';
  return {
    hp: low ? 22 : 86 - (Math.floor(t) % 4 === 0 ? 0 : 12), maxHp: 120, shield: low ? 0 : 10,
    ember: low ? 100 : 62, emberMax: 100, specialCost: 50, emberSegments: variant === '2seg' ? 2 : 4,
    heat: variant === 'vent' ? 1 : (Math.sin(t) * 0.5 + 0.5) * 0.9, overheated: variant === 'vent', vent: variant === 'vent' ? (t * 0.6) % 1 : null, ventWindow: [0.58, 0.74],
    gunRender: ART ? gunRender('carbine', 'rare') : null, gunName: 'Ash Carbine', altName: 'Burst', altCooldown: low ? 0.6 : 0, weapon: 'carbine',
    dashCharges: 1, dashMax: 2, dashRecharge: (t * 0.7) % 1,
    statuses: [{ id: 'burn', kind: 'debuff', stacks: 3, remaining: 2.2, duration: 4 }, { id: 'haste', kind: 'buff', remaining: 5, duration: 8 }, { id: 'shield', kind: 'buff' }],
    scrap: 1240, ash: 85, cores: 3, boss: variant === 'boss' ? { name: 'The Crucible Saint', title: 'Warden of the Ashkar gate', hp: 1800 - (t * 40) % 600, maxHp: 3000, phase: 2, phases: 2, thresholds: [0.5] } : null,
    minimap, prompt: variant === 'boss' ? null : { action: 'interact', label: 'Open cache', detail: 'Foundry Strongbox' },
    objective: 'Restore power to the Foundry gate (1/3 relays)',
    banner: variant === 'floor' ? { kind: 'floor', title: 'ASHKAR — STRATUM I', subtitle: 'The Pyre Foundry', t: 1.4 } : variant === 'clear' ? { kind: 'roomCleared', title: 'CHAMBER CLEARED', subtitle: '+ 46 Scrap', t: 0.8 } : null,
    toasts: [{ text: 'Lance Rail of the Choir', rarity: 'relic', icon: 'weapon.rail', age: 0.6 }, { text: '32 Scrap', icon: 'cur.scrap', age: 1.6 }],
    device, time: t,
  };
}

const tree: UpgradeTreeView = {
  title: 'ENGINEERING', keeper: 'Juno · ship systems', ash: 85, cores: 3, warmth: 0.5, columns: ['Hull', 'Reactor', 'Drop', 'Sensors', 'Gates'],
  nodes: [
    { id: 'h1', name: 'Patch the Hull', desc: 'Seal the breached crew deck. Unlocks Quarters & Mess.', col: 0, tier: 0, cost: { ash: 20 }, state: 'owned', icon: 'slot.armor' },
    { id: 'h2', name: 'Pressure Doors', desc: 'Max HP +10 for every expedition.', col: 0, tier: 1, cost: { ash: 40 }, state: 'available', requires: ['h1'], icon: 'misc.heart', rank: 1, maxRank: 3 },
    { id: 'r1', name: 'Rekindle Reactor', desc: 'Restore main power. The hangar lights come back.', col: 1, tier: 0, cost: { ash: 30 }, state: 'owned', icon: 'misc.hearth' },
    { id: 'r2', name: 'Core Coupling', desc: 'Ash Core meter starts 25% full.', col: 1, tier: 1, cost: { ash: 60, core: 1 }, state: 'available', requires: ['r1'], icon: 'cur.core' },
    { id: 'r3', name: 'Overdrive Loop', desc: 'Perfect vents also cool the alt-fire.', col: 1, tier: 2, cost: { ash: 120, core: 2 }, state: 'locked', requires: ['r2'], icon: 'buff.haste' },
    { id: 'd1', name: 'Drop Thrusters', desc: 'Choose your landing zone.', col: 2, tier: 0, cost: { ash: 50 }, state: 'available', icon: 'room.exit' },
    { id: 's1', name: 'Deep Scan', desc: 'Treasure rooms show on the minimap.', col: 3, tier: 0, cost: { ash: 35 }, state: 'available', icon: 'room.treasure' },
    { id: 's2', name: 'Signal Triangulation', desc: 'More distress signals appear.', col: 3, tier: 1, cost: { ash: 70 }, state: 'locked', requires: ['s1'], icon: 'misc.star' },
    { id: 'g1', name: 'Ulun Gate Key', desc: 'Unlock the drowned archive of Ulun.', col: 4, tier: 0, cost: { ash: 100, core: 2 }, state: 'locked', requires: ['r1'], icon: 'path.arc' },
  ],
};

const mk = (id: string): Screen => {
  switch (id) {
    case 'title': return new TitleScreen({ canContinue: true, continueDetail: 'Rook · 3 expeditions · Ashkar gate secured', version: 'v0.2 dev' });
    case 'pause': return new PauseScreen({ inRun: true, location: 'ASHKAR — STRATUM II', runTime: 754, objective: 'Restore power to the Foundry gate (1/3 relays)' });
    case 'settings': return new SettingsScreen(null);
    case 'controls': { const s = new SettingsScreen(null); s.tab = 3; return s; }
    case 'padctl': { const s = new SettingsScreen(null); s.tab = 4; return s; }
    case 'confirm': return new ConfirmScreen({ tag: 'abandon', title: 'Abandon expedition?', body: 'Rook will be recalled. Pack items, Scrap and augments are {bad}lost{/}.', yes: 'Abandon', danger: true });
    case 'inventory': return new InventoryScreen({ equipped: { weapon: carbine, armor, charm }, pack: [rail, armor2, scatter, null, launcher, null, arc, null, null, null, null, null], stats: [{ label: 'Max HP', value: '120' }, { label: 'Armor', value: '12%' }, { label: 'Damage', value: '×1.15' }, { label: 'Crit', value: '8%' }, { label: 'Move', value: '96' }, { label: 'Dash', value: '2 × 0.9s' }, { label: 'Core gain', value: '+15%' }, { label: 'Heat cap', value: '100' }], scrap: 1240, ash: 85, cores: 3, inRun: true });
    case 'shop': return new ShopScreen({ merchant: 'Maren Vey', greeting: 'Clean salvage, fair prices. Mostly fair.', stock: [{ item: rail, price: 900, currency: 'scrap' }, { item: armor2, price: 1500, currency: 'scrap' }, { item: charm, price: 40, currency: 'ash' }, { item: scatter, price: 300, currency: 'scrap', soldOut: true }], sellables: [scatter, arc], equipped: { weapon: carbine, armor, charm }, scrap: 1240, ash: 85 });
    case 'forge': return new SmithScreen({ smith: 'Old Cinder', entries: [{ item: carbine, equipped: true, upgrade: { cost: { scrap: 400, ash: 10 }, next: { ...carbine, level: 3, stats: carbine.stats.map((s) => s.key === 'dmg' ? { ...s, value: 17 } : s) } }, reforge: { cost: { scrap: 200 } }, salvage: { yield: { scrap: 150 } } }, { item: rail, upgrade: { cost: { scrap: 2400, core: 1 }, next: { ...rail, level: 1 } }, reforge: { cost: { scrap: 600 } }, salvage: { yield: { scrap: 500, ash: 5 } } }, { item: launcher, upgrade: { cost: { scrap: 3000, core: 2 }, next: { ...launcher, level: 5 } }, salvage: { yield: { scrap: 900 } } }], scrap: 1240, ash: 85, cores: 3 });
    case 'engineering': return new UpgradeTreeScreen(tree);
    case 'medbay': return new MedbayScreen({ core: { ...tree, title: 'MEDBAY', columns: ['Pulse', 'Absorb', 'Phase', 'Sync', 'Echo'], nodes: [
      { id: 'c1', name: 'Ash Pulse', desc: 'Core ability: a radial pulse that shreds projectiles.', col: 0, tier: 0, cost: {}, state: 'owned', icon: 'cur.core' },
      { id: 'c2', name: 'Wider Pulse', desc: 'Pulse radius +25%.', col: 0, tier: 1, cost: { ash: 40 }, state: 'available', requires: ['c1'], icon: 'buff.damage', rank: 0, maxRank: 2 },
      { id: 'c3', name: 'Machine Absorption', desc: 'Kills feed the core 10% more.', col: 1, tier: 0, cost: { ash: 30 }, state: 'owned', icon: 'misc.hearth' },
      { id: 'c4', name: 'Hungry Core', desc: 'Elites drop core shards.', col: 1, tier: 1, cost: { ash: 70, core: 1 }, state: 'available', requires: ['c3'], icon: 'cur.ash' },
      { id: 'c5', name: 'Phase Step', desc: 'Dashing through bullets refunds 5 Core.', col: 2, tier: 0, cost: { ash: 50 }, state: 'available', icon: 'buff.haste' },
      { id: 'c6', name: 'Core Sync I', desc: 'Unlock a second ability slot.', col: 3, tier: 0, cost: { ash: 90, core: 2 }, state: 'locked', requires: ['c3'], icon: 'path.arc' },
      { id: 'c7', name: 'Echoes', desc: 'Memory fragments reveal hidden rooms.', col: 4, tier: 1, cost: { ash: 60 }, state: 'locked', requires: ['c6'], icon: 'misc.codex' }] }, sync: 0.42, memories: [{ id: 'm1', title: 'The Foreman’s Last Shift', source: 'Forge Brute', body: 'Shift nine. The crucible sang again tonight, a low note under the hammering. The overseers say it is the cooling cycle. I have worked these furnaces for thirty years and I know the cooling cycle. This was a voice. It counted us. It counted the ones who did not come back up the lift.\n\nWhen the gate opened the counting stopped. I think it had what it needed.' }, { id: 'm2', title: 'Choir Fragment 3', source: 'Lantern Eel', body: '…', read: true }, { id: 'm3', title: '', source: '', body: '', locked: true }] });
    case 'starchart': return new StarChartScreen({ selected: 'ashkar', status: 'Circuit gates restored 1/9', planets: [
      { id: 'ashkar', name: 'Ashkar', subtitle: 'The Pyre Foundry', unlocked: true, threat: 2, boss: 'The Crucible Saint', bossDefeated: true, rewards: [{ icon: 'cur.ash', label: 'Ash ×40–60' }, { icon: 'weapon.launcher', label: 'Cinder Launcher blueprint' }] },
      { id: 'ulun', name: 'Ulun', subtitle: 'The Drowned Archive', unlocked: true, threat: 3, boss: 'The Choir Engine', rewards: [{ icon: 'cur.core', label: 'Gate core' }, { icon: 'weapon.arc', label: 'Arc Projector' }] },
      { id: 'verge', name: 'Verge', subtitle: 'The Crimson Necropolis', unlocked: false, lockHint: 'Restore the Ulun gate to reach Verge.', threat: 5, boss: 'The Last Regent', rewards: [{ icon: 'misc.star', label: '???' }] }],
      signals: [{ id: 'sg1', planet: 'ashkar', title: 'Survivor beacon', desc: 'A weak colony beacon pulses from the slag fields east of the foundry.', reward: 'Crew', urgent: true }, { id: 'sg2', planet: 'ashkar', title: 'Cargo drone', desc: 'An intact Circuit freight drone.', reward: 'Scrap' }] });
    case 'hangar': return new HangarScreen({ planet: 'Ashkar', mission: 'Recover the Foundry gate core and extract through the Circuit gate.', signal: 'Survivor beacon', loadout: { weapon: carbine, armor, charm }, coreAbility: 'Ash Pulse', threat: 2, warnings: ['Armor below recommended tier'], cargo: [{ icon: 'cur.scrap', label: 'Scrap', amount: '460' }, { icon: 'cur.ash', label: 'Ash', amount: '32' }, { icon: 'weapon.scatter', label: 'Breach Scattergun' }] });
    case 'training': return new TrainingScreen({ weapons: [carbine, scatter, rail, launcher, arc], sims: [{ id: 'dummy', name: 'Target dummies', desc: 'Stationary targets with a DPS readout.', best: '212 dps' }, { id: 'swarm', name: 'Swarm drill', desc: 'Survive 60 seconds of ember mites.' }, { id: 'gate', name: 'Warden rehearsal', desc: 'Replay a gate warden you have beaten.', locked: true }] });
    case 'augment': return new AugmentScreen({ source: 'Cinder shrine · Stratum I', owned: { cinder: 2, arc: 1 }, rerolls: 1, offers: [
      { id: 'a1', name: 'Kindled Rounds', path: 'cinder', rarity: 'rare', desc: 'Every 4th shot fires an {burn}incendiary{/} round that applies 2 Burn stacks.', isNew: true },
      { id: 'a2', name: 'Overload', path: 'cinder', path2: 'arc', rarity: 'relic', desc: '{burn}Burning{/} enemies that are {shock}Shocked{/} explode for 40 damage.', duoHint: 'Cinder + Arc — unlocked by your build.' },
      { id: 'a3', name: 'Vent Ward', path: 'bulwark', rarity: 'common', rank: 2, desc: 'Perfect vents grant a shield of {good}12{/} for 4s.', duoHint: 'Pairs with Gravity: Event Horizon' }] });
    case 'dialogue': return new DialogueScreen({ portraitId: 'maren', mood: 'happy', speaker: 'Maren Vey', role: 'Quartermaster', text: 'You came back lighter than you left, Rook. That usually means the planet kept something. {gold}Bring me gate cores{/} and I can get the forge running hot again.', choices: [{ id: 'c1', label: 'What do you need?' }, { id: 'c2', label: 'Show me your stock.' }, { id: 'c3', label: 'Ask about the Circuit', disabled: true, hint: 'Later' }] });
    case 'death': return new SummaryScreen({ moment: 'Perfect-vented 23 times · felled an elite at 4 HP', lore: 'The foundry counted us. It still counts. I heard it say my name on the way down.', outcome: 'death', planet: 'Ashkar', depth: 'Stratum II', cause: 'Struck down by a Forge Brute', time: 754, stats: [{ label: 'Kills', value: '87' }, { label: 'Rooms', value: '14' }, { label: 'Damage', value: '18.2k' }, { label: 'Perfect vents', value: '23' }], kept: [{ icon: 'cur.ash', label: 'Ash', amount: '+32' }, { icon: 'weapon.carbine', label: 'Ash Carbine (equipped)', rarity: 'rare' }, { icon: 'slot.armor', label: 'Ceramic Salvager Plate', rarity: 'uncommon' }, { icon: 'misc.codex', label: '2 memory fragments' }], lost: [{ icon: 'cur.scrap', label: 'Scrap', amount: '460' }, { icon: 'weapon.rail', label: 'Lance Rail of the Choir', rarity: 'relic' }, { icon: 'path.cinder', label: '4 augments' }] });
    case 'death-long': return new SummaryScreen({ outcome: 'death', planet: 'Ashkar', depth: 'Stratum III', cause: 'Overwhelmed by ember mites', time: 1502, stats: [{ label: 'Kills', value: '201' }, { label: 'Rooms', value: '29' }], kept: Array.from({ length: 16 }, (_, i) => ({ icon: 'misc.codex' as const, label: `Memory fragment ${i + 1}` })), lost: [{ icon: 'cur.scrap', label: 'Scrap', amount: '1320' }, ...Array.from({ length: 18 }, (_, i) => ({ icon: 'weapon.scatter' as const, label: `Pack item ${i + 1}`, rarity: (['common', 'uncommon', 'rare', 'relic'] as const)[i % 4] }))] });
    case 'return': return new SummaryScreen({ outcome: 'victory', planet: 'Ashkar', depth: 'Gate core', time: 1310, stats: [{ label: 'Kills', value: '164' }, { label: 'Rooms', value: '31' }, { label: 'Warden', value: 'Slain' }], kept: [{ icon: 'cur.ash', label: 'Ash', amount: '+60' }, { icon: 'cur.core', label: 'Gate core', amount: '+1' }, { icon: 'cur.scrap', label: 'Scrap', amount: '980' }, { icon: 'weapon.rail', label: 'Lance Rail of the Choir', rarity: 'relic' }], lost: [] });
    case 'journal': return new JournalScreen({ quests: [{ id: 'q1', title: 'Lights in the Hangar', giver: 'Juno', state: 'active', tracked: true, steps: [{ text: 'Recover 3 power relays on Ashkar', done: true }, { text: 'Install the relays in Engineering', done: false }], reward: '120 Ash · Hangar restored' }, { id: 'q2', title: 'The Counting Voice', giver: 'Archivist Ilo', state: 'new', steps: [{ text: 'Find memory fragments from Forge Brutes', done: false }] }, { id: 'q3', title: 'First Drop', giver: 'Maren Vey', state: 'done', steps: [{ text: 'Survive Ashkar', done: true }] }], codex: [{ id: 'k1', category: 'Circuit', title: 'The Circuit', body: 'Before the collapse, the Circuit carried millions between the colony worlds in an instant. Then every gate closed at once.', discovered: true }, { id: 'k2', category: 'Ashkar', title: 'Pyre Foundries', body: '…', discovered: true }, { id: 'k3', category: 'Verge', title: '', body: '', discovered: false }] });
    case 'map': return new MapScreen({ ...minimap, title: 'ASHKAR — STRATUM I', subtitle: 'The Pyre Foundry' });
    default: return new TitleScreen({ canContinue: false });
  }
};

const SCREENS = ['hud', 'hud-boss', 'hud-low', 'hud-vent', 'hud-floor', 'hud-clear', 'hud-2seg', 'title', 'pause', 'settings', 'controls', 'padctl', 'confirm', 'inventory', 'shop', 'forge', 'engineering', 'medbay', 'starchart', 'hangar', 'training', 'augment', 'dialogue', 'death', 'death-long', 'return', 'journal', 'map', 'sheet'];
let cur = q.get('s') ?? 'hud';
const bar = document.getElementById('bar')!;
for (const s of SCREENS) { const a = document.createElement('a'); a.textContent = s; a.href = `?s=${s}&z=${zoom}&text=${q.get('text') ?? 1}&dev=${device}`; if (s === cur) a.className = 'on'; bar.append(a); }

const cv = document.getElementById('c') as HTMLCanvasElement;
cv.style.width = `${640 * zoom}px`; cv.style.height = `${360 * zoom}px`;
const ctx = cv.getContext('2d')!;
ctx.imageSmoothingEnabled = false;
const ui = new UIManager();
const navSrc = new DomNavSource(cv);
ui.onAction((a) => console.log('[ui action]', JSON.stringify(a)));
if (!cur.startsWith('hud') && cur !== 'sheet') {
  if (cur === 'confirm' || cur === 'augment' || cur === 'dialogue') ui.push(new PauseScreen({ inRun: true }));
  if (cur === 'confirm' || cur === 'augment' || cur === 'dialogue') ui.stack.length = 0;
  ui.push(mk(cur));
}

// gameplay-like backdrop: dark tiled floor, walls, a few "actors"
function floor(t: number) {
  for (let y = 0; y < 360; y += 16) for (let x = 0; x < 640; x += 16) {
    const v = ((x * 7 + y * 13) >> 4) % 5;
    ctx.fillStyle = [R.ink[2], R.ink[2], R.ink[3], R.teal[0], R.ink[2]][v]; ctx.fillRect(x, y, 16, 16);
    ctx.fillStyle = R.ink[1]; ctx.fillRect(x, y, 16, 1); ctx.fillRect(x, y, 1, 16);
  }
  ctx.fillStyle = R.teal[2]; ctx.fillRect(0, 0, 640, 40); ctx.fillStyle = R.teal[1]; ctx.fillRect(0, 40, 640, 32);
  ctx.fillStyle = R.ember[3]; ctx.fillRect(420, 230, 80, 10); ctx.fillStyle = R.ember[5]; ctx.fillRect(430, 233, 60, 3);
  // Rook + enemies
  ctx.fillStyle = R.crimson[2]; ctx.fillRect(316, 176, 10, 16); ctx.fillStyle = R.bone[4]; ctx.fillRect(318, 182, 6, 4); ctx.fillStyle = R.cyan[4]; ctx.fillRect(326, 184, 6, 2);
  for (const [ex, ey] of [[380, 150], [260, 210], [400, 200]]) { ctx.fillStyle = R.ink[0]; ctx.fillRect(ex - 1, ey - 1, 14, 16); ctx.fillStyle = R.steel[0]; ctx.fillRect(ex, ey, 12, 14); ctx.fillStyle = R.crimson[4]; ctx.fillRect(ex + 4, ey + 4, 3, 2); }
  void t;
}

function sheet() {
  ctx.fillStyle = R.ink[1]; ctx.fillRect(0, 0, 640, 360);
  drawText(ctx, 'ASH CIRCUIT — HEADING FACE 0123456789', 8, 6, { font: 'head', shadow: true });
  drawText(ctx, 'THE QUICK BROWN FOX: JUMPS! OVER? 50% — &/+', 8, 24, { font: 'head', color: R.ember[5] });
  const body = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{{|}~';
  drawText(ctx, body.slice(0, 48), 8, 44); drawText(ctx, body.slice(48), 8, 54);
  drawText(ctx, 'Symbols: → ← ↑ ↓ ▲ ▼ ▶ • × ± … — ◆ ★ ♥ ✓  Currency:  Scrap   Ash   Core', 8, 64);
  drawText(ctx, 'Body text at 2× for the larger text option.', 8, 76, { scale: 2 });
  drawText(ctx, 'Rich: hits apply {burn}Burn{/}, {shock}Shock{/}, {rend}Rend{/} and {slow}Slow{/}; {good}+12 ▲{/} {bad}-3 ▼{/}', 8, 98);
  let x = 8;
  for (const n of [7, 42, 128, 999]) { drawDamageNumber(ctx, n, x + 20, 132, 0.2, {}); x += 40; }
  drawDamageNumber(ctx, 256, x + 20, 132, 0.2, { crit: true }); x += 50;
  drawDamageNumber(ctx, 12, x + 20, 132, 0.2, { status: 'burn' }); x += 40;
  drawDamageNumber(ctx, 18, x + 20, 132, 0.2, { status: 'shock' }); x += 40;
  drawDamageNumber(ctx, 9, x + 20, 132, 0.2, { heal: true }); x += 40;
  drawDamageNumber(ctx, 14, x + 20, 132, 0.2, { player: true });
  x = 8; let y = 146;
  for (const id of ALL_ICONS) { const w = drawIcon(ctx, id, x, y); x += w + 4; if (x > 600) { x = 8; y += 22; } }
  y += 26; x = 8;
  for (const b of ['KeyE', 'Space', 'ShiftLeft', 'Tab', 'Escape', 'Mouse0', 'Mouse2', 'KeyQ', 'KeyR', 'KeyF']) x += drawBinding(ctx, b, x, y, 'kbm') + 4;
  x += 10;
  for (const b of ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'LS', 'RS', 'Start', 'Back', 'DUp']) x += drawBinding(ctx, b, x, y, 'pad') + 4;
}

let last = performance.now();
let t = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now; t += dt;
  const nav = navSrc.poll(dt);
  nav.device = device;
  ctx.clearRect(0, 0, 640, 360);
  if (cur === 'sheet') sheet();
  else {
    floor(t);
    if (cur.startsWith('hud')) {
      const v = cur.split('-')[1] ?? '';
      drawHUD(ctx, hud(t, v));
      drawDamageNumber(ctx, 42, 384, 150, (t * 0.9) % 0.8, {});
      drawDamageNumber(ctx, 128, 268, 206, ((t + 0.3) * 0.9) % 0.8, { crit: true });
    } else {
      if (['dialogue', 'augment', 'confirm'].includes(cur)) drawHUD(ctx, hud(t, ''));
      ui.update(dt, nav);
      ui.draw(ctx);
    }
  }
  requestAnimationFrame(frame);
}
addEventListener('keydown', (e) => {
  const i = SCREENS.indexOf(cur);
  if (e.key === ']' || e.key === '[') location.search = `?s=${SCREENS[(i + (e.key === ']' ? 1 : SCREENS.length - 1)) % SCREENS.length]}&z=${zoom}&dev=${device}`;
});
requestAnimationFrame(frame);
