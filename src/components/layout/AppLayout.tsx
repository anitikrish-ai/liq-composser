import { useEffect, useState } from 'react';
import { useStore } from '@nanostores/react';
import { Square, Stack, SlidersHorizontal, type Icon } from '@phosphor-icons/react';
import { TopToolbar } from './TopToolbar';
import { LeftPanel } from './LeftPanel';
import { IconCanvas } from '../canvas/IconCanvas';
import { InspectorPanel } from '../inspector/InspectorPanel';
import { CommandPalette, ShortcutsDialog } from '../ui/CommandPalette';
import { Toaster } from '../ui/Toaster';
import { DevicePreview } from '../preview/DevicePreview';
import { useFileDrop } from '../useFileDrop';
import { $mobilePane, setMobilePane, type MobilePane } from '../../store/uiStore';
import { $iconModified, $iconName, loadDocument } from '../../store/iconStore';
import { installGlobalShortcuts } from '../../store/actions';
import { toast } from '../../store/toastStore';
import { importIconDocument } from '../../engine/IconDocument';
import { confirmDiscard, openProjectBytes } from '../../engine/ProjectFile';

const PANES: { value: MobilePane; label: string; icon: Icon }[] = [
  { value: 'canvas', label: 'Canvas', icon: Square },
  { value: 'layers', label: 'Layers', icon: Stack },
  { value: 'inspector', label: 'Inspector', icon: SlidersHorizontal },
];

type OpenedFile = { name: string; path?: string; data: Uint8Array };

/** Files the OS hands to the desktop app: double-clicked projects and .icon zips. */
async function openFromOS(file: OpenedFile) {
  if (!confirmDiscard()) return;
  if (/\.lcomp$/i.test(file.name)) {
    openProjectBytes(file.data, file.name, file.path);
  } else if (/\.(zip|icon)$/i.test(file.name)) {
    try {
      loadDocument(await importIconDocument(new File([file.data as Uint8Array<ArrayBuffer>], file.name), file.name));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open that file.', 'error');
    }
  }
}

export function AppLayout() {
  useFileDrop();
  const pane = useStore($mobilePane);
  const name = useStore($iconName);
  const modified = useStore($iconModified);
  const paneIndex = PANES.findIndex((p) => p.value === pane);
  const [slide, setSlide] = useState({ index: paneIndex, direction: 'right' });
  if (slide.index !== paneIndex) setSlide({ index: paneIndex, direction: paneIndex > slide.index ? 'right' : 'left' });

  useEffect(() => installGlobalShortcuts(), []);

  useEffect(() => {
    const desktop = window.desktop;
    if (!desktop) return;
    desktop.takePendingOpen().then((files) => files.forEach((f) => void openFromOS(f))).catch(console.error);
    return desktop.onOpenFile((f) => void openFromOS(f));
  }, []);

  // Keep the window title (and the desktop close guard) in step with the document.
  useEffect(() => {
    document.title = `${modified ? '• ' : ''}${name} · Liquid Composer`;
    window.desktop?.setDirty(modified, name);
  }, [name, modified]);

  return (
    <div className="editor-app flex flex-col h-screen text-[#ebebf5] font-system overflow-hidden">
      <TopToolbar />
      <main className="editor-workspace flex flex-1 min-h-0 overflow-hidden" data-mobile-pane={pane}>
        <LeftPanel />
        <IconCanvas />
        <InspectorPanel />
      </main>
      <nav className="editor-tabbar" aria-label="Panels">
        <span className="editor-tabbar-indicator" data-direction={slide.direction} style={{ left: `${(paneIndex * 100) / PANES.length}%`, right: `${((PANES.length - 1 - paneIndex) * 100) / PANES.length}%` }} aria-hidden="true" />
        {PANES.map(({ value, label, icon: PaneIcon }) => (
          <button key={value} type="button" aria-pressed={pane === value} onClick={() => setMobilePane(value)}>
            <PaneIcon size={22} weight={pane === value ? 'fill' : 'regular'} aria-hidden="true" />
            {label}
          </button>
        ))}
      </nav>
      <DevicePreview />
      <CommandPalette />
      <ShortcutsDialog />
      <Toaster />
    </div>
  );
}
