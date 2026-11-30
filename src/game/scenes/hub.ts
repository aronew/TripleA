/**
 * HUB — THE LAST EMBER (integration). Walkable 7-deck ship built from env buildHubMap(hubState) where the variant
 * (0 damaged / 1 repaired / 2 restored) follows systems hubState(save).warmth. NPCs with dialogue, deck stations,
 * departure (Bridge star chart → Hangar dropship) and return (summary screen on arrival). Autosaves on deck change.
 */
import { TILE, type PlanetId } from '../../shared/types';
import type { EngineContext } from '../../engine/scene';
import { buildHubMap, HUB_DECK_DEFS } from '../../art/env';
import { PlayBase, mergeLive } from '../flow/play';
import { session } from '../flow/session';
import { ListScreen, type ListItem } from '../flow/screens';
import { SummaryScreen } from '../../ui/screens/story';
import { NPCS } from '../hub/npcs';
import { hubState, npcGreeting, crewGreeting, unlockedPlanets, DECK_NAMES } from '../../systems/progression';
import { metaShopList, buyMeta, coreList, absorbCore } from '../../systems/meta';
import { rollShopStock, purchase, type ShopStock } from '../../systems/shop';
import { availableQuests, acceptQuest, claimQuest, questProgress } from '../../systems/quests';
import { QUEST_DEFS } from '../../data/quests';
import { SURVIVOR_DEFS } from '../../data/crew';
import { itemName, RARITY_LABEL } from '../../systems/items';
import { equip, findItem } from '../../systems/inventory';
import { createRng } from '../../systems/rng';
import { formatCost, pay } from '../../systems/wallet';
import { drawText } from '../../ui';
import { audio } from '../../audio';
import { RAMPS as R } from '../../art/core/palette';
import { getCharacterSheet } from '../../art/characters';

export const PLANET_NAME: Record<PlanetId, string> = { ashkar: 'Ashkar — the Pyre Foundry', ulun: 'Ulun — the Drowned Archive', verge: 'Verge — the Crimson Necropolis' };
const RARITY_COL: Record<string, string> = { common: '#c8c0b0', uncommon: '#7fd07a', rare: '#5aa8ff', relic: '#e8b45a', ascendant: '#ff5a6a' };

export class HubScene extends PlayBase {
  readonly id = 'hub';
  variant = 2;
  deck: string | null = null;
  stock: ShopStock | null = null;
  npcPos: Array<{ id: string; x: number; y: number; color: number }> = [];
  sheets = new Map<string, any>();
  npcSheet(id: string) { if (!this.sheets.has(id)) { let s = null; try { s = getCharacterSheet('npc_' + id); } catch { /* */ } this.sheets.set(id, s); } return this.sheets.get(id); }

  enter(ctx: EngineContext, params?: Record<string, unknown>) {
    const hs = safe(() => hubState(session.save), null as any);
    const warmth = hs?.warmth ?? 0;
    this.variant = warmth >= 4 ? 2 : warmth >= 2 ? 1 : 0;
    if (ctx.params.get('hubState')) this.variant = +ctx.params.get('hubState')!;
    const map = buildHubMap(this.variant);
    const arrival = params?.arrival as string | undefined;
    if (arrival !== 'return' && arrival !== 'hangar') {
      // fresh boot / title: start on the Bridge so the first beat is the star chart
      const b = HUB_DECK_DEFS.find((d) => d.id === 'bridge')!;
      map.playerStart = { x: b.x + 6, y: b.y + 8 };
    }
    this.setupWorld(ctx, map);
    this.applyLoadout(session.save.loadout);
    this.buildInteractables(hs);
    this.fadeText = arrival === 'return' ? 'DOCKING' : ''; this.fadeTarget = 0;
    try { audio.music('hub' as any); audio.ambience('hub' as any); } catch { /* */ }
    if (arrival === 'return' && session.summary) {
      session.flow.send({ type: 'docked' });
      const sum = session.summary;
      const ent = (l: any) => ({ label: l.label, amount: l.amount != null ? String(l.amount) : undefined, rarity: l.item?.rarity });
      const scr = new SummaryScreen({ outcome: sum.outcome === 'died' ? 'death' : sum.stats.floor >= 2 && sum.kept.some((l) => l.kind === 'cores') ? 'victory' : 'return',
        planet: PLANET_NAME[sum.stats.planet].split(' —')[0], depth: `Stratum ${['I', 'II', 'III'][sum.stats.floor] ?? sum.stats.floor + 1}`,
        time: sum.stats.time, stats: [{ label: 'Kills', value: String(sum.stats.kills) }, { label: 'Rooms cleared', value: String(sum.stats.roomsCleared) }],
        kept: sum.kept.map(ent), lost: [...sum.lost.map(ent), ...(sum.ended.length && sum.outcome === 'died' ? [] : [])] } as any);
      if (sum.ended.length && sum.outcome !== 'died') (scr.view as any).stats.push({ label: 'Augments spent', value: String(sum.ended.length) });
      this.uiHandlers.set('summary.continue', () => {
        this.uiHandlers.delete('summary.continue'); this.ui.remove(scr);
        session.flow.send({ type: 'ack' }); session.persist();
        this.toast(sum.outcome === 'died' ? 'Dr. Okoro is waiting in the Medbay.' : 'Cargo unloaded. Spend it at the Armory.', R.ember[4]);
      });
      this.ui.push(scr);
    }
    (window as any).__game = this.debug();
  }

