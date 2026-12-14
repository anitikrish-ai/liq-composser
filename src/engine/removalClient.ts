import { removeBackground, type RemovalResult } from './backgroundRemoval';
import type { RemovalRequest, RemovalResponse } from './backgroundRemoval.worker';

/**
 * Runs background removal in a worker so the editor stays responsive. If workers
 * are unavailable, or the worker fails, the same work runs on the page instead.
 */
interface Pending {
  resolve: (result: RemovalResult) => void;
  fallback: () => RemovalResult;
}

let worker: Worker | null | undefined; // undefined: not tried yet; null: unavailable
let nextId = 1;
const pending = new Map<number, Pending>();

function startWorker(): Worker | null {
  if (worker !== undefined) return worker;
  if (typeof Worker === 'undefined') return (worker = null);
  try {
    const w = new Worker(new URL('./backgroundRemoval.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (event: MessageEvent<RemovalResponse>) => {
      const job = pending.get(event.data.id);
      if (!job) return;
      pending.delete(event.data.id);
      job.resolve(
        event.data.ok
          ? { ok: true, data: new Uint8ClampedArray(event.data.pixels), removedShare: event.data.removedShare }
          : { ok: false, error: event.data.error },
      );
    };
    w.onerror = () => {
      // The worker is unusable. Finish every waiting job on this thread and stop using it.
      w.terminate();
      worker = null;
      for (const job of pending.values()) job.resolve(job.fallback());
      pending.clear();
    };
    return (worker = w);
  } catch {
    return (worker = null);
  }
}

export function runRemoval(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  tolerance: number,
): Promise<RemovalResult> {
  const fallback = () => removeBackground(pixels, width, height, { tolerance });
  const w = startWorker();
  if (!w) return Promise.resolve(fallback());
  // Send a copy, so the caller's pixels survive a worker failure.
  const copy = pixels.slice();
  const id = nextId++;
  return new Promise((resolve) => {
    pending.set(id, { resolve, fallback });
    const request: RemovalRequest = { id, pixels: copy.buffer as ArrayBuffer, width, height, tolerance };
    w.postMessage(request, [request.pixels]);
  });
}
