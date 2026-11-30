/**
 * DUNGEON (integration). Floor = procgen generateFloor (fallback: flow/floorgen) baked behind the drop transition.
 * Room entry starts the room's encounter plan (spawn portals → enemy registry), doors seal until clear; clears pay
 * loot (scrap/ash auto-pickup, items with rarity beams + compare), and offer augments. Treasure/rest/shop/event/secret
 * rooms are interactive. Exit room = Circuit gate: descend (floors 0,1) or extract; floor 2 = warden arena →
 * gate core → extraction. Death or extraction → systems resolve → hub Hangar with the KEPT/LOST summary.
 * Direct entry: ?scene=dungeon&planet=ashkar&floor=0&seed=123
 */
import { Cell, TILE, type LogicalMap, type PlanetId, type RoomInfo, type ItemInstance, type Rarity } from '../../shared/types';
import type { EngineContext } from '../../engine/scene';
import { PlayBase, mergeLive } from '../flow/play';
import { session } from '../flow/session';
import { generate, ROSTER_BY_PLANET } from '../flow/floorgen';
import { FLOORS_PER_RUN } from '../flow/state';
import { ListScreen, DialogueScreen, type ListItem } from '../flow/screens';
import { createEnemy, ENEMIES } from '../enemies/registry';
import { EncounterDirector } from '../enemies/director';
import { getBossBar, getBossCinematic } from '../bosses';
import { AugmentScreen, MapScreen } from '../../ui/screens/story';
import { PauseScreen } from '../../ui/screens/menus';
import { InventoryScreen, ShopScreen } from '../../ui/screens/items';
import { itemView, statLines, minimapView } from '../flow/views';
import { optional } from '../flow/deps';
import { dressMap } from '../../art/env/dress';
import { rollLoot, floorClearReward } from '../../systems/loot';
import { presentOffer, chooseAugment } from '../../systems/augments';
import { collectTriggers, compareItems, compareVerdict } from '../../systems/stats';
import { rollMerchantStock, purchase, type ShopStock } from '../../systems/shop';
import { survivorsAvailable } from '../../systems/progression';
import { SURVIVOR_DEFS } from '../../data/crew';
import { BOSS_OF, type RunState } from '../../systems/types';
import { itemName, RARITY_LABEL } from '../../systems/items';
import { createRng, type SeededRng } from '../../systems/rng';
import { drawText } from '../../ui';
import { audio } from '../../audio';
import { RAMPS as R } from '../../art/core/palette';
import { PLANET_NAME } from './hub';

type RoomState = 'idle' | 'active' | 'cleared';
interface Pickup { id: number; x: number; y: number; kind: 'scrap' | 'ash' | 'core' | 'fragment' | 'item'; amount: number; item?: ItemInstance; t: number }
const RARITY_HEX: Record<Rarity, number> = { common: 0xc8c0b0, uncommon: 0x7fd07a, rare: 0x5aa8ff, relic: 0xe8b45a, ascendant: 0xff5a6a };
const ROMAN = ['I', 'II', 'III', 'IV'];

export class DungeonScene extends PlayBase {
  readonly id = 'dungeon';
  run!: RunState;
  rng!: SeededRng;
  rs: RoomState[] = [];
  seen = new Set<number>();
  cur = -1;
  active: { room: RoomInfo; dir: EncounterDirector } | null = null;
  pending: Array<{ at: number; id: string; x: number; y: number; elite?: boolean; boss?: boolean }> = [];
  pickups: Pickup[] = [];
  pid = 0;
  used = new Set<string>();
  boss: any = null; bossDead = false;
  fullMap = false;
  ending = false;
  tookDamage = false; lastHp = 0;
  merchant: ShopStock | null = null;
  timings: Record<string, number> = {};
  cine: { x: number; y: number } | null = null;

