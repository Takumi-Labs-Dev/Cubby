'use strict';
const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const path = require('path');
const crypto = require('crypto');
const { Store } = require('./store');
const rbx = require('./roblox');
const { normalizeLaunch, buildLaunchUri, parsePlaceInput, ID_RE } = require('./launch');

if (process.env.CUBBY_DATA_DIR) app.setPath('userData', process.env.CUBBY_DATA_DIR);   // used by the tests
const store = new Store(app.getPath('userData'));
const ICON = path.join(__dirname, 'renderer', 'assets', 'art', process.platform === 'win32' ? 'icon.ico' : 'icon.png');
const PARTITION = id => `persist:cubby-${id}`;

let mainWindow;
let unlocked = !store.hasLock();
let unlockFails = 0;
let lastLaunch = 0;
const accountWindows = new Map();

const sleep = ms => new Promise(r => setTimeout(r, ms));
const isRobloxHost = u => { try { const h = new URL(u).hostname; return h === 'roblox.com' || h.endsWith('.roblox.com'); } catch { return false; } };
const cleanUA = ua => ua.replace(/\s*(Electron|cubby)\/[\d.]+/gi, '');
const fromMain = e => mainWindow && !mainWindow.isDestroyed() && e.sender === mainWindow.webContents;

/** No camera, microphone, notifications… for any window Cubby opens. */
function harden(ses) {
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
}

/** Keeps a Roblox page window on https, and decides what happens to roblox-player: links. */
function guard(win, { allowPlayer }) {
  const wc = win.webContents;
  wc.setUserAgent(cleanUA(wc.getUserAgent()));
  const onLink = (e, url) => {
    if (/^roblox(-player)?:/i.test(url)) {
      e.preventDefault();
      if (allowPlayer && isRobloxHost(wc.getURL())) shell.openExternal(url).catch(() => {});
    } else if (!/^https:\/\//i.test(url)) {
      e.preventDefault();
    }
  };
  wc.on('will-navigate', onLink);
  wc.on('will-frame-navigate', e => onLink(e, e.url));
  wc.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url) && isRobloxHost(url)) wc.loadURL(url);
    return { action: 'deny' };
  });
  // The title always shows the real address, so you can see that you are on roblox.com.
  const retitle = () => { try { win.setTitle(`Cubby · ${new URL(wc.getURL()).host}`); } catch { /* not loaded yet */ } };
  wc.on('did-navigate', retitle);
  wc.on('did-navigate-in-page', retitle);
  wc.on('page-title-updated', e => e.preventDefault());
}

