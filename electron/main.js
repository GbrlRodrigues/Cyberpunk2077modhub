// Processo principal do Electron: janela, configurações, fila de instalação
// e ponte entre a interface (React) e o núcleo.
if (require('electron').app.isPackaged) delete process.env.MODHUB_TEST_API;
const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, Tray, Menu, nativeImage, Notification, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn, execFile } = require('child_process');
const { pathToFileURL } = require('url');
const crypto = require('crypto');
const F = require('./core/fsutil');
const { ModManager } = require('./core/modManager');
const { NexusClient, parseNexusUrl } = require('./core/nexus');
const { parseCommands, suggestFromDescription } = require('./core/commands');
const { computeRequirements } = require('./core/requirements');
const Saves = require('./core/saves');
const { diagnose } = require('./core/diagnostics');
const GameVersion = require('./core/gameVersion');
const Companion = require('./core/companion');
const { ModHistory } = require('./core/modHistory');
const { listSaves } = require('./core/saveList');
const Graphics = require('./core/graphics');
const Benchmark = require('./core/benchmark');
const Optimizer = require('./core/optimizer');
const Hardware = require('./core/hardware');
const { Live } = require('./core/live');
const A = require('./core/archive');
const { TexMaker } = require('./core/texmaker');
const Nxm = require('./core/nxm');
const { GameWatch, diary } = require('./core/gameWatch');
const { review } = require('./core/sessionReview');
const { Collections, parseCollectionUrl } = require('./core/collections');

const DEV = process.env.MODHUB_DEV === '1';
const MIME = {
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};
let win = null;
const STEAM_ID = '1091500';

// Pasta de dados fixa: a mesma rodando pelo npm ou pelo instalador .exe,
// para nunca perder a lista de mods e as configurações.
app.setPath('userData', path.join(app.getPath('appData'), 'cyberpunk2077-modhub'));
app.setAppUserModelId('com.gbrlrodrigues.cp2077modhub');

// Um ModHub por vez: abrir de novo só traz de volta o que já está rodando.
if (!app.requestSingleInstanceLock()) app.exit(0);
// Com o jogo usando toda a placa de vídeo, o processo gráfico do app pode cair
// várias vezes. Sem isto, o Chromium desiste e encerra o ModHub inteiro.
app.commandLine.appendSwitch('disable-gpu-process-crash-limit');
const SOFTWARE = process.argv.includes('--software');
if (SOFTWARE) app.disableHardwareAcceleration();
app.on('second-instance', (_e, argv) => {
  // Links que uma coleção estava esperando entram sem tirar o navegador da frente.
  const links = argv.filter(Nxm.isNxm).filter((l) => !takenByCollection(l));
  if (links.length || !argv.some(Nxm.isNxm)) showWindow();
  links.forEach(receiveNxm);
});

// ---------- configurações ----------

const dataDir = () => path.join(app.getPath('userData'), 'data');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

const DEFAULT_SETTINGS = {
  gameDir: '',
  exePath: '',
  apiKey: '',
  launchArgs: '',
  closeOnLaunch: false,
  startWithWindows: false, // abre escondido, só com o ícone na bandeja
  reopenAfterGame: true, // com closeOnLaunch: volta com o resumo quando o jogo fecha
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
  // v0.4
  overlay: true,
  autoBackup: true,
  backupDir: null, // padrão: Documentos/Cyberpunk 2077 ModHub/Backup dos saves
  savesDir: null, // padrão: Jogos Salvos/CD Projekt Red/Cyberpunk 2077
  previousSession: null,
  lastUpdateCheck: null,
  gameVersion: null,
  patchNotice: null,
  crashNotice: null,
  // v0.5
  teleports: [], // [{ id, name, x, y, z, yaw }]
};

const backupDir = () => settings.backupDir || path.join(app.getPath('documents'), 'Cyberpunk 2077 ModHub', 'Backup dos saves');
const savesDir = () => settings.savesDir || Saves.defaultSavesDir();
let backedUpThisSession = false;

/** Backup automático antes da primeira mudança nos mods (no máximo a cada 6 h). */
async function autoBackup() {
  if (!settings.autoBackup || backedUpThisSession) return;
  backedUpThisSession = true;
  const info = await Saves.info(backupDir());
  if (info && Date.now() - new Date(info.date).getTime() < 6 * 3600_000) return;
  if (!fs.existsSync(savesDir())) return;
  try {
    const meta = await Saves.backup(savesDir(), backupDir());
    send('notice', { kind: 'backup', meta, path: backupDir() });
  } catch (err) {
    send('notice', { kind: 'backup-error', message: err.message });
  }
}

