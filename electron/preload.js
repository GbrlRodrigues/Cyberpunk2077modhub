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
    checkUpdates: () => call('mods:checkUpdates'),
    requirements: () => call('mods:requirements'),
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
    retry: (id) => call('install:retry', id),
    pathForFile: (file) => webUtils.getPathForFile(file),
  },
  collections: {
    list: () => call('collections:list'),
    opened: () => call('collections:opened'),
    add: (url) => call('collections:add', url),
    check: (slug, force) => call('collections:check', slug, force),
    select: (slug, keys, on) => call('collections:select', slug, keys, on),
    start: (slug) => call('collections:start', slug),
    pause: (slug) => call('collections:pause', slug),
    free: (slug, action) => call('collections:free', slug, action),
    external: (slug, key) => call('collections:external', slug, key),
    toggle: (slug, on) => call('collections:toggle', slug, on),
    remove: (slug, opts) => call('collections:remove', slug, opts),
    onUpdate: (fn) => on('collections:update', fn),
  },
  startWithWindows: (on) => call('app:startWithWindows', on),
  nxm: {
    status: () => call('nxm:status'),
    set: (on) => call('nxm:set', on),
    pending: () => call('nxm:pending'),
    onReceived: (fn) => on('nxm:received', fn),
  },
  activity: {
    list: () => call('activity:list'),
    clear: () => call('activity:clear'),
    onUpdate: (fn) => on('activity:update', fn),
    onRemove: (fn) => on('activity:remove', fn),
  },
  scan: {
    unmanaged: () => call('scan:unmanaged'),
    adopt: (entries) => call('scan:adopt', entries),
  },
  game: { launch: () => call('game:launch') },
  commands: {
    parse: (text) => call('commands:parse', text),
    suggest: (id) => call('commands:suggest', id),
  },
  overlay: {
    status: () => call('overlay:status'),
    set: (on) => call('overlay:set', on),
  },
  saves: {
    info: () => call('saves:info'),
    backup: () => call('saves:backup'),
    open: (which) => call('saves:open', which),
    pickDir: (which) => call('saves:pickDir', which),
    list: () => call('saves:list'),
    show: (folder) => call('saves:show', folder),
  },
  graphics: {
    get: () => call('graphics:get'),
    apply: (changes) => call('graphics:apply', changes),
    undo: () => call('graphics:undo'),
    savePreset: (name, values) => call('graphics:savePreset', name, values),
    deletePreset: (name) => call('graphics:deletePreset', name),
  },
  tune: {
    get: () => call('tune:get'),
    start: () => call('tune:start'),
    cancel: () => call('tune:cancel'),
    onUpdate: (fn) => on('tune:update', fn),
  },
  bench: {
    list: () => call('bench:list'),
    open: (id) => call('bench:open', id),
  },
  live: {
    state: () => call('live:state'),
    send: (action, args) => call('live:send', action, args),
  },
  sessions: {
    list: () => call('sessions:list'),
    pending: () => call('sessions:pending'),
    review: (id) => call('sessions:review', id),
    onNew: (fn) => on('session:new', fn),
  },
  tex: {
    status: () => call('tex:status'),
    install: () => call('tex:install'),
    index: () => call('tex:index'),
    open: (id) => call('tex:open', id),
    project: (id) => call('tex:project', id),
    create: (name) => call('tex:create', name),
    rename: (id, name) => call('tex:rename', id, name),
    remove: (id) => call('tex:delete', id),
    edit: (id, edit) => call('tex:edit', id, edit),
    unedit: (id, target) => call('tex:remove', id, target),
    pick: () => call('tex:pick'),
    exportPng: (name, data) => call('tex:exportPng', name, data),
    build: (id, renders) => call('tex:build', id, renders),
    saveZip: (id) => call('tex:saveZip', id),
    installMod: (id) => call('tex:installMod', id),
    onProgress: (fn) => on('tex:progress', fn),
  },
  diag: {
    run: () => call('diag:run'),
    open: (target) => call('diag:open', target),
  },
  notices: {
    dismiss: (kind) => call('notice:dismiss', kind),
    on: (fn) => on('notice', fn),
    onSettings: (fn) => on('settings:changed', fn),
  },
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
    checkUpdate: () => call('update:check'),
    updateStatus: () => call('update:status'),
    onUpdateStatus: (fn) => on('update:status', fn),
  },
});
