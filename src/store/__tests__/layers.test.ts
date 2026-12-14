import { describe, it, expect, beforeEach } from 'vitest';
import {
  $layers,
  $iconModified,
  createLayer,
  createGroup,
  removeLayer,
  removeLayers,
  nudgeLayer,
  nudgeLayers,
  toggleLayerLock,
  setLayersLocked,
  setLayersTransform,
  topLevelIds,
  lockedLayerIds,
  isLayerLocked,
  cutLayer,
  duplicateLayer,
  undo,
  clearHistory,
} from '../iconStore';
import {
  $selectedLayerId,
  $selectedLayerIds,
  selectLayer,
  toggleLayerSelection,
  makePrimaryLayer,
} from '../uiStore';
import type { Layer } from '../../types/index';

// History commits in a microtask; a macrotask tick guarantees it has run.
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function layer(id: string, extra: Partial<Layer> = {}, parentId: string | null = null): Layer {
  return { ...createLayer(id, parentId), id, ...extra };
}

function group(id: string, extra: Partial<Layer> = {}): Layer {
  return { ...createGroup(id), id, ...extra };
}

function setDocument(layers: Layer[]) {
  $layers.set(layers);
  $iconModified.set(false);
  clearHistory();
  selectLayer(null);
}

const byId = (id: string) => $layers.get().find((l) => l.id === id);

// The layout the renderer uses for iOS (the default platform in tests).
const xOf = (id: string) => {
  const l = byId(id)!;
  return l.platformLayouts?.ios?.x ?? l.layout.x;
};
const yOf = (id: string) => {
  const l = byId(id)!;
  return l.platformLayouts?.ios?.y ?? l.layout.y;
};

beforeEach(() => {
  setDocument([]);
});

describe('multi-selection', () => {
  it('selectLayer makes one layer the primary and the whole selection', () => {
    selectLayer('a');
    expect($selectedLayerId.get()).toBe('a');
    expect($selectedLayerIds.get()).toEqual(['a']);
    selectLayer(null);
    expect($selectedLayerIds.get()).toEqual([]);
  });

  it('toggleLayerSelection adds layers and makes the newest the primary', () => {
    selectLayer('a');
    toggleLayerSelection('b');
    expect($selectedLayerIds.get()).toEqual(['a', 'b']);
    expect($selectedLayerId.get()).toBe('b');
  });

  it('toggleLayerSelection removes an already-selected layer', () => {
    selectLayer('a');
    toggleLayerSelection('b');
    toggleLayerSelection('b');
    expect($selectedLayerIds.get()).toEqual(['a']);
    expect($selectedLayerId.get()).toBe('a');
  });

  it('toggleLayerSelection clears the primary when the last layer is removed', () => {
    selectLayer('a');
    toggleLayerSelection('a');
    expect($selectedLayerIds.get()).toEqual([]);
    expect($selectedLayerId.get()).toBeNull();
  });

  it('makePrimaryLayer keeps the rest of an existing selection', () => {
    selectLayer('a');
    toggleLayerSelection('b');
    makePrimaryLayer('a');
    expect($selectedLayerIds.get()).toEqual(['a', 'b']);
    expect($selectedLayerId.get()).toBe('a');
  });

  it('makePrimaryLayer replaces the selection when the layer was not selected', () => {
    selectLayer('a');
    makePrimaryLayer('c');
    expect($selectedLayerIds.get()).toEqual(['c']);
    expect($selectedLayerId.get()).toBe('c');
  });
});

describe('layer locking', () => {
  it('reports a locked layer and leaves unlocked siblings alone', () => {
    setDocument([layer('a', { locked: true }), layer('b')]);
    expect(isLayerLocked($layers.get(), 'a')).toBe(true);
    expect(isLayerLocked($layers.get(), 'b')).toBe(false);
    expect([...lockedLayerIds($layers.get())]).toEqual(['a']);
  });

  it('locks every child of a locked group', () => {
    setDocument([
      group('g', { locked: true }),
      layer('child', {}, 'g'),
      layer('free'),
    ]);
    const locked = lockedLayerIds($layers.get());
    expect(locked.has('child')).toBe(true);
    expect(locked.has('g')).toBe(true);
    expect(locked.has('free')).toBe(false);
  });

  it('toggleLayerLock flips the flag and marks the document modified', () => {
    setDocument([layer('a')]);
    toggleLayerLock('a');
    expect(byId('a')!.locked).toBe(true);
    expect($iconModified.get()).toBe(true);
    toggleLayerLock('a');
    expect(byId('a')!.locked).toBe(false);
  });
});