  npcAt(marker: string) {
    for (const r of this.map.rooms) for (const m of r.markers) if (m.tag === marker) return { x: m.x * TILE + 8, y: m.y * TILE + 8, deck: r.templateId.replace('hub_', '') };
    return null;
  }

  buildInteractables(hs: any) {
    const I = this.interact; I.length = 0; this.npcPos = [];
    const present: string[] = hs?.npcs ?? ['maren', 'ilo', 'juno', 'cinder', 'okoro'];
    for (const n of NPCS) {
      const p = this.npcAt(n.marker); if (!p) continue;
      const here = present.includes(n.id);
      if (!here) continue;
      this.npcPos.push({ id: n.id, x: p.x, y: p.y, color: n.color });
      I.push({ id: 'npc_' + n.id, x: p.x, y: p.y, r: 30, label: `Talk — ${n.name}`, color: n.accent, act: () => this.talk(n.id) });
    }
    const mess = this.npcAt('survivors');
    const crew: string[] = hs?.crew ?? [];
    crew.slice(0, 6).forEach((c, i) => {
      if (!mess) return;
      const x = mess.x - 40 + (i % 3) * 40, y = mess.y + 18 + Math.floor(i / 3) * 26;
      this.npcPos.push({ id: 'survivor_' + 'abc'[i % 3], x, y, color: 0xb7a27a });
      I.push({ id: 'crew_' + c, x, y, r: 22, label: `Talk — ${SURVIVOR_DEFS[c]?.name ?? c}`, act: () => this.say({ speaker: SURVIVOR_DEFS[c]?.name ?? c, role: SURVIVOR_DEFS[c]?.role, portraitId: 'survivor_' + 'abc'[i % 3], lines: [safe(() => crewGreeting(c, createRng(Date.now() & 0xffff)), null) ?? '...'] }) });
    });
    const st = (tag: string, id: string, label: string, act: () => void, color?: string) => { const p = this.npcAt(tag); if (p) I.push({ id, x: p.x, y: p.y + 10, r: 34, label, act, color }); };
    st('star_chart', 'star_chart', 'Star chart — choose a world', () => this.starChart(), '#4fd2e6');
    st('dropship', 'dropship', 'Board the dropship', () => this.dropship(), '#f5822a');
    st('forge', 'forge', 'Forge — upgrade gear', () => this.forge());
    st('hearth', 'reactor', 'Reactor — engineering upgrades', () => this.engineering(), '#e8b45a');
    st('core_scanner', 'core_scanner', 'Core scanner — Ash Core', () => this.medbay(), '#4fd2e6');
    st('survivors', 'mess', 'Mess — crew & quests', () => this.quarters());
    st('training_entry', 'training', 'Combat simulation', () => this.training());
    const maren = this.npcAt('npc_maren');
    if (maren) I.push({ id: 'shop', x: maren.x + 24, y: maren.y, r: 22, label: 'Counter — buy gear', act: () => this.shop() });
    I.push({ id: 'locker', x: (this.npcAt('player_start')?.x ?? 640) - 48, y: (this.npcAt('player_start')?.y ?? 820), r: 26, label: 'Locker — equip / stash', act: () => this.locker() });
  }

