import { $layers, updateLayer } from '../store/iconStore';
import { persistLayerAsset } from '../store/persistence';
import { toast } from '../store/toastStore';
import type { RemovalError } from './backgroundRemoval';
import { runRemoval } from './removalClient';

/** Largest side processed at full resolution. Bigger pictures are scaled down first. */
const MAX_SIDE = 4096;
/** The matte is computed at this size, then stretched back to full resolution. */
const MATTE_SIDE = 1600;

export class BackgroundRemovalError extends Error {
  constructor(readonly code: RemovalError) {
    super(MESSAGES[code]);
  }
}

const MESSAGES: Record<RemovalError, string> = {
  transparent: 'The edges are already transparent, so there is no background to remove.',
  'no-match': 'No background colour matched the edges. Try the wider tolerance.',
  'too-much': 'The background covers almost the whole picture, so it was left unchanged.',
};

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

/** Runs entirely in the browser. The picture is never uploaded. */
export async function removeBackgroundFromBlob(
  blob: Blob,
  tolerance = 24,
): Promise<{ blob: Blob; removedShare: number }> {
  const bitmap = await createImageBitmap(blob);
  try {
    const fullScale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const W = Math.max(1, Math.round(bitmap.width * fullScale));
    const H = Math.max(1, Math.round(bitmap.height * fullScale));
    const matteScale = Math.min(1, MATTE_SIDE / Math.max(W, H));
    const mw = Math.max(1, Math.round(W * matteScale));
    const mh = Math.max(1, Math.round(H * matteScale));

    const small = canvas(mw, mh);
    const sctx = small.getContext('2d', { willReadFrequently: true })!;
    sctx.drawImage(bitmap, 0, 0, mw, mh);
    const probe = sctx.getImageData(0, 0, mw, mh);

    const result = await runRemoval(probe.data, mw, mh, tolerance);
    if (!result.ok) throw new BackgroundRemovalError(result.error);

    // Keep the picture at full resolution. The matte's alpha is stretched over it.
    sctx.putImageData(new ImageData(new Uint8ClampedArray(result.data), mw, mh), 0, 0);
    const out = canvas(W, H);
    const octx = out.getContext('2d')!;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(bitmap, 0, 0, W, H);
    octx.globalCompositeOperation = 'destination-in';
    octx.drawImage(small, 0, 0, W, H);

    const png = await new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the picture'))), 'image/png'),
    );
    return { blob: png, removedShare: result.removedShare };
  } finally {
    bitmap.close();
  }
}

/** Replace an image layer's picture with a version that has its background removed. */
export async function removeLayerBackground(id: string, tolerance = 24): Promise<boolean> {
  const layer = $layers.get().find((l) => l.id === id);
  if (!layer || layer.type === 'group' || !layer.blobUrl) {
    toast('Select an image layer first', 'info');
    return false;
  }
  toast('Removing the background on this device', 'info');
  try {
    const source = await (await fetch(layer.blobUrl)).blob();
    const { blob, removedShare } = await removeBackgroundFromBlob(source, tolerance);
    updateLayer(id, { blobUrl: URL.createObjectURL(blob) });
    // Persistence saves a layer's picture only when the layer first appears, so a
    // replaced picture must be written here or it would come back after a reload.
    await persistLayerAsset(id, blob);
    toast(
      `Removed ${Math.round(removedShare * 100)}% of the picture. Processed on this device, nothing was uploaded.`,
      'success',
    );
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : 'Background removal failed', 'error');
    return false;
  }
}