const OVERLAY_LABELS = {
  'pt-BR': {
    search: 'Buscar', run: 'Executar', empty: 'Nenhum comando salvo ainda. Adicione na aba Comandos de cada mod no ModHub.',
    tabMenu: 'Mod menu', tabCommands: 'Comandos', time: 'Hora', weather: 'Clima', speed: 'Velocidade do tempo', apply: 'Aplicar', reset: 'Automático',
    money: 'Dinheiro', give: 'Adicionar', heal: 'Curar', ammo: 'Munição', wanted: 'Limpar procura', godon: 'Ligar modo deus', godoff: 'Desligar modo deus',
    arcade: 'Modo deus no fliperama Trauma Drama', noarcade: 'Não consegui alterar o fliperama nesta versão do jogo.',
    locks: 'Sem acabar', lock_ammo: 'Munição', lock_ram: 'RAM', lock_stamina: 'Vigor', lock_heals: 'Curas', lock_grenades: 'Granadas', lock_cyberware: 'Sandevistan e afins',
    car: 'Chamar carro', bike: 'Chamar moto', nosave: 'Carregue um save primeiro.', codeware: 'O clima precisa do mod Codeware.',
    '24h_weather_sunny': 'Sol', '24h_weather_light_clouds': 'Poucas nuvens', '24h_weather_cloudy': 'Nublado', '24h_weather_heavy_clouds': 'Muito nublado',
    '24h_weather_fog': 'Neblina', '24h_weather_rain': 'Chuva', '24h_weather_toxic_rain': 'Chuva tóxica', '24h_weather_pollution': 'Poluição',
    '24h_weather_sandstorm': 'Tempestade de areia',
  },
  en: {
    search: 'Search', run: 'Run', empty: "No commands saved yet. Add them in each mod's Commands tab in ModHub.",
    tabMenu: 'Mod menu', tabCommands: 'Commands', time: 'Time', weather: 'Weather', speed: 'Time speed', apply: 'Apply', reset: 'Automatic',
    money: 'Money', give: 'Add', heal: 'Heal', ammo: 'Ammo', wanted: 'Clear wanted', godon: 'Enable god mode', godoff: 'Disable god mode',
    arcade: 'God mode in the Trauma Drama arcade', noarcade: "Couldn't change the arcade game in this game version.",
    locks: 'Never run out', lock_ammo: 'Ammo', lock_ram: 'RAM', lock_stamina: 'Stamina', lock_heals: 'Healing', lock_grenades: 'Grenades', lock_cyberware: 'Sandevistan etc.',
    car: 'Call car', bike: 'Call bike', nosave: 'Load a save first.', codeware: 'Weather needs the Codeware mod.',
    '24h_weather_sunny': 'Sunny', '24h_weather_light_clouds': 'Light clouds', '24h_weather_cloudy': 'Cloudy', '24h_weather_heavy_clouds': 'Heavy clouds',
    '24h_weather_fog': 'Fog', '24h_weather_rain': 'Rain', '24h_weather_toxic_rain': 'Toxic rain', '24h_weather_pollution': 'Pollution',
    '24h_weather_sandstorm': 'Sandstorm',
  },
};
let companionTimer = null;
function syncCompanion() {
  clearTimeout(companionTimer);
  companionTimer = setTimeout(async () => {
    try {
      if (!settings.gameDir) return;
      if (!settings.overlay) {
        await collectSessions();
        return Companion.remove(settings.gameDir);
      }
      await Companion.sync(settings.gameDir, await manager.listMods(), OVERLAY_LABELS[settings.language] || OVERLAY_LABELS['pt-BR']);
    } catch {
      /* o overlay é opcional: nunca atrapalha o resto */
    }
  }, 400);
}

/** Guarda sessões terminadas e avisa a interface para mostrar o resumo. */
async function collectSessions() {
  // Tela de carregamento longa não é jogo fechado: guardar agora cortaria a sessão no meio.
  if (tuner?.run || watch?.playing || ((await gameRunning().catch(() => false)) && !(await live.finished()))) return;
  const fresh = await live.importSessions();
  if (!fresh.length) return;
  // Fica guardada até a interface buscar: a janela pode estar fechada ou ainda abrindo.
  pendingSession = fresh[fresh.length - 1];
  send('session:new');
}
let pendingSession = null;

/** O Windows não deixa abrir para escrita um .exe que está rodando. */
async function gameRunning() {
  if ((await live.state()).running) return true;
  // O executável configurado pode ser um launcher: confere também o do jogo.
  const real = settings.gameDir && path.join(settings.gameDir, 'bin', 'x64', 'Cyberpunk2077.exe');
  for (const exe of new Set([real, settings.exePath].filter(Boolean).map((p) => path.normalize(p)))) if (await exeRunning(exe)) return true;
  return false;
}
async function exeRunning(exe) {
  try {
    const fh = await fs.promises.open(exe, 'r+');
    await fh.close();
    return false;
  } catch (err) {
    if (['EBUSY', 'ETXTBSY'].includes(err.code)) return true;
    // Pasta protegida (ex.: Arquivos de Programas): não dá para saber pelo arquivo.
    return ['EPERM', 'EACCES'].includes(err.code) && process.platform === 'win32' ? inTaskList(path.basename(exe)) : false;
  }
}
const inTaskList = (exe) =>
  new Promise((resolve) => {
    execFile('tasklist.exe', ['/NH', '/FI', `IMAGENAME eq ${exe}`], { windowsHide: true, timeout: 10_000 }, (err, out) => resolve(!err && out.toLowerCase().includes(exe.toLowerCase().slice(0, 25))));
  });

const graphicsFile = () => Graphics.defaultFile();
const graphicsUndo = () => path.join(dataDir(), 'graphics-undo.json');
const presetsFile = () => path.join(dataDir(), 'graphics-presets.json');
async function graphicsState() {
  const undo = fs.existsSync(graphicsUndo());
  const presets = await F.readJson(presetsFile(), []);
  return { options: await Graphics.read(graphicsFile()), presets, undo, running: await gameRunning(), file: graphicsFile() };
}
async function needClosedGame() {
  if (tuner?.run) throw new Error('Espere o teste do otimizador terminar.');
  if (await gameRunning()) throw new Error('Feche o jogo antes: ele sobrescreve as configurações ao sair.');
}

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
let history;
let live;
let tex;
let collections;
let collectionWasRunning = null;

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
const notifyMods = () => {
  send('mods:changed');
  syncCompanion();
  manager.listMods().then((mods) => history.record(mods)).catch(() => {});
};

// ---------- atividade (página de downloads/instalações) ----------

let activity = [];
const activityFile = () => path.join(dataDir(), 'activity.json');

async function saveActivity() {
  const done = activity.filter((a) => ['concluido', 'erro', 'cancelado'].includes(a.status)).slice(0, 100);
  await F.writeJson(activityFile(), done.map(({ plan, canRetry, ...rest }) => rest));
}
function updateActivity(id, patch) {
  const item = activity.find((a) => a.id === id);
  if (!item) return;
  Object.assign(item, patch);
  send('activity:update', item);
  if (['concluido', 'erro', 'cancelado'].includes(item.status)) saveActivity().catch(() => {});
}

/** Opcionais e extras da mesma página ficam com o nome do arquivo junto, para não parecerem repetidos. */
function nameWithFile(info, mod) {
  // Falhou só a parte dos requisitos: fica com a lista que já tinha e tenta de novo depois.
  if (!info.requirements) {
    const same = Number(info.modId) === Number(mod?.nexus?.modId);
    info = { ...info, requirements: (same && mod.nexus.requirements) || [], dlc: (same && mod.nexus.dlc) || [] };
    settings.reqsRead = 0;
  }
  const f = mod?.nexusFile;
  return f?.name && f.category !== 'MAIN' && Number(info.modId) === Number(mod.nexus?.modId) ? { ...info, name: `${info.name}: ${f.name}` } : info;
}