  tick() {
    // deck tracking → banner + autosave on deck transitions
    const p = this.player, tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    const d = HUB_DECK_DEFS.find((d) => tx >= d.x && ty >= d.y && tx < d.x + d.w && ty < d.y + d.h);
    if (d && d.id !== this.deck) {
      this.deck = d.id;
      this.toast((DECK_NAMES as any)[d.id]?.toUpperCase() ?? d.id.toUpperCase(), R.steel[4]);
      session.persist();
    }
    if (this.ctx.input.pressed('inventory')) this.locker();
  }

  override drawWorldExtras() {
    const Rn = this.ctx.renderer, t = Rn.time;
    // NPC sprites (hunter-vfx npc_* sheets): idle, 'talk' while their dialogue is open; face Rook
    const talking = this.dlg ? NPCS.find((n) => n.name === this.dlg!.base.speaker)?.id : null;
    for (const n of this.npcPos) {
      const sh = this.npcSheet(n.id);
      const anim = sh?.anims[talking === n.id ? 'talk' : 'idle'] ?? sh?.anims.idle;
      const dx = this.player.x - n.x, near = Math.abs(dx) > 24;
      const fa = (near ? anim?.side : anim?.down) ?? anim?.down ?? anim?.side;
      if (fa) {
        const tot = fa.durations.reduce((a: number, b: number) => a + b, 0); let tm = (t * 1000 + n.x * 7) % tot, i = 0;
        while (tm > fa.durations[i] && i < fa.frames.length - 1) tm -= fa.durations[i++];
        const flip = near && dx < 0;
        Rn.drawSprite(fa.frames[i] as any, (fa.emissive?.[i] ?? null) as any, n.x - (flip ? (fa.frames[i] as any).width - fa.ox : fa.ox), n.y - fa.oy, { sortY: n.y, flip });
      } else {
        Rn.drawRect(n.x - 4, n.y - 21, 8, 16, n.color, { sortY: n.y });
      }
      Rn.light(n.x, n.y - 12, 46, n.color, 0.35);
    }
    // station beacons
    for (const it of this.interact) if (!it.id.startsWith('npc_')) Rn.light(it.x, it.y - 6, 30, it.id === 'dropship' && session.flow.state.planet ? 0xf5822a : 0x4fd2e6, it === this.focus ? 0.8 : 0.3);
  }

  override drawUiExtras(ctx: CanvasRenderingContext2D) {
    const f = session.flow.state, w = session.save.wallet;
    const obj = f.planet ? `Course set: ${PLANET_NAME[f.planet]} — board the dropship in the Hangar` : 'Bridge: choose a world on the star chart';
    drawText(ctx, obj, 632, 8, { align: 'right', outline: true, color: f.planet ? R.ember[4] : R.cyan[4] });
    drawText(ctx, `Scrap ${w.scrap}   Ash ${w.ash}   Cores ${w.cores}   Fragments ${w.fragments ?? 0}`, 632, 20, { align: 'right', outline: true, color: R.bone[4] });
    if (this.deck) drawText(ctx, `THE LAST EMBER · ${(DECK_NAMES as any)[this.deck] ?? this.deck}`, 632, 32, { align: 'right', outline: true, color: R.steel[3] });
  }
  override hudExtras() { return { scrap: session.save.wallet.scrap, ash: session.save.wallet.ash }; }

  // ------------------------------------------------------------ interactions
  talk(id: string) {
    const n = NPCS.find((x) => x.id === id)!;
    const g = safe(() => npcGreeting(n.id, session.save, createRng(session.save.counter + id.length)), null);
    const next: Record<string, () => void> = { ilo: () => this.starChart(), maren: () => this.shop(), cinder: () => this.forge(), juno: () => this.engineering(), okoro: () => this.medbay() };
    this.say({ speaker: n.name, role: n.role, portraitId: n.id, lines: [g?.text ?? n.fallback[0]], onDone: () => next[id]?.() });
  }

