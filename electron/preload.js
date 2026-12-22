// Ponte segura entre a interface e o processo principal.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = async (channel, ...args) => {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (!res.ok) throw new Error(res.error);
  return res.data;
};

const on = (channel, fn) => {
  const listener = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('modhub', {
  settings: {
    get: () => call('settings:get'),
    set: (patch) => call('settings:set', patch),
    pickGameDir: () => call('settings:pickGameDir'),
    pickExe: () => call('settings:pickExe'),
  },
  nexus: { validate: () => call('nexus:validate') },
  mods: {
    list: () => call('mods:list'),
    stats: () => call('mods:stats'),
    get: (id) => call('mod:get', id),
    update: (id, patch) => call('mod:update', id, patch),
    enableConflicts: (id) => call('mod:enableConflicts', id),
    enable: (id) => call('mod:enable', id),
    disable: (id) => call('mod:disable', id),
    uninstall: (id) => call('mod:uninstall', id),
    forget: (id) => call('mod:forget', id),
    linkNexus: (id, input) => call('mod:linkNexus', id, input),
    refreshNexus: (id) => call('mod:refreshNexus', id),
    openFolder: (id) => call('mod:openFolder', id),
    onChanged: (fn) => on('mods:changed', fn),
  },
  install: {
    start: (paths) => call('install:start', paths),
    pick: () => call('install:pick'),
    pickFolder: () => call('install:pickFolder'),
    confirm: (id) => call('install:confirm', id),
    cancel: (id) => call('install:cancel', id),
    pathForFile: (file) => webUtils.getPathForFile(file),
  },
  activity: {
    list: () => call('activity:list'),
    clear: () => call('activity:clear'),
    onUpdate: (fn) => on('activity:update', fn),
  },
  scan: {
    unmanaged: () => call('scan:unmanaged'),
    adopt: (entries) => call('scan:adopt', entries),
  },
  game: { launch: () => call('game:launch') },
  appearance: {
    pick: (kind) => call('appearance:pick', kind),
    clear: (kind) => call('appearance:clear', kind),
    logoData: () => call('appearance:logoData'),
    addFonts: () => call('fonts:add'),
    removeFont: (file) => call('fonts:remove', file),
  },
  app: {
    version: () => call('app:version'),
    installUpdate: () => call('update:install'),
    onUpdateReady: (fn) => on('update:ready', fn),
  },
});
