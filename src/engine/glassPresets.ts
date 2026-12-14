import type { LiquidGlassConfig } from '../types/index';
import { $layers, lockedLayerIds, updateLayerLiquidGlass } from '../store/iconStore';

export interface GlassPreset {
  id: string;
  name: string;
  description: string;
  config: Partial<LiquidGlassConfig>;
}

/**
 * Starting points made from the glass controls the renderer already reads.
 * They are not Apple's materials. Tune them by eye on a real icon.
 */
export const BUILTIN_GLASS_PRESETS: GlassPreset[] = [
  {
    id: 'clear',
    name: 'Clear',
    description: 'Light refraction, no blur',
    config: {
      enabled: true,
      specular: true,
      blur: { enabled: false, value: 0 },
      translucency: { enabled: true, value: 15 },
      dark: { enabled: false, value: 0 },
      refraction: { enabled: true },
      effects: { refraction: 60, frostiness: 0 },
    },
  },
  {
    id: 'frosted',
    name: 'Frosted',
    description: 'Background blur with frost',
    config: {
      enabled: true,
      blur: { enabled: true, value: 60 },
      translucency: { enabled: true, value: 55 },
      refraction: { enabled: true },
      effects: { frostiness: 60 },
    },
  },
  {
    id: 'dark',
    name: 'Dark',
    description: 'Dark glass with outside highlights',
    config: {
      enabled: true,
      dark: { enabled: true, value: 70 },
      translucency: { enabled: true, value: 30 },
      specular: 'outside',
    },
  },
  {
    id: 'layered',
    name: 'Layered',
    description: 'Translucency fades across the layer',
    config: {
      enabled: true,
      translucency: { enabled: true, value: 40 },
      translucencyGradient: {
        enabled: true,
        angle: 90,
        start: 0,
        end: 100,
        startOpacity: 100,
        endOpacity: 20,
      },
      shadow: { enabled: true, value: 80, type: 'neutral' },
    },
  },
  {
    id: 'chromatic',
    name: 'Chromatic',
    description: 'Stronger dispersion at the edges',
    config: {
      enabled: true,
      aberration: 60,
      refraction: { enabled: true },
      effects: { refraction: 70 },
    },
  },
];

const STORAGE_KEY = 'liquid-composer-glass-presets';
const CUSTOM_LIMIT = 20;

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/**
 * The glass settings worth saving. The mode is left out, and so are fields from
 * older files that the renderer no longer reads.
 */
export function glassSnapshot(cfg: LiquidGlassConfig): Partial<LiquidGlassConfig> {
  const { mode: _mode, ...rest } = cfg as LiquidGlassConfig & Record<string, unknown>;
  for (const legacy of ['fresnel', 'glare', 'tint']) delete (rest as Record<string, unknown>)[legacy];
  return clone(rest);
}

function isPreset(value: unknown): value is GlassPreset {
  const p = value as GlassPreset | null;
  return (
    !!p &&
    typeof p.id === 'string' &&
    typeof p.name === 'string' &&
    typeof p.config === 'object' &&
    p.config !== null
  );
}

export function readCustomPresets(): GlassPreset[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter(isPreset).slice(0, CUSTOM_LIMIT) : [];
  } catch {
    return [];
  }
}

export function writeCustomPresets(presets: GlassPreset[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets.slice(0, CUSTOM_LIMIT)));
  } catch {
    // Storage can be full or disabled. Presets then last for this session only.
  }
}

/** Save a layer's glass as a custom preset, newest first. */
export function saveCustomPreset(name: string, cfg: LiquidGlassConfig): GlassPreset {
  const preset: GlassPreset = {
    id: `custom-${Date.now().toString(36)}`,
    name,
    description: 'Saved from a layer',
    config: glassSnapshot(cfg),
  };
  writeCustomPresets([preset, ...readCustomPresets()]);
  return preset;
}

/** Apply a preset to the given layers, skipping groups and locked layers. Returns the count. */
export function applyGlassPreset(ids: string[], preset: GlassPreset): number {
  const layers = $layers.get();
  const locked = lockedLayerIds(layers);
  let applied = 0;
  for (const id of new Set(ids)) {
    const layer = layers.find((l) => l.id === id);
    if (!layer || layer.type === 'group' || locked.has(id)) continue;
    updateLayerLiquidGlass(id, clone(preset.config));
    applied++;
  }
  return applied;
}