/** Tenta vincular ao Nexus automaticamente (pelo nome do arquivo ou MD5). */
async function autoLinkNexus(mod) {
  if (!settings.apiKey || (mod.nexus?.status === 'ok' && !mod.nexus?.needsRefresh)) return;
  try {
    let modId = mod.nexus?.modId || null;
    if (!modId && mod.md5) modId = await nexus.findByMd5(mod.md5);
    if (!modId) return;
    const info = nameWithFile(await nexus.fetchAndCache(modId, mod.id), mod);
    // Acabou de instalar: a versão do Nexus é a instalada (a não ser que tenha escolhido um arquivo antigo).
    const old = mod.nexusFile && !['MAIN', 'UPDATE', 'OPTIONAL', 'MISCELLANEOUS'].includes(mod.nexusFile.category);
    await manager.updateMod(mod.id, { nexus: info, installedVersion: (old && mod.nexusFile.version) || info.version, updateInfo: null });
  } catch (err) {
    if (mod.nexus) await manager.updateMod(mod.id, { nexus: { ...mod.nexus, status: 'falhou', error: err.message } });
  }
  notifyMods();
}

function newActivity(fields) {
  const item = {
    id: crypto.randomUUID(),
    percent: 0,
    message: '',
    startedAt: new Date().toISOString(),
    ...fields,
  };
  activity.unshift(item);
  send('activity:update', item);
  return item;
}

async function startInstall(source) {
  const { id } = newActivity({ name: path.basename(source), source, status: 'na-fila' });
  installFrom(id, source).catch(() => {});
  return id;
}

/** Extrai, confere conflitos e instala. Erros ficam registrados na atividade. */
function installFrom(id, source, nexus = null) {
  const item = activity.find((a) => a.id === id);
  return manager
    .run(async () => {
      updateActivity(id, { status: 'extraindo' });
      const plan = await manager.prepareInstall(source, (p) =>
        updateActivity(id, { status: p.stage, percent: p.percent ?? item.percent }),
        nexus,
      );
      updateActivity(id, { name: plan.name, plan });
      if (plan.conflicts.length) {
        updateActivity(id, { status: 'aguardando', message: 'Conflito com outros mods. Confirme para continuar.' });
        return; // a interface decide (confirmar/cancelar)
      }
      await commit(id, plan.planId);
    })
    .catch((err) => updateActivity(id, { status: 'erro', message: err.message, finishedAt: new Date().toISOString() }));
}

// ---------- downloads do Nexus (links nxm://) ----------

const downloads = new Map(); // atividade → { link, abort }
const downloadSlot = Nxm.limiter(3);
let pendingNxm = false; // a janela ainda não mostrou a página de downloads

function takenByCollection(url) {
  try {
    return !parseCollectionUrl(url) && !!collections?.takeLink(Nxm.parseNxm(url));
  } catch {
    return false;
  }
}

/** Coleção clicada no site: baixa a lista e abre a página dela. */
async function receiveCollection(link) {
  const item = newActivity({ name: 'Coleção do Nexus', status: 'analisando' });
  try {
    openCollection = (await collections.add(link)).slug;
    activity.splice(activity.indexOf(item), 1);
    send('activity:remove', item.id);
    pendingNxm = 'collections';
    send('nxm:received');
  } catch (err) {
    updateActivity(item.id, { status: 'erro', message: err.message, finishedAt: new Date().toISOString() });
  }
}
let openCollection = null; // a página deve abrir nesta

/** Instala um mod de coleção sem perguntar: o que for substituído fica guardado. */
async function installQuiet({ source, name, nexus: nx, spec }) {
  const { mod, plan } = await manager.run(async () => {
    const plan = await manager.prepareInstall(source, () => {}, nx, { ...spec, name });
    await autoBackup();
    return { plan, mod: await manager.commitInstall(plan.planId) };
  });
  notifyMods();
  linkSlot(() => autoLinkNexus(mod)).catch(() => {});
  return { mod, notes: plan.notes, replaced: plan.replaces?.id || null };
}
const linkSlot = Nxm.limiter(2);

function receiveNxm(url) {
  let link;
  try {
    const col = parseCollectionUrl(url);
    if (col) receiveCollection(col);
    else link = Nxm.parseNxm(url);
  } catch (err) {
    newActivity({ name: 'Nexus Mods', status: 'erro', message: err.message, finishedAt: new Date().toISOString() });
  }
  if (link) {
    const busy = [...downloads.values()].some((d) => d.abort && d.link.modId === link.modId && d.link.fileId === link.fileId);
    if (!busy) downloadNexus(newActivity({ name: `Nexus Mods #${link.modId}`, status: 'na-fila' }).id, link);
  }
  pendingNxm = 'downloads';
  send('nxm:received');
}

async function downloadNexus(id, link) {
  const abort = new AbortController();
  const job = { link, abort };
  downloads.set(id, job);
  const dir = path.join(dataDir(), 'downloads', id);
  try {
    await downloadSlot(async () => {
      if (abort.signal.aborted) return;
      if (!settings.gameDir) throw new Error('Pasta do jogo não configurada. Abra as Configurações.');
      updateActivity(id, { status: 'baixando', percent: 0 });
      const list = await nexus.getFiles(link.modId);
      const file = list?.files?.find((f) => Number(f.file_id) === link.fileId);
      if (!file) throw new Error('Esse arquivo não está mais disponível no Nexus.');
      updateActivity(id, { name: file.name || file.file_name });
      const dest = path.join(dir, Nxm.safeName(file.file_name));
      await Nxm.download({
        url: await nexus.downloadUrl(link),
        dest,
        fetch: (u, o) => net.fetch(u, o),
        signal: abort.signal,
        onProgress: ({ received, total }) => updateActivity(id, { received, total, percent: total ? Math.floor((received / total) * 100) : 0 }),
      });
      job.abort = null; // daqui em diante é instalação
      updateActivity(id, { status: 'na-fila', percent: 0 });
      await installFrom(id, dest, {
        modId: link.modId,
        file: { id: link.fileId, name: file.name, category: file.category_name, version: file.version || null },
        pick: (installed) => Nxm.findReplaced(list, link.fileId, installed),
      });
    });
    if (abort.signal.aborted) throw new Error('cancelado');
  } catch (err) {
    const cancelled = abort.signal.aborted;
    updateActivity(id, { status: cancelled ? 'cancelado' : 'erro', message: cancelled ? '' : err.message, finishedAt: new Date().toISOString() });
  } finally {
    job.abort = null;
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {});
    const failed = activity.find((a) => a.id === id)?.status === 'erro';
    if (failed) updateActivity(id, { canRetry: true });
    else downloads.delete(id);
  }
}

