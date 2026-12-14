import { normalizeAngle, transformOf, isTransformed } from '../engine/transform';
import { applyGlassPreset, BUILTIN_GLASS_PRESETS, readCustomPresets, saveCustomPreset, writeCustomPresets } from '../engine/glassPresets';
import { buildTokens, collectColors, weakestTextContrast } from '../engine/brandTokens';
import { projectStats } from '../engine/projectStats';
import { removeLayerBackground } from '../engine/backgroundRemover';
import {
  $layers,
  $background,
  $iconName,
  addGroup,
  addLayer,
  arrangeLayer,
  automaticGradient,
  duplicateLayer,
  loadDocument,
  removeLayer,
  removeLayers,
  setLayersLocked,
  setLayersTransform,
  topLevelIds,
  redo,
  resetDocument,
  toggleLayerVisibility,
  undo,
  updateBackground,
  updateLayer,
} from './iconStore';
import {
  $appearanceMode,
  $gridStyle,
  $iconPlatform,
  $paletteOpen,
  $previewOpen,
  $selectedLayerId,
  $selectedLayerIds,
  $shortcutsOpen,
  $showAdvancedGlass,
  $showGrid,
  $snapEnabled,
  $zoom,
  CANVAS_SELECTION_ID,
  LIGHT_ANGLE_LABELS,
  LIGHT_ANGLE_LEVELS,
  selectLayer,
  setAppearanceMode,
  setIconPlatform,
  setLightAngle,
  setZoom,
  stepZoom,
} from './uiStore';
import { toast } from './toastStore';
import { platformLayout } from '../engine/platforms';
import { exportIconDocument, importIconDocument, safeName } from '../engine/IconDocument';
import { addImageFiles, imageFiles } from '../components/useFileDrop';
import { confirmDiscard, forgetProjectLocation, openProject, saveProject } from '../engine/ProjectFile';
import type { ExportOptions } from '../engine/IconRenderer';
import type { AppearanceMode } from '../types/index';

export interface Command {
  id: string;
  title: string;
  group: string;
  /** e.g. "mod+shift+s". `mod` is ⌘ on macOS and Ctrl elsewhere. */
  keys?: string;
  keywords?: string;
  /** Reachable by menus and shortcuts, but not listed in the palette. */
  hidden?: boolean;
  enabled?: () => boolean;
  run: () => void | Promise<void>;
}

const selectedId = () => {
  const id = $selectedLayerId.get();
  return id && id !== CANVAS_SELECTION_ID && $layers.get().some((l) => l.id === id) ? id : null;
};
const hasSelection = () => selectedId() !== null;
/** Every selected layer that still exists. The primary is always included. */
const selectedIds = () => {
  const exists = new Set($layers.get().map((l) => l.id));
  return $selectedLayerIds.get().filter((id) => id !== CANVAS_SELECTION_ID && exists.has(id));
};

const exportAs = (detail: ExportOptions): void => {
  window.dispatchEvent(new CustomEvent<ExportOptions>('icon-export', { detail }));
};

export async function exportDotIcon() {
  try {
    const blob = await exportIconDocument($iconName.get(), $layers.get(), $background.get());
    if ($layers.get().some((l) => l.blobUrl && isTransformed(l.layout))) {
      toast('Rotation and flip are not in .icon documents. Save a .lcomp project to keep them.', 'info');
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName($iconName.get())}.icon.zip`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${a.download}`, 'success');
  } catch (err) {
    console.error(err);
    toast(err instanceof Error ? err.message : 'Could not export the .icon document.', 'error');
  }
}

export function openDotIcon() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.zip,.icon';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      loadDocument(await importIconDocument(file, file.name));
      forgetProjectLocation();
    } catch (err) {
      console.error(err);
      toast(err instanceof Error ? err.message : String(err), 'error');
    }
  };
  input.click();
}

