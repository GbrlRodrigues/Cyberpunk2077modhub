// Dados de exemplo para ver a interface no navegador (sem Electron).
const mockSession = (now) => {
  const minutes = Array.from({ length: 247 }, (_, i) => {
    const d = i < 90 ? 'Watson' : i < 170 ? 'Westbrook' : i < 210 ? 'Dogtown' : 'Santo Domingo';
    const f = (d === 'Dogtown' ? 58 : 76) + Math.sin(i / 7) * 5 + Math.sin(i * 2.3) * 3;
    return { t: (i + 1) * 60, f, l: f - 14, k: i % 17 < 4 ? 3 : 0, d };
  });
  return {
    id: 1, v: 2, start: new Date(now - 1.62e7).toISOString(), end: new Date(now - 1e6).toISOString(), elapsed: 15200, played: 14820, menu: 1900, earned: 148200, spent: 62500, levels: 3, creds: 4, level: 38, streetCred: 46,
    districts: { Watson: 5400, Westbrook: 4800, Dogtown: 2400, 'Santo Domingo': 2220 }, fps: 73.4, fpsLow: 48.2, minutes, deaths: 3, kills: 187, headshots: 104, nonlethal: 22, bosses: 1,
    ways: { gun: 121, hack: 41, melee: 19, explosion: 6 }, weapons: { Skippy: 64, 'Erata': 31, 'Byakko': 19, 'Overture': 14, 'Comrade\'s Hammer': 12 }, factions: { Maelstrom: 58, 'Tyger Claws': 49, Barghest: 37, 'Arasaka': 24, NCPD: 11 },
    foot: 11800, drive: 64200, driveTime: 3900, topSpeed: 61, vehicles: { 'Quadra Turbo-R V-Tech': 2500, 'Yaiba Kusanagi CT-3X': 1100, 'Thorton Colby CX410': 300 },
    quests: [['Automatic Love', 'MainQuest', 2400], ['Riders on the Storm', 'SideQuest', 6100], ['Gig: Olive Branch', 'StreetStory', 8300], ['Cyberpsycho Sighting: Ticket to the Major Leagues', 'CyberPsycho', 10900], ['Dog Eat Dog', 'MainQuest', 12600]].map(([n, k, t], i) => ({ h: String(i), n, k, t })),
    events: [{ t: 1500, k: 'level', n: '36' }, { t: 5200, k: 'death' }, { t: 7000, k: 'level', n: '37' }, { t: 10700, k: 'death' }, { t: 11600, k: 'boss', n: 'Kurt Hansen' }, { t: 13200, k: 'level', n: '38' }], problems: {},
  };
};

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
    installedVersion: `1.${i}.0`,
    updateInfo: i === 1 || i === 6 ? { available: true, latestVersion: `1.${i + 1}.0` } : null,
    commands:
      i === 1
        ? [
            { id: 'c1', type: 'hotkey', keys: 'F5', desc: 'Abrir o menu de aparências' },
            { id: 'c2', type: 'hotkey', keys: 'Ctrl + X', desc: 'Modo foto rápido' },
            { id: 'c3', type: 'console', code: 'Game.AddToInventory("Items.money", 100000)', desc: 'Adicionar 100 mil eddies' },
            { id: 'c4', type: 'console', code: 'Game.GetPlayer():SetWarningMessage("ModHub")', desc: '' },
          ]
        : [],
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
            cover: window.__mockCover || null,
            gallery: i === 1 && window.__mockGallery ? window.__mockGallery : [],
            description: '[b]Recursos[/b]<br />[list][*]Troca de aparência em tempo real[*]Salva presets[/list]<br />[code]Game.AddToInventory("Items.money", 100000)[/code]<br />F5 - Abrir o menu de aparências',
            requirements: i === 1 ? [{ modId: 107, modName: 'Cyber Engine Tweaks' }, { modId: 4885, modName: 'Mod Settings' }] : [],
          },
  }));
  let settings = {
    gameDir: 'C:\\Games\\Cyberpunk 2077',
    exePath: 'C:\\Games\\Cyberpunk 2077\\bin\\x64\\Cyberpunk2077.exe',
    apiKey: window.__mockKey ? 'x' : '',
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
    overlay: true,
    autoBackup: true,
    gameVersion: { version: '2.31' },
    patchNotice: window.__mockNotices ? { from: '2.3', to: '2.31' } : null,
    crashNotice: window.__mockNotices ? { date: new Date(now - 25 * 3600000).toISOString() } : null,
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
      checkUpdates: () => wait({ checked: 9, available: 2 }),
      requirements: () =>
        wait(
          Object.fromEntries(
            mods.map((m, i) => [
              m.id,
              i === 1
                ? [
                    { key: 'cet', name: 'Cyber Engine Tweaks', ok: true, source: 'tipo', providers: [mods[0].id] },
                    { key: 'nexus:33442', name: 'AudioXL', ok: true, source: 'nexus', providers: [mods[2].id] },
                    { key: 'nexus:9', name: 'Street Names', ok: false, optional: true, source: 'nexus', url: 'https://www.nexusmods.com/cyberpunk2077/mods/9' },
                    { key: 'ext:Site', name: 'Pacote de vozes', ok: null, external: true, source: 'nexus', url: 'https://example.com' },
                    { key: 'nexus:4885', name: 'Mod Settings', ok: false, source: 'nexus', url: 'https://www.nexusmods.com/cyberpunk2077/mods/4885' },
                  ]
                : i === 4
                  ? [{ key: 'redscript', name: 'redscript', ok: false, source: 'tipo', url: 'https://www.nexusmods.com/cyberpunk2077/mods/1511' }]
                  : i > 4 && i < 8 && mods[1]
                    ? [{ key: 'dep', name: mods[1].name, ok: true, source: 'nexus', providers: [mods[1].id] }]
                    : [{ key: 'archivexl', name: 'ArchiveXL', ok: true, source: 'tipo' }],
            ]),
          ),
        ),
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
      onRemove: () => () => {},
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
    app: { version: () => wait('0.9.0'), installUpdate: () => wait(), onUpdateReady: () => () => {}, checkUpdate: () => wait({ state: 'checking' }), updateStatus: () => wait({ state: window.__mockUpd || 'latest', version: '0.4.3', percent: 42, log: 'C:\\Users\\Gabriel\\AppData\\Roaming\\cyberpunk2077-modhub\\updater.log' }), onUpdateStatus: () => () => {} },
    commands: {
      parse: () => wait({ hotkeys: [{ keys: 'F6', desc: 'Abrir catálogo' }], console: [{ code: 'Game.AddToInventory("Items.money", 5000)', desc: 'Dinheiro' }], notes: 'Requer CET 1.30' }),
      suggest: () => wait({ hotkeys: [{ keys: 'F5', desc: 'Abrir o menu de aparências' }], console: [] }),
    },
    overlay: { status: () => wait({ enabled: true, cet: true, path: 'C:\\Games\\Cyberpunk 2077\\bin\\x64\\plugins\\cyber_engine_tweaks\\mods\\ModHubCompanion' }), set: (on) => wait((settings = { ...settings, overlay: on })) },
    saves: {
      info: () =>
        wait({
          savesDir: 'C:\\Users\\Gabriel\\Saved Games\\CD Projekt Red\\Cyberpunk 2077',
          savesExists: true,
          backupDir: 'C:\\Users\\Gabriel\\Documents\\Cyberpunk 2077 ModHub\\Backup dos saves',
          backup: { date: new Date(now - 5 * 3600000).toISOString(), files: 412, size: 1_380_000_000 },
          auto: true,
        }),
      backup: () => wait({ files: 412, size: 1_380_000_000 }),
      open: () => wait(),
      pickDir: () => wait({ ...settings }),
      show: () => wait(),
      list: () =>
        wait(
          ['ManualSave-12', 'AutoSave-3', 'QuickSave-1', 'ManualSave-8'].map((folder, i) => ({
            folder, type: folder.replace(/Save.*/, '').toLowerCase(), name: null, date: new Date(now - i * 7e7).toISOString(), level: 23 - i, streetCred: 31, playTime: 98000 - i * 9000,
            lifePath: 'Nomad', difficulty: 'Hard', quest: null, gameVersion: '2.31', screenshot: true, mods: i === 3 ? null : ['ArchiveXL', 'Nova LUT', 'Virtual Car Dealer'],
            missing: i === 1 ? [{ name: 'Virtual Car Dealer', state: 'removido' }] : [], added: i === 1 ? ['Better Netrunning'] : [],
          })),
        ),
    },
    graphics: (() => {
      const o = (group, name, type, value, extra = {}) => ({ key: `${group}/${name}`, group, name, type, value, values: [], editable: true, ...extra });
      const L = (g, n, v, values) => o(g, n, 'list', v, { values });
      const q = ['Low', 'Medium', 'High', 'Ultra'];
      const st = {
        options: [
          L('/graphics', 'TextureQuality', 'High', q.slice(0, 3)),
          o('/graphics/raytracing', 'RayTracing', 'bool', true),
          o('/graphics/raytracing', 'RayTracedReflections', 'bool', true),
          L('/graphics/raytracing', 'RayTracedLighting', 'Medium', ['Off', 'Medium', 'Ultra', 'Psycho']),
          L('/graphics/dynamicresolution', 'DLSS', 'Quality', ['Off', 'Auto', 'Quality', 'Balanced', 'Performance']),
          o('/graphics/basic', 'FieldOfView', 'float', 90, { min: 70, max: 100, step: 5 }),
          o('/graphics/basic', 'FilmGrain', 'bool', false),
          L('/graphics/advanced', 'VolumetricFogResolution', 'High', q),
          L('/graphics/advanced', 'Anisotropy', 16, [1, 4, 8, 16]),
          o('/video/display', 'Resolution', 'list', '1920x1080', { editable: false }),
          o('/video/display', 'Gamma', 'float', 1, { min: 0.5, max: 2, step: 0.01 }),
        ],
        presets: [{ name: 'Modo foto', savedAt: new Date(now).toISOString(), values: { '/graphics/raytracing/RayTracedLighting': 'Psycho', '/graphics/basic/FieldOfView': 70 } }],
        undo: true,
        running: false,
      };
      return {
        get: () => wait({ ...st }),
        apply: (c) => {
          st.options = st.options.map((x) => (x.key in c ? { ...x, value: c[x.key] } : x));
          return wait({ applied: Object.keys(c).length, skipped: [], state: { ...st } });
        },
        undo: () => wait({ ...st }),
        savePreset: (name, values) => ((st.presets = [...st.presets, { name, savedAt: new Date().toISOString(), values }]), wait({ ...st })),
        deletePreset: (n) => ((st.presets = st.presets.filter((p) => p.name !== n)), wait({ ...st })),
      };
    })(),
    tune: (() => {
      const o = (group, name, type, value, values = []) => ({ key: `${group}/${name}`, group, name, type, value, values, editable: true });
      const S = 'UI-Settings-Video-QualitySetting-';
      const options = [o('/graphics', 'TextureQuality', 'list', 'High'), o('/r', 'DLSS', 'list', `${S}Balanced`), o('/r', 'DLSS_BackendPreset', 'list', 'UI-Settings-Video-Advanced-DLSS_BackendPreset_Legacy'), o('/r', 'DLSS_NewSharpness', 'float', 0), o('/r', 'DLSSFrameGen', 'bool', false), o('/a', 'ScreenSpaceReflectionsQuality', 'list', 'Psycho'), o('/a', 'VolumetricFogResolution', 'list', 'Ultra'), o('/g', 'CrowdDensity', 'list', 'High'), o('/b', 'FilmGrain', 'bool', true)];
      const p = (dlss, ssr, fog, crowd) => ({ manual: ['reflex'], changes: { '/graphics/TextureQuality': 'High', '/r/DLSS': dlss, '/r/DLSS_BackendPreset': 'UI-Settings-Video-Advanced-DLSS_BackendPreset_Transformer2', '/r/DLSS_NewSharpness': 0.3, '/r/DLSSFrameGen': true, '/a/ScreenSpaceReflectionsQuality': ssr, '/a/VolumetricFogResolution': fog, '/g/CrowdDensity': crowd, '/b/FilmGrain': false } });
      let run = null;
      let saved = {};
      const cbs = new Set();
      const state = () => ({ hw: { gpu: 'NVIDIA GeForce RTX 4060', vram: 8, cpu: 'AMD Ryzen 5 5600X', cores: 6, ram: 16, hz: 144, width: 1920, height: 1080 }, options, plans: { bonito: p('UI-Settings-Video-Advanced-DLAA', 'High', 'High', 'Medium'), equilibrado: p(`${S}Quality`, 'Low', 'Medium', 'Medium'), fluido: p(`${S}Quality`, 'Low', 'Low', 'Low') }, warnings: ['vsync', 'ram'], saved, run, error: '', running: false, undo: true });
      const put = (r) => ((run = r), cbs.forEach((f) => f(r)));
      return {
        get: () => wait(state()),
        start: async () => {
          for (let step = 0; step < 4; step++) {
            put({ steps: ['atual', 'bonito', 'equilibrado', 'fluido'], step, cancelled: false });
            await new Promise((r) => setTimeout(r, window.__mockTune || 900));
          }
          saved = { at: new Date().toISOString(), results: { atual: { avg: 58.2, min: 41 }, bonito: { avg: 97, min: 66, frameGen: true }, equilibrado: { avg: 118, min: 82, frameGen: true }, fluido: { avg: 131, min: 90, frameGen: true } } };
          put(null);
          return state();
        },
        cancel: () => wait(),
        onUpdate: (f) => (cbs.add(f), () => cbs.delete(f)),
      };
    })(),
    bench: {
      list: () =>
        wait([
          { id: 'b2', avg: 71.2, min: 48, max: 96, width: 1920, height: 1080, gameVersion: '2.31', date: new Date(now).toISOString(), changes: { fps: -6.8, mods: { added: ['HD Reworked Project'], removed: [] }, settings: [{ name: 'RayTracedLighting', from: 'Off', to: 'Medium' }] } },
          { id: 'b1', avg: 78, min: 52, max: 104, width: 1920, height: 1080, gameVersion: '2.31', date: new Date(now - 86400000).toISOString() },
        ]),
      open: () => wait(),
    },
    live: {
      state: () => wait({ overlay: true, running: true, playing: true, codeware: true, hour: 22, minute: 5, district: 'Watson', area: 'Kabuki', level: 23, money: 48210, god: false, speed: 1, weather: '24h_weather_rain', x: 1, y: 2, z: 3, yaw: 0 }),
      send: () => wait(true),
    },
    sessions: {
      list: () => wait([mockSession(now), { ...mockSession(now), id: 2, v: undefined, fps: undefined, minutes: undefined, quests: undefined, kills: undefined }]),
      review: (id) => {
        const s = mockSession(now);
        if (id === 2) ['v', 'fps', 'minutes', 'quests', 'events', 'weapons', 'factions', 'ways'].forEach((k) => delete s[k]);
        return wait({ session: s, title: id === 2 ? 'marathon' : 'sniper', records: id === 2 ? [] : ['played', 'kills', 'fps'], compare: { sessions: 6, fps: 66 }, mods: { count: 84, changes: { added: ['Preem Water', 'Night City Alive'], removed: ['Nova LUT'] } } });
      },
      onNew: (f) => {
        if (window.__mockSummary) setTimeout(f, 300);
        return () => {};
      },
      pending: () => wait(window.__mockSummary ? mockSession(now) : null),
    },
    startWithWindows: (on) => wait((settings = { ...settings, startWithWindows: on })),
    collections: mockCollections(wait),
    nxm: { status: () => wait({ on: !!window.__mockNxm, other: 'Vortex' }), set: (on) => ((window.__mockNxm = on), wait({ on, other: 'Vortex' })), pending: () => wait(false), onReceived: () => () => {} },
    tex: mockTex(wait),
    diag: {
      run: () =>
        wait({
          since: new Date(now - 26 * 3600000).toISOString(),
          crash: { date: new Date(now - 25 * 3600000).toISOString(), path: 'x' },
          recentMods: [{ id: 'mock-0', name: 'Cyber Engine Tweaks', installedAt: new Date(now - 27 * 3600000).toISOString() }],
          totalErrors: 2,
          sources: [
            {
              source: 'redscript',
              file: 'r6/logs/redscript_rCURRENT.log',
              warnings: 3,
              errors: [
                { text: '[ERROR] At Better Netrunning/Main.reds:42: Function NetrunnerHack is not defined', mod: { id: 'mock-4', name: 'Better Netrunning' } },
                { text: '[ERROR] Script compilation failed', mod: null },
              ],
            },
          ],
        }),
      open: () => wait(),
    },
    notices: { dismiss: (k) => wait((settings = { ...settings, [k === 'patch' ? 'patchNotice' : 'crashNotice']: null })), on: () => () => {}, onSettings: () => () => {} },
  };
}