  starChart() {
    const unlocked = safe(() => unlockedPlanets(session.save), ['ashkar'] as PlanetId[]);
    const all: PlanetId[] = ['ashkar', 'ulun', 'verge'];
    const items: ListItem[] = all.map((p) => ({ label: PLANET_NAME[p], disabled: !unlocked.includes(p), right: unlocked.includes(p) ? `deepest ${session.save.progress.lifetime.deepestFloor[p] + 1}` : 'gate offline', detail: unlocked.includes(p) ? '3 strata · warden guards the gate core' : 'Defeat the previous warden to calibrate this gate' }));
    this.ui.push(new ListScreen({ title: 'Star Chart', subtitle: 'Distress signals on the Circuit', items, onPick: (i, s) => {
      s.close(); session.choosePlanet(all[i]); this.toast(`Course set for ${PLANET_NAME[all[i]]}. Board the dropship in the Hangar.`, R.ember[4]);
    } }));
  }

  dropship() {
    const f = session.flow.state;
    if (!f.planet) { this.say({ speaker: 'Dropship', lines: ['No course plotted. Archivist Ilo plots drops from the star chart on the Bridge.'] }); return; }
    const L = session.save.loadout;
    const items: ListItem[] = [
      { label: `Weapon: ${L.weapon ? itemName(L.weapon) : '—'}`, disabled: true },
      { label: `Armor: ${L.armor ? itemName(L.armor) : '—'}`, disabled: true },
      { label: `Charm: ${L.charm ? itemName(L.charm) : '—'}`, disabled: true },
      { label: `Pack: ${session.save.pack.length} items (lost if you die)`, disabled: true },
      { label: 'Change loadout (locker)' },
      { label: `Stash pack items (${session.save.pack.length}) — keep them safe`, disabled: !session.save.pack.length },
      { label: `LAUNCH — ${f.planet.toUpperCase()}`, color: R.ember[4] },
    ];
    const ls = new ListScreen({ title: 'Dropship — loadout check', subtitle: PLANET_NAME[f.planet], items, onPick: (i, s) => {
      s.close();
      if (i === 4) { this.locker(); return; }
      if (i === 5) { const room = 40 - session.save.stash.length; const mv = session.save.pack.splice(0, Math.max(0, room)); session.save.stash.push(...mv); session.persist(); this.toast(`${mv.length} items stashed`, R.cyan[4]); this.dropship(); return; }
      this.launch();
    } });
    ls.index = 6;
    this.ui.push(ls);
  }

  launch(seed?: number) {
    const run = session.deploy(seed ?? (this.ctx.params.get('seed') ? +this.ctx.params.get('seed')! : undefined));
    if (!run) return;
    try { audio.play('ui_confirm' as any); } catch { /* */ }
    this.transition('DROP', `Descending to ${PLANET_NAME[run.planet]}`, () => this.ctx.scenes.go('dungeon', { fromHub: true }), 300);
  }

  shop() {
    if (!this.stock) this.stock = safe(() => rollShopStock(session.save, createRng(session.save.counter * 31 + 7)), null);
    if (!this.stock) return;
    const st = this.stock;
    const items: ListItem[] = st.offers.map((o) => ({ label: o.kind === 'flask' ? 'Ember flask' : itemName(o.item!), right: o.sold ? 'SOLD' : `${o.price} scrap`, disabled: o.sold, color: o.item ? RARITY_COL[o.item.rarity] : undefined, detail: o.item ? `${RARITY_LABEL[o.item.rarity]} ${o.item.slot} · ilvl ${o.item.ilvl ?? 1}` : '' }));
    this.ui.push(new ListScreen({ title: "Maren's counter", subtitle: `You have ${session.save.wallet.scrap} scrap`, items, onPick: (i, s) => {
      const o = st.offers[i];
      const r = purchase(st, o.id, session.save.wallet.scrap) as any;
      if (!r.ok) { this.toast(r.error === 'cantAfford' ? 'Not enough scrap.' : 'Sold out.', R.crimson[4]); return; }
      this.stock = r.stock;
      session.save.wallet.scrap = r.scrap;
      if (r.offer?.item) session.save.pack.push(r.offer.item);
      session.persist(); s.close(); this.toast(`Bought ${o.item ? itemName(o.item) : 'flask'} → pack`, R.cyan[4]); this.shop();
    } }));
  }

