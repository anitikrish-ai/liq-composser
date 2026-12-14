import { describe, it, expect } from 'vitest';
import {
  normalizeAngle,
  transformOf,
  isTransformed,
  snapAngle,
  clampScale,
  rotatedBounds,
  artFraction,
  rotatePoint,
  handleGeometry,
  scaleFromPointer,
  rotationFromPointer,
  cssTransform,
} from '../transform';

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('normalizeAngle', () => {
  it('wraps angles into (-180, 180]', () => {
    expect(normalizeAngle(270)).toBe(-90);
    expect(normalizeAngle(-190)).toBe(170);
    expect(normalizeAngle(180)).toBe(180);
    expect(normalizeAngle(-180)).toBe(180);
    expect(normalizeAngle(360)).toBe(0);
  });

  it('treats non-finite input as zero', () => {
    expect(normalizeAngle(Number.NaN)).toBe(0);
    expect(normalizeAngle(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('transformOf and isTransformed', () => {
  it('reads missing fields as no transform', () => {
    expect(transformOf(undefined)).toEqual({ rotation: 0, flipX: false, flipY: false });
    expect(isTransformed({})).toBe(false);
  });

  it('reports rotation and flips', () => {
    expect(isTransformed({ rotation: 30 })).toBe(true);
    expect(isTransformed({ flipX: true })).toBe(true);
    expect(isTransformed({ flipY: true })).toBe(true);
    expect(isTransformed({ rotation: 360 })).toBe(false);
  });
});

describe('snapping and scale limits', () => {
  it('snaps to the nearest step', () => {
    expect(snapAngle(37)).toBe(30); // 37 / 15 = 2.47, nearest step is 30
    expect(snapAngle(38)).toBe(45);
    expect(snapAngle(-44)).toBe(-45);
  });

  it('clamps scale to the supported range and rounds to 0.1', () => {
    expect(clampScale(0.2)).toBe(1);
    expect(clampScale(999)).toBe(400);
    expect(clampScale(50.04)).toBe(50);
  });
});

describe('geometry', () => {
  it('bounds a rectangle unchanged at zero rotation', () => {
    expect(rotatedBounds(0, 0, 10, 4, 0)).toEqual({ x: -5, y: -2, w: 10, h: 4 });
  });

  it('swaps width and height at 90 degrees', () => {
    const b = rotatedBounds(0, 0, 10, 4, 90);
    close(b.w, 4);
    close(b.h, 10);
  });

  it('computes the art fraction for wide and tall images', () => {
    expect(artFraction(100, 50)).toEqual({ w: 1, h: 0.5 });
    expect(artFraction(50, 100)).toEqual({ w: 0.5, h: 1 });
  });

  it('rotates clockwise on screen', () => {
    const p = rotatePoint({ x: 1, y: 0 }, { x: 0, y: 0 }, 90);
    close(p.x, 0);
    close(p.y, 1);
  });

  it('places handles on an unrotated box', () => {
    const { corners, rotateHandle } = handleGeometry({ x: 100, y: 100 }, 20, 10, 0);
    expect(corners[0]).toEqual({ x: 80, y: 90 });
    expect(corners[2]).toEqual({ x: 120, y: 110 });
    expect(rotateHandle.x).toBeCloseTo(100);
    expect(rotateHandle.y).toBeCloseTo(100 - 10 - 28);
  });

  it('moves the rotate handle with the box', () => {
    const { rotateHandle } = handleGeometry({ x: 0, y: 0 }, 20, 10, 90);
    close(rotateHandle.x, 10 + 28);
    close(rotateHandle.y, 0);
  });
});

describe('pointer-driven edits', () => {
  it('doubles scale when the pointer doubles its distance from the centre', () => {
    expect(scaleFromPointer({ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 10, y: 0 }, 100)).toBe(200);
  });

  it('clamps scale when dragged past the limits', () => {
    expect(scaleFromPointer({ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 10, y: 0 }, 100)).toBe(50);
    expect(scaleFromPointer({ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 10, y: 0 }, 100)).toBe(400);
  });

  it('turns from the top toward the right by +90 degrees', () => {
    const r = rotationFromPointer({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: -10 }, 0, false);
    close(r, 90);
  });

  it('snaps rotation to 15 degree steps when asked', () => {
    const angle = (37 * Math.PI) / 180;
    const r = rotationFromPointer(
      { x: 0, y: 0 },
      { x: 10 * Math.cos(angle), y: 10 * Math.sin(angle) },
      { x: 0, y: -10 },
      0,
      true,
    );
    expect(r % 15).toBe(0);
  });
});

describe('cssTransform', () => {
  it('matches the renderer order: translate, rotate, then flipped scale', () => {
    expect(cssTransform({ x: 10, y: -5, scale: 50, rotation: 90, flipX: true }, 200)).toBe(
      'translate(20px, -10px) rotate(90deg) scale(-0.5, 0.5)',
    );
  });

  it('is a plain translate and scale when nothing is rotated or flipped', () => {
    expect(cssTransform({ x: 0, y: 0, scale: 80 }, 100)).toBe('translate(0px, 0px) rotate(0deg) scale(0.8, 0.8)');
  });
});