const nxmArgs = () => (app.isPackaged ? [] : [process.execPath, [app.getAppPath()]]);
const nxmStatus = () => ({
  on: app.isDefaultProtocolClient('nxm', ...nxmArgs()),
  other: app.getApplicationNameForProtocol('nxm://') || null,
});

async function commit(activityId, planId) {
  await autoBackup();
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
  if (plan?.notes?.some((n) => n.kind === 'defaults')) message += ' Este mod tem opções de instalação; usei as recomendadas pelo autor.';
  message = message.trim();
  if (plan?.replaces) collections.remap(plan.replaces.id, mod.id);
  if (mod.replaced) message = `Atualizou a versão anterior${mod.replaced.version ? ` (${mod.replaced.version})` : ''}, mantendo notas e comandos. ${message}`.trim();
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
    if ('language' in patch || 'gameDir' in patch) syncCompanion();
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

  // ---------- comandos ----------
  handle('commands:parse', async (text) => parseCommands(text));
  handle('commands:suggest', async (id) => {
    const mod = await manager.getMod(id);
    return suggestFromDescription(mod?.nexus?.description || '');
  });

  // ---------- atualizações e requisitos ----------
  handle('mods:checkUpdates', async () => checkUpdates());
  handle('mods:requirements', async () => {
    if (!settings.gameDir) return {};
    return computeRequirements(settings.gameDir, await manager.listMods(), settings);
  });

  // ---------- overlay ----------
  handle('overlay:status', async () => ({
    enabled: !!settings.overlay,
    cet: settings.gameDir ? await Companion.cetInstalled(settings.gameDir) : false,
    path: settings.gameDir ? path.join(settings.gameDir, Companion.REL_DIR) : null,
  }));
  handle('overlay:set', async (on) => {
    settings.overlay = !!on;
    await saveSettings();
    syncCompanion();
    return { ...settings };
  });

  // ---------- backup dos saves ----------
  handle('saves:info', async () => ({
    savesDir: savesDir(),
    savesExists: fs.existsSync(savesDir()),
    backupDir: backupDir(),
    backup: await Saves.info(backupDir()),
    auto: !!settings.autoBackup,
  }));
  handle('saves:backup', async () => {
    const meta = await Saves.backup(savesDir(), backupDir());
    backedUpThisSession = true;
    return meta;
  });
  handle('saves:open', async (which) => {
    const dir = which === 'saves' ? savesDir() : backupDir();
    if (!fs.existsSync(dir)) throw new Error('Pasta não encontrada.');
    shell.openPath(dir);
  });
  handle('saves:pickDir', async (which) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled) return null;
    if (which === 'saves') settings.savesDir = r.filePaths[0];
    else settings.backupDir = path.join(r.filePaths[0], 'Backup dos saves Cyberpunk');
    await saveSettings();
    return { ...settings };
  });

  handle('saves:list', async () => listSaves(savesDir(), await manager.listMods(), history));
  handle('saves:show', async (folder) => {
    const dir = path.join(savesDir(), path.basename(folder));
    if (!fs.existsSync(dir)) throw new Error('Pasta não encontrada.');
    shell.openPath(dir);
  });

  // ---------- gráficos ----------
  handle('graphics:get', async () => graphicsState());
  handle('graphics:apply', async (changes) => {
    await needClosedGame();
    const r = await Graphics.apply(graphicsFile(), changes, graphicsUndo());
    return { ...r, state: await graphicsState() };
  });
  handle('graphics:undo', async () => {
    await needClosedGame();
    await Graphics.undo(graphicsFile(), graphicsUndo());
    return graphicsState();
  });
  handle('graphics:savePreset', async (name, values) => {
    const clean = String(name || '').trim().slice(0, 60);
    if (!clean) throw new Error('Dê um nome ao preset.');
    const list = (await F.readJson(presetsFile(), [])).filter((p) => p.name.toLowerCase() !== clean.toLowerCase());
    list.push({ name: clean, savedAt: new Date().toISOString(), values });
    await F.writeJson(presetsFile(), list.sort((a, b) => a.name.localeCompare(b.name)));
    return graphicsState();
  });
  handle('graphics:deletePreset', async (name) => {
    await F.writeJson(presetsFile(), (await F.readJson(presetsFile(), [])).filter((p) => p.name !== name));
    return graphicsState();
  });

  // ---------- otimizador ----------
  handle('tune:get', async () => tuneState());
  handle('tune:start', async () => runTuner());
  handle('tune:cancel', async () => tuner.cancel());
  // ---------- benchmark ----------
  handle('bench:list', async () => listBench());
  handle('bench:open', async (id) => {
    const run = (await listBench()).find((r) => r.id === id);
    if (!run) throw new Error('Pasta não encontrada.');
    shell.openPath(run.dir);
  });

  // ---------- mod menu e sessões ----------
  handle('live:state', async () => ({ ...(await live.state()), overlay: !!settings.overlay }));
  handle('live:send', async (action, args) => live.send(action, args));
  handle('sessions:pending', async () => {
    const s = pendingSession;
    pendingSession = null;
    return s;
  });
  handle('sessions:review', async (id) => {
    const all = await live.sessions();
    const s = all.find((x) => x.id === id);
    if (!s) throw new Error('Sessão não encontrada.');
    return review(s, all, history);
  });
  handle('app:startWithWindows', async (on) => {
    settings.startWithWindows = !!on;
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!on, args: ['--tray'] });
    if (on) showTray();
    else {
      tray?.destroy();
      tray = null;
    }
    await saveSettings();
    return { ...settings };
  });
  handle('sessions:list', async () => {
    await collectSessions();
    return live.sessions();
  });

  // ---------- criador de mods de textura ----------
  const texProgress = (p) => send('tex:progress', p);
  const pngFilter = [{ name: 'Imagem PNG', extensions: ['png'] }];
  const texFile = (base) => path.join(app.getPath('pictures'), `${base.replace(/[^\w.-]+/g, '_')}.png`);
  handle('tex:status', async () => ({ ready: await tex.toolsReady(), projects: await tex.projects() }));
  handle('tex:install', async () => tex.installTools(texProgress));
  handle('tex:index', async () => (await tex.index(texProgress)).map(({ id, cat, group, name }) => ({ id, cat, group, name })));
  handle('tex:open', async (id) => tex.open(id));
  handle('tex:project', async (id) => tex.project(id));
  handle('tex:create', async (name) => tex.createProject(name));
  handle('tex:rename', async (id, name) => tex.renameProject(id, name));
  handle('tex:delete', async (id) => tex.deleteProject(id));
  handle('tex:edit', async (id, edit) => tex.setEdit(id, edit));
  handle('tex:remove', async (id, target) => tex.removeEdit(id, target));
  handle('tex:pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Imagem', properties: ['openFile'], filters: [{ name: 'Imagens', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  handle('tex:exportPng', async (name, data) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: texFile(String(name)), filters: pngFilter });
    if (r.canceled) return null;
    await fs.promises.writeFile(r.filePath, Buffer.from(data));
    return r.filePath;
  });
  handle('tex:build', async (id, renders) => {
    const zip = await tex.build(id, renders, texProgress);
    return { zip, name: path.basename(zip) };
  });
  handle('tex:saveZip', async (id) => {
    const zip = await builtZip(id);
    const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(zip)), filters: [{ name: 'Zip', extensions: ['zip'] }] });
    if (r.canceled) return null;
    await fs.promises.copyFile(zip, r.filePath);
    shell.showItemInFolder(r.filePath);
    return r.filePath;
  });
  handle('tex:installMod', async (id) => startInstall(await builtZip(id)));
  const builtZip = async (id) => {
    const p = await tex.project(id);
    const zip = p.zip && path.join(tex.projectDir(id), path.basename(p.zip));
    if (!zip || !fs.existsSync(zip)) throw new Error('Gere o mod primeiro.');
    return zip;
  };

  // ---------- diagnóstico ----------
  handle('diag:run', async () => {
    if (!settings.gameDir) throw new Error('Pasta do jogo não configurada. Abra as Configurações.');
    return diagnose(settings.gameDir, await manager.listMods(), { lastSession: settings.lastSession, previousSession: settings.previousSession });
  });
  handle('diag:open', async (target) => {
    const p = path.isAbsolute(target) ? target : path.join(settings.gameDir, target);
    if (!p.startsWith(settings.gameDir) && !p.includes('CD Projekt Red')) throw new Error('Caminho inválido.');
    if (fs.existsSync(p)) shell.openPath(p);
    else throw new Error('Pasta não encontrada.');
  });
  handle('notice:dismiss', async (kind) => {
    if (kind === 'patch') settings.patchNotice = null;
    if (kind === 'crash') settings.crashNotice = null;
    await saveSettings();
    return { ...settings };
  });

  handle('app:version', async () => app.getVersion());
  handle('update:install', async () => {
    if (updater) updater.quitAndInstall();
  });
  handle('update:check', async () => {
    if (!updater) return updateStatus;
    checkForAppUpdate();
    return updateStatus;
  });
  handle('update:status', async () => ({ ...updateStatus, log: updaterLog() }));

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
    await autoBackup();
    const m = await manager.run(() => manager.enable(id));
    await collections.afterEnable(id);
    notifyMods();
    return m;
  });
  handle('mod:disable', async (id) => {
    await autoBackup();
    const m = await manager.run(() => manager.disable(id));
    notifyMods();
    return m;
  });
  handle('mod:uninstall', async (id) => {
    await autoBackup();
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
    const cur = await manager.getMod(id);
    const info = nameWithFile(await nexus.fetchAndCache(modId, id), cur);
    const sameMod = Number(cur?.nexus?.modId) === Number(modId);
    const m = await manager.updateMod(id, {
      nexus: info,
      installedVersion: sameMod && cur?.installedVersion ? cur.installedVersion : info.version,
      updateInfo: null,
    });
    notifyMods();
    return m;
  });
  handle('mod:refreshNexus', async (id) => {
    const mod = await manager.getMod(id);
    if (!mod?.nexus?.modId) throw new Error('Este mod não está vinculado ao Nexus.');
    const info = nameWithFile(await nexus.fetchAndCache(mod.nexus.modId, id), mod);
    const m = await manager.updateMod(id, { nexus: info, installedVersion: mod.installedVersion || info.version });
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
    const job = downloads.get(activityId);
    if (job?.abort) {
      job.abort.abort();
      updateActivity(activityId, { status: 'cancelado', message: '', finishedAt: new Date().toISOString() });
      return true;
    }
    if (item?.plan) await manager.cancelInstall(item.plan.planId);
    updateActivity(activityId, { status: 'cancelado', plan: undefined, finishedAt: new Date().toISOString() });
    return true;
  });

  handle('install:retry', async (activityId) => {
    const job = downloads.get(activityId);
    if (!job || job.abort) throw new Error('Esse download não dá para repetir. Clique em baixar no site de novo.');
    updateActivity(activityId, { status: 'na-fila', percent: 0, message: '', canRetry: false, received: 0, total: 0, finishedAt: null });
    downloadNexus(activityId, job.link);
    return true;
  });
  // ---------- coleções ----------
  handle('collections:list', async () => collections.list());
  handle('collections:opened', async () => {
    const slug = openCollection;
    openCollection = null;
    return slug;
  });
  handle('collections:add', async (url) => collections.add(url));
  handle('collections:check', async (slug, force) => collections.check(slug, force ? 0 : 12 * 3600_000));
  handle('collections:select', async (slug, keys, on) => collections.select(slug, keys, on));
  handle('collections:start', async (slug) => {
    if (!settings.gameDir) throw new Error('Pasta do jogo não configurada. Abra as Configurações.');
    if (await gameRunning()) throw new Error('Feche o jogo antes de mexer nos mods da coleção.');
    const { premium } = await nexus.validate();
    if (!premium && !nxmStatus().on) throw new Error('Na conta grátis, os mods chegam pelo botão do site. Ative "Receber downloads do site do Nexus" nas Configurações.');
    return collections.start(slug, { premium });
  });
  handle('collections:pause', async (slug) => collections.pause(slug));
  handle('collections:free', async (slug, action) => collections.free(slug, action));
  handle('collections:external', async (slug, key) => {
    const r = await dialog.showOpenDialog(win, { title: 'Arquivo do mod', properties: ['openFile'], filters: [{ name: 'Mods', extensions: ['zip', '7z', 'rar'] }] });
    return r.canceled ? null : collections.external(slug, key, r.filePaths[0]);
  });
  handle('collections:toggle', async (slug, on) => {
    if (await gameRunning()) throw new Error('Feche o jogo antes de mexer nos mods da coleção.');
    await autoBackup();
    const v = await collections.toggle(slug, on);
    notifyMods();
    return v;
  });
  handle('collections:remove', async (slug, opts) => {
    if (opts?.uninstall && (await gameRunning())) throw new Error('Feche o jogo antes de mexer nos mods da coleção.');
    if (opts?.uninstall) await autoBackup();
    const l = await collections.remove(slug, opts || {});
    notifyMods();
    return l;
  });

  handle('nxm:status', async () => nxmStatus());
  handle('nxm:set', async (on) => {
    if (on) app.setAsDefaultProtocolClient('nxm', ...nxmArgs());
    else app.removeAsDefaultProtocolClient('nxm', ...nxmArgs());
    const st = nxmStatus();
    if (on && !st.on) throw new Error('O Windows não deixou o ModHub receber os links do Nexus.');
    return st;
  });
  handle('nxm:pending', async () => {
    const p = pendingNxm;
    pendingNxm = false;
    return p;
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
    if (tuner?.run) throw new Error('Espere o teste do otimizador terminar.');
    const args = launchArgs();
    // Cópia da Steam: com o ID do jogo, a Steam (se estiver aberta) reconhece que ele está rodando.
    spawn(exe, args, { cwd: path.dirname(exe), detached: true, stdio: 'ignore', env: { ...process.env, ...steamEnv(exe) } }).unref();
    settings.previousSession = settings.lastSession;
    settings.lastSession = new Date().toISOString();
    settings.crashNotice = null;
    await saveSettings();
    if (settings.closeOnLaunch) {
      setTimeout(() => (settings.reopenAfterGame || settings.startWithWindows ? hideToTray() : app.quit()), 1500);
    }
    return settings.lastSession;
  });
}


