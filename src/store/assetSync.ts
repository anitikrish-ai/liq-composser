import type { Layer } from '../types/index';

/**
 * What IndexedDB must change so that each layer's stored picture matches the
 * picture the layer shows now. Comparing URLs, rather than IDs alone, catches
 * pictures replaced in place and undo or redo that brings an older picture back.
 */
export interface AssetPlan {
  /** Layers whose stored picture must be (re)written. */
  save: { id: string; url: string }[];
  /** Layers that no longer exist, or no longer have a picture. */
  remove: string[];
  /** The map to compare against next time. */
  next: Map<string, string>;
}

export function planAssetSync(previous: Map<string, string>, layers: readonly Layer[]): AssetPlan {
  const next = new Map<string, string>();
  const save: AssetPlan['save'] = [];
  for (const layer of layers) {
    if (!layer.blobUrl) continue;
    next.set(layer.id, layer.blobUrl);
    if (previous.get(layer.id) !== layer.blobUrl) save.push({ id: layer.id, url: layer.blobUrl });
  }
  const remove = [...previous.keys()].filter((id) => !next.has(id));
  return { save, remove, next };
}