// ── Windows ──────────────────────────────────────────────────

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120, height: 740, minWidth: 960, minHeight: 640,
    frame: false, show: false, backgroundColor: '#2a201d', icon: ICON, title: 'Cubby',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  });
  harden(mainWindow.webContents.session);
  // The UI never navigates anywhere and never opens windows.
  mainWindow.webContents.on('will-navigate', e => e.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

/** Opens Roblox's own login page in a private cookie jar. Resolves once someone has signed in. */
function addAccount() {
  const id = crypto.randomUUID();
  const ses = session.fromPartition(PARTITION(id));
  harden(ses);
  return new Promise(resolve => {
    let finished = false;
    let timer = null;
    let busy = false;
    const win = new BrowserWindow({
      parent: mainWindow, modal: true, width: 520, height: 780, title: 'Cubby · sign in', autoHideMenuBar: true,
      webPreferences: { partition: PARTITION(id), sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    guard(win, { allowPlayer: false });

    const finish = async result => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      if (!result.ok) { try { await ses.clearStorageData(); } catch { /* nothing to clear */ } }
      if (!win.isDestroyed()) win.destroy();
      resolve(result);
    };
    win.on('closed', () => finish({ ok: false, error: 'cancelled' }));

    // Wait for the login to complete: a cookie appears and Roblox says who it belongs to.
    timer = setInterval(async () => {
      if (finished || busy) return;
      busy = true;
      try {
        if (!(await ses.cookies.get({ name: '.ROBLOSECURITY' })).length) return;
        const p = await rbx.getProfile(ses);
        if (!p.ok) return;
        const avatar = await rbx.getAvatar(p.userId);
        await finish({ ok: true, id, userId: p.userId, name: p.name, displayName: p.displayName, avatar });
      } finally { busy = false; }
    }, 1500);
    win.loadURL(rbx.loginUrl());
  });
}

/** A normal Roblox window that is signed in as one account. The fallback when a direct launch is refused. */
function openAccountWindow(id, placeId) {
  const url = placeId ? `https://www.roblox.com/games/${placeId}` : 'https://www.roblox.com/home';
  const existing = accountWindows.get(id);
  if (existing && !existing.isDestroyed()) { existing.loadURL(url); existing.focus(); return; }
  harden(session.fromPartition(PARTITION(id)));
  const win = new BrowserWindow({
    width: 1100, height: 760, title: 'Cubby', autoHideMenuBar: true,
    webPreferences: { partition: PARTITION(id), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  guard(win, { allowPlayer: true });
  accountWindows.set(id, win);
  win.on('closed', () => accountWindows.delete(id));
  win.loadURL(url);
}

async function removeAccount(id) {
  const win = accountWindows.get(id);
  if (win && !win.isDestroyed()) win.destroy();
  const ses = session.fromPartition(PARTITION(id));
  await ses.clearStorageData();
  await ses.clearCache();
}

// ── IPC ──────────────────────────────────────────────────────
// Every handler checks who is asking, whether the app is unlocked, and validates its input.

const errorCode = e => (/^[a-z][a-z-]{1,30}$/.test(e && e.message) ? e.message : 'failed');

function handle(channel, fn, { needsUnlock = true } = {}) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (!fromMain(event)) return { ok: false, error: 'forbidden' };
    if (needsUnlock && !unlocked) return { ok: false, error: 'locked' };
    try { return await fn(...args); }
    catch (e) { return { ok: false, error: errorCode(e) }; }
  });
}
const validId = id => typeof id === 'string' && ID_RE.test(id);

handle('lock:status', () => ({ ok: true, hasLock: store.hasLock(), unlocked }), { needsUnlock: false });

handle('lock:unlock', async password => {
  if (!store.hasLock()) { unlocked = true; return { ok: true }; }
  if (await store.checkLock(password)) { unlocked = true; unlockFails = 0; return { ok: true }; }
  unlockFails++;
  await sleep(Math.min(5000, 250 * 2 ** (unlockFails - 1)));   // each wrong guess takes longer
  return { ok: false, error: 'wrong-password' };
}, { needsUnlock: false });

handle('lock:set', async (password, oldPassword) => {
  if (store.hasLock() && !(await store.checkLock(oldPassword))) return { ok: false, error: 'wrong-password' };
  await store.setLock(password);
  return { ok: true };
});

handle('lock:clear', async password => {
  if (!(await store.checkLock(password))) return { ok: false, error: 'wrong-password' };
  await store.clearLock();
  return { ok: true };
});

handle('lock:now', () => {
  if (!store.hasLock()) return { ok: false, error: 'no-lock' };
  unlocked = false;
  return { ok: true };
});

handle('data:load', async () => ({ ok: true, data: await store.load() }));
handle('data:save', async data => { await store.save(data); return { ok: true }; });

handle('acct:add', () => addAccount());

handle('acct:refresh', async id => {
  if (!validId(id)) throw new Error('bad-account');
  const ses = session.fromPartition(PARTITION(id));
  const p = await rbx.getProfile(ses);
  if (!p.ok) return p.error === 'signed-out' ? { ok: true, status: 'signed-out' } : { ok: false, error: 'network' };
  return { ok: true, status: 'ok', userId: p.userId, name: p.name, displayName: p.displayName, avatar: await rbx.getAvatar(p.userId) };
});

handle('acct:remove', async id => {
  if (!validId(id)) throw new Error('bad-account');
  await removeAccount(id);
  return { ok: true };
});

handle('acct:window', (id, placeId) => {
  if (!validId(id)) throw new Error('bad-account');
  const place = placeId ? parsePlaceInput(placeId) : null;
  openAccountWindow(id, place);
  return { ok: true };
});

handle('game:lookup', async input => {
  const placeId = parsePlaceInput(input);
  if (!placeId) return { ok: false, error: 'bad-place' };
  return { ok: true, placeId, ...(await rbx.lookupGame(placeId)) };
});

handle('launch', async req => {
  const r = normalizeLaunch(req);
  if (Date.now() - lastLaunch < 2500) return { ok: false, error: 'slow-down' };   // Roblox rate-limits rapid launches
  lastLaunch = Date.now();
  const t = await rbx.getTicket(session.fromPartition(PARTITION(r.accountId)));
  if (!t.ok) return { ok: false, error: t.error, status: t.status };
  const uri = buildLaunchUri({ ticket: t.ticket, placeId: r.placeId, mode: r.mode, jobId: r.jobId, linkCode: r.linkCode });
  if (process.env.CUBBY_TEST) return { ok: true, uri };   // tests read the link instead of starting Roblox
  await shell.openExternal(uri);
  return { ok: true };
});

// window buttons
for (const cmd of ['minimize', 'maximize', 'close']) {
  ipcMain.on(`window-${cmd}`, e => {
    if (!fromMain(e)) return;
    if (cmd === 'maximize') mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
    else mainWindow[cmd]();
  });
}

// ── App ──────────────────────────────────────────────────────

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(() => {
    app.setAppUserModelId('com.takumihub.cubby');
    createWindow();
  });
}

app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', e => e.preventDefault());   // no <webview> tags, ever
});

app.on('window-all-closed', async () => {
  await store.chain;
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