// ---------- otimizador ----------

let tuner = null;
let tuneError = '';
let hardware = null;
const steamEnv = (exe) => (/[\\/]steamapps[\\/]common[\\/]/i.test(exe) ? { SteamAppId: STEAM_ID, SteamGameId: STEAM_ID } : {});
const launchArgs = () => (settings.launchArgs.trim() ? settings.launchArgs.trim().split(/\s+/) : []);

/** Abre o jogo direto no benchmark (ele fecha sozinho no fim). */
function launchBenchmark() {
  return new Promise((resolve, reject) => {
    const real = path.join(settings.gameDir || '', 'bin', 'x64', 'Cyberpunk2077.exe');
    const exe = fs.existsSync(real) ? real : settings.exePath;
    const child = spawn(exe, [...launchArgs(), '-benchmark', '-skipStartScreen'], { cwd: path.dirname(exe), stdio: 'ignore', env: { ...process.env, ...steamEnv(exe) } });
    child.on('exit', () => resolve('exit'));
    child.on('error', reject);
  });
}
function killGame() {
  execFile('taskkill.exe', ['/F', '/T', '/IM', 'Cyberpunk2077.exe'], { windowsHide: true }, () => {});
}
function makeTuner() {
  tuner = new Optimizer.Tuner({
    file: graphicsFile(),
    dataDir: dataDir(),
    benchDir: Benchmark.defaultDir(app.getPath('documents')),
    launch: launchBenchmark,
    kill: killGame,
    running: gameRunning,
    onUpdate: (run) => send('tune:update', run),
    log: note,
  });
}
async function tuneState() {
  await tuner.recover();
  const d = screen.getPrimaryDisplay();
  const display = { hz: Math.round(d.displayFrequency) || 60, width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
  hardware = { ...(hardware || (await Hardware.detect())), ...display };
  // Durante o teste o arquivo está com um perfil: compara sempre com o original.
  const options = await Graphics.read(tuner.run ? tuner.copy : graphicsFile());
  return { hw: hardware, options, plans: Optimizer.plan(options, hardware), warnings: Optimizer.warnings(options, hardware), saved: await tuner.results(), run: tuner.run, error: tuneError, running: !tuner.run && (await gameRunning()), undo: fs.existsSync(graphicsUndo()) };
}
async function runTuner() {
  await needClosedGame();
  if (!settings.gameDir) throw new Error('Executável do jogo não encontrado. Confira nas Configurações.');
  const { plans } = await tuneState();
  tuneError = '';
  // O teste não é uma sessão de jogo: o que o Companion gravar nele é apagado.
  const dir = live.dir();
  const sessions = () => fs.promises.readdir(dir).then((l) => l.filter((f) => /^session-.*\.json$/.test(f)), () => []);
  const before = new Set(await sessions());
  try {
    await tuner.start(plans);
  } catch (err) {
    tuneError = err.message;
    note(`otimizador: ${err.message}`);
  }
  for (const f of await sessions()) if (!before.has(f)) await fs.promises.rm(path.join(dir, f), { force: true }).catch(() => {});
  if (gpuFalls) return restart(['--returned']);
  showWindow();
  return tuneState();
}

const listBench = () => Benchmark.listBenchmarks(Benchmark.defaultDir(app.getPath('documents')), history);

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
  history = new ModHistory(path.join(dataDir(), 'mod-history.json'));
  live = new Live({ getGameDir: () => settings.gameDir, sessionsFile: path.join(dataDir(), 'sessions.json') });
  tex = new TexMaker({ dir: path.join(dataDir(), 'texmaker'), getGameDir: () => settings.gameDir, extract: A.extract, compress: A.compress, fetch: (u) => net.fetch(u) });
  collections = new Collections({
    dir: path.join(dataDir(), 'collections'),
    nexus,
    manager,
    install: installQuiet,
    openPage: (u) => shell.openExternal(u),
    fetch: (u, o) => net.fetch(u, o),
    onChange: (v) => {
      send('collections:update', v);
      if (v.running) collectionWasRunning = v.slug;
      else if (collectionWasRunning === v.slug) {
        collectionWasRunning = null;
        if (v.status === 'pronta' && !watch?.playing) showWindow();
      }
    },
  });
  activity = await F.readJson(activityFile(), []);

  // modhub://asset/<idDoMod>/<arquivo>  → capas dos mods
  // modhub://appearance/<arquivo>       → logo e fundo do usuário
  protocol.handle('modhub', async (req) => {
    const url = new URL(req.url);
    const roots = {
      asset: path.join(dataDir(), 'mods'),
      appearance: path.join(dataDir(), 'appearance'),
      fonts: path.join(dataDir(), 'fonts'),
      saves: savesDir(),
      tex: path.join(dataDir(), 'texmaker'),
      collections: path.join(dataDir(), 'collections'),
    };
    const root = roots[url.hostname];
    if (!root) return new Response('negado', { status: 403 });
    const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
    const file = path.join(root, ...parts);
    if (!file.startsWith(root + path.sep)) return new Response('negado', { status: 403 });
    if (url.hostname === 'saves' && path.basename(file) !== 'screenshot.png') return new Response('negado', { status: 403 });
    if (url.hostname === 'collections' && path.basename(file) !== 'cover.img') return new Response('negado', { status: 403 });
    if (url.hostname === 'tex' && !(MIME[path.extname(file).toLowerCase()] || '').startsWith('image/')) return new Response('negado', { status: 403 });
    const res = await net.fetch(pathToFileURL(file).toString());
    // Fontes são carregadas com CORS: a página (file://) precisa de permissão explícita.
    const type = MIME[path.extname(file).toLowerCase()] || res.headers.get('content-type') || 'application/octet-stream';
    return new Response(res.body, {
      status: res.status,
      headers: { 'content-type': type, 'access-control-allow-origin': '*' },
    });
  });

  await fs.promises.rm(path.join(dataDir(), 'downloads'), { recursive: true, force: true }).catch(() => {}); // sobras de um download interrompido
  registerIpc();
  const hidden = process.argv.includes('--tray');
  const returned = process.argv.includes('--returned');
  pendingSession = await F.readJson(pendingFile(), null);
  await fs.promises.rm(pendingFile(), { force: true }).catch(() => {});
  note(`ModHub ${app.getVersion()} aberto${returned ? ' depois do jogo' : hidden ? ' na bandeja' : ''}${SOFTWARE ? ' (sem placa de vídeo)' : ''}`);
  if (settings.startWithWindows || hidden) showTray();
  if (returned) {
    showWindow();
    notifySession();
  } else if (!hidden) createWindow();
  makeTuner();
  watch = new GameWatch({ isOpen: async () => !tuner.run && (await gameRunning()) && !(await live.finished()), onClose: afterGame, log: note });
  watch.start();
  process.argv.filter(Nxm.isNxm).forEach(receiveNxm);
  setupUpdater();
  const begin = () => startupChecks().catch(() => {});
  if (hidden) begin();
  else win.webContents.once('did-finish-load', begin);
});

