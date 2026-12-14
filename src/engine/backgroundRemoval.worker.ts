import { removeBackground, type RemovalError } from './backgroundRemoval';

/** Messages between the editor and the background-removal worker. */
export interface RemovalRequest {
  id: number;
  pixels: ArrayBuffer;
  width: number;
  height: number;
  tolerance: number;
}

export type RemovalResponse =
  | { id: number; ok: true; pixels: ArrayBuffer; removedShare: number }
  | { id: number; ok: false; error: RemovalError };

/** The worker's job, kept as a plain function so it can be tested without a worker. */
export function handleRemovalRequest(req: RemovalRequest): RemovalResponse {
  const result = removeBackground(new Uint8ClampedArray(req.pixels), req.width, req.height, {
    tolerance: req.tolerance,
  });
  if (!result.ok) return { id: req.id, ok: false, error: result.error };
  return {
    id: req.id,
    ok: true,
    pixels: result.data.buffer as ArrayBuffer,
    removedShare: result.removedShare,
  };
}

// Start listening only inside a worker, so importing this file elsewhere has no side effects.
type WorkerScope = {
  onmessage: ((event: MessageEvent<RemovalRequest>) => void) | null;
  postMessage(message: RemovalResponse, transfer: Transferable[]): void;
};
if (typeof (globalThis as { WorkerGlobalScope?: unknown }).WorkerGlobalScope !== 'undefined') {
  const scope = self as unknown as WorkerScope;
  scope.onmessage = (event) => {
    const response = handleRemovalRequest(event.data);
    scope.postMessage(response, response.ok ? [response.pixels] : []);
  };
}
