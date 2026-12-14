import type { LayerLayout } from '../types/index';

/**
 * Rotation and flip of a layer's artwork. The fields are optional on
 * LayerLayout, so older documents mean "no rotation, no flip".
 */
export interface LayerTransform {
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export type TransformInput = Partial<Pick<LayerLayout, 'rotation' | 'flipX' | 'flipY'>>;

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const IDENTITY_TRANSFORM: LayerTransform = { rotation: 0, flipX: false, flipY: false };
export const MIN_SCALE = 1;
export const MAX_SCALE = 400;

/** Wrap an angle into (-180, 180]. Non-finite input is treated as 0. */
export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const a = ((deg % 360) + 360) % 360;
  return a > 180 ? a - 360 : a;
}

export function transformOf(input: TransformInput | undefined): LayerTransform {
  return {
    rotation: normalizeAngle(input?.rotation ?? 0),
    flipX: !!input?.flipX,
    flipY: !!input?.flipY,
  };
}

export function isTransformed(input: TransformInput | undefined): boolean {
  const t = transformOf(input);
  return t.rotation !== 0 || t.flipX || t.flipY;
}

export function snapAngle(deg: number, step = 15): number {
  return normalizeAngle(Math.round(deg / step) * step);
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(scale * 10) / 10));
}

/** Axis-aligned bounds of a w×h rectangle centred on (cx, cy) after rotation. */
export function rotatedBounds(cx: number, cy: number, w: number, h: number, rotation: number): Rect {
  const r = (rotation * Math.PI) / 180;
  const cos = Math.abs(Math.cos(r));
  const sin = Math.abs(Math.sin(r));
  const bw = w * cos + h * sin;
  const bh = w * sin + h * cos;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}

/**
 * Size of an image inside a square canvas, as a fraction of that square. Same
 * fit rule as the renderer: the longer side fills the square.
 */
export function artFraction(iw: number, ih: number): { w: number; h: number } {
  const sc = Math.min(1 / iw, 1 / ih);
  return { w: iw * sc, h: ih * sc };
}

/** Rotate `p` about `c`. Angles are clockwise on screen, where y points down. */
export function rotatePoint(p: Point, c: Point, deg: number): Point {
  const r = (deg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/**
 * Corners of the layer's art box (top-left, top-right, bottom-right,
 * bottom-left) and the rotate handle, which sits above the top edge.
 */
export function handleGeometry(
  center: Point,
  halfW: number,
  halfH: number,
  rotation: number,
  stalk = 28,
): { corners: Point[]; rotateHandle: Point } {
  const local: Point[] = [
    { x: -halfW, y: -halfH },
    { x: halfW, y: -halfH },
    { x: halfW, y: halfH },
    { x: -halfW, y: halfH },
  ];
  const corners = local.map((p) =>
    rotatePoint({ x: center.x + p.x, y: center.y + p.y }, center, rotation),
  );
  const rotateHandle = rotatePoint(
    { x: center.x, y: center.y - halfH - stalk },
    center,
    rotation,
  );
  return { corners, rotateHandle };
}

/** Scale that follows the pointer: the distance from the centre sets the size. */
export function scaleFromPointer(center: Point, pointer: Point, startPointer: Point, startScale: number): number {
  const d0 = Math.hypot(startPointer.x - center.x, startPointer.y - center.y);
  const d1 = Math.hypot(pointer.x - center.x, pointer.y - center.y);
  if (d0 < 1) return clampScale(startScale);
  return clampScale(startScale * (d1 / d0));
}

const angleOf = (p: Point, c: Point) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;

/** Rotation that follows the pointer around the centre. Snaps to 15° steps when `snap` is set. */
export function rotationFromPointer(
  center: Point,
  pointer: Point,
  startPointer: Point,
  startRotation: number,
  snap: boolean,
): number {
  const next = normalizeAngle(startRotation + angleOf(pointer, center) - angleOf(startPointer, center));
  return snap ? snapAngle(next) : normalizeAngle(Math.round(next * 10) / 10);
}

/**
 * CSS transform that shows a layer's outline image in the same place, with the
 * same rotation and flip, as the renderer. The image is centred on the icon, so
 * CSS's default transform origin (its centre) matches the renderer's pivot.
 */
export function cssTransform(layout: LayerLayout, iconSize: number): string {
  const t = transformOf(layout);
  const s = layout.scale / 100;
  const sx = t.flipX ? -s : s;
  const sy = t.flipY ? -s : s;
  return `translate(${(layout.x / 100) * iconSize}px, ${(layout.y / 100) * iconSize}px) rotate(${t.rotation}deg) scale(${sx}, ${sy})`;
}
