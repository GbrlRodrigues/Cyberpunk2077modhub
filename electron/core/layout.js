// Conhecimento sobre a estrutura de pastas do Cyberpunk 2077 e
// reconhecimento da estrutura de um mod extraído.
const fsp = require('fs').promises;
const path = require('path');
const { toRel, keyOf, walkFiles, exists } = require('./fsutil');

const CET_MODS = 'bin/x64/plugins/cyber_engine_tweaks/mods';

/** Pastas que ficam na raiz do jogo e indicam um mod "pronto para a raiz". */
const KNOWN_TOP = ['archive', 'bin', 'r6', 'red4ext', 'mods', 'engine'];

/**
 * Pastas "contêiner": cada subpasta direta delas costuma pertencer a um único mod.
 * Usadas para saber quais pastas o mod criou (e apagar resíduos ao desinstalar).
 */
const CONTAINERS = [
  CET_MODS,
  'red4ext/plugins',
  'r6/scripts',
  'r6/tweaks',
  'mods',
  'archive/pc/mod',
];

/** Pastas que nunca são apagadas, mesmo vazias. */
const PROTECTED = new Set(
  [
    'archive', 'archive/pc', 'archive/pc/mod', 'archive/pc/content', 'archive/pc/ep1',
    'bin', 'bin/x64', 'bin/x64/plugins', 'bin/x64/plugins/cyber_engine_tweaks', CET_MODS,
    'r6', 'r6/scripts', 'r6/tweaks', 'r6/cache', 'r6/config',
    'red4ext', 'red4ext/plugins', 'mods', 'engine', 'engine/config', '_modmanager',
  ].map(keyOf),
);

const DOC_EXT = new Set(['.txt', '.md', '.pdf', '.jpg', '.jpeg', '.png', '.webp', '.gif', '.url', '.html', '.htm', '.rtf', '.docx']);

/** Tipo do mod a partir de um caminho instalado. */
function kindOf(rel) {
  const k = keyOf(rel);
  if (k.startsWith(keyOf(CET_MODS) + '/')) return 'cet';
  if (k.startsWith('red4ext/')) return 'red4ext';
  if (k.startsWith('r6/scripts/')) return 'redscript';
  if (k.startsWith('r6/tweaks/')) return 'tweak';
  if (k.startsWith('mods/')) return 'redmod';
  if (k.startsWith('archive/')) return 'archive';
  if (k.startsWith('bin/')) return 'bin';
  if (k.startsWith('engine/')) return 'engine';
  return 'outro';
}

/** Se `rel` está dentro de um contêiner, devolve "contêiner/subpasta" (ou null). */
function ownedDirCandidate(rel) {
  const k = keyOf(rel);
  for (const c of CONTAINERS) {
    const ck = keyOf(c);
    if (k.startsWith(ck + '/')) {
      const rest = toRel(rel).slice(c.length + 1).split('/');
      if (rest.length >= 2) return `${c}/${rest[0]}`;
    }
  }
  return null;
}