  async enter(ctx: EngineContext) {
    const q = ctx.params;
    if (!session.run) {
      const planet = (q.get('planet') as PlanetId) || 'ashkar';
      session.debugRun(planet, +(q.get('floor') ?? 0), +(q.get('seed') ?? 123));
    }
    if (session.flow.state.phase === 'drop') session.flow.send({ type: 'landed' });
    this.run = session.run!;
    const f = session.flow.state; if (f.phase === 'dungeon') this.run.floor = f.floor;
    this.rng = createRng(this.run.seed * 31 + this.run.floor);
    const t0 = performance.now();
    try { optional<(p: PlanetId) => void>('warmGenerator')?.(this.run.planet); } catch { /* */ }
    const map = generate(this.run.planet, this.run.floor, this.run.seed + this.run.floor * 1013);
    this.timings.genMs = performance.now() - t0;
    if (!map.props.length) { try { map.props = dressMap(map).filter((p) => !this.nearDoor(map, p.x, p.y)); } catch { /* */ } }
    this.setupWorld(ctx, map);
    this.timings.bakeMs = this.bakeMs;
    this.timings.totalMs = performance.now() - t0;
    this.applyLoadout(this.run.loadout, this.run.augments);
    if (this.run.hp > 0) this.player.hp = Math.min(this.player.maxHp, this.run.hp);
    this.lastHp = this.player.hp;
    try { this.world.triggers.set(collectTriggers(this.run.loadout, this.run.augments) as any); } catch { /* */ }
    this.rs = map.rooms.map((r) => (r.encounter ? 'idle' : 'cleared'));
    this.world.onKill = (a: any) => this.onKill(a);
    this.buildInteractables();
    this.fade = 1; this.fadeText = `${this.run.planet.toUpperCase()} · STRATUM ${ROMAN[this.run.floor]}`;
    this.fadeSub = this.run.floor === FLOORS_PER_RUN - 1 ? 'The warden guards the gate core' : 'Reach the Circuit gate';
    setTimeout(() => { this.fadeTarget = 0; this.banner = { kind: 'floor', title: `${this.run.planet.toUpperCase()} — STRATUM ${ROMAN[this.run.floor]}`, subtitle: this.fadeSub, at: this.world.time }; }, 900);
    session.event({ type: 'floorReached', planet: this.run.planet, floor: this.run.floor });
    try { audio.music(this.run.planet as any); audio.ambience(this.run.planet as any); } catch { /* */ }
    (window as any).__game = this.debug();
  }