// ---------- verificações ao abrir ----------

// Aumentar este número faz o app reler os requisitos de todos os mods ao abrir.
const REQS_VERSION = 1;

async function checkUpdates() {
  const mods = (await manager.listMods()).filter((m) => m.nexus?.modId && m.nexus?.status === 'ok');
  if (!mods.length) return { checked: 0, available: 0 };
  const result = await nexus.checkUpdates(mods.map((m) => Number(m.nexus.modId)));
  let available = 0;
  for (const m of mods) {
    const r = result.get(Number(m.nexus.modId));
    if (!r) continue;
    const installed = m.installedVersion || m.nexus.version;
    const has = !!(r.latestVersion && installed && r.latestVersion !== installed);
    if (has) available++;
    const nexusPatch = r.requirements ? { ...m.nexus, requirements: r.requirements, dlc: r.dlc } : m.nexus;
    await manager.updateMod(m.id, {
      installedVersion: installed,
      nexus: nexusPatch,
      updateInfo: { latestVersion: r.latestVersion, updatedAt: r.updatedAt, available: has, checkedAt: new Date().toISOString() },
    });
  }
  settings.lastUpdateCheck = new Date().toISOString();
  settings.reqsError = nexus.reqsError || null;
  settings.reqsRead = nexus.reqsError ? 0 : REQS_VERSION;
  if (nexus.reqsError) note(`requisitos do Nexus: ${nexus.reqsError}`);
  await saveSettings();
  send('settings:changed', { ...settings });
  notifyMods();
  return { checked: mods.length, available };
}

