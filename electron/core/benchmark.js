// Histórico do benchmark do jogo: lê os summary.json que o Cyberpunk salva em
// Documentos e aponta o que mudou (mods e gráficos) entre um teste e outro.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');
const { diffMods } = require('./modHistory');

const defaultDir = (documents) => path.join(documents, 'CD Projekt Red', 'Cyberpunk 2077');

/** Campos que não são configuração gráfica: ficam fora da comparação. */
const NOT_SETTINGS = /^(gameVersion|benchmarkName|gpu|cpu|system|os|averageFps|minFps|maxFps|time|frameNumber|frames)/i;

function parse(json, file, mtime) {
  const d = json?.Data;
  if (!d || typeof d.averageFps !== 'number') return null;
  const settings = {};
  for (const [k, v] of Object.entries(d)) if (!NOT_SETTINGS.test(k) && ['string', 'number', 'boolean'].includes(typeof v)) settings[k] = v;
  return {
    id: path.basename(path.dirname(file)),
    dir: path.dirname(file),
    date: mtime.toISOString(),
    avg: d.averageFps,
    min: d.minFps ?? null,
    max: d.maxFps ?? null,
    gameVersion: d.gameVersion || null,
    gpu: d.gpuName || null,
    preset: d.presetLocalizedName || d.presetName || null,
    width: d.renderWidth || null,
    height: d.renderHeight || null,
    settings,
  };
}

/** Do mais novo para o mais antigo; `changes` compara com o teste anterior. */
async function listBenchmarks(dir, history) {
  const runs = [];
  for (const rel of await F.walkFiles(dir)) {
    if (path.posix.basename(rel).toLowerCase() !== 'summary.json') continue;
    const file = path.join(dir, rel);
    const st = await fsp.stat(file).catch(() => null);
    const run = st && parse(await F.readJson(file, null), file, st.mtime);
    if (run) runs.push(run);
  }
  runs.sort((a, b) => new Date(a.date) - new Date(b.date));
  let prev = null;
  for (const r of runs) {
    const mods = await history.activeAt(r.date);
    r.mods = mods ? mods.map((m) => m.name) : null;
    if (prev) {
      const keys = [...new Set([...Object.keys(prev.run.settings), ...Object.keys(r.settings)])];
      r.changes = {
        fps: r.avg - prev.run.avg,
        mods: mods && prev.mods ? diffMods(prev.mods, mods) : null,
        settings: keys.filter((k) => prev.run.settings[k] !== r.settings[k]).map((k) => ({ name: k, from: prev.run.settings[k] ?? null, to: r.settings[k] ?? null })),
      };
    }
    prev = { run: r, mods };
  }
  return runs.reverse();
}

module.exports = { defaultDir, listBenchmarks, parse };
