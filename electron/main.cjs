const { app, BrowserWindow, Menu, dialog, ipcMain, screen, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

// WebGL2 + high-DPI friendliness
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-features', 'WebGL2ComputeContext');

const DEV_URL = process.env.ELECTRON_DEV_URL;
const PROJECT_EXT = '.lcomp';
const MAX_FILE_BYTES = 256 * 1024 * 1024;

let win = null;
let dirty = false;
let forceClose = false;
const pendingOpen = [];
/** Paths the user picked in a dialog or opened with the OS. Only these may be overwritten in place. */
const approvedPaths = new Set();

// ── Window state ──
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');

function loadWindowState() {
  const fallback = { width: 1440, height: 900, maximized: false };
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    const width = Math.max(960, Number(saved.width) || fallback.width);
    const height = Math.max(600, Number(saved.height) || fallback.height);
    const state = { width, height, maximized: Boolean(saved.maximized) };
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      const visible = screen.getAllDisplays().some((d) => {
        const b = d.workArea;
        return saved.x < b.x + b.width - 80 && saved.x + width > b.x + 80 && saved.y < b.y + b.height - 80 && saved.y > b.y - 20;
      });
      if (visible) {
        state.x = saved.x;
        state.y = saved.y;
      }
    }
    return state;
  } catch {
    return fallback;
  }
}

function saveWindowState() {
  if (!win || win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;
  const maximized = win.isMaximized();
  const bounds = maximized ? undefined : win.getBounds();
  let previous = {};
  try {
    previous = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  } catch {}
  try {
    fs.writeFileSync(stateFile(), JSON.stringify({ ...previous, ...(bounds ?? {}), maximized }));
  } catch {}
}

// ── Security helpers ──
function isAppUrl(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'file:') return true;
    return Boolean(DEV_URL) && parsed.origin === new URL(DEV_URL).origin;
  } catch {
    return false;
  }
}

const trusted = (event) => Boolean(event.senderFrame) && isAppUrl(event.senderFrame.url);

function cleanFilename(name) {
  const base = path.basename(String(name || 'icon')).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
  return base || 'icon';
}

function toFilters(filters) {
  if (!Array.isArray(filters)) return undefined;
  return filters
    .filter((f) => f && typeof f.name === 'string' && Array.isArray(f.extensions))
    .map((f) => ({ name: f.name, extensions: f.extensions.map((e) => String(e).replace(/[^a-z0-9]/gi, '')) }));
}

// ── Files ──
ipcMain.handle('fs:save', async (event, options) => {
  if (!trusted(event) || !options || !(options.data instanceof Uint8Array)) throw new Error('Invalid save request.');
  if (options.data.byteLength > MAX_FILE_BYTES) throw new Error('That file is too large to save.');
  let target = typeof options.path === 'string' && approvedPaths.has(options.path) ? options.path : null;
  if (!target) {
    const result = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('documents'), cleanFilename(options.defaultName)),
      filters: toFilters(options.filters),
    });
    if (result.canceled || !result.filePath) return null;
    target = result.filePath;
    approvedPaths.add(target);
  }
  await fs.promises.writeFile(target, Buffer.from(options.data));
  return { path: target, name: path.basename(target) };
});

