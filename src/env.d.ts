/// <reference types="vite/client" />

interface DesktopFileFilter {
  name: string;
  extensions: string[];
}

/** Bridge exposed by electron/preload.cjs. Absent in the browser. */
interface DesktopBridge {
  isDesktop: true;
  platform: string;
  saveFile(options: {
    defaultName: string;
    data: Uint8Array;
    filters?: DesktopFileFilter[];
    /** A path previously returned by saveFile/openFile; skips the dialog. */
    path?: string;
  }): Promise<{ path: string; name: string } | null>;
  openFile(options: { filters?: DesktopFileFilter[] }): Promise<{ path: string; name: string; data: Uint8Array } | null>;
  setDirty(dirty: boolean, title: string): void;
  closeWindow(): void;
  takePendingOpen(): Promise<{ name: string; path: string; data: Uint8Array }[]>;
  onAction(callback: (action: string) => void): () => void;
  onOpenFile(callback: (file: { name: string; path: string; data: Uint8Array }) => void): () => void;
}

interface Window {
  desktop?: DesktopBridge;
  showSaveFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle>;
}
