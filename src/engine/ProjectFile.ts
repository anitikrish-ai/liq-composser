import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { $iconName, $iconModified, $layers, $background, loadDocument } from '../store/iconStore';
import {
  $appearanceMode,
  $iconPlatform,
  $tintHue,
  $tintSaturation,
  $tintLightness,
  setAppearanceMode,
  setIconPlatform,
} from '../store/uiStore';
import { toast } from '../store/toastStore';
import { safeName } from './IconDocument';
import type { AppearanceMode, BackgroundConfig, Layer } from '../types/index';

/**
 * A Liquid Composer project (.lcomp) is a ZIP holding `project.json` and the
 * original artwork of every layer under `assets/`. Unlike autosave it travels
 * between machines, and unlike .icon it keeps every Liquid Composer setting.
 */
const FORMAT = 'liquid-composer-project';
const VERSION = 1;
export const PROJECT_EXTENSION = 'lcomp';
export const PROJECT_FILTERS: DesktopFileFilter[] = [{ name: 'Liquid Composer project', extensions: [PROJECT_EXTENSION] }];

const MAX_PROJECT_BYTES = 256 * 1024 * 1024;
const APPEARANCES: AppearanceMode[] = ['default', 'dark', 'clear', 'clearDark', 'tintedLight', 'tintedDark'];
const MIME_BY_EXT: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT_BY_MIME: Record<string, string> = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

interface ProjectJson {
  format: typeof FORMAT;
  version: number;
  savedAt: string;
  name: string;
  layers: Layer[];
  background: BackgroundConfig;
  assets: Record<string, string>;
  ui: {
    appearanceMode: AppearanceMode;
    platform: 'ios' | 'watchos';
    tintHue: number;
    tintSaturation: number;
    tintLightness: number;
  };
}

// ── Where the current project lives, so ⌘S saves in place ──
let desktopPath: string | undefined;
let browserHandle: FileSystemFileHandle | undefined;
export let projectFileName: string | null = null;

export function forgetProjectLocation() {
  desktopPath = undefined;
  browserHandle = undefined;
  projectFileName = null;
}

export async function buildProject(): Promise<Uint8Array> {
  const layers = $layers.get();
  const files: Record<string, Uint8Array> = {};
  const assets: Record<string, string> = {};

  for (const layer of layers) {
    if (!layer.blobUrl) continue;
    const blob = await (await fetch(layer.blobUrl)).blob();
    const ext = EXT_BY_MIME[blob.type] ?? layer.sourceFile?.split('.').pop()?.toLowerCase() ?? 'png';
    const path = `assets/${layer.id}.${ext}`;
    files[path] = new Uint8Array(await blob.arrayBuffer());
    assets[layer.id] = path;
  }

  const project: ProjectJson = {
    format: FORMAT,
    version: VERSION,
    savedAt: new Date().toISOString(),
    name: $iconName.get(),
    layers: layers.map((l) => ({ ...l, blobUrl: undefined })),
    background: $background.get(),
    assets,
    ui: {
      appearanceMode: $appearanceMode.get(),
      platform: $iconPlatform.get(),
      tintHue: $tintHue.get(),
      tintSaturation: $tintSaturation.get(),
      tintLightness: $tintLightness.get(),
    },
  };
  files['project.json'] = strToU8(JSON.stringify(project));
  // Artwork is already compressed; storing keeps saves instant.
  return zipSync(files, { level: 0 });
}

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fallback;