export function importImages() {
  const input = document.createElement('input');
  input.type = 'file';
  input.multiple = true;
  input.accept = '.svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp';
  input.onchange = () => {
    const files = imageFiles(Array.from(input.files ?? []));
    if (files.length) addImageFiles(files).catch(console.error);
    else toast('Choose SVG, PNG, JPEG or WebP files.', 'error');
  };
  input.click();
}

function newDocument() {
  if (!confirmDiscard()) return;
  resetDocument();
  forgetProjectLocation();
  toast('New icon');
}

const BACKGROUNDS: [string, string][] = [
  ['Blue', '#0088ff'],
  ['Indigo', '#5856d6'],
  ['Purple', '#af52de'],
  ['Pink', '#ff2d55'],
  ['Red', '#ff3b30'],
  ['Orange', '#ff9500'],
  ['Yellow', '#ffcc00'],
  ['Green', '#34c759'],
  ['Teal', '#30b0c7'],
  ['Graphite', '#3a3a3c'],
  ['White', '#f2f2f7'],
  ['Black', '#101012'],
];

const APPEARANCE_NAMES: [AppearanceMode, string][] = [
  ['default', 'Default'],
  ['dark', 'Dark'],
  ['clear', 'Clear Light'],
  ['clearDark', 'Clear Dark'],
  ['tintedLight', 'Tinted Light'],
  ['tintedDark', 'Tinted Dark'],
];

function layerLayoutCommand(id: string, title: string, apply: (current: { x: number; y: number; scale: number }) => Partial<{ x: number; y: number; scale: number }>): Command {
  return {
    id,
    title,
    group: 'Layer',
    enabled: hasSelection,
    run: () => {
      const layerId = selectedId();
      const layer = $layers.get().find((l) => l.id === layerId);
      if (!layer || !layerId) return;
      const current = platformLayout(layer, $iconPlatform.get());
      updateLayer(layerId, { layout: { ...current, ...apply(current) } });
    },
  };
}

