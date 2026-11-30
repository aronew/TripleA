/**
 * Scripted economy simulation: drives the real loot/meta/smith/run code through abstract expeditions.
 * Combat is abstracted as a per-room death hazard scaled by player power and a learning curve.
 * Used by tests/systems/economy_sim.test.ts and `simulateCampaigns()` for balance reports.
 */
import { BOSS_OF, type PlanetId, type SaveData } from './types';
import { createRng, chance, randInt, type Rng } from './rng';
import { rollLoot, floorClearReward, emptyLootState, type LootSource } from './loot';
import { startRun, gainLoot, resolveDeath, resolveReturn, rescueSurvivor, runEquip } from './run';
import { playerStats, survivorsAvailable } from './progression';
import { applyEvent } from './quests';
import { buyMeta, absorbCore, coreStatus } from './meta';
import { upgradeItem } from './smith';
import { newSave } from './save';
import { CORE_NODES } from '../data/core';

/** Death hazard per combat room by floor (0,1) and boss fight death chance at power 1, skill 1. */
export const SIM_HAZARD = { room: [0.04, 0.06], elite: [0.07, 0.1], boss: 2.1 };
/** planet difficulty vs power (gear found on deeper planets is not auto-equipped by the sim) */
export const SIM_PLANET_HAZARD: Record<PlanetId, number> = { ashkar: 1, ulun: 1.45, verge: 1.9 };
export const SIM_ROOMS = { combat: 10, enemiesPerRoom: 7, elites: 2, chests: 2 };

export interface SimRunLog {
  run: number; planet: PlanetId; outcome: 'died' | 'returned'; floor: number; bossKilled: boolean;
  scrap: number; ash: number; fragments: number; cores: number; kills: number;
}

function power(save: SaveData, run: { loadout: SaveData['loadout'] }): number {
  const s = playerStats(save, run.loadout);
  return (s.maxHp / 100) * (1 + s.armor) * Math.sqrt(s.damageMult * s.fireRate!);
}

/** Simulate one expedition. Returns the resolved save and a log line. */
export function simulateRun(save0: SaveData, rng: Rng, planet: PlanetId, runIndex: number): { save: SaveData; log: SimRunLog } {
  let { save, run } = startRun(save0, { planet, seed: Math.floor(rng.next() * 1e9) });
  const skill = Math.min(1.8, 1 + 0.2 * save.progress.lifetime.runs);
  let p = (power(save, run) * skill) / SIM_PLANET_HAZARD[planet];
  let loot = emptyLootState();
  let flasks = run.flasks;
  const ctx = (floor: number) => ({ planet, floor, unlocks: save.unlocks, ownedBlueprints: save.blueprints });
  const take = (src: LootSource, floor: number) => {
    const r = rollLoot(rng, src, ctx(floor), loot);
    loot = r.state;
    run = gainLoot(run, r.drop).run;
  };
  const survive = (hazard: number) => {
    if (!chance(rng, Math.min(0.95, hazard / p))) return true;
    if (flasks > 0) { flasks--; return true; } // a flask saves one near-death
    return false;
  };
  let died = false; let bossKilled = false;
  for (let floor = 0; floor < 2 && !died; floor++) {
    run = { ...run, floor };
    for (let r = 0; r < SIM_ROOMS.combat && !died; r++) {
      if (!survive(SIM_HAZARD.room[floor])) { died = true; break; }
      for (let e = 0; e < SIM_ROOMS.enemiesPerRoom; e++) { take({ kind: 'enemy' }, floor); run = { ...run, kills: run.kills + 1 }; }
      run = { ...run, roomsCleared: run.roomsCleared + 1 };
      if (r === 4) for (let c = 0; c < SIM_ROOMS.chests; c++) take({ kind: 'chest', tier: c === 0 || !chance(rng, 0.4) ? 'common' : 'rare' }, floor);
    }
    for (let e = 0; e < SIM_ROOMS.elites && !died; e++) { if (!survive(SIM_HAZARD.elite[floor])) died = true; else take({ kind: 'elite' }, floor); }
    // equip any found gear that raises power (a sensible player checks the pack each floor)
    if (!died) for (const it of run.pack.slice()) {
      const cand = runEquip(run, it.uid);
      if (power(save, cand) > power(save, run) * 1.01) run = cand;
    }
    p = (power(save, run) * skill) / SIM_PLANET_HAZARD[planet];
    if (!died) {
      const surv = survivorsAvailable(save, planet, run.rescued);
      if (surv.length && chance(rng, 0.35)) run = rescueSurvivor(run, surv[0]);
      const fc = floorClearReward(planet, floor);
      run = { ...run, ash: run.ash + fc.ash, scrap: run.scrap + fc.scrap, fragments: run.fragments + fc.fragments };
    }
  }
  if (!died) {
    run = { ...run, floor: 2 };
    const boss = BOSS_OF[planet];
    if (chance(rng, Math.min(0.97, SIM_HAZARD.boss / Math.pow(p, 1.5)))) died = true;
    else {
      bossKilled = true;
      const first = !save.progress.lifetime.bossKills[boss];
      take({ kind: 'boss', bossId: boss, firstKill: first }, 2);
      save = { ...save, progress: applyEvent(save.progress, { type: 'bossDefeated', id: boss, planet }).progress };
    }
  }
  const log: SimRunLog = { run: runIndex, planet, outcome: died ? 'died' : 'returned', floor: run.floor, bossKilled,
    scrap: run.scrap, ash: run.ash, fragments: run.fragments, cores: run.cores, kills: run.kills };
  const res = died ? resolveDeath(save, run) : resolveReturn(save, run);
  return { save: res.save, log };
}