/** Criador de mods com imagens desenhadas na hora (nada do jogo). */
function mockTex(wait) {
  const draw = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) {
      const s = w / 4;
      const [px, py] = [(i % 4) * s, Math.floor(i / 4) * s];
      const g = x.createLinearGradient(px, py, px + s, py + s);
      g.addColorStop(0, `hsl(${i * 23} 70% 45%)`);
      g.addColorStop(1, `hsl(${i * 23 + 40} 60% 20%)`);
      x.fillStyle = g;
      x.fillRect(px + s * 0.03, py + s * 0.03, s * 0.94, s * 0.94);
      x.fillStyle = '#fff8';
      x.beginPath();
      x.arc(px + s / 2, py + s * 0.4, s * 0.17, 0, 7);
      x.ellipse(px + s / 2, py + s * 0.95, s * 0.32, s * 0.3, 0, Math.PI, 0);
      x.fill();
    }
    return c.toDataURL();
  };
  const names = ['judy', 'panam', 'river', 'kerry', 'johnny', 'takemura', 'rogue', 'wakako', 'dino', 'regina', 'padre', 'mr_hands', 'viktor', 'misty', 'delamain', 'unknown'];
  const list = [['contacts', '', 'avatars0'], ['contacts', '', 'avatars1'], ['contacts', '', 'avatars_ep1'], ['tv', '', 'n54'], ['ads', 'cirrus', 'cirrus_atlas1'], ['ads', 'cirrus', 'cirrus_atlas2'], ['ads', 'nicola', 'nicola_atlas'], ['signs', 'signage', 'pizza_a'], ['graffiti', 'maelstrom', 'maelstrom_skull_01']];
  let project = null;
  const save = (edits) => wait({ ...(project = { ...project, edits }) });
  return {
    status: () => wait({ ready: !window.__mockTexNew, projects: project ? [{ id: project.id, name: project.name, count: project.edits.length }] : [] }),
    install: () => wait(),
    index: () => wait(list.map(([cat, group, name]) => ({ id: `${cat}\\${name}`, cat, group, name }))),
    open: (id) => {
      const rects = (i) => [(i % 4) / 4, Math.floor(i / 4) / 4, ((i % 4) + 1) / 4, (Math.floor(i / 4) + 1) / 4];
      return wait({
        id,
        name: id.split('\\').pop(),
        textures: [
          { path: 'a.xbm', width: 1024, height: 1024, url: draw(1024, 1024), compression: 'TCM_QualityColor' },
          { path: 'b.xbm', width: 512, height: 512, url: draw(512, 512), compression: 'TCM_QualityColor' },
        ],
        parts: names.map((name, i) => ({ name, rects: { 'a.xbm': rects(i), 'b.xbm': rects(i) } })),
      });
    },
    project: () => wait({ ...project }),
    create: (name) => ((project = { id: 'mock-project', name, edits: [] }), wait({ ...project })),
    rename: (id, name) => ((project = { ...project, name }), wait({ ...project })),
    remove: () => ((project = null), wait([])),
    edit: (id, e) => save([...project.edits.filter((x) => x.item !== e.item || x.part !== e.part), { fit: 'cover', file: 'x', ...e }]),
    unedit: (id, e) => save(project.edits.filter((x) => x.item !== e.item || x.part !== e.part)),
    pick: () => wait(null),
    exportPng: () => wait('x'),
    build: () => wait({}),
    saveZip: () => wait('x'),
    installMod: () => wait('x'),
    onProgress: () => () => {},
  };
}

