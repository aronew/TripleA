/**
 * Game-loop flow state machine (pure). Scenes call `flow.send(ev)`; illegal transitions are ignored and logged.
 *   title --new/continue--> hub --planetChosen--> hub(briefed) --deploy--> drop --landed--> dungeon
 *   dungeon --floorExit--> drop(next floor) ... --extract--> returning --docked--> summary --ack--> hub
 *   dungeon --died--> returning(death) --docked--> summary --ack--> hub
 */
import type { PlanetId } from '../../shared/types';

export type Phase = 'title' | 'hub' | 'drop' | 'dungeon' | 'returning' | 'summary';
export type FlowEvent =
  | { type: 'new' } | { type: 'continue' }
  | { type: 'planetChosen'; planet: PlanetId }
  | { type: 'deploy' } | { type: 'landed' } | { type: 'floorExit' }
  | { type: 'extract' } | { type: 'died' } | { type: 'docked' } | { type: 'ack' } | { type: 'quit' };

export interface FlowState { phase: Phase; planet: PlanetId | null; floor: number; outcome: 'died' | 'returned' | null }

export const FLOORS_PER_RUN = 3; // 0,1 explore; 2 = boss arena

export function initialFlow(): FlowState { return { phase: 'title', planet: null, floor: 0, outcome: null }; }

export function reduce(s: FlowState, ev: FlowEvent): FlowState | null {
  switch (s.phase) {
    case 'title': return ev.type === 'new' || ev.type === 'continue' ? { ...s, phase: 'hub' } : null;
    case 'hub':
      if (ev.type === 'planetChosen') return { ...s, planet: ev.planet };
      if (ev.type === 'deploy' && s.planet) return { ...s, phase: 'drop', floor: 0, outcome: null };
      if (ev.type === 'quit') return { ...s, phase: 'title' };
      return null;
    case 'drop': return ev.type === 'landed' ? { ...s, phase: 'dungeon' } : null;
    case 'dungeon':
      if (ev.type === 'floorExit') return s.floor + 1 < FLOORS_PER_RUN ? { ...s, phase: 'drop', floor: s.floor + 1 } : null;
      if (ev.type === 'extract') return { ...s, phase: 'returning', outcome: 'returned' };
      if (ev.type === 'died') return { ...s, phase: 'returning', outcome: 'died' };
      return null;
    case 'returning': return ev.type === 'docked' ? { ...s, phase: 'summary' } : null;
    case 'summary': return ev.type === 'ack' ? { ...s, phase: 'hub', planet: null, floor: 0 } : null;
  }
}

export class Flow {
  state = initialFlow();
  log: string[] = [];
  send(ev: FlowEvent): boolean {
    const n = reduce(this.state, ev);
    this.log.push(`${this.state.phase} --${ev.type}--> ${n ? n.phase : 'IGNORED'}`);
    if (this.log.length > 60) this.log.shift();
    if (!n) return false;
    this.state = n;
    return true;
  }
}
