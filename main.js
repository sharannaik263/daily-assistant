// Daily Assistant - main process
// Built on Electron 22 (the last release that supports Windows 7 / 8 / 8.1).

const { app, BrowserWindow, ipcMain, protocol, dialog, shell, net, session, powerSaveBlocker, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const url = require('url');

const SRC = path.join(__dirname, 'src');
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.jfif']);

// ---------- command-line flags (used for testing) ----------
const argv = process.argv.slice(1);
function flag(name) {
  const hit = argv.find(a => a === `--${name}` || a.startsWith(`--${name}=`));
  if (!hit) return null;
  const i = hit.indexOf('=');
  return i === -1 ? true : hit.slice(i + 1);
}
const DEBUG = !!flag('debug');
const SCREENSHOT = flag('screenshot');
const WINDOWED = !!flag('windowed') || !!SCREENSHOT;
if (flag('user-data')) app.setPath('userData', path.resolve(String(flag('user-data'))));

// ---------- single instance ----------
if (!app.requestSingleInstanceLock() && !SCREENSHOT) {
  app.quit();
}

app.setAppUserModelId('com.dailyassistant.app');

// Must be called before app is ready.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
  // radio://stream/?u=<http url> relays plain-http radio streams (the page itself is secure, so it can't load http audio)
  { scheme: 'radio', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

// ---------- radio stream relay ----------
const radioRequests = new Set();
function stopRadioRequests() {
  for (const r of radioRequests) { try { r.abort(); } catch (e) {} }
  radioRequests.clear();
}

// ---------- simple JSON store ----------
const dataDir = () => app.getPath('userData');
function storePath(key) {
  return path.join(dataDir(), `${key.replace(/[^a-z0-9_-]/gi, '')}.json`);
}
function storeGet(key, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(storePath(key), 'utf8'));
  } catch (e) {
    return fallback;
  }
}
function storeSet(key, value) {
  const file = storePath(key);
  const tmp = file + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
  return true;
}

// ---------- HTTP helper (avoids CORS problems in the page) ----------
function httpRequest(opts) {
  const { url: target, method = 'GET', headers = {}, body = null, timeout = 20000 } = opts;
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; clearTimeout(timer); resolve(r); } };
    let req;
    try {
      req = net.request({ url: target, method, redirect: 'follow' });
    } catch (e) {
      return finish({ ok: false, status: 0, error: String(e.message || e), text: '' });
    }
    const timer = setTimeout(() => { try { req.abort(); } catch (e) {} finish({ ok: false, status: 0, error: 'timeout', text: '' }); }, timeout);
    if (!headers['User-Agent'] && !headers['user-agent']) {
      req.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) DailyAssistant/1.0');
    }
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    req.on('response', (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        finish({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text });
      });
      res.on('error', e => finish({ ok: false, status: res.statusCode, error: String(e), text: '' }));
    });
    req.on('error', e => finish({ ok: false, status: 0, error: String(e.message || e), text: '' }));
    if (body) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

// ---------- photos ----------
async function scanPhotos(root, limit = 5000) {
  const out = [];
  async function walk(dir, depth) {
    if (out.length >= limit || depth > 6) return;
    let entries;
    try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of entries) {
      if (out.length >= limit) return;
      if (ent.name.startsWith('.') || ent.name.startsWith('$')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        await walk(full, depth + 1);
      } else if (IMAGE_EXT.has(path.extname(ent.name).toLowerCase())) {
        out.push(full);
      }
    }
  }
  if (root && fs.existsSync(root)) await walk(root, 0);
  return out.map(p => ({
    path: p,
    url: 'app://photo/' + encodeURIComponent(p),
    name: path.basename(p, path.extname(p)),
    folder: path.basename(path.dirname(p))
  }));
}

// ---------- window ----------
let win = null;
let blockerId = null;

function createWindow() {
  const settings = storeGet('settings', {}) || {};
  const startFullscreen = !WINDOWED && settings.startFullscreen !== false;

  win = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 800,
    minHeight: 500,
    show: false,
    frame: false,
    fullscreen: startFullscreen,
    backgroundColor: '#0b0f17',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });
  win.setMenu(null);
  win.loadURL('app://local/index.html');
  // no accidental pinch-zoom / Ctrl+wheel zoom on touchscreens and touchpads
  win.webContents.on('did-finish-load', () => {
    win.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
    win.webContents.setZoomFactor(1);
  });
  win.webContents.on('zoom-changed', () => win.webContents.setZoomFactor(1));

  win.once('ready-to-show', () => {
    if (SCREENSHOT) win.showInactive(); else win.show();
  });

  if (DEBUG || SCREENSHOT) {
    win.webContents.on('console-message', (e, level, message, line, source) => {
      console.log(`[renderer:${level}] ${message}  (${path.basename(source || '')}:${line})`);
    });
  }

  // Never navigate away from the app; open links in the default browser.
  win.webContents.setWindowOpenHandler(({ url: u }) => {
    if (/^https?:/i.test(u)) shell.openExternal(u);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, u) => {
    if (!u.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(u)) shell.openExternal(u); }
  });

  // Test helper: --screenshot=out.png [--delay=ms] [--command="..."]
  if (SCREENSHOT) {
    const delay = parseInt(flag('delay') || '6000', 10);
    const size = String(flag('size') || '1600x900').split('x').map(Number);
    win.setContentSize(size[0], size[1]);
    win.webContents.once('did-finish-load', () => {
      const cmd = flag('command');
      const js = flag('js');
      if (cmd) setTimeout(() => win.webContents.executeJavaScript(`window.App && App.brain && App.brain.handle(${JSON.stringify(cmd)}, {source:'typed'})`).catch(e => console.log('cmd err', e)), Math.max(500, delay - 3500));
      const jsFile = flag('js-file');
      const jsAt = parseInt(flag('js-at') || String(Math.max(300, delay - 4500)), 10);
      if (js) setTimeout(() => win.webContents.executeJavaScript(js).catch(e => console.log('js err', e)), jsAt);
      if (jsFile) setTimeout(() => win.webContents.executeJavaScript(fs.readFileSync(String(jsFile), 'utf8')).catch(e => console.log('js err', e)), jsAt);
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(SCREENSHOT, img.toPNG());
          console.log('screenshot saved', SCREENSHOT);
        } catch (e) { console.log('screenshot failed', e); }
        app.exit(0);
      }, delay);
    });
  }
}

