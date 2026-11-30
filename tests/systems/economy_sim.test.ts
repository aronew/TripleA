import { describe, expect, it } from 'vitest';
import { simulateCampaigns, simulateCampaign } from '../../src/systems/sim';

describe('economy simulation (100 scripted campaigns)', () => {
  const s = simulateCampaigns(100, 1);
  it('is deterministic per seed', () => {
    expect(simulateCampaign(7)).toEqual(simulateCampaign(7));
  });
  it('first Crucible Saint kill: median 2-4 runs, p90 within 7', () => {
    expect(s.medianRunsToFirstBoss).toBeGreaterThanOrEqual(2);
    expect(s.medianRunsToFirstBoss).toBeLessThanOrEqual(4);
    expect(s.p90RunsToFirstBoss).toBeLessThanOrEqual(7);
    expect(s.medianRunsToSecondBoss).not.toBeNull();
  });
  it('per-run income bands on Ashkar', () => {
    expect(s.avgPerRun.died.ash).toBeGreaterThan(15);
    expect(s.avgPerRun.died.ash).toBeLessThan(90);
    expect(s.avgPerRun.returned.ash).toBeGreaterThan(100);
    expect(s.avgPerRun.returned.fragments).toBeGreaterThanOrEqual(5);
  });
  it('first purchases are affordable early', () => {
    expect(s.medianFirstPurchaseRun.repair_medbay).toBeLessThanOrEqual(2);
    expect(s.medianFirstPurchaseRun.vitality).toBeLessThanOrEqual(3);
    expect(s.medianFirstPurchaseRun.core_heatsink).toBeLessThanOrEqual(3);
    expect(s.medianFirstPurchaseRun.gate_ulun).toBeLessThanOrEqual(5);
  });
});
