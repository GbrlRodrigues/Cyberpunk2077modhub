// Lista os saves do jogo com miniatura e informações, e compara os mods ativos
// na época do save com os de agora.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');
const { diffMods, entryOf, same } = require('./modHistory');

const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v)));
/** Chaves internas do jogo (LocKey, nomes_com_underline) não são texto para mostrar. */
const readable = (s) => (typeof s === 'string' && s.trim() && !/^(LocKey|#|\w+_\w+)/i.test(s.trim()) ? s.trim() : null);

function typeOf(folder) {
  const m = folder.match(/^(Manual|Auto|Quick|PointOfNoReturn|EndGame)Save/i);
  return m ? m[1].toLowerCase() : 'outro';
}

async function readSave(savesDir, folder) {
  const dir = path.join(savesDir, folder);
  const dat = await fsp.stat(path.join(dir, 'sav.dat')).catch(() => null);
  if (!dat) return null;
  const raw = await F.readJson(path.join(dir, 'metadata.9.json'), null);
  const meta = raw?.Data?.metadata || {};
  const custom = await fsp.readFile(path.join(dir, 'NamedSave.txt'), 'utf8').catch(() => '');
  return {
    folder,
    type: typeOf(folder),
    name: custom.split(/\r?\n/)[0].trim() || null,
    date: dat.mtime.toISOString(),
    size: dat.size,
    level: num(meta.level),
    streetCred: num(meta.streetCred),
    playTime: num(meta.playthroughTime ?? meta.playTime),
    lifePath: readable(meta.lifePath),
    difficulty: readable(meta.difficulty),
    quest: readable(meta.trackedQuestEntry) || readable(meta.trackedQuest),
    gameVersion: readable(String(meta.buildPatch || '')),
    hasMeta: !!raw,
    screenshot: await F.exists(path.join(dir, 'screenshot.png')),
  };
}

/** Todos os saves, do mais novo para o mais antigo. */
async function listSaves(savesDir, mods, history) {
  let entries;
  try {
    entries = await fsp.readdir(savesDir, { withFileTypes: true });
  } catch {
    return [];
  }
  const now = mods.map((m) => ({ ...entryOf(m), enabled: m.enabled }));
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const save = await readSave(savesDir, e.name).catch(() => null);
    if (!save) continue;
    const then = await history.activeAt(save.date);
    if (then) {
      save.mods = then.map((m) => m.name);
      save.missing = then
        .filter((m) => !now.some((n) => n.enabled && same(n, m)))
        .map((m) => ({ name: m.name, state: now.some((n) => same(n, m)) ? 'desligado' : 'removido' }));
      save.added = diffMods(then, now.filter((n) => n.enabled)).added;
    } else {
      save.mods = null; // antes do ModHub começar a anotar
      save.missing = [];
      save.added = [];
    }
    out.push(save);
  }
  return out.sort((a, b) => new Date(b.date) - new Date(a.date));
}

module.exports = { listSaves, readSave, typeOf };
