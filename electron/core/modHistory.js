// Histórico de quais mods estavam ligados. Cada mudança grava uma "foto" com
// data; assim dá para saber os mods ativos quando um save ou benchmark foi
// feito, mesmo que o ModHub estivesse fechado naquela hora.
const F = require('./fsutil');

const MAX = 2000;

const entryOf = (m) => ({ name: m.nexus?.name || m.name, file: m.name, nexusId: Number(m.nexus?.modId) || null });

/** O mesmo mod pode ter sido vinculado ao Nexus ou renomeado depois. */
function same(a, b) {
  if (a.nexusId && b.nexusId) return a.nexusId === b.nexusId;
  const names = [b.name, b.file].filter(Boolean).map((x) => x.toLowerCase());
  return [a.name, a.file].filter(Boolean).some((x) => names.includes(x.toLowerCase()));
}

const signature = (list) => list.map((m) => m.nexusId || m.file.toLowerCase()).sort().join('|');

class ModHistory {
  constructor(file) {
    this.file = file;
    this.items = null;
    this.queue = Promise.resolve();
  }

  async load() {
    if (!this.items) this.items = await F.readJson(this.file, []);
    return this.items;
  }

  /** Grava uma foto se o conjunto de mods ligados mudou. */
  record(mods, at = new Date()) {
    this.queue = this.queue
      .then(async () => {
        const items = await this.load();
        const active = mods.filter((m) => m.enabled).map(entryOf);
        const last = items[items.length - 1];
        if (last && signature(last.mods) === signature(active)) return;
        items.push({ at: at.toISOString(), mods: active });
        if (items.length > MAX) items.splice(0, items.length - MAX);
        await F.writeJson(this.file, items);
      })
      .catch(() => {});
    return this.queue;
  }

  /** Mods ligados numa data, ou null se for antes do histórico começar. */
  async activeAt(date) {
    const t = new Date(date).getTime();
    let found = null;
    for (const s of await this.load()) {
      if (new Date(s.at).getTime() > t) break;
      found = s.mods;
    }
    return found;
  }
}

/** Diferença entre duas listas de mods. */
function diffMods(before, after) {
  return {
    added: after.filter((a) => !before.some((b) => same(a, b))).map((m) => m.name),
    removed: before.filter((b) => !after.some((a) => same(a, b))).map((m) => m.name),
  };
}

module.exports = { ModHistory, diffMods, same, entryOf };
