import { describe, expect, it } from 'vitest';
import { measureText, wrapText, stripTags, parseRich, FONTS } from '@/ui/font';
import { BODY_GLYPHS } from '@/ui/fontBody';

describe('bitmap font', () => {
  it('covers printable ASCII', () => {
    for (let c = 32; c < 127; c++) expect(BODY_GLYPHS[String.fromCharCode(c)], String.fromCharCode(c)).toBeDefined();
  });
  it('glyph rows are consistent width', () => {
    for (const [ch, g] of Object.entries(BODY_GLYPHS)) {
      const rows = g.split('|');
      expect(new Set(rows.map((r) => r.length)).size, ch).toBe(1);
      expect(rows.length === 7 || rows.length === 8 || rows.length === 9, ch).toBe(true);
    }
  });
  it('measures proportionally with 1px spacing', () => {
    expect(measureText('')).toBe(0);
    expect(measureText('i')).toBe(1);
    expect(measureText('ii')).toBe(3);
    expect(measureText('A')).toBe(5);
    expect(measureText('A', 'body', 2)).toBe(10);
    expect(measureText('ab\nabcd')).toBe(measureText('abcd'));
  });
  it('ignores colour tags when measuring', () => {
    expect(measureText('{burn}Burn{/} x')).toBe(measureText('Burn x'));
    expect(stripTags('a {{b')).toBe('a {b');
    expect(parseRich('x{rend}y{/}z').map((s) => s.text)).toEqual(['x', 'y', 'z']);
  });
  it('wraps within width and carries open tags', () => {
    const text = 'Hits apply {burn}burning slag to every enemy nearby{/} for a while';
    const lines = wrapText(text, 60);
    for (const l of lines) expect(measureText(l)).toBeLessThanOrEqual(60);
    expect(lines.map(stripTags).join(' ')).toBe(stripTags(text));
    expect(lines.slice(1).some((l) => l.startsWith('{burn}'))).toBe(true);
  });
  it('hard-splits overlong words and honours newlines', () => {
    const lines = wrapText('AAAAAAAAAAAAAAAA', 20);
    expect(lines.length).toBeGreaterThan(1);
    expect(wrapText('a\nb', 100)).toEqual(['a', 'b']);
  });
  it('heading face maps lowercase to caps', () => {
    expect(measureText('ash', 'head')).toBe(measureText('ASH', 'head'));
    expect(FONTS.head.lineHeight).toBe(14);
    expect(FONTS.body.lineHeight).toBe(9);
  });
});
