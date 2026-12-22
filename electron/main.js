// Processo principal do Electron: janela, configurações, fila de instalação
// e ponte entre a interface (React) e o núcleo.
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const crypto = require('crypto');
const F = require('./core/fsutil');
const { ModManager } = require('./core/modManager');
const { NexusClient, parseNexusUrl } = require('./core/nexus');

const DEV = process.env.MODHUB_DEV === '1';
const MIME = {
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};
let win = null;

// Pasta de dados fixa: a mesma rodando pelo npm ou pelo instalador .exe,
// para nunca perder a lista de mods e as configurações.
app.setPath('userData', path.join(app.getPath('appData'), 'cyberpunk2077-modhub'));
app.setAppUserModelId('com.gbrlrodrigues.cp2077modhub');

// ---------- configurações ----------

const dataDir = () => path.join(app.getPath('userData'), 'data');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

const DEFAULT_SETTINGS = {
  gameDir: '',
  exePath: '',
  apiKey: '',
  launchArgs: '',
  closeOnLaunch: false,
  language: 'pt-BR',
  lastSession: null,
  // aparência
  theme: 'padrao',
  font: 'auto', // (antigo) fonte do tema
  titleFont: null, // 'auto' | id embutido | 'custom:<arquivo>'
  bodyFont: 'auto',
  customFonts: [], // [{ file, name }]
  tint: 45,
  logoFile: null,
  logoRecolor: true,
  bgFile: null,
  appearanceVersion: 0,
};
let settings = { ...DEFAULT_SETTINGS };

async function loadSettings() {
  settings = { ...DEFAULT_SETTINGS, ...(await F.readJson(settingsFile(), {})) };
}
async function saveSettings() {
  await F.writeJson(settingsFile(), settings);
}

// ---------- núcleo ----------

let manager;
let nexus;

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
const notifyMods = () => send('mods:changed');

// ---------- atividade (página de downloads/instalações) ----------

let activity = [];
const activityFile = () => path.join(dataDir(), 'activity.json');

async function saveActivity() {
  const done = activity.filter((a) => ['concluido', 'erro', 'cancelado'].includes(a.status)).slice(0, 100);
  await F.writeJson(activityFile(), done.map(({ plan, ...rest }) => rest));
}
function updateActivity(id, patch) {
  const item = activity.find((a) => a.id === id);
  if (!item) return;
  Object.assign(item, patch);
  send('activity:update', item);
  if (['concluido', 'erro', 'cancelado'].includes(item.status)) saveActivity().catch(() => {});
}

/** Tenta vincular ao Nexus automaticamente (pelo nome do arquivo ou MD5). */
async function autoLinkNexus(mod) {
  if (!settings.apiKey || mod.nexus?.status === 'ok') return;
  try {
    let modId = mod.nexus?.modId || null;
    if (!modId && mod.md5) modId = await nexus.findByMd5(mod.md5);
    if (!modId) return;
    const info = await nexus.fetchAndCache(modId, mod.id);
    await manager.updateMod(mod.id, { nexus: info });
  } catch (err) {
    if (mod.nexus) await manager.updateMod(mod.id, { nexus: { ...mod.nexus, status: 'falhou', error: err.message } });
  }
  notifyMods();
}

async function startInstall(source) {
  const id = crypto.randomUUID();
  const item = {
    id,
    name: path.basename(source),
    source,
    status: 'na-fila',
    percent: 0,
    message: '',
    startedAt: new Date().toISOString(),
  };
  activity.unshift(item);
  send('activity:update', item);

  manager
    .run(async () => {
      updateActivity(id, { status: 'extraindo' });
      const plan = await manager.prepareInstall(source, (p) =>
        updateActivity(id, { status: p.stage, percent: p.percent ?? item.percent }),
      );
      updateActivity(id, { name: plan.name, plan });
      if (plan.conflicts.length) {
        updateActivity(id, { status: 'aguardando', message: 'Conflito com outros mods. Confirme para continuar.' });
        return; // a interface decide (confirmar/cancelar)
      }
      await commit(id, plan.planId);
    })
    .catch((err) => updateActivity(id, { status: 'erro', message: err.message, finishedAt: new Date().toISOString() }));
  return id;
}