/** Crash na última sessão. */
async function checkCrash() {
  if (!settings.gameDir || !settings.lastSession) return;
  const d = await diagnose(settings.gameDir, await manager.listMods(), { lastSession: settings.lastSession, previousSession: settings.previousSession }).catch(() => null);
  if (d?.crash && (!settings.crashNotice || settings.crashNotice.date !== d.crash.date)) {
    settings.crashNotice = { date: d.crash.date, errors: d.totalErrors };
    await saveSettings();
  }
}

async function startupChecks() {
  await tuner.recover().catch(() => {});
  await history.record(await manager.listMods());
  await collectSessions();
  setInterval(() => collectSessions().catch(() => {}), 10_000);
  syncCompanion();
  if (!settings.gameDir) return;
  // Patch do jogo
  if (settings.exePath && fs.existsSync(settings.exePath)) {
    const cur = await GameVersion.readGameVersion(settings.exePath, settings.gameVersion);
    if (cur && GameVersion.changed(settings.gameVersion, cur)) {
      settings.patchNotice = { from: settings.gameVersion?.version || null, to: cur.version || null, date: new Date().toISOString() };
    }
    if (cur) settings.gameVersion = cur;
    await saveSettings();
  }
  await checkCrash();
  send('settings:changed', { ...settings });
  // Atualizações de mods: no máximo a cada 12 h
  if (settings.apiKey && (settings.reqsRead !== REQS_VERSION || !settings.lastUpdateCheck || Date.now() - new Date(settings.lastUpdateCheck).getTime() > 12 * 3600_000)) {
    checkUpdates().catch(() => {});
  }
}

// ---------- atualização automática (só no app instalado) ----------

let updater = null;
let updateStatus = { state: 'idle' };
const updaterLog = () => path.join(app.getPath('userData'), 'updater.log');

function setUpdateStatus(patch) {
  updateStatus = { ...updateStatus, ...patch, at: new Date().toISOString() };
  send('update:status', updateStatus);
  const line = `[${updateStatus.at}] ${updateStatus.state}${patch.version ? ` ${patch.version}` : ''}${patch.percent != null ? ` ${patch.percent}%` : ''}${patch.message ? ` ${patch.message}` : ''}\n`;
  if (patch.percent == null || patch.percent % 25 === 0) fs.promises.appendFile(updaterLog(), line).catch(() => {});
}

function checkForAppUpdate() {
  if (!updater) return;
  updater
    .checkForUpdates()
    .then((r) => {
      // Sem resultado = o atualizador pulou a verificação (ex.: app não instalado pelo instalador).
      if (!r) setUpdateStatus({ state: 'error', message: 'atualizador inativo neste app (instale pelo .exe das Releases)' });
    })
    .catch((err) => setUpdateStatus({ state: 'error', message: err?.message || String(err) }));
}

