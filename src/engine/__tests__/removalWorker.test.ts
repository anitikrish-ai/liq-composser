import { describe, it, expect } from 'vitest';
import { handleRemovalRequest, type RemovalRequest } from '../backgroundRemoval.worker';
import { removeBackground } from '../backgroundRemoval';

const W = 12, H = 12;
function logo(): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) px.set([255, 255, 255, 255], i * 4);
  for (let y = 4; y <= 7; y++) for (let x = 4; x <= 7; x++) px.set([200, 20, 20, 255], (y * W + x) * 4);
  return px;
}

describe('handleRemovalRequest', () => {
  it('returns the same result as running the algorithm directly', () => {
    const pixels = logo();
    const req: RemovalRequest = { id: 7, pixels: pixels.slice().buffer as ArrayBuffer, width: W, height: H, tolerance: 24 };
    const res = handleRemovalRequest(req);
    const direct = removeBackground(logo(), W, H, { tolerance: 24 });
    expect(res.id).toBe(7);
    expect(direct.ok).toBe(true);
    if (!res.ok || !direct.ok) throw new Error('expected success');
    expect(Array.from(new Uint8ClampedArray(res.pixels))).toEqual(Array.from(direct.data));
    expect(res.removedShare).toBeCloseTo(direct.removedShare, 10);
  });

  it('reports failures with the same error codes', () => {
    const blank = new Uint8ClampedArray(W * H * 4); // all transparent
    const res = handleRemovalRequest({ id: 1, pixels: blank.buffer as ArrayBuffer, width: W, height: H, tolerance: 24 });
    expect(res).toEqual({ id: 1, ok: false, error: 'transparent' });
  });
});