function applyKeepAwake(on) {
  if (on && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
  if (!on && blockerId !== null) { powerSaveBlocker.stop(blockerId); blockerId = null; }
}

// ---------- IPC ----------
ipcMain.handle('store:get', (e, key, fallback) => storeGet(key, fallback));
ipcMain.handle('store:set', (e, key, value) => storeSet(key, value));
ipcMain.handle('http', (e, opts) => httpRequest(opts || {}));
ipcMain.handle('photos:scan', (e, folder) => scanPhotos(folder));
ipcMain.handle('photos:defaultFolder', () => app.getPath('pictures'));
ipcMain.handle('dialog:folder', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'], title: 'Choose your photo folder' });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('shell:open', (e, u) => { if (/^https?:/i.test(u)) shell.openExternal(u); });
ipcMain.handle('win:toggleFullscreen', () => { win.setFullScreen(!win.isFullScreen()); return win.isFullScreen(); });
ipcMain.handle('win:isFullscreen', () => win.isFullScreen());
ipcMain.handle('win:minimize', () => { if (win.isFullScreen()) win.setFullScreen(false); win.minimize(); });
ipcMain.handle('win:focus', () => { if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
ipcMain.handle('app:quit', () => app.quit());
ipcMain.handle('app:info', () => ({ version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, dataDir: dataDir(), platform: process.platform, osRelease: require('os').release() }));
ipcMain.handle('app:setLoginItem', (e, on) => { app.setLoginItemSettings({ openAtLogin: !!on }); return true; });
ipcMain.handle('app:keepAwake', (e, on) => { applyKeepAwake(!!on); return true; });
ipcMain.handle('notify', (e, title, body) => {
  if (Notification.isSupported()) new Notification({ title, body, icon: path.join(__dirname, 'build', 'icon.png') }).show();
});

// Test helper: lets a test script save extra screenshots (only active with --screenshot).
ipcMain.handle('debug:capture', async (e, name) => {
  if (!SCREENSHOT) return false;
  const img = await win.webContents.capturePage();
  const out = path.join(path.dirname(String(SCREENSHOT)), `${String(name).replace(/[^a-z0-9_-]/gi, '')}.png`);
  fs.writeFileSync(out, img.toPNG());
  return out;
});

// Test helper: real touch input through the DevTools protocol (only with --screenshot).
// steps: [{type:'touchStart'|'touchMove'|'touchEnd', x, y, wait}]
ipcMain.handle('debug:touch', async (e, steps) => {
  if (!SCREENSHOT) return false;
  const dbg = win.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  for (const s of steps) {
    await dbg.sendCommand('Input.dispatchTouchEvent', { type: s.type, touchPoints: s.type === 'touchEnd' ? [] : [{ x: s.x, y: s.y, id: 1 }] });
    if (s.wait) await new Promise(r => setTimeout(r, s.wait));
  }
  return true;
});

// ---------- startup ----------
app.whenReady().then(() => {
  // Serve the app and the user's photos through app:// so fetch(), workers and images all work.
  protocol.registerFileProtocol('app', (request, callback) => {
    try {
      const u = new URL(request.url);
      if (u.host === 'photo') {
        const p = decodeURIComponent(u.pathname.slice(1));
        return callback({ path: p });
      }
      let rel = decodeURIComponent(u.pathname);
      const full = path.normalize(path.join(SRC, rel));
      if (!full.startsWith(SRC)) return callback({ error: -10 });
      callback({ path: full });
    } catch (e) {
      callback({ error: -2 });
    }
  });

  protocol.registerStreamProtocol('radio', (request, callback) => {
    let target;
    try { target = new URL(request.url).searchParams.get('u'); } catch (e) { target = null; }
    if (!target || !/^https?:\/\//i.test(target)) return callback({ statusCode: 400 });
    stopRadioRequests();   // only one station plays at a time
    let req;
    try { req = net.request({ url: target, redirect: 'follow' }); } catch (e) { return callback({ statusCode: 502 }); }
    radioRequests.add(req);
    req.setHeader('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) DailyAssistant/1.1');
    req.setHeader('Icy-MetaData', '0');
    req.on('response', (res) => {
      const ct = [].concat(res.headers['content-type'] || 'audio/mpeg')[0];
      res.on('end', () => radioRequests.delete(req));
      callback({ statusCode: res.statusCode, headers: { 'content-type': ct, 'cache-control': 'no-cache' }, data: res });
    });
    req.on('error', () => { radioRequests.delete(req); try { callback({ statusCode: 502 }); } catch (e) {} });
    req.end();
  });
  ipcMain.handle('radio:stop', () => { stopRadioRequests(); return true; });

  // Allow microphone access (for voice commands) and notifications.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(['media', 'notifications', 'audioCapture'].includes(permission));
  });
  session.defaultSession.setPermissionCheckHandler((wc, permission) => ['media', 'notifications', 'audioCapture'].includes(permission));

  createWindow();

  const s = storeGet('settings', {}) || {};
  if (s.keepAwake) applyKeepAwake(true);
});

app.on('second-instance', () => {
  if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
});

app.on('window-all-closed', () => app.quit());
