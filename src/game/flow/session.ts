/** Process-wide game session (integration): flow state + save + active run + last summary. */
import type { PlanetId } from '../../shared/types';
import type { GameEvent, RunState, RunSummary, SaveData } from '../../systems/types';
import { applySaveEvent } from '../../systems/quests';
import { Flow } from './state';
import { optional } from './deps';
import { loadSave, writeSave } from './save';
import * as P from './persistence';

type Resolver = (save: SaveData, run: RunState) => { save: SaveData; summary: RunSummary };

class Session {
  flow = new Flow();
  save: SaveData = P.newSave();
  run: RunState | null = null;
  summary: RunSummary | null = null;
  events: string[] = [];
  /** autosave count (evidence for e2e) */
  saves = 0;
  /** critic/test godmode: sticky across scenes; PlayBase also refills HP every step (covers DoT/area paths) */
  godmode = false;

  newGame() { this.save = P.newSave(); this.run = null; this.persist(); this.flow.send({ type: 'new' }); }
  continueGame(): boolean {
    const s = loadSave(); if (!s) return false;
    this.save = s; this.run = null; this.flow.send({ type: 'continue' }); return true;
  }
  persist() { writeSave(this.save); this.saves++; }

  choosePlanet(p: PlanetId) { this.flow.send({ type: 'planetChosen', planet: p }); }
  deploy(seed?: number): RunState | null {
    const planet = this.flow.state.planet; if (!planet) return null;
    if (!this.flow.send({ type: 'deploy' })) return null;
    const r = P.startRun(this.save, planet, seed);
    this.save = r.save; this.run = r.run; this.persist();
    return this.run;
  }
  /** direct dungeon entry (?scene=dungeon) without the hub */
  debugRun(planet: PlanetId, floor: number, seed: number): RunState {
    this.flow.state = { phase: 'dungeon', planet, floor, outcome: null };
    const r = P.startRun(this.save, planet, seed); this.save = r.save; this.run = r.run; this.run.floor = floor;
    return this.run;
  }
  event(ev: GameEvent) {
    try { this.save = applySaveEvent(this.save, ev).save; } catch { /* systems optional */ }
    this.events.push(ev.type); if (this.events.length > 200) this.events.shift();
  }
  resolve(outcome: 'died' | 'returned'): RunSummary | null {
    if (!this.run) return null;
    this.flow.send({ type: outcome === 'died' ? 'died' : 'extract' });
    const name = outcome === 'died' ? 'resolveDeath' : 'resolveReturn';
    const fn: Resolver = optional<Resolver>(name, '/src/systems/persistence.ts') ?? optional<Resolver>(name) ?? (outcome === 'died' ? P.resolveDeath : P.resolveReturn);
    let r: { save: SaveData; summary: RunSummary };
    try { r = fn(this.save, this.run); } catch { r = (outcome === 'died' ? P.resolveDeath : P.resolveReturn)(this.save, this.run); }
    this.save = r.save; this.summary = r.summary; this.run = null; this.persist();
    return this.summary;
  }
}

export const session = new Session();
(globalThis as any).__session = session;