describe('lock-aware removal', () => {
  it('refuses to remove a locked layer', () => {
    setDocument([layer('a', { locked: true })]);
    expect(removeLayer('a')).toBe(false);
    expect(byId('a')).toBeDefined();
  });

  it('refuses to remove a group that contains a locked child', () => {
    setDocument([group('g'), layer('child', { locked: true }, 'g')]);
    expect(removeLayer('g')).toBe(false);
    expect(byId('g')).toBeDefined();
    expect(byId('child')).toBeDefined();
  });

  it('removes a group together with its children and reports the count', () => {
    setDocument([group('g'), layer('c1', {}, 'g'), layer('c2', {}, 'g'), layer('keep')]);
    expect(removeLayers(['g'])).toBe(3);
    expect($layers.get().map((l) => l.id)).toEqual(['keep']);
  });

  it('removes the unlocked layers of a multi-selection and skips the locked one', () => {
    setDocument([layer('a'), layer('b', { locked: true }), layer('c')]);
    expect(removeLayers(['a', 'b', 'c'])).toBe(2);
    expect($layers.get().map((l) => l.id)).toEqual(['b']);
  });

  it('drops removed layers from the selection and keeps a valid primary', () => {
    setDocument([layer('a'), layer('b')]);
    selectLayer('a');
    toggleLayerSelection('b');
    removeLayers(['b']);
    expect($selectedLayerIds.get()).toEqual(['a']);
    expect($selectedLayerId.get()).toBe('a');
  });
});

describe('lock-aware nudging', () => {
  it('moves every selected unlocked layer by the same amount', () => {
    setDocument([layer('a', { layout: { x: 10, y: 10, scale: 80 } }), layer('b', { layout: { x: 20, y: 20, scale: 80 } })]);
    nudgeLayers(['a', 'b'], 1.5, -2);
    expect(xOf('a')).toBeCloseTo(11.5);
    expect(yOf('a')).toBeCloseTo(8);
    expect(xOf('b')).toBeCloseTo(21.5);
    expect(yOf('b')).toBeCloseTo(18);
  });

  it('does not move locked layers', () => {
    setDocument([layer('a', { layout: { x: 0, y: 0, scale: 80 } }), layer('b', { locked: true, layout: { x: 0, y: 0, scale: 80 } })]);
    nudgeLayers(['a', 'b'], 5, 5);
    expect(xOf('a')).toBe(5);
    expect(xOf('b')).toBe(0);
  });

  it('moves a child once when both the group and the child are selected', () => {
    setDocument([group('g'), layer('child', { layout: { x: 0, y: 0, scale: 80 } }, 'g')]);
    nudgeLayers(['g', 'child'], 3, 0);
    expect(xOf('child')).toBe(3);
  });

  it('moves a group by moving its children', () => {
    setDocument([group('g'), layer('child', { layout: { x: 0, y: 0, scale: 80 } }, 'g')]);
    nudgeLayer('g', 0, 4);
    expect(yOf('child')).toBe(4);
  });

  it('is a no-op when every target is locked', () => {
    setDocument([layer('a', { locked: true, layout: { x: 0, y: 0, scale: 80 } })]);
    $iconModified.set(false);
    nudgeLayers(['a'], 9, 9);
    expect(xOf('a')).toBe(0);
    expect($iconModified.get()).toBe(false);
  });
});