async function commit(activityId, planId) {
  updateActivity(activityId, { status: 'instalando' });
  const mod = await manager.commitInstall(planId);
  const plan = activity.find((a) => a.id === activityId)?.plan;
  let message = '';
  if (plan?.absorb?.count) {
    message = plan.absorb.count === plan.fileCount
      ? 'Já estava instalado: reconhecido sem copiar nada.'
      : `${plan.absorb.count} de ${plan.fileCount} arquivos já estavam no jogo e foram reconhecidos.`;
    if (mod.mergedFrom?.length) message += ` Juntou: ${mod.mergedFrom.join(', ')}.`;
  }
  updateActivity(activityId, {
    status: 'concluido',
    percent: 100,
    modId: mod.id,
    message,
    plan: undefined,
    finishedAt: new Date().toISOString(),
  });
  notifyMods();
  autoLinkNexus(mod);
}

// ---------- IPC ----------

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
}

function registerIpc() {
  handle('settings:get', async () => ({ ...settings }));
  handle('settings:set', async (patch) => {
    settings = { ...settings, ...patch };
    await saveSettings();
    return { ...settings };
  });
  handle('settings:pickGameDir', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Pasta do Cyberpunk 2077', properties: ['openDirectory'] });
    if (r.canceled) return null;
    const dir = r.filePaths[0];
    const exe = path.join(dir, 'bin', 'x64', 'Cyberpunk2077.exe');
    const looksRight = fs.existsSync(exe) || fs.existsSync(path.join(dir, 'archive', 'pc', 'content'));
    if (!looksRight) throw new Error('Essa pasta não parece ser a do Cyberpunk 2077 (não achei bin\\x64\\Cyberpunk2077.exe).');
    settings.gameDir = dir;
    if (fs.existsSync(exe) && !settings.exePath) settings.exePath = exe;
    await saveSettings();
    return { ...settings };
  });
  handle('settings:pickExe', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Executável do jogo',
      properties: ['openFile'],
      filters: [{ name: 'Executável', extensions: ['exe'] }],
    });
    if (r.canceled) return null;
    settings.exePath = r.filePaths[0];
    await saveSettings();
    return { ...settings };
  });
  handle('nexus:validate', async () => nexus.validate());

  // ---------- aparência (logo e fundo escolhidos pelo usuário) ----------
  handle('appearance:pick', async (kind) => {
    if (!['logo', 'bg'].includes(kind)) throw new Error('Imagem inválida.');
    const r = await dialog.showOpenDialog(win, {
      title: kind === 'logo' ? 'Logo' : 'Imagem de fundo',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: kind === 'logo' ? ['png', 'webp', 'svg'] : ['png', 'jpg', 'jpeg', 'webp'] }],
    });
    if (r.canceled) return null;
    const src = r.filePaths[0];
    const dir = path.join(dataDir(), 'appearance');
    await F.ensureDir(dir);
    const key = `${kind}File`;
    if (settings[key]) await fs.promises.rm(path.join(dir, settings[key]), { force: true });
    const name = `${kind}-${Date.now()}${path.extname(src).toLowerCase()}`;
    await fs.promises.copyFile(src, path.join(dir, name));
    settings[key] = name;
    settings.appearanceVersion = Date.now();
    await saveSettings();
    return { ...settings };
  });
  handle('appearance:clear', async (kind) => {
    const key = `${kind}File`;
    if (settings[key]) await fs.promises.rm(path.join(dataDir(), 'appearance', settings[key]), { force: true });
    settings[key] = null;
    settings.appearanceVersion = Date.now();
    await saveSettings();
    return { ...settings };
  });
  // O logo vai como data URL para a interface poder separar as cores num canvas.
  handle('appearance:logoData', async () => {
    if (!settings.logoFile) return null;
    const file = path.join(dataDir(), 'appearance', settings.logoFile);
    if (!fs.existsSync(file)) return null;
    const ext = path.extname(file).slice(1).replace('jpg', 'jpeg').replace('svg', 'svg+xml');
    return `data:image/${ext};base64,${(await fs.promises.readFile(file)).toString('base64')}`;
  });

  // ---------- fontes próprias (ficam só neste computador) ----------
  handle('fonts:add', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Adicionar fontes',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Fontes', extensions: ['ttf', 'otf', 'woff', 'woff2'] }],
    });
    if (r.canceled) return null;
    const dir = path.join(dataDir(), 'fonts');
    await F.ensureDir(dir);
    const list = [...(settings.customFonts || [])];
    for (const src of r.filePaths) {
      const ext = path.extname(src).toLowerCase();
      const base = path.basename(src, path.extname(src));
      const file = `${base.replace(/[^\w.-]+/g, '_')}${ext}`;
      await fs.promises.copyFile(src, path.join(dir, file));
      const name = base.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
      const i = list.findIndex((f) => f.file === file);
      if (i >= 0) list[i] = { file, name };
      else list.push({ file, name });
    }
    settings.customFonts = list;
    settings.appearanceVersion = Date.now();
    await saveSettings();
    return { ...settings };
  });
  handle('fonts:remove', async (file) => {
    settings.customFonts = (settings.customFonts || []).filter((f) => f.file !== file);
    await fs.promises.rm(path.join(dataDir(), 'fonts', path.basename(file)), { force: true });
    if (settings.titleFont === `custom:${file}`) settings.titleFont = 'auto';
    if (settings.bodyFont === `custom:${file}`) settings.bodyFont = 'auto';
    await saveSettings();
    return { ...settings };
  });

  handle('app:version', async () => app.getVersion());
  handle('update:install', async () => {
    if (updater) updater.quitAndInstall();
  });

  handle('mods:list', async () => manager.listMods());
  handle('mods:stats', async () => manager.stats());
  handle('mod:get', async (id) => manager.getMod(id));
  handle('mod:update', async (id, patch) => {
    const m = await manager.updateMod(id, patch);
    notifyMods();
    return m;
  });
  handle('mod:enableConflicts', async (id) => manager.enableConflicts(id));
  handle('mod:enable', async (id) => {
    const m = await manager.run(() => manager.enable(id));
    notifyMods();
    return m;
  });
  handle('mod:disable', async (id) => {
    const m = await manager.run(() => manager.disable(id));
    notifyMods();
    return m;
  });
  handle('mod:uninstall', async (id) => {
    await manager.run(() => manager.uninstall(id));
    notifyMods();
    return true;
  });
  handle('mod:forget', async (id) => {
    await manager.run(() => manager.forget(id));
    notifyMods();
    return true;
  });
  handle('mod:linkNexus', async (id, input) => {
    const modId = parseNexusUrl(input);
    if (!modId) throw new Error('Link inválido. Cole o endereço da página do mod no Nexus.');
    const info = await nexus.fetchAndCache(modId, id);
    const m = await manager.updateMod(id, { nexus: info });
    notifyMods();
    return m;
  });
  handle('mod:refreshNexus', async (id) => {
    const mod = await manager.getMod(id);
    if (!mod?.nexus?.modId) throw new Error('Este mod não está vinculado ao Nexus.');
    const info = await nexus.fetchAndCache(mod.nexus.modId, id);
    const m = await manager.updateMod(id, { nexus: info });
    notifyMods();
    return m;
  });
  handle('mod:openFolder', async (id) => {
    const mod = await manager.getMod(id);
    const first = mod?.files?.[0];
    if (first) shell.showItemInFolder(path.join(settings.gameDir, first));
  });

  handle('install:start', async (paths) => Promise.all(paths.map((p) => startInstall(p))));
  handle('install:pick', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Instalar mods',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Mods', extensions: ['zip', '7z', 'rar'] }],
    });
    if (r.canceled) return [];
    return Promise.all(r.filePaths.map((p) => startInstall(p)));
  });
  handle('install:pickFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Instalar mod de uma pasta', properties: ['openDirectory'] });
    if (r.canceled) return [];
    return [await startInstall(r.filePaths[0])];
  });
  handle('install:confirm', async (activityId) => {
    const item = activity.find((a) => a.id === activityId);
    if (!item?.plan) throw new Error('Nada para confirmar.');
    await manager.run(() => commit(activityId, item.plan.planId));
    return true;
  });
  handle('install:cancel', async (activityId) => {
    const item = activity.find((a) => a.id === activityId);
    if (item?.plan) await manager.cancelInstall(item.plan.planId);
    updateActivity(activityId, { status: 'cancelado', plan: undefined, finishedAt: new Date().toISOString() });
    return true;
  });

  handle('activity:list', async () => activity);
  handle('activity:clear', async () => {
    activity = activity.filter((a) => !['concluido', 'erro', 'cancelado'].includes(a.status));
    await saveActivity();
    return activity;
  });

  handle('scan:unmanaged', async () => manager.scanUnmanaged());
  handle('scan:adopt', async (entries) => {
    const mods = await manager.run(() => manager.adopt(entries));
    notifyMods();
    return mods;
  });

  handle('game:launch', async () => {
    const exe = settings.exePath;
    if (!exe || !fs.existsSync(exe)) throw new Error('Executável do jogo não encontrado. Confira nas Configurações.');
    const args = settings.launchArgs.trim() ? settings.launchArgs.trim().split(/\s+/) : [];
    spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: 'ignore' }).unref();
    settings.lastSession = new Date().toISOString();
    await saveSettings();
    if (settings.closeOnLaunch) setTimeout(() => app.quit(), 1500);
    return settings.lastSession;
  });
}

