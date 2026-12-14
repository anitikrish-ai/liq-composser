import { describe, it, expect, beforeEach } from 'vitest';
import { $layers, $iconModified, createLayer, createGroup, clearHistory } from '../iconStore';
import { BUILTIN_GLASS_PRESETS, applyGlassPreset, glassSnapshot } from '../../engine/glassPresets';
import type { Layer, LiquidGlassConfig } from '../../types/index';

const byId = (id: string) => $layers.get().find((l) => l.id === id)!;
const withId = (id: string, extra: Partial<Layer> = {}): Layer => ({ ...createLayer(id), id, ...extra });

beforeEach(() => {
  $layers.set([]);
  $iconModified.set(false);
  clearHistory();
});

describe('built-in glass presets', () => {
  it('have unique ids and keep glass switched on', () => {
    const ids = BUILTIN_GLASS_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of BUILTIN_GLASS_PRESETS) expect(p.config.enabled).toBe(true);
  });
});

describe('applyGlassPreset', () => {
  const frosted = BUILTIN_GLASS_PRESETS.find((p) => p.id === 'frosted')!;

  it('merges the preset into each unlocked layer and skips groups and locked layers', () => {
    $layers.set([
      withId('a'),
      withId('b'),
      withId('locked', { locked: true }),
      { ...createGroup('G'), id: 'g' },
    ]);
    expect(applyGlassPreset(['a', 'b', 'locked', 'g'], frosted)).toBe(2);
    expect(byId('a').liquidGlass.blur).toEqual({ enabled: true, value: 60 });
    expect(byId('a').liquidGlass.effects?.frostiness).toBe(60);
    expect(byId('locked').liquidGlass.blur.enabled).toBe(false);
  });

  it('keeps the other glass settings a preset does not mention', () => {
    $layers.set([withId('a')]);
    const before = byId('a').liquidGlass.shadow;
    applyGlassPreset(['a'], frosted);
    expect(byId('a').liquidGlass.shadow).toEqual(before);
  });
});

describe('glassSnapshot', () => {
  it('leaves out the mode and fields from older files', () => {
    const cfg = { ...createLayer('x').liquidGlass, mode: 'all', fresnel: { enabled: true }, glare: { enabled: true } } as unknown as LiquidGlassConfig;
    const snap = glassSnapshot(cfg) as Record<string, unknown>;
    expect('mode' in snap).toBe(false);
    expect('fresnel' in snap).toBe(false);
    expect('glare' in snap).toBe(false);
    expect(snap.enabled).toBe(true);
  });
});