/** Greedy hub spending policy between runs (what a sensible player buys first). */
export function spendPolicy(save: SaveData): { save: SaveData; bought: string[] } {
  let s = save; const bought: string[] = [];
  const order = ['repair_medbay', 'gate_ulun', 'vitality', 'flask', 'gate_verge', 'plating', 'dash_charge', 'repair_quarters', 'vitality', 'vitality', 'flask'];
  let progress = true;
  while (progress) {
    progress = false;
    for (const id of order) { const r = buyMeta(s, id); if (r.ok) { s = r.save; bought.push(id); progress = true; break; } }
    for (const n of CORE_NODES) if (coreStatus(s, n.id) === 'available') { const r = absorbCore(s, n.id); if (r.ok) { s = r.save; bought.push(n.id); progress = true; } }
    if ((s.loadout.weapon?.level ?? 5) < 3) { const r = upgradeItem(s, s.loadout.weapon!.uid); if (r.ok) { s = r.save; bought.push('upgrade'); progress = true; } }
  }
  return { save: s, bought };
}

export interface CampaignResult {
  logs: SimRunLog[];
  runsToFirstBoss: number | null;
  runsToSecondBoss: number | null;
  firstPurchaseRun: Record<string, number>;
}

/** Play up to `maxRuns` expeditions, always on the deepest unlocked planet. */
export function simulateCampaign(seed: number, maxRuns = 20): CampaignResult {
  const rng = createRng(seed);
  let save = newSave();
  const logs: SimRunLog[] = [];
  const firstPurchaseRun: Record<string, number> = {};
  let first: number | null = null; let second: number | null = null;
  for (let i = 1; i <= maxRuns; i++) {
    const planet: PlanetId = save.unlocks.includes('planet:ulun') ? 'ulun' : 'ashkar';
    const r = simulateRun(save, rng, planet, i);
    logs.push(r.log);
    if (r.log.bossKilled && planet === 'ashkar' && first === null) first = i;
    if (r.log.bossKilled && planet === 'ulun' && second === null) { second = i; }
    const sp = spendPolicy(r.save);
    for (const b of sp.bought) if (!(b in firstPurchaseRun)) firstPurchaseRun[b] = i;
    save = sp.save;
    if (second !== null) break;
  }
  void randInt;
  return { logs, runsToFirstBoss: first, runsToSecondBoss: second, firstPurchaseRun };
}

export interface CampaignStats {
  campaigns: number;
  medianRunsToFirstBoss: number;
  p90RunsToFirstBoss: number;
  medianRunsToSecondBoss: number | null;
  avgPerRun: Record<'died' | 'returned', { ash: number; scrap: number; fragments: number; kills: number; n: number }>;
  medianFirstPurchaseRun: Record<string, number>;
}

const median = (a: number[]) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

export function simulateCampaigns(n = 200, seed0 = 1): CampaignStats {
  const res = Array.from({ length: n }, (_, i) => simulateCampaign(seed0 + i));
  const firsts = res.map((r) => r.runsToFirstBoss ?? 99);
  const seconds = res.map((r) => r.runsToSecondBoss).filter((x): x is number => x !== null);
  const avg = { died: { ash: 0, scrap: 0, fragments: 0, kills: 0, n: 0 }, returned: { ash: 0, scrap: 0, fragments: 0, kills: 0, n: 0 } };
  for (const r of res) for (const l of r.logs) if (l.planet === 'ashkar') {
    const a = avg[l.outcome]; a.n++; a.ash += l.ash; a.scrap += l.scrap; a.fragments += l.fragments; a.kills += l.kills;
  }
  for (const k of ['died', 'returned'] as const) { const a = avg[k]; if (a.n) { a.ash /= a.n; a.scrap /= a.n; a.fragments /= a.n; a.kills /= a.n; } }
  const keys = new Set(res.flatMap((r) => Object.keys(r.firstPurchaseRun)));
  const fp: Record<string, number> = {};
  for (const k of keys) fp[k] = median(res.map((r) => r.firstPurchaseRun[k]).filter((x) => x !== undefined));
  const sf = firsts.slice().sort((a, b) => a - b);
  return {
    campaigns: n, medianRunsToFirstBoss: median(firsts), p90RunsToFirstBoss: sf[Math.floor(n * 0.9)],
    medianRunsToSecondBoss: seconds.length > n / 2 ? median(seconds) : null, avgPerRun: avg, medianFirstPurchaseRun: fp,
  };
}
