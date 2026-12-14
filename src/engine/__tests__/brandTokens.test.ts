import { describe, it, expect } from 'vitest';
import { collectColors, buildTokens, slug, weakestTextContrast } from '../brandTokens';
import { createLayer, createGroup } from '../../store/iconStore';
import { defaultBackgroundForTests } from './fixtures';
import type { Layer } from '../../types/index';

const solid = (name: string, color: string): Layer => ({ ...createLayer(name), fill: { type: 'solid', color } });

describe('slug', () => {
  it('makes safe token names', () => {
    expect(slug('Glass Ring!')).toBe('glass-ring');
    expect(slug('  ')).toBe('color');
  });
});

describe('collectColors', () => {
  it('lists each distinct colour once, with unique names', () => {
    const layers: Layer[] = [solid('Ring', '#FF0000'), solid('Ring', '#ff0000'), solid('Ring', '#00ff00')];
    const colors = collectColors(layers, { type: 'solid', color: '#ff0000' });
    expect(colors.map((c) => c.hex)).toEqual(['#ff0000', '#00ff00']);
    expect(colors[0].name).toBe('background');
    expect(colors[1].name).toBe('layer-ring');
  });

  it('includes background stops and gradient stops, and skips groups and unparseable colours', () => {
    const grad: Layer = {
      ...createLayer('Glow'),
      fill: { type: 'gradient', angle: 90, stops: [{ offset: 0, color: '#112233' }, { offset: 1, color: '#445566' }] },
    };
    const layers: Layer[] = [createGroup('G'), grad, solid('Bad', 'not-a-colour')];
    const colors = collectColors(layers, defaultBackgroundForTests());
    const hexes = colors.map((c) => c.hex);
    expect(hexes).toContain('#112233');
    expect(hexes).toContain('#445566');
    expect(colors.some((c) => c.name === 'layer-g')).toBe(false); // the group is skipped; 'layer-glow' is the gradient
    expect(colors.some((c) => c.name.startsWith('layer-bad'))).toBe(false);
  });
});

describe('buildTokens', () => {
  it('writes W3C-style colour tokens with contrast in extensions', () => {
    const tokens = buildTokens([{ name: 'ink', hex: '#000000' }], 'Demo');
    const ink = (tokens.color as Record<string, any>).ink;
    expect(ink.$type).toBe('color');
    expect(ink.$value).toBe('#000000');
    const ext = ink.$extensions['liquid-composer'];
    expect(ext.contrastWhite).toBe(21);
    expect(ext.textOn).toBe('white');
    expect(ext.gradeWhite).toBe('AAA');
    expect(tokens.$description).toContain('Demo');
  });

  it('reports the weakest best-case text contrast', () => {
    expect(weakestTextContrast([])).toBeNull();
    const weakest = weakestTextContrast([
      { name: 'black', hex: '#000000' },
      { name: 'grey', hex: '#777777' },
    ]);
    // Best-case contrast: #777777 scores 4.69:1 against black, which beats its 4.48:1 against white.
    expect(weakest).toBeCloseTo(4.69, 1);
  });
});