export const COMMANDS: Command[] = [
  // File
  { id: 'file.new', title: 'New icon', group: 'File', keys: 'mod+n', run: newDocument },
  { id: 'file.open', title: 'Open project…', group: 'File', keys: 'mod+o', keywords: 'lcomp load', run: openProject },
  { id: 'file.save', title: 'Save project', group: 'File', keys: 'mod+s', keywords: 'lcomp', run: () => void saveProject(false) },
  { id: 'file.saveAs', title: 'Save project as…', group: 'File', keys: 'mod+shift+s', keywords: 'lcomp', run: () => void saveProject(true) },
  { id: 'file.import', title: 'Import image…', group: 'File', keys: 'mod+i', keywords: 'svg png jpeg add artwork', run: importImages },
  {
    id: 'app.saveAndClose',
    title: 'Save project and close window',
    group: 'File',
    hidden: true,
    run: async () => {
      if (await saveProject(false)) window.desktop?.closeWindow();
    },
  },
  { id: 'file.openIcon', title: 'Open .icon document…', group: 'File', keywords: 'icon composer xcode', run: openDotIcon },

  // Export
  { id: 'export.png', title: 'Export PNG · 1024', group: 'Export', keys: 'mod+e', run: () => exportAs({ format: 'png', size: 1024 }) },
  { id: 'export.copy', title: 'Copy PNG to clipboard', group: 'Export', keys: 'mod+shift+e', run: () => exportAs({ format: 'png', size: 1024, clipboard: true }) },
  { id: 'export.png4k', title: 'Export PNG · 4K', group: 'Export', run: () => exportAs({ format: 'png', size: 4096 }) },
  { id: 'export.png2k', title: 'Export PNG · 2K', group: 'Export', run: () => exportAs({ format: 'png', size: 2048 }) },
  { id: 'export.png512', title: 'Export PNG · 512', group: 'Export', run: () => exportAs({ format: 'png', size: 512 }) },
  { id: 'export.jpeg', title: 'Export JPEG · 1024', group: 'Export', run: () => exportAs({ format: 'jpeg', size: 1024 }) },
  { id: 'export.webp', title: 'Export WebP · 1024', group: 'Export', keywords: 'webp image', run: () => exportAs({ format: 'webp', size: 1024 }) },
  { id: 'export.bare', title: 'Export PNG without background', group: 'Export', keywords: 'chiclet transparent', run: () => exportAs({ format: 'png', size: 1024, bare: true }) },
  { id: 'export.all', title: 'Export all appearances (ZIP)', group: 'Export', run: () => exportAs({ format: 'png', size: 1024, allModes: true }) },
  { id: 'export.apple', title: 'Export Apple platform set (ZIP)', group: 'Export', run: () => exportAs({ format: 'png', size: 1024, platforms: true }) },
  { id: 'export.web', title: 'Export Web / PWA set (ZIP)', group: 'Export', keywords: 'favicon manifest ico apple-touch', run: () => exportAs({ format: 'png', size: 512, bundle: 'web' }) },
  { id: 'export.android', title: 'Export Android launcher set (ZIP)', group: 'Export', keywords: 'mipmap play store', run: () => exportAs({ format: 'png', size: 512, bundle: 'android' }) },
  { id: 'export.icon', title: 'Export .icon document', group: 'Export', keywords: 'icon composer xcode', run: exportDotIcon },

  // Edit
  { id: 'edit.undo', title: 'Undo', group: 'Edit', run: () => void undo() },
  { id: 'edit.redo', title: 'Redo', group: 'Edit', run: () => void redo() },
  { id: 'edit.addLayer', title: 'Add empty layer', group: 'Edit', run: () => void addLayer() },
  { id: 'edit.addGroup', title: 'Add group', group: 'Edit', run: () => void addGroup() },
  { id: 'edit.deselect', title: 'Deselect', group: 'Edit', run: () => selectLayer(null) },

  // Layer
  {
    id: 'layer.duplicate',
    title: 'Duplicate layer',
    group: 'Layer',
    enabled: hasSelection,
    run: () => {
      (async () => {
        for (const id of topLevelIds(selectedIds())) await duplicateLayer(id);
      })().catch(console.error);
    },
  },
  {
    id: 'layer.delete',
    title: 'Delete layer',
    group: 'Layer',
    enabled: hasSelection,
    run: () => {
      removeLayers(selectedIds());
    },
  },
  {
    id: 'layer.lock',
    title: 'Lock or unlock layer',
    group: 'Layer',
    keys: 'mod+shift+l',
    keywords: 'lock unlock editable',
    enabled: hasSelection,
    run: () => {
      const ids = selectedIds();
      const layers = $layers.get();
      const anyUnlocked = ids.some((id) => !layers.find((l) => l.id === id)?.locked);
      setLayersLocked(ids, anyUnlocked);
    },
  },
  ...BUILTIN_GLASS_PRESETS.map((p): Command => ({
    id: `glass.${p.id}`,
    title: `Glass preset: ${p.name}`,
    group: 'Layer',
    keywords: `glass material ${p.description}`,
    enabled: hasSelection,
    run: () => void applyGlassPreset(selectedIds(), p),
  })),
  { id: 'glass.saveCustom', title: 'Save selected layer glass as preset', group: 'Layer', keywords: 'glass material remember', enabled: hasSelection, run: saveSelectedGlassPreset },
  { id: 'glass.applyCustom', title: 'Apply latest saved glass preset', group: 'Layer', keywords: 'glass material custom', enabled: hasSelection, run: applyLatestCustomGlass },
  { id: 'glass.clearCustom', title: 'Forget saved glass presets', group: 'Layer', keywords: 'glass material delete', run: clearCustomGlassPresets },
  { id: 'brand.tokens', title: 'Export colour tokens (design tokens JSON)', group: 'Export', keywords: 'brand palette colours contrast oklch', run: exportBrandTokens },
  { id: 'file.stats', title: 'Show project statistics', group: 'File', keywords: 'count summary layers', run: showProjectStats },
  { id: 'layer.removeBackground', title: 'Remove background from layer (on device)', group: 'Layer', keywords: 'cut out isolate transparent logo private', enabled: hasSelection, run: () => void removeSelectedBackground(24) },
  { id: 'layer.removeBackgroundWide', title: 'Remove background, wider tolerance', group: 'Layer', keywords: 'gradient stubborn cut out', enabled: hasSelection, run: () => void removeSelectedBackground(40) },
  { id: 'layer.flipH', title: 'Flip layer horizontally', group: 'Layer', keywords: 'mirror', enabled: hasSelection, run: () => void setLayersTransform(selectedIds(), (l) => ({ flipX: !l.flipX })) },
  { id: 'layer.flipV', title: 'Flip layer vertically', group: 'Layer', keywords: 'mirror', enabled: hasSelection, run: () => void setLayersTransform(selectedIds(), (l) => ({ flipY: !l.flipY })) },
  { id: 'layer.rotate90', title: 'Rotate layer 90° clockwise', group: 'Layer', keywords: 'turn', enabled: hasSelection, run: () => void setLayersTransform(selectedIds(), (l) => ({ rotation: normalizeAngle(transformOf(l).rotation + 90) })) },
  { id: 'layer.resetTransform', title: 'Reset layer rotation and flip', group: 'Layer', enabled: hasSelection, run: () => void setLayersTransform(selectedIds(), () => ({ rotation: 0, flipX: false, flipY: false })) },
  { id: 'layer.visibility', title: 'Show or hide layer', group: 'Layer', keywords: 'toggle visible', enabled: hasSelection, run: () => toggleLayerVisibility(selectedId()!) },
  { id: 'layer.front', title: 'Bring layer to front', group: 'Layer', enabled: hasSelection, run: () => arrangeLayer(selectedId()!, 'front') },
  { id: 'layer.forward', title: 'Bring layer forward', group: 'Layer', enabled: hasSelection, run: () => arrangeLayer(selectedId()!, 'forward') },
  { id: 'layer.backward', title: 'Send layer backward', group: 'Layer', enabled: hasSelection, run: () => arrangeLayer(selectedId()!, 'backward') },
  { id: 'layer.back', title: 'Send layer to back', group: 'Layer', enabled: hasSelection, run: () => arrangeLayer(selectedId()!, 'back') },
  layerLayoutCommand('layer.center', 'Center layer', () => ({ x: 0, y: 0 })),
  layerLayoutCommand('layer.scale100', 'Scale layer to 100%', () => ({ scale: 100 })),
  layerLayoutCommand('layer.scale80', 'Scale layer to 80%', () => ({ scale: 80 })),
  layerLayoutCommand('layer.scale60', 'Scale layer to 60%', () => ({ scale: 60 })),
  layerLayoutCommand('layer.scaleUp', 'Make layer 10% larger', (c) => ({ scale: Math.min(400, Math.round(c.scale * 1.1)) })),
  layerLayoutCommand('layer.scaleDown', 'Make layer 10% smaller', (c) => ({ scale: Math.max(1, Math.round(c.scale / 1.1)) })),

  // View
  { id: 'view.preview', title: 'Toggle device preview', group: 'View', keys: 'mod+alt+p', keywords: 'home screen sizes mockup', run: () => $previewOpen.set(!$previewOpen.get()) },
  { id: 'view.grid', title: 'Toggle icon grid', group: 'View', keys: 'mod+alt+g', run: () => $showGrid.set(!$showGrid.get()) },
  { id: 'view.gridStyle', title: 'Switch grid line colour', group: 'View', run: () => $gridStyle.set($gridStyle.get() === 'light' ? 'dark' : 'light') },
  { id: 'view.snap', title: 'Toggle snapping', group: 'View', keywords: 'guides center', run: () => { $snapEnabled.set(!$snapEnabled.get()); toast(`Snapping ${$snapEnabled.get() ? 'on' : 'off'}`); } },
  { id: 'view.advanced', title: 'Toggle advanced glass controls', group: 'View', run: () => $showAdvancedGlass.set(!$showAdvancedGlass.get()) },
  { id: 'view.zoomIn', title: 'Zoom in', group: 'View', keys: 'mod+=', run: () => stepZoom(1) },
  { id: 'view.zoomOut', title: 'Zoom out', group: 'View', keys: 'mod+-', run: () => stepZoom(-1) },
  { id: 'view.zoom100', title: 'Actual size (100%)', group: 'View', keys: 'mod+0', run: () => setZoom(100) },
  { id: 'view.zoom50', title: 'Zoom to 50%', group: 'View', run: () => setZoom(50) },
  { id: 'view.shortcuts', title: 'Keyboard shortcuts', group: 'View', keys: 'mod+/', keywords: 'help keys', run: () => $shortcutsOpen.set(true) },
  { id: 'view.palette', title: 'Command palette', group: 'View', keys: 'mod+k', run: () => $paletteOpen.set(true) },

  // Appearance, platform, light
  ...APPEARANCE_NAMES.map<Command>(([mode, label]) => ({
    id: `appearance.${mode}`,
    title: `Appearance: ${label}`,
    group: 'Appearance',
    keywords: 'mode variant dark clear tinted',
    run: () => setAppearanceMode(mode),
  })),
  {
    id: 'appearance.cycle',
    title: 'Next appearance',
    group: 'Appearance',
    keys: 'mod+alt+a',
    run: () => {
      const order = APPEARANCE_NAMES.map(([m]) => m);
      setAppearanceMode(order[(order.indexOf($appearanceMode.get()) + 1) % order.length]);
    },
  },
  { id: 'platform.ios', title: 'Platform: iOS + macOS', group: 'Platform', run: () => setIconPlatform('ios') },
  { id: 'platform.watchos', title: 'Platform: Apple Watch', group: 'Platform', run: () => setIconPlatform('watchos') },
  ...LIGHT_ANGLE_LEVELS.map<Command>((angle) => ({
    id: `light.${angle}`,
    title: `Preview light: ${LIGHT_ANGLE_LABELS[angle]}`,
    group: 'Appearance',
    run: () => setLightAngle(angle),
  })),

  // Background
  ...BACKGROUNDS.map<Command>(([label, hex]) => ({
    id: `background.${label.toLowerCase()}`,
    title: `Background: ${label}`,
    group: 'Background',
    keywords: 'colour color gradient',
    run: () => {
      const [top, bottom] = automaticGradient(hex);
      updateBackground({
        type: 'gradient',
        bgType: 'custom',
        angle: 90,
        stops: [
          { offset: 0, color: top },
          { offset: 1, color: bottom },
        ],
      });
    },
  })),
];