export function parseProject(bytes: Uint8Array): { project: ProjectJson; layers: Layer[] } {
  if (bytes.byteLength > MAX_PROJECT_BYTES) throw new Error('This project file is too large to open.');
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new Error('This is not a valid Liquid Composer project.');
  }
  const raw = entries['project.json'];
  if (!raw) throw new Error('This file has no project.json. Is it a Liquid Composer project?');
  const project = JSON.parse(strFromU8(raw)) as ProjectJson;
  if (project.format !== FORMAT) throw new Error('This file is not a Liquid Composer project.');
  if (project.version > VERSION) throw new Error('This project was saved by a newer version of Liquid Composer.');
  if (!Array.isArray(project.layers) || typeof project.background !== 'object' || !project.background) {
    throw new Error('The project file is damaged.');
  }

  const layers = project.layers.map((layer) => {
    if (typeof layer?.id !== 'string' || (layer.type !== 'layer' && layer.type !== 'group')) {
      throw new Error('The project file contains an invalid layer.');
    }
    const assetPath = project.assets?.[layer.id];
    if (!assetPath) return { ...layer, blobUrl: undefined };
    const data = entries[assetPath];
    if (!data) return { ...layer, blobUrl: undefined };
    const ext = assetPath.split('.').pop()?.toLowerCase() ?? 'png';
    const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: MIME_BY_EXT[ext] ?? 'image/png' });
    return { ...layer, blobUrl: URL.createObjectURL(blob) };
  });
  return { project, layers };
}

export function applyProject(bytes: Uint8Array) {
  const { project, layers } = parseProject(bytes);
  loadDocument({ name: project.name || 'Untitled', layers, background: project.background });
  const ui = project.ui;
  if (ui) {
    if (APPEARANCES.includes(ui.appearanceMode)) setAppearanceMode(ui.appearanceMode);
    setIconPlatform(ui.platform === 'watchos' ? 'watchos' : 'ios');
    $tintHue.set(clamp(ui.tintHue, 0, 360, 280));
    $tintSaturation.set(clamp(ui.tintSaturation, 0, 100, 25));
    $tintLightness.set(clamp(ui.tintLightness, 0, 100, 65));
  }
  $iconModified.set(false);
}

function download(bytes: Uint8Array, filename: string) {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Save the project. `saveAs` always asks where; otherwise a known location is reused. */
export async function saveProject(saveAs = false): Promise<boolean> {
  try {
    const bytes = await buildProject();
    const defaultName = `${safeName($iconName.get())}.${PROJECT_EXTENSION}`;

    if (window.desktop) {
      const result = await window.desktop.saveFile({
        defaultName,
        data: bytes,
        filters: PROJECT_FILTERS,
        path: saveAs ? undefined : desktopPath,
      });
      if (!result) return false;
      desktopPath = result.path;
      projectFileName = result.name;
    } else if (window.showSaveFilePicker) {
      try {
        if (saveAs || !browserHandle) {
          browserHandle = await window.showSaveFilePicker({
            suggestedName: defaultName,
            types: [{ description: 'Liquid Composer project', accept: { 'application/zip': [`.${PROJECT_EXTENSION}`] } }],
          });
        }
        const writable = await browserHandle.createWritable();
        await writable.write(bytes as Uint8Array<ArrayBuffer>);
        await writable.close();
        projectFileName = browserHandle.name;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return false;
        throw err;
      }
    } else {
      download(bytes, defaultName);
      projectFileName = defaultName;
    }
    $iconModified.set(false);
    toast(`Saved ${projectFileName ?? defaultName}`, 'success');
    return true;
  } catch (err) {
    console.error(err);
    toast(err instanceof Error ? err.message : 'Could not save the project.', 'error');
    return false;
  }
}

export function confirmDiscard(): boolean {
  return !$iconModified.get() || !$layers.get().length || window.confirm('Discard unsaved changes to this icon?');
}

/** Open a .lcomp project from bytes, e.g. from a dialog, drop or "open with". */
export function openProjectBytes(bytes: Uint8Array, name: string, path?: string) {
  try {
    applyProject(bytes);
    desktopPath = path;
    browserHandle = undefined;
    projectFileName = name;
    toast(`Opened ${name}`, 'success');
  } catch (err) {
    console.error(err);
    toast(err instanceof Error ? err.message : 'Could not open the project.', 'error');
  }
}

export async function openProject() {
  if (!confirmDiscard()) return;
  if (window.desktop) {
    const file = await window.desktop.openFile({ filters: PROJECT_FILTERS });
    if (file) openProjectBytes(file.data, file.name, file.path);
    return;
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = `.${PROJECT_EXTENSION}`;
  input.onchange = async () => {
    const file = input.files?.[0];
    if (file) openProjectBytes(new Uint8Array(await file.arrayBuffer()), file.name);
  };
  input.click();
}
