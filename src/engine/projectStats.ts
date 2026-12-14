import type { Layer } from '../types/index';
import { isTransformed } from './transform';

export interface ProjectStats {
  total: number;
  groups: number;
  artwork: number;
  fillOnly: number;
  glass: number;
  locked: number;
  hidden: number;
  transformed: number;
}

/** Counts shown by "Show project statistics". Groups and layers add up to `total`. */
export function projectStats(layers: Layer[]): ProjectStats {
  const groups = layers.filter((l) => l.type === 'group');
  const content = layers.filter((l) => l.type !== 'group');
  return {
    total: layers.length,
    groups: groups.length,
    artwork: content.filter((l) => !!l.blobUrl).length,
    fillOnly: content.filter((l) => !l.blobUrl).length,
    glass: content.filter((l) => l.liquidGlass.enabled).length,
    locked: layers.filter((l) => l.locked).length,
    hidden: layers.filter((l) => !l.visible).length,
    transformed: content.filter((l) => !!l.blobUrl && isTransformed(l.layout)).length,
  };
}