const lastRun = new Map<string, number>();

/**
 * Run a command by id. Desktop menus and the keyboard can both report the
 * same key press, so a repeat within a moment is ignored.
 */
export async function runCommand(id: string): Promise<void> {
  const command = COMMANDS.find((c) => c.id === id);
  if (!command) return;
  if (command.enabled && !command.enabled()) return;
  const now = performance.now();
  if (now - (lastRun.get(id) ?? -1000) < 120) return;
  lastRun.set(id, now);
  try {
    await command.run();
  } catch (err) {
    console.error(err);
    toast(err instanceof Error ? err.message : 'That action failed.', 'error');
  }
}

// ── Shortcut matching and display ──
export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function codeFor(key: string): string {
  if (/^[a-z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  return ({ '=': 'Equal', '-': 'Minus', '/': 'Slash' } as Record<string, string>)[key] ?? key;
}

export function matchesKeys(e: KeyboardEvent, keys: string): boolean {
  const parts = keys.split('+');
  const key = parts[parts.length - 1] === '' ? '+' : parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));
  const mod = e.metaKey || e.ctrlKey;
  return mod === mods.has('mod') && e.shiftKey === mods.has('shift') && e.altKey === mods.has('alt') && e.code === codeFor(key);
}

export function formatKeys(keys: string): string {
  const parts = keys.split('+');
  const key = parts[parts.length - 1];
  const label = key.length === 1 ? key.toUpperCase() : key;
  const mods = parts.slice(0, -1);
  if (isMac) {
    return `${mods.includes('alt') ? '⌥' : ''}${mods.includes('shift') ? '⇧' : ''}${mods.includes('mod') ? '⌘' : ''}${label}`;
  }
  return [...(mods.includes('mod') ? ['Ctrl'] : []), ...(mods.includes('alt') ? ['Alt'] : []), ...(mods.includes('shift') ? ['Shift'] : []), label].join('+');
}

