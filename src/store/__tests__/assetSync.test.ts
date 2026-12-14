import { describe, it, expect } from 'vitest';
import { planAssetSync } from '../assetSync';
import { createLayer } from '../iconStore';
import type { Layer } from '../../types/index';

const art = (id: string, url: string): Layer => ({ ...createLayer(id), id, blobUrl: url });

describe('planAssetSync', () => {
  it('saves a new picture and leaves an unchanged one alone', () => {
    const first = planAssetSync(new Map(), [art('a', 'blob:a1')]);
    expect(first.save).toEqual([{ id: 'a', url: 'blob:a1' }]);
    const second = planAssetSync(first.next, [art('a', 'blob:a1')]);
    expect(second.save).toEqual([]);
    expect(second.remove).toEqual([]);
  });

  it('rewrites a picture that was replaced in place', () => {
    const before = planAssetSync(new Map(), [art('a', 'blob:old')]);
    const after = planAssetSync(before.next, [art('a', 'blob:new')]);
    expect(after.save).toEqual([{ id: 'a', url: 'blob:new' }]);
  });

  it('rewrites the older picture when undo brings it back', () => {
    const replaced = planAssetSync(new Map([['a', 'blob:old']]), [art('a', 'blob:new')]);
    const undone = planAssetSync(replaced.next, [art('a', 'blob:old')]);
    expect(undone.save).toEqual([{ id: 'a', url: 'blob:old' }]);
  });

  it('removes layers that were deleted or lost their picture', () => {
    const previous = new Map([
      ['a', 'blob:a'],
      ['b', 'blob:b'],
    ]);
    const plan = planAssetSync(previous, [art('a', 'blob:a')]);
    expect(plan.remove).toEqual(['b']);
  });

  it('ignores groups and fill-only layers', () => {
    const plan = planAssetSync(new Map(), [createLayer('fill')]);
    expect(plan.save).toEqual([]);
    expect(plan.next.size).toBe(0);
  });
});
