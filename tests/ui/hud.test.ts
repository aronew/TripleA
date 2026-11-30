import { describe, expect, it } from 'vitest';
import { vitalsLayout } from '@/ui/hud';

describe('HUD vitals layout', () => {
  it('dash block never overlaps the Ash Core label or bar, for any segment count', () => {
    for (const segs of [1, 2, 3, 4, 5, 6]) {
      const l = vitalsLayout(segs);
      expect(l.dashX).toBeGreaterThanOrEqual(l.labelEnd + 4);
      expect(l.dashX).toBeGreaterThanOrEqual(l.barEnd + 4);
    }
  });
});