  locker() {
    const s0 = session.save, L = s0.loadout;
    const entries = [...s0.pack.map((it) => ({ it, where: 'pack' })), ...s0.stash.map((it) => ({ it, where: 'stash' }))];
    const items: ListItem[] = [
      { label: `Equipped: ${[L.weapon, L.armor, L.charm].map((x) => (x ? itemName(x) : '—')).join(' · ')}`, disabled: true },
      ...entries.map((e) => ({ label: itemName(e.it), right: `${e.where} · ${e.it.slot}`, color: RARITY_COL[e.it.rarity], detail: 'Enter: equip (replaced gear goes to your pack)' })),
    ];
    if (!entries.length) items.push({ label: 'Pack and stash are empty', disabled: true });
    this.ui.push(new ListScreen({ title: 'Locker', subtitle: 'Equipped gear always comes home', items, width: 440, onPick: (i, s) => {
      const e = entries[i - 1]; if (!e) return;
      const inv = { loadout: s0.loadout, pack: s0.pack, stash: s0.stash } as any;
      const r = equip(inv, e.it.uid) as any;
      if (r.ok === false) { this.toast('Cannot equip that.', R.crimson[4]); return; }
      const n = r.inv ?? r.inventory ?? inv;
      session.save.loadout = n.loadout; session.save.pack = n.pack; session.save.stash = n.stash;
      session.persist(); this.applyLoadout(session.save.loadout); s.close(); this.toast(`Equipped ${itemName(e.it)}`, R.cyan[4]);
    } }));
  }

  forge() {
    const s0 = session.save, L = s0.loadout;
    const slots = (['weapon', 'armor', 'charm'] as const).filter((k) => L[k]);
    const cost = (lvl: number) => ({ scrap: 40 + lvl * 40, ash: 10 + lvl * 15 });
    const items: ListItem[] = slots.map((k) => { const it = L[k]!; return { label: `${itemName(it)} +${it.level}`, right: it.level >= 5 ? 'MAX' : formatCost(cost(it.level)), disabled: it.level >= 5 }; });
    this.ui.push(new ListScreen({ title: 'Old Cinder — the Forge', subtitle: 'Upgrade equipped gear', items, onPick: (i, s) => {
      const it = L[slots[i]]!;
      const w = pay(session.save.wallet, cost(it.level));
      if (!w) { this.toast('Not enough scrap/ash.', R.crimson[4]); return; }
      session.save.wallet = w; it.level++;
      session.event({ type: 'itemUpgraded', level: it.level });
      session.persist(); this.applyLoadout(session.save.loadout); s.close(); this.toast(`${itemName(it)} reforged to +${it.level}`, R.ember[4]); this.forge();
    } }));
  }

  engineering() {
    const list = safe(() => metaShopList(session.save, 'engineering' as any), [] as any[]);
    const items: ListItem[] = list.map((m: any) => ({ label: `${m.def.name} ${m.level}/${m.def.maxLevel}`, right: m.cost ? formatCost(m.cost) : 'MAX', disabled: m.status !== 'available', detail: m.def.desc }));
    this.ui.push(new ListScreen({ title: 'Engineering — Juno', subtitle: 'Reactor upgrades, repairs, gate calibration', items, width: 460, onPick: (i, s) => {
      const r = buyMeta(session.save, list[i].def.id);
      if (!r.ok) { this.toast(`Cannot buy: ${r.error}`, R.crimson[4]); return; }
      session.save = r.save; session.persist(); this.applyLoadout(session.save.loadout); s.close();
      this.toast(`${list[i].def.name} installed`, R.ember[4]);
      if (list[i].def.kind === 'repair') this.toast('Deck repaired — the ship will show it next time you dock.', R.cyan[4]);
      this.engineering();
    } }));
  }

