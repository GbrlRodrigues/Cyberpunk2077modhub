// Ajuda em crash: lê os logs do CET, RED4ext e redscript e o relatório de
// crash do jogo, mostrando só o que aconteceu desde a última sessão.
const fsp = require('fs').promises;
const path = require('path');
const os = require('os');
const F = require('./fsutil');

const MAX_LINES = 40;

function crashesDir() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'CD Projekt Red', 'Cyberpunk 2077', 'crashes');
}

/** Arquivos de log conhecidos, relativos à pasta do jogo. */
async function logFiles(gameDir) {
  const out = [];
  const add = (source, rel) => out.push({ source, rel });
  add('CET', 'bin/x64/plugins/cyber_engine_tweaks/cyber_engine_tweaks.log');
  const cetMods = path.join(gameDir, 'bin/x64/plugins/cyber_engine_tweaks/mods');
  for (const f of await F.walkFiles(cetMods)) if (f.toLowerCase().endsWith('.log')) add('CET', `bin/x64/plugins/cyber_engine_tweaks/mods/${f}`);
  for (const f of await F.walkFiles(path.join(gameDir, 'red4ext/logs'))) if (f.toLowerCase().endsWith('.log')) add('RED4ext', `red4ext/logs/${f}`);
  for (const f of await F.walkFiles(path.join(gameDir, 'r6/logs'))) if (f.toLowerCase().endsWith('.log')) add('redscript', `r6/logs/${f}`);
  return out;
}

const RE_ERROR = /\[(?:error|critical|fatal)\]|\b(?:ERROR|FATAL|CRITICAL)\b|exception|failed to|could not|unable to|stack traceback/i;
const RE_WARN = /\[(?:warn|warning)\]|\bWARN(?:ING)?\b/i;

/** Liga uma linha de log a um mod gerenciado (pelo nome ou pela pasta). */
function matchMod(line, mods) {
  const low = line.toLowerCase();
  for (const m of mods) {
    const tokens = new Set([m.name, m.nexus?.name, ...(m.ownedDirs || []).map((d) => path.posix.basename(d))].filter(Boolean));
    for (const t of tokens) {
      const tl = String(t).toLowerCase();
      if (tl.length >= 4 && low.includes(tl)) return { id: m.id, name: m.nexus?.name || m.name };
    }
  }
  return null;
}

/**
 * @param {string} gameDir
 * @param {object[]} mods
 * @param {{ lastSession?: string, previousSession?: string }} sessions
 */
async function diagnose(gameDir, mods, sessions = {}) {
  const since = sessions.lastSession ? new Date(sessions.lastSession).getTime() - 60_000 : 0;
  const sources = [];

  for (const { source, rel } of await logFiles(gameDir)) {
    const full = path.join(gameDir, rel);
    let stat;
    try {
      stat = await fsp.stat(full);
    } catch {
      continue;
    }
    if (since && stat.mtimeMs < since) continue;
    const text = await fsp.readFile(full, 'utf8').catch(() => '');
    const errors = [];
    let warnings = 0;
    for (const line of text.split(/\r?\n/)) {
      if (RE_ERROR.test(line)) {
        if (errors.length < MAX_LINES) errors.push({ text: line.trim().slice(0, 400), mod: matchMod(line, mods) });
      } else if (RE_WARN.test(line)) warnings++;
    }
    sources.push({ source, file: rel, modified: stat.mtime.toISOString(), errors, warnings });
  }

  // Relatório de crash do jogo criado depois do início da última sessão
  let crash = null;
  try {
    const dir = crashesDir();
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const st = await fsp.stat(path.join(dir, e.name));
      if (since && st.mtimeMs < since) continue;
      if (!crash || st.mtimeMs > new Date(crash.date).getTime()) crash = { path: path.join(dir, e.name), date: st.mtime.toISOString() };
    }
  } catch {
    /* pasta não existe: nenhum crash registrado */
  }

  // Mods instalados ou alterados logo antes da última sessão
  const prev = sessions.previousSession ? new Date(sessions.previousSession).getTime() : 0;
  const last = sessions.lastSession ? new Date(sessions.lastSession).getTime() : Date.now();
  const recentMods = mods
    .filter((m) => {
      const t = new Date(m.installedAt).getTime();
      return t > prev && t <= last;
    })
    .sort((a, b) => new Date(b.installedAt) - new Date(a.installedAt))
    .map((m) => ({ id: m.id, name: m.nexus?.name || m.name, installedAt: m.installedAt }));

  sources.sort((a, b) => b.errors.length - a.errors.length);
  return {
    since: sessions.lastSession || null,
    crash,
    recentMods,
    sources,
    totalErrors: sources.reduce((s, x) => s + x.errors.length, 0),
    crashesDir: crashesDir(),
  };
}

module.exports = { diagnose, crashesDir, logFiles };