/** Wire the keyboard and the desktop menu to the command list. Returns a cleanup. */
export function installGlobalShortcuts(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.repeat) return;
    if (!(e.metaKey || e.ctrlKey)) return;
    const command = COMMANDS.find((c) => c.keys && matchesKeys(e, c.keys));
    if (!command) return;
    e.preventDefault();
    void runCommand(command.id);
  };
  document.addEventListener('keydown', onKey);
  const offMenu = window.desktop?.onAction((action) => void runCommand(action));
  return () => {
    document.removeEventListener('keydown', onKey);
    offMenu?.();
  };
}

function saveSelectedGlassPreset() {
  const id = selectedId();
  const layer = id ? $layers.get().find((l) => l.id === id) : undefined;
  if (!layer || layer.type === 'group') {
    toast('Select a layer to save its glass', 'info');
    return;
  }
  const name = `Custom ${readCustomPresets().length + 1}`;
  saveCustomPreset(name, layer.liquidGlass);
  toast(`Saved ${name}. Apply it from the command palette.`, 'success');
}

function applyLatestCustomGlass() {
  const preset = readCustomPresets()[0];
  if (!preset) {
    toast('No saved glass presets yet', 'info');
    return;
  }
  const count = applyGlassPreset(selectedIds(), preset);
  if (count) toast(`Applied ${preset.name} to ${count} layer${count === 1 ? '' : 's'}`, 'success');
  else toast('Select an editable layer first', 'info');
}

