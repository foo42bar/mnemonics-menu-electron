import { app, BrowserWindow, globalShortcut, ipcMain, screen } from 'electron';
import { spawn } from 'child_process';

let win: BrowserWindow | null = null;

function createWindow() {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width,
    height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: true,
    skipTaskbar: true,
    alwaysOnTop: true,
    fullscreenable: false,
    hasShadow: false,
    webPreferences: {
      preload: __dirname + '/preload.js',
      nodeIntegration: false,
      contextIsolation: true,
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(__dirname + '/index.html');
  win.hide();
}

function jxaDumpMenuCode(): string {
  return `
ObjC.import('Cocoa');
function dump() {
  var se = Application('System Events');
  var procs = se.processes.whose({ frontmost: {'=': true} });
  if (!procs.length) return JSON.stringify({ error: 'No frontmost process' });
  var p = procs[0];
  function safe(f, d) { try { return f(); } catch (e) { return d; } }
  function miToObj(mi) {
    var obj = { name: safe(() => mi.name(), ''), enabled: safe(() => mi.enabled(), true) };
    var hasMenu = false;
    try { hasMenu = mi.menu() != null; } catch (e) { hasMenu = false; }
    if (hasMenu) {
      var submis = [];
      try { submis = mi.menu().menuItems(); } catch (e) { submis = []; }
      obj.submenu = submis.map(miToObj);
    }
    return obj;
  }
  var menus = p.menuBars[0].menus().map(function(m){
    var items = [];
    try { items = m.menuItems(); } catch (e) { items = []; }
    return { name: m.name(), items: items.map(miToObj) };
  });
  return JSON.stringify({ app: p.name(), menus: menus });
}
dump();
`;
}

function jxaClickMenuCode(appName: string, path: string[]): string {
  const pathJson = JSON.stringify(path);
  const escapedApp = JSON.stringify(appName);
  return `
ObjC.import('Cocoa');
function clickPath() {
  var se = Application('System Events');
  var targetName = ${escapedApp};
  var p = se.processes.whose({ name: {'=': targetName} })[0];
  var path = ${pathJson};
  if (!p) return JSON.stringify({ ok:false, error: 'Process not found' });
  var mb = p.menuBars[0];
  function menuByName(container, kind, n) {
    var elems = (kind === 'menu') ? container.menus() :
                (kind === 'menuItem') ? container.menuItems() :
                container;
    for (var i=0;i<elems.length;i++) { try {
      if (elems[i].name() === n) return elems[i];
    } catch(e){} }
    return null;
  }
  var m = menuByName(mb, 'menu', path[0]);
  if (!m) return JSON.stringify({ ok:false, error:'Top menu not found: '+path[0] });
  var item = null;
  if (path.length < 2) return JSON.stringify({ ok:false, error:'No item specified' });
  item = menuByName(m, 'menuItem', path[1]);
  if (!item) return JSON.stringify({ ok:false, error:'Menu item not found: '+path[1] });
  for (var i=2;i<path.length;i++) {
    try { var sub = item.menu(); } catch(e){ sub = null; }
    if (!sub) return JSON.stringify({ ok:false, error:'No submenu at '+path[i-1] });
    item = menuByName(sub, 'menuItem', path[i]);
    if (!item) return JSON.stringify({ ok:false, error:'Submenu item not found: '+path[i] });
  }
  try { item.actions()['AXPress']().perform(); return JSON.stringify({ ok:true }); }
  catch(e){ try{ item.click(); return JSON.stringify({ ok:true }); } catch(e2){ return JSON.stringify({ ok:false, error: e2.toString() }); } }
}
clickPath();
`;
}

function runOsa(code: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const proc = spawn('osascript', ['-l', 'JavaScript', '-e', code]);
    let out = '';
    let err = '';
    proc.stdout.on('data', d => out += d.toString());
    proc.stderr.on('data', d => err += d.toString());
    proc.on('close', code_ => {
      if (code_ === 0) resolve(out.trim());
      else reject(new Error(err || ('osascript exited with '+code_)));
    });
  });
}

async function dumpMenu(): Promise<any> {
  const code = jxaDumpMenuCode();
  const raw = await runOsa(code);
  try { return JSON.parse(raw); } catch (e) { return { error: 'Parse error', raw }; }
}

async function clickMenu(path: string[]): Promise<any> {
  const dump = await dumpMenu();
  const appName = dump.app || '';
  const code = jxaClickMenuCode(appName, path);
  const raw = await runOsa(code);
  try { return JSON.parse(raw); } catch (e) { return { ok:false, error: 'Parse error', raw }; }
}

app.whenReady().then(() => {
  createWindow();
  globalShortcut.register('Alt+Space', () => {
    if (!win) return;
    if (win.isVisible()) win.hide();
    else { win.showInactive(); win?.focus(); win?.webContents.send('refresh-menu'); }
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

ipcMain.handle('mnemo-dump', async () => {
  return await dumpMenu();
});

ipcMain.handle('mnemo-click', async (_e, path: string[]) => {
  return await clickMenu(path);
});

ipcMain.on('mnemo-hide', () => { win?.hide(); });
