import { describe, it, expect } from 'vitest';
import { removeBackground, estimateBackground } from '../backgroundRemoval';
import { layoutPointFromRect } from '../dropPoint';

/** Build an RGBA image filled with one colour. */
function image(w: number, h: number, rgba: [number, number, number, number]) {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set(rgba, i * 4);
  return px;
}
const set = (px: Uint8ClampedArray, w: number, x: number, y: number, rgba: [number, number, number, number]) =>
  px.set(rgba, (y * w + x) * 4);
const alpha = (px: Uint8ClampedArray, w: number, x: number, y: number) => px[(y * w + x) * 4 + 3];

const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const RED: [number, number, number, number] = [220, 30, 30, 255];
const BLACK: [number, number, number, number] = [0, 0, 0, 255];

describe('removeBackground', () => {
  it('removes the background connected to the edge and keeps the subject', () => {
    const w = 10, h = 10;
    const px = image(w, h, WHITE);
    for (let y = 3; y <= 6; y++) for (let x = 3; x <= 6; x++) set(px, w, x, y, RED);
    const result = removeBackground(px, w, h);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(alpha(result.data, w, 0, 0)).toBe(0);
    expect(alpha(result.data, w, 5, 5)).toBe(255);
    expect(result.removedShare).toBeCloseTo(0.84, 2);
  });

  it('keeps a same-coloured area that the subject encloses', () => {
    const w = 12, h = 12;
    const px = image(w, h, WHITE);
    for (let y = 3; y <= 8; y++) {
      for (let x = 3; x <= 8; x++) {
        if (x === 3 || x === 8 || y === 3 || y === 8) set(px, w, x, y, BLACK);
      }
    }
    const result = removeBackground(px, w, h);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(alpha(result.data, w, 0, 0)).toBe(0);
    expect(alpha(result.data, w, 5, 5)).toBe(255);
  });

  it('respects the tolerance', () => {
    const w = 12, h = 12;
    const grey: [number, number, number, number] = [200, 200, 200, 255];
    const px = image(w, h, WHITE);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) set(px, w, x, y, grey);
    // A 4×4 subject keeps the loose run (about 89% removed) under the refusal limit.
    for (let y = 4; y <= 7; y++) for (let x = 4; x <= 7; x++) set(px, w, x, y, RED);
    const tight = removeBackground(px, w, h, { tolerance: 10 });
    const loose = removeBackground(px, w, h, { tolerance: 40 });
    expect(tight.ok && alpha(tight.data, w, 0, 0)).toBe(255);
    expect(loose.ok && alpha(loose.data, w, 0, 0)).toBe(0);
  });

  it('reports a transparent edge as nothing to remove', () => {
    const px = image(4, 4, [0, 0, 0, 0]);
    expect(removeBackground(px, 4, 4)).toEqual({ ok: false, error: 'transparent' });
  });

  it('refuses when the background would cover almost everything', () => {
    expect(removeBackground(image(8, 8, WHITE), 8, 8)).toEqual({ ok: false, error: 'too-much' });
  });

  it('estimates the background from the median of the edge', () => {
    const w = 6, h = 6;
    const px = image(w, h, WHITE);
    set(px, w, 0, 0, RED); // one odd corner pixel does not move the median
    expect(estimateBackground(px, w, h)).toEqual({ r: 255, g: 255, b: 255 });
  });
});

describe('layoutPointFromRect', () => {
  const rect = { left: 100, top: 100, width: 200, height: 200 };

  it('maps the centre to the middle of the icon', () => {
    expect(layoutPointFromRect(rect, 200, 200)).toEqual({ x: 0, y: 0 });
  });

  it('maps the corners to ±50 and clamps outside the icon', () => {
    expect(layoutPointFromRect(rect, 100, 100)).toEqual({ x: -50, y: -50 });
    expect(layoutPointFromRect(rect, 900, 900)).toEqual({ x: 100, y: 100 });
  });

  it('returns null for an empty rectangle', () => {
    expect(layoutPointFromRect({ left: 0, top: 0, width: 0, height: 0 }, 1, 1)).toBeNull();
  });
});
