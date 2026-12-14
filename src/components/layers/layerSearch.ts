import type { Layer } from '../../types/index';

/** Layers whose name contains the query, ignoring case and surrounding spaces. Newest first. */
export function matchingLayers(layers: Layer[], query: string): Layer[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return layers
    .filter((l) => l.name.toLowerCase().includes(q))
    .sort((a, b) => b.order - a.order);
}
