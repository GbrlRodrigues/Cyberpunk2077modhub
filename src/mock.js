// Dados de exemplo para ver a interface no navegador (sem Electron).
export function createMock() {
  const listeners = { mods: new Set(), activity: new Set() };
  const now = Date.now();
  const names = [
    ['Cyber Engine Tweaks', 'Utilitários', ['bin']],
    ['Appearance Menu Mod', 'Utilitários', ['cet']],
    ['Virtual Car Dealer', 'Veículos', ['archive', 'redscript']],
    ['Nova LUT', 'Visual e gráficos', ['archive']],
    ['Better Netrunning', 'Gameplay', ['redscript']],
    ['Immersive Rippers', 'Gameplay', ['archive', 'tweak']],
    ['Night City Alive', 'Mundo', ['redmod']],
    ['Wannabe Edgerunner', 'Gameplay', ['redscript', 'tweak']],
    ['Mod Settings', 'Utilitários', ['red4ext']],
    ['HD Reworked Project', 'Visual e gráficos', ['archive']],
    ['Lifepath Bonuses', 'Gameplay', ['redscript']],
    ['Photo Mode Unlocker', 'Fotografia', ['cet']],
  ];
  let mods = names.map(([name, category, kinds], i) => ({
    id: `mock-${i}`,
    name,
    enabled: i !== 4,
    installedAt: new Date(now - i * 86400000 * 1.7).toISOString(),
    size: Math.round((i + 1) * 37_000_000 * (i % 3 ? 1 : 4.2)),
    kinds,
    source: 'arquivo',
    files: [`archive/pc/mod/${name.replace(/\s/g, '')}.archive`, `r6/scripts/${name.replace(/\s/g, '')}/main.reds`],
    ownedDirs: [],
    notes: '',
    nexus:
      i % 4 === 3
        ? null
        : {
            modId: 1000 + i,
            status: 'ok',
            name,
            category,
            author: 'autor_exemplo',
            version: `1.${i}.0`,
            summary: 'Descrição curta do mod que vem do Nexus. Aparece na página de detalhes.',
            url: `https://www.nexusmods.com/cyberpunk2077/mods/${1000 + i}`,
            cover: null,
          },
  }));
  let settings = {
    gameDir: 'C:\\Games\\Cyberpunk 2077',
    exePath: 'C:\\Games\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe',
    apiKey: '',
    launchArgs: '-modded',
    closeOnLaunch: false,
    lastSession: new Date(now - 26 * 3600000).toISOString(),
    theme: window.__mockTheme || 'padrao',
    font: 'auto',
    tint: 45,
    language: window.__mockLang || 'pt-BR',
    logoFile: window.__mockLogo ? 'logo' : null,
    logoRecolor: true,
    bgFile: window.__mockBg || null,
    appearanceVersion: 1,
    customFonts: window.__mockFonts || [],
    titleFont: window.__mockTitleFont || null,
    bodyFont: window.__mockBodyFont || 'auto',
  };
  let activity = [
    { id: 'a1', name: 'Night City Alive', status: 'concluido', percent: 100, startedAt: new Date(now - 3600000).toISOString(), finishedAt: new Date(now - 3500000).toISOString() },
    {
      id: 'a2',
      name: 'Better Lighting',
      status: 'aguardando',
      percent: 100,
      message: 'Conflito com outros mods. Confirme para continuar.',
      startedAt: new Date(now - 60000).toISOString(),
      plan: { fileCount: 3, size: 12_000_000, conflicts: [{ owner: 'mock-3', name: 'Nova LUT', files: ['archive/pc/mod/NovaLUT.archive'] }] },
    },
    { id: 'a3', name: 'Ripperdoc Overhaul', status: 'extraindo', percent: 42, startedAt: new Date(now - 5000).toISOString() },
  ];
  const emitMods = () => listeners.mods.forEach((f) => f());
  const wait = (v) => new Promise((r) => setTimeout(() => r(v), 80));
  const find = (id) => mods.find((m) => m.id === id);

  return {
    settings: {
      get: () => wait({ ...settings }),
      set: (p) => wait((settings = { ...settings, ...p })),
      pickGameDir: () => wait({ ...settings }),
      pickExe: () => wait({ ...settings }),
    },
    nexus: { validate: () => wait({ name: 'usuario', premium: false }) },
    mods: {
      list: () => wait(mods),
      stats: () => wait({ count: mods.length, enabled: mods.filter((m) => m.enabled).length, size: mods.reduce((s, m) => s + m.size, 0) }),
      get: (id) => wait(find(id)),
      update: (id, p) => wait(Object.assign(find(id), p)).then((m) => (emitMods(), m)),
      enableConflicts: () => wait([]),
      enable: (id) => wait((find(id).enabled = true)).then(emitMods),
      disable: (id) => wait((find(id).enabled = false)).then(emitMods),
      uninstall: (id) => wait((mods = mods.filter((m) => m.id !== id))).then(emitMods),
      forget: (id) => wait((mods = mods.filter((m) => m.id !== id))).then(emitMods),
      linkNexus: (id) => wait(find(id)),
      refreshNexus: (id) => wait(find(id)),
      openFolder: () => wait(),
      onChanged: (f) => (listeners.mods.add(f), () => listeners.mods.delete(f)),
    },
    install: {
      start: () => wait([]),
      pick: () => wait([]),
      pickFolder: () => wait([]),
      confirm: () => wait(true),
      cancel: () => wait(true),
      pathForFile: (f) => f.name,
    },
    activity: {
      list: () => wait(activity),
      clear: () => wait((activity = activity.filter((a) => !['concluido', 'erro', 'cancelado'].includes(a.status)))),
      onUpdate: (f) => (listeners.activity.add(f), () => listeners.activity.delete(f)),
    },
    scan: {
      unmanaged: () =>
        wait([
          { id: 'fw:Cyber Engine Tweaks', name: 'Cyber Engine Tweaks', kinds: ['cet'], files: Array(23).fill('x'), rels: ['bin/x64/plugins/cyber_engine_tweaks'] },
          { id: 'fw:RED4ext', name: 'RED4ext', kinds: ['red4ext'], files: Array(5).fill('x'), rels: ['red4ext'] },
          { id: 'equipmentex', name: 'EquipmentEx', kinds: ['redscript', 'archive'], files: Array(7).fill('x'), rels: ['r6/scripts/EquipmentEx', 'archive/pc/mod/EquipmentEx.archive', 'archive/pc/mod/EquipmentEx.archive.xl', 'r6/config/redsUserHints/EquipmentEx.toml'] },
          { id: 'zmod', name: 'ZMod_NativeIconicReworksCollection', kinds: ['tweak', 'archive'], files: Array(15).fill('x'), rels: ['r6/tweaks/ZMod_NativeIconicReworksCollection', 'archive/pc/mod/ZMod_NativeIconicReworksCollection.xl'] },
          { id: 'native', name: 'Native Weapons Iconic Reworks Collection', kinds: ['archive'], files: ['x'], rels: ['archive/pc/mod/Native Weapons Iconic Reworks Collection.archive'] },
        ]),
      adopt: () => wait([]),
    },
    game: { launch: () => wait(new Date().toISOString()) },
    appearance: {
      pick: () => wait({ ...settings }),
      clear: (kind) => wait((settings = { ...settings, [`${kind}File`]: null })),
      logoData: () => wait(window.__mockLogo || null),
      addFonts: () => wait({ ...settings }),
      removeFont: (file) => wait((settings = { ...settings, customFonts: settings.customFonts.filter((f) => f.file !== file) })),
    },
    app: { version: () => wait('0.3.0'), installUpdate: () => wait(), onUpdateReady: () => () => {} },
  };
}