  nearDoor(map: LogicalMap, x: number, y: number) {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const c = map.cells[(Math.floor(y) + j) * map.w + Math.floor(x) + i]; if (c === Cell.Door) return true; }
    return false;
  }

  roomCenter(r: RoomInfo, tags: string[]) {
    const m = r.markers.find((m) => tags.includes(m.tag));
    return m ? { x: m.x * TILE + 8, y: m.y * TILE + 8 } : { x: (r.x + r.w / 2) * TILE, y: (r.y + r.h / 2) * TILE };
  }

  buildInteractables() {
    const I = this.interact; I.length = 0;
    for (const r of this.map.rooms) {
      const once = (id: string) => () => !this.used.has(id);
      if (r.kind === 'treasure' || r.kind === 'secret') {
        const p = this.roomCenter(r, ['chest']), id = 'chest' + r.id;
        I.push({ id, x: p.x, y: p.y, r: 30, label: r.kind === 'secret' ? 'Open the hidden cache' : 'Open the salvage crate', enabled: once(id), act: () => this.openChest(r, id) });
      }
      if (r.kind === 'rest') {
        const p = this.roomCenter(r, ['rest']), id = 'rest' + r.id;
        I.push({ id, x: p.x, y: p.y, r: 30, label: 'Rest at the ember (heal 40%)', enabled: once(id), color: '#4fd2e6', act: () => { this.used.add(id); const pl = this.player; pl.hp = Math.min(pl.maxHp, pl.hp + pl.maxHp * 0.4); this.world.ring(pl.x, pl.y, 30, 'player'); this.toast('The warmth knits you back together.', R.cyan[4]); } });
      }
      if (r.kind === 'shop') {
        const p = this.roomCenter(r, ['merchant', 'npc', 'shop']);
        I.push({ id: 'merchant' + r.id, x: p.x, y: p.y, r: 30, label: 'Trade with the scavenger', act: () => this.merchantMenu() });
      }
      if (r.kind === 'event') {
        const p = this.roomCenter(r, ['shrine', 'npc', 'altar', 'lore']), id = 'event' + r.id;
        I.push({ id, x: p.x, y: p.y, r: 30, label: r.eventType === 'npc' ? 'Help the survivor' : 'Touch the shrine', enabled: once(id), color: '#4fd2e6', act: () => this.event(r, id) });
      }
      if (r.kind === 'exit' || r.id === this.map.exitRoomId) {
        const p = this.roomCenter(r, ['exit', 'gate']);
        const bossFloor = this.run.floor >= FLOORS_PER_RUN - 1;
        I.push({ id: 'gate', x: p.x, y: p.y, r: 40, label: bossFloor ? 'Circuit gate — extract' : 'Circuit gate', color: '#f5822a',
          enabled: () => !bossFloor || this.bossDead || this.map.bossRoomId == null, act: () => this.gate() });
      }
    }
  }

  // ------------------------------------------------------------ per-step logic
  tick(dt: number) {
    if (this.ending) return;
    const p = this.player, run = this.run;
    run.time += dt;
    if (p.hp < this.lastHp) this.tookDamage = true;
    this.lastHp = p.hp;
    if (p.dead) { if (p.deadMs > 1600) this.die(); return; }
    // room tracking
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    let room = -1;
    const ro = this.map.roomOf;
    if (ro) room = ro[ty * this.map.w + tx];
    if (!(room >= 0)) room = this.map.rooms.findIndex((r) => tx >= r.x + 1 && ty >= r.y + 1 && tx < r.x + r.w - 1 && ty < r.y + r.h - 1);
    if (room >= 0 && room !== this.cur) { this.cur = room; this.seen.add(room); for (const c of this.map.rooms[room].connections) this.seen.add(-1000 - c); this.onEnterRoom(this.map.rooms[room]); }
    // encounter
    this.active?.dir.update(dt);
    // pickups: currency magnet
    for (const k of this.pickups) {
      k.t += dt;
      if (k.kind === 'item') continue;
      const d = Math.hypot(k.x - p.x, k.y - p.y);
      if (k.t > 0.4 && d < 60) { k.x += (p.x - k.x) * Math.min(1, dt * 8); k.y += (p.y - k.y) * Math.min(1, dt * 8); }
      if (d < 10) { this.collect(k); k.amount = -1; }
    }
    this.pickups = this.pickups.filter((k) => k.amount >= 0);
    if (this.ctx.input.pressed('map')) this.openMap();
    if (this.ctx.input.pressed('pause')) this.pauseMenu();
    if (this.ctx.input.pressed('inventory')) this.packMenu();
    run.hp = p.hp;
  }

  onEnterRoom(r: RoomInfo) {
    if (this.rs[r.id] !== 'idle' || !r.encounter || r.encounter.trigger !== 'enter') return;
    this.tookDamage = false;
    this.startEncounter(r);
  }

  startEncounter(r: RoomInfo) {
    this.rs[r.id] = 'active';
    const plan = r.encounter!;
    // fallback roster: plan ids that are not registered (other planets) map to Ashkar ids
    for (const w of plan.waves) for (const sp of w.spawns) if (!ENEMIES.has(sp.enemy)) sp.enemy = sp.boss ? 'forge_brute' : ROSTER_BY_PLANET.ashkar.light[0];
    const dir = new EncounterDirector(this.world, plan, { floor: this.run.floor, intensity: r.intensity, tile: TILE });
    dir.onEvent = (ev) => {
      if (ev.type === 'spawn') { const e: any = ev.enemy; const sp = plan.waves.flatMap((w) => w.spawns).find((x) => x.boss && x.enemy === e.def?.id); if (sp || e.def?.id === 'crucible_saint') { this.boss = e; e.isBoss = true; } else if (plan.kind === 'elite' && !this.eliteMarked) { e.elite = true; this.eliteMarked = true; } }
      if (ev.type === 'clear') this.clearRoom(r);
    };
    this.eliteMarked = false;
    this.active = { room: r, dir };
    if (plan.sealDoors) { this.world.grid.doorsSolid = true; this.world.sfx('door_seal' as any, this.player.x, this.player.y); }
    this.toast(r.kind === 'boss' ? 'THE WARDEN WAKES' : plan.kind === 'elite' ? 'ELITE SIGNAL' : plan.kind === 'ambush' ? 'AMBUSH' : 'HOSTILES', plan.kind === 'normal' ? R.crimson[4] : R.ember[4]);
    dir.start();
  }
  eliteMarked = false;

  clearRoom(r: RoomInfo) {
    this.rs[r.id] = 'cleared'; this.active = null;
    this.world.grid.doorsSolid = false;
    this.run.roomsCleared++;
    session.event({ type: 'roomCleared', kind: r.kind, noDamage: !this.tookDamage, planet: this.run.planet });
    this.world.sfx('room_clear' as any, this.player.x, this.player.y);
    const c = this.roomCenter(r, []);
    if (r.kind === 'boss') { this.bossDefeated(c); return; }
    this.banner = { kind: 'roomCleared', title: r.kind === 'elite' ? 'ELITE DOWN' : 'ROOM CLEARED', subtitle: 'The doors unseal', at: this.world.time };
    const res = rollLoot(this.rng, { kind: r.kind === 'elite' ? 'elite' : 'enemy' }, this.lootCtx(), this.run.loot);
    this.run.loot = res.state;
    this.dropLoot(c.x, c.y, res.drop, r.kind === 'elite');
    // pacing: elites always offer; normal rooms offer on every second clear (critique R1: 8 offers on one floor diluted choice)
    if (r.kind === 'elite' || r.encounter?.kind === 'elite' || (this.run.roomsCleared % 2) === 1) this.offerAugments(r.kind === 'elite' ? 'elite' : 'room');
  }

  bossDefeated(c: { x: number; y: number }) {
    this.bossDead = true;
    const bossId = BOSS_OF[this.run.planet];
    const first = !session.save.progress.lifetime.bossKills[bossId];
    const res = rollLoot(this.rng, { kind: 'boss', bossId, firstKill: first }, this.lootCtx(), this.run.loot);
    this.run.loot = res.state;
    this.run.bossesDefeated.push(bossId);
    session.event({ type: 'bossDefeated', id: bossId, planet: this.run.planet, noDamage: !this.tookDamage });
    res.drop.cores = Math.max(1, res.drop.cores);
    this.dropLoot(c.x, c.y, res.drop, true);
    this.spawnPickup(c.x, c.y + 18, 'fragment', 3);
    this.banner = { kind: 'custom', title: 'GATE CORE RECOVERED', subtitle: 'The Circuit gate is open — extract', at: this.world.time };
    this.world.shake(0.6);
  }

  lootCtx() { return { planet: this.run.planet, floor: this.run.floor, scrapFind: this.player.stats.scrapFind, luck: this.player.stats.luck, unlocks: session.save.unlocks, ownedBlueprints: session.save.blueprints }; }

  dropLoot(x: number, y: number, d: { scrap: number; ash: number; cores: number; items: ItemInstance[]; blueprints: string[] }, burst = false) {
    if (d.scrap) this.spawnPickup(x, y, 'scrap', d.scrap);
    if (d.ash) this.spawnPickup(x + 8, y, 'ash', d.ash);
    if (d.cores) this.spawnPickup(x - 8, y, 'core', d.cores);
    d.items.forEach((it, i) => { this.spawnPickup(x + (i - (d.items.length - 1) / 2) * 22, y + 14, 'item', 1, it); session.event({ type: 'itemFound', rarity: it.rarity, baseId: it.baseId }); });
    for (const b of d.blueprints) if (!this.run.blueprints.includes(b)) { this.run.blueprints.push(b); this.toast(`Blueprint: ${b}`, R.ember[4]); }
    if (burst) this.world.burst(x, y, 18, 0xf5822a, 90);
  }

  spawnPickup(x: number, y: number, kind: Pickup['kind'], amount: number, item?: ItemInstance) {
    const f = this.world.grid.nearestFree(x, y, 6, 'walk');
    const k: Pickup = { id: this.pid++, x: f.x, y: f.y, kind, amount, item, t: 0 };
    this.pickups.push(k);
    if (kind === 'item') this.interact.push({ id: 'item' + k.id, x: k.x, y: k.y, r: 22, label: `${itemName(item!)} (${RARITY_LABEL[item!.rarity]})`, color: '#' + RARITY_HEX[item!.rarity].toString(16), enabled: () => this.pickups.includes(k), act: () => this.itemMenu(k) });
  }

  collect(k: Pickup) {
    const r = this.run;
    if (k.kind === 'scrap') r.scrap += k.amount;
    if (k.kind === 'ash') r.ash += k.amount;
    if (k.kind === 'core') r.cores += k.amount;
    if (k.kind === 'fragment') r.fragments = (r.fragments ?? 0) + k.amount;
    this.world.sfx('pickup' as any, k.x, k.y);
    if (k.kind !== 'scrap') this.toast(`+${k.amount} ${k.kind === 'core' ? 'Core' : k.kind === 'fragment' ? 'machine fragments' : 'Ash'}`, k.kind === 'ash' ? R.ember[4] : R.cyan[4]);
  }

  itemMenu(k: Pickup) {
    const it = k.item!, cur = this.run.loadout[it.slot];
    let deltas: any[] = [];
    try { deltas = compareItems(cur, it, { loadout: this.run.loadout, augments: this.run.augments, meta: session.save.meta } as any); } catch { /* */ }
    const verdict = (() => { try { return compareVerdict(deltas); } catch { return 'mixed'; } })();
    const items: ListItem[] = [
      { label: `vs equipped: ${cur ? itemName(cur) : 'nothing'}`, disabled: true, right: verdict.toUpperCase(), color: verdict === 'upgrade' ? '#7fd07a' : verdict === 'downgrade' ? '#ff5a6a' : undefined },
      ...deltas.slice(0, 5).map((d) => ({ label: d.text ?? `${d.label} ${d.before?.toFixed?.(2)} → ${d.after?.toFixed?.(2)}`, disabled: true, color: d.better === true ? '#7fd07a' : d.better === false ? '#ff5a6a' : undefined })),
      { label: 'Equip now (old gear goes to your pack)' },
      { label: `Take to pack (${this.run.pack.length}/12 · lost on death)`, disabled: this.run.pack.length >= 12 },
      { label: 'Leave it' },
    ];
    const n = items.length;
    const ls = new ListScreen({ title: itemName(it), subtitle: `${RARITY_LABEL[it.rarity]} ${it.slot} · ilvl ${it.ilvl ?? 1}`, items, width: 420, onPick: (i, s) => {
      s.close();
      if (i === n - 3) { if (cur) this.run.pack.push(cur); this.run.loadout = { ...this.run.loadout, [it.slot]: it }; this.applyLoadout(this.run.loadout, this.run.augments); this.removePickup(k); this.toast(`Equipped ${itemName(it)}`, R.cyan[4]); }
      if (i === n - 2) { this.run.pack.push(it); this.removePickup(k); this.toast(`${itemName(it)} → pack`, R.bone[4]); }
    } });
    ls.index = n - 3;
    this.ui.push(ls);
  }
  removePickup(k: Pickup) { this.pickups = this.pickups.filter((x) => x !== k); }

  offerAugments(source: 'room' | 'elite' | 'boss' | 'shrine') {
    let offers: any[] = [];
    try { const r = presentOffer(this.run, this.rng, source); this.run = Object.assign(this.run, r.run); offers = r.offers; } catch (e) { console.warn(e); }
    if (!offers.length) return;
    const owned: Record<string, number> = {};
    for (const x of this.run.augments) { const o = offers.find((f) => f.augmentId === x.id); if (o) owned[o.path] = (owned[o.path] ?? 0) + 1; }
    const scr = new AugmentScreen({ title: 'ASH CORE RESONANCE', source: source === 'shrine' ? 'Circuit shrine' : source === 'elite' ? 'Elite remains' : 'Dead machine',
      offers: offers.map((o) => ({ id: o.augmentId, name: o.name, path: o.path, path2: o.paths?.[1], rarity: o.rarity === 'relic' ? 'relic' : o.rarity === 'rare' ? 'rare' : 'common', desc: o.text, rank: o.kind === 'upgrade' ? o.level : undefined, isNew: o.kind === 'new' })) as any,
      owned, rerolls: 0 } as any);
    this.uiHandlers.set('augment.choose', (a) => {
      this.uiHandlers.delete('augment.choose'); this.ui.remove(scr);
      const o = offers[a.index] ?? offers.find((f) => f.augmentId === a.id); if (!o) return;
      Object.assign(this.run, chooseAugment(this.run, o));
      session.event({ type: 'augmentChosen', id: o.augmentId });
      this.applyLoadout(this.run.loadout, this.run.augments);
      try { this.world.triggers.set(collectTriggers(this.run.loadout, this.run.augments) as any); } catch { /* */ }
      this.toast(`Augment: ${o.name}`, R.cyan[4]);
    });
    this.ui.push(scr);
  }

  openChest(r: RoomInfo, id: string) {
    this.used.add(id);
    const res = rollLoot(this.rng, r.kind === 'secret' ? { kind: 'secret' } : { kind: 'chest', tier: this.run.floor >= 1 ? 'rare' : 'common' }, this.lootCtx(), this.run.loot);
    this.run.loot = res.state;
    const c = this.roomCenter(r, ['chest']);
    this.dropLoot(c.x, c.y + 10, res.drop, true);
    if (r.kind === 'secret') session.event({ type: 'secretFound', planet: this.run.planet });
  }

  event(r: RoomInfo, id: string) {
    this.used.add(id);
    if (r.encounter && r.encounter.trigger === 'interact' && this.rs[r.id] === 'idle') { this.tookDamage = false; this.startEncounter(r); return; }
    const surv = (() => { try { return survivorsAvailable(session.save, this.run.planet, this.run.rescued ?? []); } catch { return []; } })();
    if (surv.length && (r.eventType === 'npc' || this.rng.next() < 0.5)) {
      const sd = SURVIVOR_DEFS[surv[0]];
      (this.run.rescued ??= []).push(surv[0]);
      this.say({ speaker: sd?.name ?? 'Survivor', role: sd?.role, portraitId: 'survivor_a', lines: [sd?.intro ?? 'Thank you.', 'They will be waiting on the dropship. (Rescued survivors are kept even if you die.)'] });
      return;
    }
    this.offerAugments('shrine');
  }

  merchantMenu() {
    if (!this.merchant) this.merchant = rollMerchantStock(this.run, session.save.meta, session.save.unlocks, this.rng);
    const L = this.run.loadout;
    const mk = () => ({ merchant: 'Scavenger', greeting: 'Scrap spends the same down here. Mostly.',
      stock: this.merchant!.offers.filter((o) => o.item).map((o) => ({ item: itemView(o.item!)!, price: o.price, currency: 'scrap' as const, soldOut: o.sold })),
      sellables: this.run.pack.map((i) => itemView(i)!), equipped: { weapon: itemView(L.weapon), armor: itemView(L.armor), charm: itemView(L.charm) }, scrap: this.run.scrap, ash: this.run.ash });
    const scr = new ShopScreen(mk() as any);
    const on = (k: string, fn: (a: any) => void) => this.uiHandlers.set(k, (a) => { if (this.ui.stack.includes(scr)) fn(a); });
    on('shop.buy', (a) => {
      const o = this.merchant!.offers.find((x) => x.item?.uid === a.uid); if (!o) return;
      const r = purchase(this.merchant!, o.id, this.run.scrap);
      if (!r.ok) { this.toast(r.error === 'cantAfford' ? 'Not enough scrap.' : 'Sold.', R.crimson[4]); return; }
      if (this.run.pack.length >= 12) { this.toast('Pack full.', R.crimson[4]); return; }
      this.merchant = r.stock; this.run.scrap = r.scrap; this.run.pack.push(o.item!); scr.setView(mk() as any);
    });
    on('shop.sell', (a) => { const i = this.run.pack.findIndex((x) => x.uid === a.uid); if (i < 0) return; this.run.pack.splice(i, 1); this.run.scrap += a.price; scr.setView(mk() as any); });
    this.ui.push(scr);
  }

  gate() {
    const bossFloor = this.run.floor >= FLOORS_PER_RUN - 1;
    if (bossFloor) { this.extract(); return; }
    this.ui.push(new ListScreen({ title: 'Circuit gate', subtitle: `Stratum ${ROMAN[this.run.floor]} → ${ROMAN[this.run.floor + 1]}`, items: [
      { label: `Descend to stratum ${ROMAN[this.run.floor + 1]}`, color: R.ember[4], detail: 'Keep going: deeper strata pay more, death costs your pack and scrap' },
      { label: 'Extract — call the dropship', detail: 'Everything carried comes home' },
    ], onPick: (i, s) => { s.close(); if (i === 0) this.descend(); else this.extract(); } }));
  }

  descend() {
    if (this.ending) return; this.ending = true;
    const fr = floorClearReward(this.run.planet, this.run.floor);
    this.run.ash += fr.ash; this.run.scrap += fr.scrap;
    this.run.hp = this.player.hp;
    session.flow.send({ type: 'floorExit' });
    this.run.floor = session.flow.state.floor;
    session.save.activeRun = this.run; session.persist();
    this.transition('THE GATE OPENS', `Stratum ${ROMAN[this.run.floor]}`, () => this.ctx.scenes.go('dungeon'), 200);
  }

  extract() {
    if (this.ending) return; this.ending = true;
    for (const k of this.pickups) if (k.kind !== 'item') this.collect(k);
    session.resolve('returned');
    this.transition('EXTRACTION', 'The dropship climbs out of the gravity well', () => this.ctx.scenes.go('hub', { arrival: 'return' }), 500);
  }

  die() {
    if (this.ending) return; this.ending = true;
    session.resolve('died');
    this.transition('SIGNAL LOST', 'The dropship recovers what it can', () => this.ctx.scenes.go('hub', { arrival: 'return' }), 700);
  }

  onKill(a: any) {
    if (a.team !== 1) return;
    this.run.kills++;
    const id = a.def?.id ?? 'unknown';
    session.event({ type: 'enemyKilled', id, planet: this.run.planet, weapon: (this.player as any).gun?.def?.id ?? 'carbine', elite: !!a.elite });
    if (a.isBoss) return;
    const res = rollLoot(this.rng, { kind: a.elite ? 'elite' : 'enemy', enemyId: id }, this.lootCtx(), this.run.loot);
    this.run.loot = res.state;
    this.dropLoot(a.x, a.y, res.drop);
  }

  openMap() {
    this.ui.push(new MapScreen({ ...this.mini(), title: `${this.run.planet.toUpperCase()} — STRATUM ${ROMAN[this.run.floor]}`, subtitle: this.objective() } as any));
  }

  pauseMenu() {
    const scr = new PauseScreen({ location: `${this.run.planet.toUpperCase()} — STRATUM ${ROMAN[this.run.floor]}`, runTime: this.run.time, inRun: true, objective: this.objective() });
    const on = (k: string, fn: () => void) => this.uiHandlers.set(k, () => { if (this.ui.stack.includes(scr)) fn(); });
    on('pause.resume', () => this.ui.remove(scr));
    on('pause.inventory', () => { this.ui.remove(scr); this.packMenu(); });
    on('pause.map', () => { this.ui.remove(scr); this.openMap(); });
    on('pause.abandon', () => { this.ui.remove(scr); this.player.hp = 0; this.die(); });
    on('pause.quitToTitle', () => { this.ui.remove(scr); session.save.activeRun = this.run; session.persist(); this.ctx.scenes.go('title'); });
    this.ui.push(scr);
  }

  packMenu() {
    const mk = () => { const L = this.run.loadout; const pack: any[] = this.run.pack.map((i) => itemView(i)); while (pack.length < 12) pack.push(null);
      return { equipped: { weapon: itemView(L.weapon), armor: itemView(L.armor), charm: itemView(L.charm) }, pack: pack.slice(0, 12), stats: statLines(this.player.stats), scrap: this.run.scrap, ash: this.run.ash, cores: this.run.cores, inRun: true }; };
    const scr = new InventoryScreen(mk() as any);
    const on = (k: string, fn: (a: any) => void) => this.uiHandlers.set(k, (a) => { if (this.ui.stack.includes(scr)) fn(a); });
    const refresh = () => { this.applyLoadout(this.run.loadout, this.run.augments); scr.setView(mk() as any); };
    on('inventory.equip', (a) => { const i = this.run.pack.findIndex((x) => x.uid === a.uid); if (i < 0) return; const it = this.run.pack[i]; const old = this.run.loadout[it.slot]; this.run.pack.splice(i, 1); if (old) this.run.pack.push(old); this.run.loadout = { ...this.run.loadout, [it.slot]: it }; refresh(); });
    on('inventory.unequip', (a) => { const old = this.run.loadout[a.slot as 'weapon']; if (!old || this.run.pack.length >= 12 || a.slot === 'weapon') return; this.run.pack.push(old); this.run.loadout = { ...this.run.loadout, [a.slot]: null }; refresh(); });
    on('inventory.discard', (a) => { const i = this.run.pack.findIndex((x) => x.uid === a.uid); if (i >= 0) { const [it] = this.run.pack.splice(i, 1); this.spawnPickup(this.player.x, this.player.y + 14, 'item', 1, it); refresh(); } });
    this.ui.push(scr);
  }

  // ------------------------------------------------------------ drawing
  override drawWorldExtras() {
    const Rn = this.ctx.renderer, t = Rn.time, m = this.map;
    if (this.world.grid.doorsSolid) {
      for (const d of m.doors) {
        if (d.secret) continue;
        Rn.drawRect(d.x * TILE, d.y * TILE - (d.h === 1 ? 10 : 0), d.w * TILE, d.h * TILE + (d.h === 1 ? 10 : 0), 0x2a0d14, { sortY: (d.y + d.h) * TILE });
        Rn.drawRect(d.x * TILE + 1, d.y * TILE + (d.h === 1 ? 4 : 2), d.w * TILE - 2, d.h === 1 ? 3 : d.h * TILE - 4, 0xff3a4a, { sortY: (d.y + d.h) * TILE + 0.1, glow: true, alpha: 0.7 + 0.3 * Math.sin(t * 6) });
        Rn.light((d.x + d.w / 2) * TILE, (d.y + d.h / 2) * TILE, 40, 0xe02a3a, 0.6);
      }
    }
    for (const k of this.pickups) {
      const bob = Math.sin(t * 4 + k.id) * 1.5;
      if (k.kind === 'item') {
        const c = RARITY_HEX[k.item!.rarity];
        const tall = 26 + ['common', 'uncommon', 'rare', 'relic', 'ascendant'].indexOf(k.item!.rarity) * 14;
        Rn.drawRect(k.x - 1, k.y - tall, 2, tall, c, { sortY: k.y, glow: true, additive: true, alpha: 0.45 + 0.2 * Math.sin(t * 3) });
        Rn.drawRect(k.x - 5, k.y - 6 + bob, 10, 6, 0x1a1f2e, { sortY: k.y });
        Rn.drawRect(k.x - 4, k.y - 5 + bob, 8, 4, c, { sortY: k.y + 0.1, glow: true });
        Rn.light(k.x, k.y - 6, 34, c, 0.7);
      } else {
        const c = k.kind === 'scrap' ? 0xb7a27a : k.kind === 'ash' ? 0xf5822a : 0x4fd2e6;
        Rn.drawRect(k.x - 2, k.y - 4 + bob, 4, 4, c, { sortY: k.y, glow: true });
        Rn.light(k.x, k.y - 3, 14, c, 0.5);
      }
    }
    for (const it of this.interact) if (!it.id.startsWith('item') && (!it.enabled || it.enabled())) Rn.light(it.x, it.y - 6, it.id === 'gate' ? 70 : 34, it.id === 'gate' ? 0xf5822a : 0x4fd2e6, it === this.focus ? 0.9 : 0.45);
  }

  override cameraTarget() { try { return getBossCinematic(this.world); } catch { return null; } }
  override hudExtras() { let boss = null; try { boss = getBossBar(this.world); } catch { /* */ } return { scrap: this.run.scrap, ash: this.run.ash, cores: this.run.cores, boss, objective: boss ? null : this.objective(), minimap: boss ? null : this.mini(), banner: this.banner ? { ...this.banner, t: this.world.time - this.banner.at } : null } as any; }
  banner: { kind: 'roomCleared' | 'floor' | 'secret' | 'custom'; title: string; subtitle?: string; at: number } | null = null;
  objective() { const bossFloor = this.run.floor >= FLOORS_PER_RUN - 1; return this.active ? 'Clear the room' : bossFloor ? (this.bossDead ? 'Extract at the Circuit gate' : 'Find and destroy the warden') : 'Find the Circuit gate'; }
  mini() {
    const links: Array<[number, number]> = (this.map.corridors ?? []).map((c) => c.rooms);
    return minimapView(this.map.rooms, (id) => (this.seen.has(id) ? 'visited' : this.seen.has(-1000 - id) && this.map.rooms[id].kind !== 'secret' ? 'revealed' : null), this.cur, (id) => this.rs[id] === 'cleared', { x: this.player.x / TILE, y: this.player.y / TILE }, links);
  }

  override drawUiExtras(ctx: CanvasRenderingContext2D) {
    if (this.boss && !this.boss.dead && this.boss.def?.id !== 'crucible_saint') {
      const f = Math.max(0, this.boss.hp / (this.boss.maxHp || 1));
      ctx.fillStyle = '#0a0c14'; ctx.fillRect(170, 334, 300, 8);
      ctx.fillStyle = '#b7243a'; ctx.fillRect(171, 335, Math.round(298 * f), 6);
      drawText(ctx, this.bossName(), 320, 322, { align: 'center', outline: true, font: 'head', color: R.crimson[4] });
    }
  }
  bossName() { return { ashkar: 'THE CRUCIBLE SAINT', ulun: 'THE CHOIR ENGINE', verge: 'THE LAST REGENT' }[this.run.planet] + (this.boss?.bossStandIn ? ' (stand-in)' : ''); }

  drawMap(ctx: CanvasRenderingContext2D, full: boolean) {
    const m = this.map;
    const known = (r: RoomInfo) => this.seen.has(r.id) || this.seen.has(-1000 - r.id);
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const r of m.rooms) { minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); }
    const bw = full ? 420 : 120, bh = full ? 260 : 72;
    const s = Math.min(bw / (maxX - minX), bh / (maxY - minY));
    const ox = full ? 320 - ((maxX - minX) * s) / 2 : 632 - bw, oy = full ? 180 - ((maxY - minY) * s) / 2 : 34;
    if (full) { ctx.fillStyle = 'rgba(5,7,13,0.82)'; ctx.fillRect(0, 0, 640, 360); drawText(ctx, 'MAP  (M to close)', 320, 20, { align: 'center', font: 'head', color: R.steel[4] }); }
    else { ctx.fillStyle = 'rgba(5,7,13,0.55)'; ctx.fillRect(ox - 3, oy - 3, bw + 6, bh + 6); }
    const col: Partial<Record<string, string>> = { exit: '#f5822a', boss: '#e0303a', treasure: '#e8b45a', secret: '#e8b45a', shop: '#7fd07a', rest: '#4fd2e6', event: '#9a6ad0', elite: '#ff7a3a' };
    for (const c of m.corridors ?? []) {
      if (!c.rooms.every((id) => known(m.rooms[id])) || (c.secret && !this.seen.has(c.rooms[1]))) continue;
      for (const r of c.rects) { ctx.fillStyle = '#3a4258'; ctx.fillRect(ox + (r.x - minX) * s, oy + (r.y - minY) * s, Math.max(1, r.w * s), Math.max(1, r.h * s)); }
    }
    for (const r of m.rooms) {
      if (!known(r) || (r.kind === 'secret' && !this.seen.has(r.id))) continue;
      const visited = this.seen.has(r.id);
      ctx.fillStyle = r.id === this.cur ? '#e3d7bd' : visited ? (this.rs[r.id] === 'cleared' ? '#56607a' : '#7a3a44') : '#262c3c';
      ctx.fillRect(ox + (r.x - minX) * s, oy + (r.y - minY) * s, r.w * s, r.h * s);
      const c = col[r.kind];
      if (c) { ctx.fillStyle = c; ctx.fillRect(ox + (r.x + r.w / 2 - minX) * s - 1.5, oy + (r.y + r.h / 2 - minY) * s - 1.5, 3, 3); }
    }
    const p = this.player;
    ctx.fillStyle = '#4fd2e6'; ctx.fillRect(ox + (p.x / TILE - minX) * s - 1, oy + (p.y / TILE - minY) * s - 1, 2, 2);
  }

  override debug() {
    const self = this;
    return mergeLive(this.baseDebug(), {
      get dungeon() { return { planet: self.run.planet, floor: self.run.floor, room: self.cur, active: self.active?.room.id ?? null, pending: self.active ? self.active.dir.portals.pending : 0, rooms: self.map.rooms.length, cleared: self.rs.filter((s) => s === 'cleared').length, bossDead: self.bossDead, pickups: self.pickups.length, doorsSealed: self.world.grid.doorsSolid, timings: self.timings, provider: self.map.gen?.attempts !== undefined && !String(self.map.rooms[0]?.templateId).startsWith('integration') ? 'procgen' : 'fallback' }; },
      rooms: () => self.map.rooms.map((r) => ({ id: r.id, kind: r.kind, cx: (r.x + r.w / 2) * TILE, cy: (r.y + r.h / 2) * TILE, state: self.rs[r.id], conn: r.connections })),
      doors: () => self.map.doors,
      enemies: () => self.world.enemies().map((e: any) => ({ id: e.def?.id, x: e.x, y: e.y, hp: e.hp })),
      killAll: () => { for (const e of self.world.enemies()) self.world.damage(e as any, { amount: 99999, team: 0 } as any); },
      collectAll: () => { for (const k of self.pickups.slice()) if (k.kind !== 'item') { self.collect(k); self.removePickup(k); } },
      takeItems: () => { for (const k of self.pickups.filter((x) => x.kind === 'item')) { if (self.run.pack.length < 12) self.run.pack.push(k.item!); self.removePickup(k); } },
      kill: () => { session.godmode = false; self.player.godmode = false; self.player.hp = 0; self.player.dead = true; (self.player as any).deadMs = 2000; },
      gate: () => self.gate(), descend: () => self.descend(), extract: () => self.extract(),
      path: () => self.map.mainPath ?? [],
    });
  }
}
