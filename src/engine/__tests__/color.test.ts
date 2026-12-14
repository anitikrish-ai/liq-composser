import { describe, it, expect } from 'vitest';
import { parseColor, toHex, hslToRgb, contrastRatio, contrastGrade, srgbToOklch, formatOklch } from '../color';

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

describe('parseColor and toHex', () => {
  it('reads six and three digit hex', () => {
    expect(parseColor('#ff8800')).toEqual({ r: 255, g: 136, b: 0 });
    expect(parseColor('#abc')).toEqual({ r: 170, g: 187, b: 204 });
  });

  it('reads hsl() and hsla()', () => {
    expect(parseColor('hsl(220, 85%, 48%)')).not.toBeNull();
    expect(parseColor('hsla(0, 100%, 50%, 0.5)')).not.toBeNull();
  });

  it('returns null for unsupported input', () => {
    expect(parseColor('rebeccapurple')).toBeNull();
    expect(parseColor('#12')).toBeNull();
  });

  it('converts hsl to rgb correctly', () => {
    expect(hslToRgb(0, 100, 50)).toEqual({ r: 255, g: 0, b: 0 });
    const grey = hslToRgb(200, 0, 50);
    expect(grey.r).toBeCloseTo(127.5, 6);
    expect(grey.g).toBeCloseTo(127.5, 6);
  });

  it('round-trips hex through toHex', () => {
    expect(toHex(parseColor('#0088ff')!)).toBe('#0088ff');
    expect(toHex({ r: 300, g: -4, b: 127.6 })).toBe('#ff0080');
  });
});

describe('WCAG contrast', () => {
  it('gives 21:1 for black on white', () => {
    expect(contrastRatio(WHITE, BLACK)).toBeCloseTo(21, 6);
  });

  it('gives 1:1 for a colour on itself', () => {
    expect(contrastRatio(WHITE, WHITE)).toBeCloseTo(1, 6);
  });

  it('matches the published ratio for #777777 on white (about 4.48:1)', () => {
    expect(contrastRatio(parseColor('#777777')!, WHITE)).toBeCloseTo(4.48, 2);
  });

  it('grades ratios against the WCAG thresholds', () => {
    expect(contrastGrade(7.2)).toBe('AAA');
    expect(contrastGrade(4.6)).toBe('AA');
    expect(contrastGrade(3.2)).toBe('AA large');
    expect(contrastGrade(2)).toBe('fail');
  });
});

describe('OKLCH', () => {
  it('puts white at lightness 1 with no chroma', () => {
    const lch = srgbToOklch(WHITE);
    expect(lch.l).toBeCloseTo(1, 3);
    expect(lch.c).toBeCloseTo(0, 3);
  });

  it('matches the published OKLCH of pure red', () => {
    const lch = srgbToOklch({ r: 255, g: 0, b: 0 });
    expect(lch.l).toBeCloseTo(0.628, 2);
    expect(lch.c).toBeCloseTo(0.258, 2);
    expect(lch.h).toBeCloseTo(29.2, 0);
  });

  it('formats CSS oklch() notation', () => {
    expect(formatOklch({ l: 0.628, c: 0.2577, h: 29.23 })).toBe('oklch(62.8% 0.258 29.2)');
  });
});