describe('duplicate and cut', () => {
  it('duplicating a locked layer produces an unlocked copy and keeps the original locked', async () => {
    setDocument([layer('a', { locked: true })]);
    const copyId = await duplicateLayer('a');
    expect(copyId).toBeTruthy();
    expect(byId('a')!.locked).toBe(true);
    expect(byId(copyId!)!.locked).toBe(false);
  });

  it('cutting a locked layer does nothing and keeps the layer', () => {
    setDocument([layer('a', { locked: true })]);
    expect(cutLayer('a')).toBeNull();
    expect(byId('a')).toBeDefined();
  });
});

describe('undo after lock-aware edits', () => {
  it('undoes a multi-layer nudge in one step', async () => {
    setDocument([layer('a', { layout: { x: 0, y: 0, scale: 80 } }), layer('b', { layout: { x: 0, y: 0, scale: 80 } })]);
    nudgeLayers(['a', 'b'], 7, 7);
    await tick();
    undo();
    expect(xOf('a')).toBe(0);
    expect(xOf('b')).toBe(0);
  });

  it('undoes a lock toggle', async () => {
    setDocument([layer('a')]);
    toggleLayerLock('a');
    await tick();
    undo();
    expect(byId('a')!.locked).toBeFalsy();
  });
});

describe('bulk lock and top-level selection', () => {
  it('setLayersLocked changes only the layers that need it and reports the count', () => {
    setDocument([layer('a'), layer('b', { locked: true }), layer('c')]);
    expect(setLayersLocked(['a', 'b', 'c'], true)).toBe(2);
    expect(['a', 'b', 'c'].every((id) => byId(id)!.locked)).toBe(true);
    expect(setLayersLocked(['a', 'b'], true)).toBe(0);
    expect(setLayersLocked(['a', 'b', 'c'], false)).toBe(3);
  });

  it('topLevelIds drops children whose group is also selected', () => {
    setDocument([group('g'), layer('child', {}, 'g'), layer('solo')]);
    expect(topLevelIds(['g', 'child', 'solo'])).toEqual(['g', 'solo']);
    expect(topLevelIds(['child', 'solo'])).toEqual(['child', 'solo']);
  });
});

describe('rotation and flip on artwork layers', () => {
  const art = (id: string, extra: Partial<Layer> = {}) =>
    layer(id, { blobUrl: `blob:${id}`, ...extra });

  it('rotates and flips artwork and reports how many changed', () => {
    setDocument([art('a'), art('b')]);
    expect(setLayersTransform(['a', 'b'], (l) => ({ rotation: (l.rotation ?? 0) + 90, flipX: true }))).toBe(2);
    expect(byId('a')!.platformLayouts?.ios?.rotation).toBe(90);
    expect(byId('a')!.platformLayouts?.ios?.flipX).toBe(true);
  });

  it('turns twice to 180 degrees when the change reads the current rotation', () => {
    setDocument([art('a')]);
    setLayersTransform(['a'], (l) => ({ rotation: (l.rotation ?? 0) + 90 }));
    setLayersTransform(['a'], (l) => ({ rotation: (l.rotation ?? 0) + 90 }));
    expect(byId('a')!.platformLayouts?.ios?.rotation).toBe(180);
  });

  it('skips groups, fill-only layers and locked layers', () => {
    setDocument([group('g'), layer('fill'), art('locked', { locked: true }), art('ok')]);
    expect(setLayersTransform(['g', 'fill', 'locked', 'ok'], () => ({ flipY: true }))).toBe(1);
    expect(byId('ok')!.platformLayouts?.ios?.flipY).toBe(true);
    expect(byId('locked')!.platformLayouts?.ios?.flipY).toBeUndefined();
    expect(byId('fill')!.platformLayouts?.ios?.flipY).toBeUndefined();
  });

  it('is one undo step for a multi-layer flip', async () => {
    setDocument([art('a'), art('b')]);
    setLayersTransform(['a', 'b'], () => ({ flipX: true }));
    await tick();
    undo();
    expect(byId('a')!.platformLayouts?.ios?.flipX).toBeUndefined();
    expect(byId('b')!.platformLayouts?.ios?.flipX).toBeUndefined();
  });
});
