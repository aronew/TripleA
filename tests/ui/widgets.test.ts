import { describe, expect, it } from 'vitest';
import { placeTooltip, compareStats, ScrollList, canAfford } from '@/ui/widgets';
import type { ItemView } from '@/ui/types';

const it0 = (stats: ItemView['stats']): ItemView => ({ uid: 'x', name: 'x', slot: 'weapon', rarity: 'rare', level: 0, stats, mods: [] });

describe('widgets', () => {
  it('tooltips never leave the screen', () => {
    for (const [x, y] of [[0, 0], [600, 340], [320, 180], [630, 0], [0, 350]]) {
      const p = placeTooltip({ x, y, w: 20, h: 20 }, 220, 160);
      expect(p.x).toBeGreaterThanOrEqual(4); expect(p.y).toBeGreaterThanOrEqual(4);
      expect(p.x + 220).toBeLessThanOrEqual(636); expect(p.y + 160).toBeLessThanOrEqual(356);
    }
  });
  it('compares stats honouring lower-is-better', () => {
    const a = it0([{ key: 'dmg', label: 'D', value: 20 }, { key: 'heat', label: 'H', value: 0.1, fmt: 'pct', better: 'lower' }]);
    const b = it0([{ key: 'dmg', label: 'D', value: 15 }, { key: 'heat', label: 'H', value: 0.2, fmt: 'pct', better: 'lower' }, { key: 'crit', label: 'C', value: 0.1, fmt: 'pct' }]);
    const d = compareStats(a, b);
    expect(d.find((x) => x.line.key === 'dmg')!.good).toBe(true);
    expect(d.find((x) => x.line.key === 'heat')!.good).toBe(true);
    const lost = d.find((x) => x.line.key === 'crit')!;
    expect(lost.lost).toBe(true);
    expect(lost.good).toBe(false);
  });
  it('scroll list keeps focus visible', () => {
    const l = new ScrollList(20, 5);
    for (let i = 0; i < 7; i++) l.move(1);
    expect(l.index).toBe(7);
    expect(l.range()).toEqual([3, 8]);
    l.move(-8);
    expect(l.index).toBe(19);
  });
  it('affordability', () => {
    expect(canAfford({ scrap: 10, ash: 2 }, { scrap: 10, ash: 2 })).toBe(true);
    expect(canAfford({ core: 1 }, { scrap: 99 })).toBe(false);
  });
});

import { collapseEntries, SUMMARY_ROWS } from '@/ui/screens/story';
describe('summary collapse', () => {
  it('caps long lists with a +N more row, keeping currencies and rare items', () => {
    const list = [{ label: 'Scrap', amount: '900' }, ...Array.from({ length: 20 }, (_, i) => ({ label: `i${i}`, rarity: i === 15 ? 'relic' as const : 'common' as const }))];
    const out = collapseEntries(list);
    expect(out.length).toBe(SUMMARY_ROWS);
    expect(out[out.length - 1].label).toBe(`+${list.length - (SUMMARY_ROWS - 1)} more items`);
    expect(out.some((e) => e.label === 'Scrap')).toBe(true);
    expect(out.some((e) => e.label === 'i15')).toBe(true);
    expect(collapseEntries(list.slice(0, 5))).toHaveLength(5);
  });
});