ipcMain.handle('fs:open', async (event, options) => {
  if (!trusted(event)) throw new Error('Invalid open request.');
  const result = await dialog.showOpenDialog(win, {
    defaultPath: app.getPath('documents'),
    properties: ['openFile'],
    filters: toFilters(options && options.filters),
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const file = result.filePaths[0];
  const stat = await fs.promises.stat(file);
  if (stat.size > MAX_FILE_BYTES) throw new Error('That file is too large to open.');
  approvedPaths.add(file);
  return { path: file, name: path.basename(file), data: new Uint8Array(await fs.promises.readFile(file)) };
});

ipcMain.handle('app:pending-open', (event) => {
  if (!trusted(event)) return [];
  return pendingOpen.splice(0, pendingOpen.length);
});

ipcMain.on('app:dirty', (event, isDirty, title) => {
  if (!trusted(event) || !win) return;
  dirty = isDirty;
  win.setTitle(`${title ? `${title} · ` : ''}Liquid Composer${isDirty ? ' •' : ''}`);
  if (process.platform === 'darwin') win.setDocumentEdited(isDirty);
});

ipcMain.on('app:close', (event) => {
  if (!trusted(event) || !win) return;
  forceClose = true;
  win.close();
});

/** Open a .lcomp passed by the OS (double-click, "Open with", command line). */
function openPathFromOS(file) {
  if (!file || path.extname(file).toLowerCase() !== PROJECT_EXT) return;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return;
    approvedPaths.add(file);
    const payload = { name: path.basename(file), path: file, data: new Uint8Array(fs.readFileSync(file)) };
    if (win && !win.webContents.isLoading()) {
      win.webContents.send('app:open-file', payload);
      if (win.isMinimized()) win.restore();
      win.focus();
    } else {
      pendingOpen.push(payload);
    }
  } catch {}
}

const send = (action) => () => {
  if (win && !win.isDestroyed()) win.webContents.send('app:action', action);
};

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Icon', accelerator: 'CmdOrCtrl+N', click: send('file.new') },
        { label: 'Open Project…', accelerator: 'CmdOrCtrl+O', click: send('file.open') },
        { type: 'separator' },
        { label: 'Save Project', accelerator: 'CmdOrCtrl+S', click: send('file.save') },
        { label: 'Save Project As…', accelerator: 'CmdOrCtrl+Shift+S', click: send('file.saveAs') },
        { type: 'separator' },
        { label: 'Import Image…', accelerator: 'CmdOrCtrl+I', click: send('file.import') },
        { label: 'Open .icon Document…', click: send('file.openIcon') },
        { type: 'separator' },
        {
          label: 'Export',
          submenu: [
            { label: 'PNG · 1024', accelerator: 'CmdOrCtrl+E', click: send('export.png') },
            { label: 'PNG · 4K', click: send('export.png4k') },
            { label: 'Copy PNG', accelerator: 'CmdOrCtrl+Shift+E', click: send('export.copy') },
            { type: 'separator' },
            { label: 'All Appearances (ZIP)', click: send('export.all') },
            { label: 'Apple Platform Set (ZIP)', click: send('export.apple') },
            { label: 'Web / PWA Set (ZIP)', click: send('export.web') },
            { label: 'Android Launcher Set (ZIP)', click: send('export.android') },
            { label: '.icon Document', click: send('export.icon') },
          ],
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        // No accelerators on undo/redo: the editor handles those keys itself.
        { label: 'Undo', click: send('edit.undo') },
        { label: 'Redo', click: send('edit.redo') },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Command Palette…', accelerator: 'CmdOrCtrl+K', click: send('view.palette') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Device Preview', accelerator: 'CmdOrCtrl+Alt+P', click: send('view.preview') },
        { label: 'Icon Grid', accelerator: 'CmdOrCtrl+Alt+G', click: send('view.grid') },
        { type: 'separator' },
        { label: 'Zoom In', accelerator: 'CmdOrCtrl+Plus', click: send('view.zoomIn') },
        { label: 'Zoom Out', accelerator: 'CmdOrCtrl+-', click: send('view.zoomOut') },
        { label: 'Actual Size', accelerator: 'CmdOrCtrl+0', click: send('view.zoom100') },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' }, { role: 'reload' }]),
      ],
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [{ label: 'Keyboard Shortcuts', accelerator: 'CmdOrCtrl+/', click: send('view.shortcuts') }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const state = loadWindowState();
  win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#1e1e1e',
    title: 'Liquid Composer',
    icon: path.join(__dirname, '..', 'public', 'icon-512.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  if (state.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  let saveTimer = null;
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveWindowState, 400);
  };
  win.on('resize', scheduleSave);
  win.on('move', scheduleSave);

  win.on('close', (event) => {
    saveWindowState();
    if (!dirty || forceClose) return;
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(win, {
      type: 'question',
      buttons: ['Save Project…', "Don't Save", 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      message: 'Save changes to this icon?',
      detail: 'Your work is also autosaved inside Liquid Composer, but a project file lets you keep it anywhere.',
    });
    if (choice === 0) win.webContents.send('app:action', 'app.saveAndClose');
    else if (choice === 1) {
      forceClose = true;
      win.close();
    }
  });
  win.on('closed', () => {
    win = null;
  });

  // External links open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });

  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
    argv.slice(1).forEach(openPathFromOS);
  });

  // macOS delivers double-clicked documents here.
  app.on('open-file', (event, file) => {
    event.preventDefault();
    openPathFromOS(file);
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'clipboard-sanitized-write'));
    buildMenu();
    process.argv.slice(app.isPackaged ? 1 : 2).forEach(openPathFromOS);
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
