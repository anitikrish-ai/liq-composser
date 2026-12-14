import type { BackgroundConfig, Layer } from '../types/index';
import {
  contrastGrade,
  contrastRatio,
  formatOklch,
  parseColor,
  srgbToOklch,
  toHex,
  type RGB,
} from './color';

export interface BrandColor {
  name: string;
  hex: string;
}

const WHITE: RGB = { r: 255, g: 255, b: 255 };
const BLACK: RGB = { r: 0, g: 0, b: 0 };
const round2 = (n: number) => Math.round(n * 100) / 100;

export function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'color';
}

/**
 * Every distinct colour in the document: background stops and the solid and
 * gradient fills of artwork. Each hex appears once, and names are made unique.
 */
export function collectColors(layers: Layer[], background: BackgroundConfig): BrandColor[] {
  const found: BrandColor[] = [];
  const seenHex = new Set<string>();
  const used = new Map<string, number>();
  const add = (base: string, value: string | undefined) => {
    if (!value) return;
    const rgb = parseColor(value);
    if (!rgb) return;
    const hex = toHex(rgb);
    if (seenHex.has(hex)) return;
    seenHex.add(hex);
    const n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    found.push({ name: n === 1 ? base : `${base}-${n}`, hex });
  };

  add('background', background.color);
  background.stops?.forEach((s, i) => add(`background-${i + 1}`, s.color));
  background.colors?.forEach((c, i) => add(`background-tint-${i + 1}`, c));
  for (const layer of layers) {
    if (layer.type === 'group') continue;
    const base = `layer-${slug(layer.name)}`;
    if (layer.fill.type === 'solid') add(base, layer.fill.color);
    if (layer.fill.type === 'gradient') {
      layer.fill.stops.forEach((s, i) => add(`${base}-stop-${i + 1}`, s.color));
    }
  }
  return found;
}

/**
 * W3C design-token style JSON (`$type`, `$value`). Contrast and OKLCH values go in
 * `$extensions`, so other tools can ignore them.
 */
export function buildTokens(colors: BrandColor[], iconName: string) {
  const color: Record<string, unknown> = {};
  for (const c of colors) {
    const rgb = parseColor(c.hex);
    if (!rgb) continue;
    const white = contrastRatio(rgb, WHITE);
    const black = contrastRatio(rgb, BLACK);
    color[c.name] = {
      $type: 'color',
      $value: c.hex,
      $extensions: {
        'liquid-composer': {
          oklch: formatOklch(srgbToOklch(rgb)),
          contrastWhite: round2(white),
          contrastBlack: round2(black),
          gradeWhite: contrastGrade(white),
          gradeBlack: contrastGrade(black),
          textOn: white >= black ? 'white' : 'black',
        },
      },
    };
  }
  return { $description: `Colours from ${iconName}`, color };
}

/** The colour hardest to put readable text on: the lowest of its best-case contrasts. */
export function weakestTextContrast(colors: BrandColor[]): number | null {
  const ratios: number[] = [];
  for (const c of colors) {
    const rgb = parseColor(c.hex);
    if (rgb) ratios.push(Math.max(contrastRatio(rgb, WHITE), contrastRatio(rgb, BLACK)));
  }
  return ratios.length ? Math.min(...ratios) : null;
}
