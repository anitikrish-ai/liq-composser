import { atom } from 'nanostores';

export type ToastKind = 'info' | 'success' | 'error';
export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
}

export const $toasts = atom<Toast[]>([]);
let nextId = 1;

export function dismissToast(id: number) {
  $toasts.set($toasts.get().filter((t) => t.id !== id));
}

/** Show a short, non-blocking message. Errors stay a little longer. */
export function toast(message: string, kind: ToastKind = 'info') {
  const id = nextId++;
  $toasts.set([...$toasts.get().slice(-3), { id, message, kind }]);
  window.setTimeout(() => dismissToast(id), kind === 'error' ? 6000 : 2600);
}
