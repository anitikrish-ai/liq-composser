import { describe, it, expect } from 'vitest';
import { projectStats } from '../projectStats';
import { createLayer, createGroup } from '../../store/iconStore';

describe('projectStats', () => {
  it('counts artwork, fill-only layers, groups and flags', () => {
    const art = { ...createLayer('Art'), blobUrl: 'blob:art' };
    const fill = createLayer('Fill');
    const locked = { ...createLayer('Locked'), blobUrl: 'blob:l', locked: true };
    const hidden = { ...createLayer('Hidden'), visible: false };
    const rotated = { ...createLayer('Spun'), blobUrl: 'blob:s', layout: { x: 0, y: 0, scale: 80, rotation: 45 } };
    const stats = projectStats([createGroup('G'), art, fill, locked, hidden, rotated]);
    expect(stats.total).toBe(6);
    expect(stats.groups).toBe(1);
    expect(stats.artwork).toBe(3);
    expect(stats.fillOnly).toBe(2);
    expect(stats.locked).toBe(1);
    expect(stats.hidden).toBe(1);
    expect(stats.transformed).toBe(1);
    expect(stats.glass).toBe(5);
  });

  it('is all zeros for an empty document', () => {
    expect(projectStats([]).total).toBe(0);
  });
});