async function listDir(dir) {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Desce por pastas "embrulho" (uma única pasta e nenhum arquivo útil). */
async function unwrap(root) {
  let cur = root;
  let name = null;
  for (let i = 0; i < 5; i++) {
    const entries = await listDir(cur);
    const dirs = entries.filter((e) => e.isDirectory());
    const files = entries.filter((e) => e.isFile() && !DOC_EXT.has(path.extname(e.name).toLowerCase()));
    if (dirs.length === 1 && files.length === 0 && !KNOWN_TOP.includes(dirs[0].name.toLowerCase())) {
      cur = path.join(cur, dirs[0].name);
      name = dirs[0].name;
    } else break;
  }
  return { dir: cur, name };
}

/** Procura (até 3 níveis) a pasta que corresponde à raiz do jogo. */
async function findGameRoot(root) {
  const queue = [{ dir: root, depth: 0 }];
  while (queue.length) {
    const { dir, depth } = queue.shift();
    const entries = await listDir(dir);
    const names = entries.filter((e) => e.isDirectory()).map((e) => e.name.toLowerCase());
    const hits = names.filter((n) => KNOWN_TOP.includes(n));
    if (hits.length) {
      // "mods" sozinho só conta se parecer REDmod (subpasta com info.json).
      if (hits.length === 1 && hits[0] === 'mods') {
        const modsDir = entries.find((e) => e.name.toLowerCase() === 'mods');
        const subs = (await listDir(path.join(dir, modsDir.name))).filter((e) => e.isDirectory());
        let redmod = false;
        for (const s of subs) {
          if (await exists(path.join(dir, modsDir.name, s.name, 'info.json'))) redmod = true;
        }
        if (redmod) return dir;
      } else {
        return dir;
      }
    }
    if (depth < 3) {
      for (const e of entries) if (e.isDirectory()) queue.push({ dir: path.join(dir, e.name), depth: depth + 1 });
    }
  }
  return null;
}

/**
 * Analisa uma pasta extraída e devolve o plano de cópia:
 * { mappings: [{ src, rel }], ignored: [rel], method }
 */
async function detectLayout(stagingRoot, modName) {
  const unwrapped = await unwrap(stagingRoot);
  const root = unwrapped.dir;
  const safeName = sanitizeName(modName);
  // Nome da pasta original (ex.: zip com "MinhaPasta/init.lua") tem prioridade.
  const folderName = unwrapped.name ? sanitizeName(unwrapped.name) : safeName;
  const mappings = [];
  const ignored = [];

  const base = await findGameRoot(root);
  if (base) {
    const files = await walkFiles(base);
    for (const rel of files) {
      const top = rel.split('/')[0].toLowerCase();
      if (rel.includes('/') && KNOWN_TOP.includes(top)) {
        mappings.push({ src: path.join(base, rel), rel });
      } else {
        ignored.push(rel);
      }
    }
    return { mappings, ignored, method: 'raiz-do-jogo' };
  }

  // Sem estrutura de raiz: usa heurísticas por tipo de arquivo.
  const files = await walkFiles(root);
  const used = new Set();
  const take = (rel, dest) => {
    used.add(rel);
    mappings.push({ src: path.join(root, rel), rel: dest });
  };

  // 1) Mods de CET: pastas com init.lua
  const cetDirs = files.filter((f) => path.posix.basename(f).toLowerCase() === 'init.lua').map((f) => path.posix.dirname(f));
  for (const d of cetDirs) {
    const name = d === '.' ? folderName : path.posix.basename(d);
    for (const f of files) {
      if (used.has(f)) continue;
      const inside = d === '.' ? true : f.startsWith(d + '/');
      if (!inside) continue;
      const sub = d === '.' ? f : f.slice(d.length + 1);
      take(f, `${CET_MODS}/${name}/${sub}`);
    }
  }

  // 2) REDmod: pastas com info.json + archives/scripts/tweaks
  const redDirs = files
    .filter((f) => path.posix.basename(f).toLowerCase() === 'info.json')
    .map((f) => path.posix.dirname(f))
    .filter((d) => files.some((f) => /^(archives|scripts|tweaks|customsounds)\//i.test(d === '.' ? f : f.slice(d.length + 1)) && (d === '.' || f.startsWith(d + '/'))));
  for (const d of redDirs) {
    const name = d === '.' ? folderName : path.posix.basename(d);
    for (const f of files) {
      if (used.has(f)) continue;
      if (d !== '.' && !f.startsWith(d + '/')) continue;
      const sub = d === '.' ? f : f.slice(d.length + 1);
      take(f, `mods/${name}/${sub}`);
    }
  }

  // 3) Arquivos soltos por extensão
  for (const f of files) {
    if (used.has(f)) continue;
    const lower = f.toLowerCase();
    const baseName = path.posix.basename(f);
    if (lower.endsWith('.archive') || lower.endsWith('.xl')) {
      take(f, `archive/pc/mod/${baseName}`);
    } else if (lower.endsWith('.reds')) {
      take(f, `r6/scripts/${safeName}/${baseName}`);
    } else if (lower.endsWith('.yaml') || lower.endsWith('.yml') || lower.endsWith('.tweak')) {
      take(f, `r6/tweaks/${safeName}/${baseName}`);
    } else if (lower.endsWith('.dll')) {
      take(f, `red4ext/plugins/${safeName}/${baseName}`);
    } else {
      ignored.push(f);
    }
  }

  return { mappings, ignored, method: mappings.length ? 'heuristica' : 'nao-reconhecido' };
}

function sanitizeName(name) {
  return String(name || 'mod').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim() || 'mod';
}

/**
 * Lista "entradas" de mods presentes no jogo (para importar mods instalados à mão).
 * Cada entrada é uma subpasta de contêiner ou um arquivo solto em archive/pc/mod.
 */
async function scanGame(gameDir) {
  const entries = [];
  const add = async (rel, kind, isDir) => {
    const full = path.join(gameDir, rel);
    const files = isDir ? (await walkFiles(full)).map((f) => `${rel}/${f}`) : [rel];
    if (files.length) entries.push({ rel, kind, isDir, files });
  };

  for (const e of await listDir(path.join(gameDir, 'archive/pc/mod'))) {
    const rel = `archive/pc/mod/${e.name}`;
    if (e.isDirectory()) await add(rel, 'archive', true);
    else if (/\.(archive|xl)$/i.test(e.name)) await add(rel, 'archive', false);
  }
  const groups = [
    ['mods', 'redmod'],
    [CET_MODS, 'cet'],
    ['r6/scripts', 'redscript'],
    ['r6/tweaks', 'tweak'],
    ['red4ext/plugins', 'red4ext'],
  ];
  for (const [dir, kind] of groups) {
    for (const e of await listDir(path.join(gameDir, dir))) {
      const rel = `${dir}/${e.name}`;
      if (e.isDirectory()) await add(rel, kind, true);
      else if (e.isFile() && !/\.(log|txt|md)$/i.test(e.name)) await add(rel, kind, false);
    }
  }
  return entries;
}

module.exports = {
  CET_MODS,
  KNOWN_TOP,
  CONTAINERS,
  PROTECTED,
  kindOf,
  ownedDirCandidate,
  detectLayout,
  scanGame,
  sanitizeName,
};