function clearCustomGlassPresets() {
  writeCustomPresets([]);
  toast('Saved glass presets cleared', 'info');
}

export function exportBrandTokens() {
  const colors = collectColors($layers.get(), $background.get());
  if (!colors.length) {
    toast('No colours to export yet', 'info');
    return;
  }
  const json = JSON.stringify(buildTokens(colors, $iconName.get()), null, 2);
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName($iconName.get())}.tokens.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  const weakest = weakestTextContrast(colors);
  toast(
    `Exported ${colors.length} colour${colors.length === 1 ? '' : 's'}${weakest === null ? '' : ` · weakest best-case text contrast ${weakest.toFixed(1)}:1`}`,
    'success',
  );
}

function showProjectStats() {
  const s = projectStats($layers.get());
  if (!s.total) {
    toast('The project is empty', 'info');
    return;
  }
  toast(
    `${s.total} items: ${s.artwork} artwork, ${s.fillOnly} fill-only, ${s.groups} groups · ${s.glass} glass · ${s.locked} locked · ${s.hidden} hidden · ${s.transformed} rotated or flipped`,
    'info',
  );
}

function removeSelectedBackground(tolerance: number) {
  const id = selectedId();
  if (!id) {
    toast('Select an image layer first', 'info');
    return Promise.resolve(false);
  }
  return removeLayerBackground(id, tolerance);
}