function setupUpdater() {
  if (!app.isPackaged) {
    updateStatus = { state: 'dev' };
    return;
  }
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
    updater.autoDownload = true;
    updater.autoInstallOnAppQuit = true;
    updater.on('checking-for-update', () => setUpdateStatus({ state: 'checking', message: null }));
    updater.on('update-not-available', () => setUpdateStatus({ state: 'latest', message: null, percent: null }));
    updater.on('update-available', (info) => setUpdateStatus({ state: 'downloading', version: info.version, percent: 0 }));
    updater.on('download-progress', (p) => setUpdateStatus({ state: 'downloading', percent: Math.floor(p.percent) }));
    updater.on('update-downloaded', (info) => {
      setUpdateStatus({ state: 'ready', version: info.version, percent: 100 });
      send('update:ready', { version: info.version });
    });
    updater.on('error', (err) => setUpdateStatus({ state: 'error', message: err?.message || String(err) }));
    checkForAppUpdate();
    // Procura de novo a cada 2 horas (o app costuma ficar aberto).
    setInterval(() => {
      if (!['downloading', 'ready'].includes(updateStatus.state)) checkForAppUpdate();
    }, 2 * 3600_000);
  } catch (err) {
    updater = null;
    setUpdateStatus({ state: 'error', message: err?.message || String(err) });
  }
}

app.on('window-all-closed', () => {
  if (!tray) app.quit();
});
app.on('before-quit', () => note('app encerrado'));
// Sair no meio do teste: fecha o benchmark e devolve as configurações do usuário.
app.on('will-quit', () => {
  if (!tuner?.run) return;
  try {
    require('child_process').execFileSync('taskkill.exe', ['/F', '/T', '/IM', 'Cyberpunk2077.exe'], { windowsHide: true, stdio: 'ignore', timeout: 5000 });
  } catch {
    /* já fechou */
  }
  try {
    fs.copyFileSync(tuner.copy, tuner.file);
    fs.rmSync(tuner.copy, { force: true });
  } catch {
    /* o próximo início devolve (recover) */
  }
});
app.on('child-process-gone', (_e, d) => {
  note(`processo ${d.type} caiu: ${d.reason} (${d.exitCode})`);
  if (d.type !== 'GPU') return;
  gpuFalls++;
  // Caindo sem parar fora do jogo, a janela ficaria preta: volta desenhando sem a placa de vídeo.
  if (gpuFalls >= 3 && !watch?.playing && !SOFTWARE && win && !win.isDestroyed()) restart(['--returned', '--software']);
});

// ---------- bandeja e volta depois do jogo ----------
//
// Com "fechar ao abrir o jogo", a janela é destruída (libera a memória dela) e
// fica só este processo leve com um ícone na bandeja. Quando o jogo fecha, o
// app reinicia e abre já com o resumo da sessão. session.log conta o que aconteceu.

let tray = null;
let watch = null;
let gpuFalls = 0;
let restarting = false;
const pendingFile = () => path.join(dataDir(), 'pending-session.json');
const working = () => activity.some((a) => !['concluido', 'erro', 'cancelado', 'aguardando'].includes(a.status)) || !!collections?.run;
/** Esperando uma resposta sua: reiniciar perderia a pergunta. */
const asking = () => activity.some((a) => a.status === 'aguardando') || !!collections?.run?.waiting;

/**
 * Reinicia o app inteiro. Depois de horas de jogo, o processo que desenha a
 * janela pode ficar inutilizado e uma janela nova nele sai preta; só um
 * processo novo garante a tela certa. A sessão pendente vai junto num arquivo.
 */
async function restart(args) {
  if (restarting) return;
  restarting = true;
  if (pendingSession) await F.writeJson(pendingFile(), pendingSession).catch(() => {});
  await saveSettings().catch(() => {});
  note(`reiniciando o app (${args.join(' ')})`);
  app.relaunch({ args: [...(app.isPackaged ? [] : [app.getAppPath()]), ...args] });
  app.exit(0);
}

function notifySession() {
  if (!pendingSession || !Notification.isSupported()) return;
  const min = Math.round(pendingSession.played / 60);
  const time = min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`;
  const en = settings.language === 'en';
  const n = new Notification({ title: en ? `Session over: ${time}` : `Sessão encerrada: ${time}`, body: en ? 'Your review is ready in ModHub.' : 'O review está pronto no ModHub.', silent: true });
  n.on('click', showWindow);
  n.show();
}
const note = diary(path.join(app.getPath('userData'), 'session.log'));

function showWindow() {
  if (!win || win.isDestroyed()) createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  // O Windows costuma deixar atrás das outras uma janela que se abre sozinha.
  win.setAlwaysOnTop(true);
  win.focus();
  win.setAlwaysOnTop(false);
}

function showTray() {
  const en = settings.language === 'en';
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png')).resize({ width: 16, height: 16 }));
    tray.on('click', showWindow);
  }
  tray.setToolTip('Cyberpunk 2077 ModHub');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: en ? 'Open ModHub' : 'Abrir o ModHub', click: showWindow },
      { label: en ? 'Quit' : 'Sair', click: () => app.quit() },
    ]),
  );
}

function hideToTray() {
  note('janela fechada, esperando na bandeja');
  showTray();
  if (win && !win.isDestroyed()) win.destroy();
}

async function afterGame() {
  await collectSessions().catch((err) => note(`resumo: ${err.message}`));
  note(pendingSession ? `resumo pronto: ${Math.round(pendingSession.played / 60)} min` : 'sem resumo desta sessão');
  const open = win && !win.isDestroyed();
  // Uma instalação ou download em andamento não pode ser cortado: espera terminar.
  let waited = 0;
  while (working() && !asking() && waited++ < 360) await new Promise((r) => setTimeout(r, 5000));
  if (waited && (await watch.isOpen())) return; // o jogo foi aberto de novo enquanto esperava
  if (!open || gpuFalls) {
    const show = open || settings.reopenAfterGame;
    if (!working() && !asking()) return restart(show ? ['--returned'] : ['--tray']);
    if (show) {
      showWindow();
      notifySession();
      if (!settings.startWithWindows) {
        tray?.destroy();
        tray = null;
      }
    }
  } else if (settings.reopenAfterGame) {
    showWindow();
    notifySession();
  }
  await checkCrash().catch(() => {});
  send('settings:changed', { ...settings });
}