/** Coleções de exemplo; window.__mockCol escolhe a situação: 'grátis', 'rodando' ou nada. */
function mockCollections(wait) {
  const c = document.createElement('canvas');
  c.width = 385; c.height = 580;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 385, 580);
  g.addColorStop(0, '#0ff'); g.addColorStop(0.5, '#609'); g.addColorStop(1, '#f06');
  x.fillStyle = g; x.fillRect(0, 0, 385, 580);
  const names = ['Cyber Engine Tweaks', 'RED4ext', 'redscript', 'ArchiveXL', 'TweakXL', 'Codeware', 'Nova LUT', 'Virtual Car Dealer', 'Better Netrunning', 'Night City Alive', 'Preem Water', 'Limited HUD', 'Ragdoll Physics Overhaul', 'Appearance Menu Mod'];
  const mode = () => window.__mockCol;
  let on = true;
  let gone = false;
  const make = () => {
    const live = mode();
    const mods = names.map((name, i) => ({
      key: String(i), name, version: `1.${i}.0`, optional: i > 10, selected: i !== 13, kind: 'nexus', size: 38e6 * (i + 1), message: i === 0 ? 'Mantive a sua versão, que é mais nova.' : '', had: i === 0, percent: 62,
      installed: 'x', enabled: true, state: !live || i < 6 ? 'ok' : i < 8 && live === 'rodando' ? 'baixando' : 'pendente',
    }));
    if (!live) { mods[9].state = 'erro'; mods[9].message = 'Esse arquivo não está mais disponível no Nexus.'; mods[13].state = 'pendente'; }
    mods.push({ key: '14', name: 'Patch do autor', kind: 'externo', selected: true, state: 'manual', instructions: 'Baixe a versão 2.1 na página.', url: 'https://example.com', size: 0 });
    const wanted = mods.filter((m) => m.selected);
    return { slug: 'demo', name: 'Welcome to Night City', author: 'V', summary: 'Uma base estável com visual, trânsito e jogabilidade melhorados.', instructions: 'Instale os frameworks primeiro e abra o jogo uma vez.', url: 'https://example.com', revision: 41, latest: live ? 41 : 42, cover: c.toDataURL(), status: live ? 'rodando' : 'pronta', running: !!live, waiting: live === 'grátis' ? '6' : null, mods, total: wanted.length, done: wanted.filter((m) => m.state === 'ok').length, failed: live ? 0 : 1, size: 1.9e9, canEnable: !on, canDisable: on, keptOn: on ? 0 : 1 };
  };
  const one = () => wait(make());
  return { list: () => wait(gone ? [] : [make()]), opened: () => wait(null), add: one, check: one, select: one, start: one, pause: one, free: one, external: one, toggle: (s, v) => ((on = v), one()), remove: () => ((gone = true), wait([])), onUpdate: () => () => {} };
}
