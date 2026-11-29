import { describe, it, expect } from 'vitest';
import { ALL_TEMPLATES, variantErrors, validVariants } from '@/gen/rooms';
import type { PlanetId } from '@/shared/types';

const PLANETS: PlanetId[] = ['ashkar', 'ulun', 'verge'];
describe('room templates', () => {
  it('has >= 40 distinct templates', () => { expect(ALL_TEMPLATES.length).toBeGreaterThanOrEqual(40); expect(new Set(ALL_TEMPLATES.map((t) => t.id)).size).toBe(ALL_TEMPLATES.length); });
  for (const t of ALL_TEMPLATES) {
    it(`${t.id} identity variant valid on its planets`, () => {
      for (const p of t.planets ?? PLANETS) expect(variantErrors(t, 'id', p)).toEqual([]);
      expect(validVariants(t, (t.planets ?? PLANETS)[0]).length).toBeGreaterThan(0);
    });
  }
});
