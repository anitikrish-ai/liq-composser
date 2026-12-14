/**
 * On-device background removal. No model and no network: the edges of the
 * picture give the background colour, and the background is removed only where it
 * connects to the edge, so a same-coloured area enclosed by the subject survives.
 * Works best on flat or near-flat backgrounds, such as logos on white.
 */

export type RemovalError = 'transparent' | 'no-match' | 'too-much';

export type RemovalResult =
  | { ok: true; data: Uint8ClampedArray; removedShare: number }
  | { ok: false; error: RemovalError };

export interface RemovalOptions {
  /** How far a pixel may be from the background, 0–100 (percent of the largest RGB distance). */
  tolerance?: number;
  /** Refuse when more than this share of the image would be removed. */
  maxShare?: number;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const OPAQUE = 16;
const DIAGONAL = 255 * Math.sqrt(3);

const median = (xs: number[]) => {
  xs.sort((a, b) => a - b);
  return xs[xs.length >> 1];
};

/** Median colour of the opaque pixels along the image edge. Null if the edge is transparent. */
export function estimateBackground(px: Uint8ClampedArray, w: number, h: number): Rgb | null {
  const r: number[] = [];
  const g: number[] = [];
  const b: number[] = [];
  const sample = (i: number) => {
    const o = i * 4;
    if (px[o + 3] < OPAQUE) return;
    r.push(px[o]);
    g.push(px[o + 1]);
    b.push(px[o + 2]);
  };
  for (let x = 0; x < w; x++) {
    sample(x);
    sample((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    sample(y * w);
    sample(y * w + w - 1);
  }
  if (!r.length) return null;
  return { r: median(r), g: median(g), b: median(b) };
}

export function removeBackground(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  options: RemovalOptions = {},
): RemovalResult {
  const tolerance = Math.min(80, Math.max(1, options.tolerance ?? 24));
  const maxShare = options.maxShare ?? 0.92;
  const bg = estimateBackground(px, w, h);
  if (!bg) return { ok: false, error: 'transparent' };

  const n = w * h;
  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (px[o + 3] < OPAQUE) continue; // already transparent: distance 0
    const dr = px[o] - bg.r;
    const dg = px[o + 1] - bg.g;
    const db = px[o + 2] - bg.b;
    dist[i] = (Math.sqrt(dr * dr + dg * dg + db * db) / DIAGONAL) * 100;
  }

  // Flood fill from the edge through pixels close to the background colour.
  const removed = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const take = (i: number) => {
    if (!removed[i] && dist[i] <= tolerance) {
      removed[i] = 1;
      queue[tail++] = i;
    }
  };
  for (let x = 0; x < w; x++) {
    take(x);
    take((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    take(y * w);
    take(y * w + w - 1);
  }
  while (head < tail) {
    const i = queue[head++];
    const x = i % w;
    if (x > 0) take(i - 1);
    if (x < w - 1) take(i + 1);
    if (i >= w) take(i - w);
    if (i < n - w) take(i + w);
  }

  if (tail === 0) return { ok: false, error: 'no-match' };
  const share = tail / n;
  if (share > maxShare) return { ok: false, error: 'too-much' };

  const out = new Uint8ClampedArray(px);
  for (let i = 0; i < n; i++) if (removed[i]) out[i * 4 + 3] = 0;

  // Soften the rim: pixels just outside the tolerance next to removed area fade out.
  const band = tolerance * 0.6;
  for (let i = 0; i < n; i++) {
    if (removed[i] || px[i * 4 + 3] < OPAQUE || dist[i] <= tolerance) continue;
    if (dist[i] > tolerance + band) continue;
    const x = i % w;
    const touches =
      (x > 0 && removed[i - 1] === 1) ||
      (x < w - 1 && removed[i + 1] === 1) ||
      (i >= w && removed[i - w] === 1) ||
      (i < n - w && removed[i + w] === 1);
    if (!touches) continue;
    const fade = Math.min(1, Math.max(0, (dist[i] - tolerance) / band));
    out[i * 4 + 3] = Math.round(out[i * 4 + 3] * fade);
  }

  return { ok: true, data: out, removedShare: share };
}
