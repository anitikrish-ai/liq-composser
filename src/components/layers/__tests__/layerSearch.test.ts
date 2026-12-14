import { describe, it, expect } from 'vitest';
import { matchingLayers } from '../layerSearch';
import { createLayer } from '../../../store/iconStore';

describe('matchingLayers', () => {
  const a = { ...createLayer('Background Ring'), order: 1 };
  const b = { ...createLayer('ring-highlight'), order: 3 };
  const c = { ...createLayer('Logo'), order: 2 };

  it('matches case-insensitively and ignores surrounding spaces', () => {
    expect(matchingLayers([a, b, c], '  RING ').map((l) => l.name)).toEqual(['ring-highlight', 'Background Ring']);
  });

  it('returns nothing for an empty query', () => {
    expect(matchingLayers([a, b, c], '   ')).toEqual([]);
  });
});
