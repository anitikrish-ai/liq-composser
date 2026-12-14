const { contextBridge, ipcRenderer } = require('electron');

// The renderer never gets Node or the file system. It can only ask the main
// process to show a native dialog and read or write the file the user picked.
contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  platform: process.platform,
  saveFile: (options) => ipcRenderer.invoke('fs:save', options),
  openFile: (options) => ipcRenderer.invoke('fs:open', options),
  setDirty: (dirty, title) => ipcRenderer.send('app:dirty', Boolean(dirty), String(title ?? '')),
  closeWindow: () => ipcRenderer.send('app:close'),
  takePendingOpen: () => ipcRenderer.invoke('app:pending-open'),
  onAction: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('app:action', handler);
    return () => ipcRenderer.removeListener('app:action', handler);
  },
  onOpenFile: (callback) => {
    const handler = (_event, file) => callback(file);
    ipcRenderer.on('app:open-file', handler);
    return () => ipcRenderer.removeListener('app:open-file', handler);
  },
});