// ---------- janela ----------

protocol.registerSchemesAsPrivileged([
  { scheme: 'modhub', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 820,
    minWidth: 1000,
    minHeight: 640,
    backgroundColor: '#170733',
    title: 'Cyberpunk 2077 ModHub',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // Links externos (Nexus) abrem no navegador padrão.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  if (DEV) win.loadURL('http://localhost:5173');
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(async () => {
  await loadSettings();
  manager = new ModManager({ dataDir: dataDir(), getGameDir: () => settings.gameDir });
  nexus = new NexusClient({ dataDir: dataDir(), getApiKey: () => settings.apiKey });
  activity = await F.readJson(activityFile(), []);

  // modhub://asset/<idDoMod>/<arquivo>  → capas dos mods
  // modhub://appearance/<arquivo>       → logo e fundo do usuário
  protocol.handle('modhub', async (req) => {
    const url = new URL(req.url);
    const roots = {
      asset: path.join(dataDir(), 'mods'),
      appearance: path.join(dataDir(), 'appearance'),
      fonts: path.join(dataDir(), 'fonts'),
    };
    const root = roots[url.hostname];
    if (!root) return new Response('negado', { status: 403 });
    const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
    const file = path.join(root, ...parts);
    if (!file.startsWith(root + path.sep)) return new Response('negado', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString());
    // Fontes são carregadas com CORS: a página (file://) precisa de permissão explícita.
    const type = MIME[path.extname(file).toLowerCase()] || res.headers.get('content-type') || 'application/octet-stream';
    return new Response(res.body, {
      status: res.status,
      headers: { 'content-type': type, 'access-control-allow-origin': '*' },
    });
  });

  registerIpc();
  createWindow();
  setupUpdater();
});

// ---------- atualização automática (só no app instalado) ----------

let updater = null;
function setupUpdater() {
  if (!app.isPackaged) return;
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on('update-downloaded', (info) => send('update:ready', { version: info.version }));
    updater.on('error', () => {});
    updater.checkForUpdates().catch(() => {});
  } catch {
    updater = null;
  }
}

app.on('window-all-closed', () => app.quit());