  medbay() {
    const list = safe(() => coreList(session.save), [] as any[]);
    const items: ListItem[] = list.map((c: any) => ({ label: `${c.def.name} ${c.level}/${c.def.costs.length}`, right: c.cost != null ? `${c.cost} frag` : 'MAX', disabled: c.status !== 'available', detail: c.status === 'medbayDamaged' ? 'Medbay is damaged: Juno can repair it in Engineering' : c.def.desc }));
    this.ui.push(new ListScreen({ title: 'Medbay — the Ash Core', subtitle: `Fragments: ${session.save.wallet.fragments ?? 0}`, items, width: 460, onPick: (i, s) => {
      const r = absorbCore(session.save, list[i].def.id);
      if (!r.ok) { this.toast(`Cannot absorb: ${r.error}`, R.crimson[4]); return; }
      session.save = r.save; session.persist(); this.applyLoadout(session.save.loadout); s.close();
      this.say({ speaker: r.memory.owner, role: 'memory fragment', portraitId: 'rook', lines: [r.memory.text] });
    } }));
  }

  quarters() {
    const s0 = session.save;
    const avail = safe(() => availableQuests(s0), [] as any[]);
    const active = Object.keys(s0.progress.quests.active), done = s0.progress.quests.completed.filter((q) => !s0.progress.quests.claimed.includes(q));
    const rows: Array<{ k: 'accept' | 'claim' | 'info' | 'crew'; id: string }> = [];
    const items: ListItem[] = [];
    for (const c of s0.crew ?? []) { rows.push({ k: 'crew', id: c }); items.push({ label: `Talk: ${SURVIVOR_DEFS[c]?.name ?? c}`, right: SURVIVOR_DEFS[c]?.role }); }
    for (const id of done) { rows.push({ k: 'claim', id }); items.push({ label: `Claim: ${QUEST_DEFS[id]?.title ?? id}`, right: QUEST_DEFS[id] ? formatCost(QUEST_DEFS[id].reward) : '', color: R.ember[4] }); }
    for (const id of active) { const p = safe(() => questProgress(s0, id), { current: 0, goal: 1 }); rows.push({ k: 'info', id }); items.push({ label: `${QUEST_DEFS[id]?.title ?? id}`, right: `${p.current}/${p.goal}`, disabled: true }); }
    for (const q of avail.slice(0, 6)) { rows.push({ k: 'accept', id: q.id }); items.push({ label: `Accept: ${q.title}`, right: q.giver, detail: q.desc }); }
    if (!items.length) items.push({ label: 'The mess is quiet. Rescue survivors on the planets.', disabled: true });
    this.ui.push(new ListScreen({ title: 'Crew Quarters & Mess', subtitle: `${(s0.crew ?? []).length} survivors aboard`, items, width: 460, onPick: (i, s) => {
      const r = rows[i]; if (!r) return;
      if (r.k === 'crew') { s.close(); this.say({ speaker: SURVIVOR_DEFS[r.id]?.name ?? r.id, portraitId: 'survivor_b', lines: [safe(() => crewGreeting(r.id, createRng(Date.now() & 0xffff)), null) ?? '...'] }); return; }
      const n = r.k === 'accept' ? acceptQuest(session.save, r.id) : claimQuest(session.save, r.id);
      if (n) { session.save = n; session.persist(); this.toast(r.k === 'accept' ? 'Quest accepted' : 'Reward claimed', R.cyan[4]); }
      s.close(); this.quarters();
    } }));
  }

  training() {
    this.transition('TRAINING DECK', 'Combat simulation', () => this.ctx.scenes.go('lab'), 100);
  }

  override debug() {
    const self = this;
    return mergeLive(this.baseDebug(), { get hubVariant() { return self.variant; }, get deck() { return self.deck; }, launch: (seed?: number) => self.launch(seed), choose: (p: PlanetId) => session.choosePlanet(p) });
  }
}

function safe<T>(fn: () => T, fb: T): T { try { return fn(); } catch (e) { console.warn('[hub]', e); return fb; } }
