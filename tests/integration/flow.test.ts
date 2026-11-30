import { describe, it, expect } from 'vitest';
import { reduce, initialFlow, Flow, FLOORS_PER_RUN } from '../../src/game/flow/state';
import { newSave, startRun, resolveDeath, resolveReturn } from '../../src/game/flow/persistence';
import { makeBasicItem } from '../../src/systems/items';

describe('flow state machine', () => {
  it('runs the full loop title → hub → drop → dungeon floors → return → summary → hub', () => {
    const f = new Flow();
    expect(f.send({ type: 'deploy' })).toBe(false); // illegal from title
    expect(f.send({ type: 'new' })).toBe(true);
    expect(f.send({ type: 'deploy' })).toBe(false); // no planet chosen yet
    f.send({ type: 'planetChosen', planet: 'ashkar' });
    expect(f.send({ type: 'deploy' })).toBe(true);
    expect(f.state.phase).toBe('drop');
    f.send({ type: 'landed' });
    for (let i = 1; i < FLOORS_PER_RUN; i++) { expect(f.send({ type: 'floorExit' })).toBe(true); expect(f.state.floor).toBe(i); f.send({ type: 'landed' }); }
    expect(f.send({ type: 'floorExit' })).toBe(false); // boss floor has no next floor
    f.send({ type: 'extract' });
    expect(f.state).toMatchObject({ phase: 'returning', outcome: 'returned' });
    f.send({ type: 'docked' }); f.send({ type: 'ack' });
    expect(f.state).toMatchObject({ phase: 'hub', planet: null, floor: 0 });
  });
  it('death goes through returning with outcome died', () => {
    let s = reduce({ ...initialFlow(), phase: 'dungeon', planet: 'ulun', floor: 1 }, { type: 'died' })!;
    expect(s).toMatchObject({ phase: 'returning', outcome: 'died' });
    expect(reduce(s, { type: 'ack' })).toBeNull();
  });
});

function carriedRun() {
  const save = newSave(0);
  save.pack = [makeBasicItem('coat_drifter', 'hubpack')];
  save.stash = [makeBasicItem('coat_drifter', 'stashed')];
  save.wallet.scrap = 50; save.wallet.ash = 5;
  const { save: s, run } = startRun(save, 'ashkar', 1);
  run.scrap = 120; run.ash = 30; run.cores = 1; run.fragments = 2; run.rescued = ['crew_bram'];
  run.blueprints = ['bp_x']; run.augments = [{ id: 'aug', level: 1 } as any];
  run.pack.push(makeBasicItem('carbine_ash', 'found'));
  run.materials.slag = 3;
  run.loadout = { ...run.loadout, weapon: makeBasicItem('carbine_ash', 'newgun') };
  return { s, run };
}

describe('persistence rules (VISION table)', () => {
  it('startRun moves the hub pack into the run', () => {
    const { s, run } = carriedRun();
    expect(s.pack).toHaveLength(0); expect(run.pack.map((i) => i.uid)).toContain('hubpack');
  });
  it('death: keeps ash/cores/blueprints/stash/equipped/crew; loses scrap, pack, augments, materials', () => {
    const { s, run } = carriedRun();
    const { save, summary } = resolveDeath(s, run);
    expect(save.wallet.ash).toBe(35); expect(save.wallet.cores).toBe(1); expect(save.wallet.fragments).toBe(2);
    expect(save.wallet.scrap).toBe(50); expect(save.wallet.materials.slag).toBe(0);
    expect(save.pack).toHaveLength(0); expect(save.stash.map((i) => i.uid)).toEqual(['stashed']);
    expect(save.loadout.weapon?.uid).toBe('newgun');
    expect(save.blueprints).toContain('bp_x'); expect(save.crew).toContain('crew_bram');
    expect(summary.outcome).toBe('died');
    expect(summary.lost.map((l) => l.kind).sort()).toEqual(['augment', 'item', 'item', 'materials', 'scrap']);
    expect(summary.kept.some((l) => l.kind === 'equipped')).toBe(true);
    expect(save.activeRun).toBeNull();
    expect(save.progress.lifetime.deaths).toBe(1);
  });
  it('return: everything carried comes home; augments end', () => {
    const { s, run } = carriedRun();
    const { save, summary } = resolveReturn(s, run);
    expect(save.wallet.scrap).toBe(170); expect(save.wallet.materials.slag).toBe(3);
    expect(save.pack.map((i) => i.uid).sort()).toEqual(['found', 'hubpack']);
    expect(summary.lost).toHaveLength(0); expect(summary.ended.map((l) => l.kind)).toEqual(['augment']);
    expect(save.progress.lifetime.returns).toBe(1);
  });
});
