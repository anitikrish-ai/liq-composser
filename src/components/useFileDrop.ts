import { useEffect } from 'react';
import { atom } from 'nanostores';
import { addLayer, updateLayer, $layers } from '../store/iconStore';
import { naturalScale } from '../engine/IconDocument';
import { PROJECT_EXTENSION, confirmDiscard, openProjectBytes } from '../engine/ProjectFile';
import { layoutPointFromRect, type LayoutPoint } from '../engine/dropPoint';
import { toast } from '../store/toastStore';

export type FileDropZone = 'canvas' | 'layers' | 'import';

/** Which panel the drag is over, for highlighting. Null when it is over nothing in particular. */
export const $fileDropZone = atom<FileDropZone | null>(null);

const EXTENSION_TYPE: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};
const ACCEPTED_TYPE = new Set(Object.values(EXTENSION_TYPE));
const UNTYPED = /^$|^(text|application)\/xml$|^application\/octet-stream$/;

function imageType(file: File): string | null {
  if (ACCEPTED_TYPE.has(file.type)) return file.type;
  if (!UNTYPED.test(file.type)) return null;
  return EXTENSION_TYPE[file.name.split('.').pop()!.toLowerCase()] ?? null;
}

export function imageFiles(files: Iterable<File>): File[] {
  const out: File[] = [];
  for (const file of files) {
    const type = imageType(file);
    if (type) out.push(type === file.type ? file : new File([file], file.name, { type, lastModified: file.lastModified }));
  }
  return out;
}

/**
 * Add image files as layers. With `at`, the first layer is centred on that point
 * and later files are offset a little, so a multi-file drop does not stack exactly.
 */
export async function addImageFiles(files: File[], at?: LayoutPoint): Promise<string[]> {
  if (!files.length) return [];
  const scales = await Promise.all(files.map((f) => naturalScale(f, f.type === 'image/svg+xml')));
  const ids: string[] = [];
  files.forEach((file, i) => {
    const id = addLayer(URL.createObjectURL(file), file.name, null, scales[i]);
    ids.push(id);
    if (at) {
      const layer = $layers.get().find((l) => l.id === id);
      if (layer) {
        const clamp = (v: number) => Math.min(100, Math.max(-100, v));
        updateLayer(id, { layout: { ...layer.layout, x: clamp(at.x + i * 3), y: clamp(at.y + i * 3) } });
      }
    }
  });
  toast(files.length === 1 ? `Added ${files[0].name}` : `Added ${files.length} layers`, 'success');
  return ids;
}

function dragAccepts(dt: DataTransfer | null): boolean {
  if (!dt?.types.includes('Files')) return false;
  const items = Array.from(dt.items).filter((i) => i.kind === 'file');
  return !items.length || items.some((i) => ACCEPTED_TYPE.has(i.type) || UNTYPED.test(i.type));
}

const zoneOf = (target: EventTarget | null) =>
  ((target as Element | null)?.closest?.('[data-file-drop]') as HTMLElement | null)?.dataset.fileDrop as FileDropZone | undefined ?? null;

/** Where a drop lands on the icon, or null when it is not over the icon. */
function dropPointFor(target: EventTarget | null, clientX: number, clientY: number): LayoutPoint | null {
  const area = (target as Element | null)?.closest?.('[data-icon-area]') as HTMLElement | null;
  if (!area) return null;
  return layoutPointFromRect(area.getBoundingClientRect(), clientX, clientY);
}

// ── Window listeners: a drop of images works anywhere in the window ──
export function useFileDrop() {
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      const accepts = dragAccepts(e.dataTransfer);
      e.dataTransfer.dropEffect = accepts ? 'copy' : 'none';
      $fileDropZone.set(accepts ? zoneOf(e.target) : null);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) $fileDropZone.set(null);
    };
    const onDrop = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      $fileDropZone.set(null);
      const dropped = Array.from(e.dataTransfer.files);
      const project = dropped.find((f) => f.name.toLowerCase().endsWith(`.${PROJECT_EXTENSION}`));
      if (project) {
        if (confirmDiscard()) project.arrayBuffer().then((buf) => openProjectBytes(new Uint8Array(buf), project.name));
        return;
      }
      const files = imageFiles(dropped);
      if (!files.length) {
        if (dropped.length) toast('Only SVG, PNG, JPEG and WebP images can be added as layers', 'error');
        return;
      }
      addImageFiles(files, dropPointFor(e.target, e.clientX, e.clientY) ?? undefined).catch((err) =>
        toast(err instanceof Error ? err.message : 'Could not add that image', 'error'),
      );
    };
    const clear = () => $fileDropZone.set(null);
    window.addEventListener('dragenter', onDragOver);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('dragend', clear);
    return () => {
      window.removeEventListener('dragenter', onDragOver);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('dragend', clear);
      clear();
    };
  }, []);
}
