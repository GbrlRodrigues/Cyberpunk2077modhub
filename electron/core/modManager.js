// Núcleo do gerenciador: instala, liga/desliga e desinstala mods
// mantendo uma "pilha" por arquivo para resolver conflitos.
//
// Como funciona a pilha:
//  - Cada arquivo do jogo que algum mod tocou tem uma pilha de donos.
//  - O topo é quem está no jogo agora. As versões de baixo ficam guardadas
//    em <jogo>/_modmanager/layers/<dono>/<caminho>.
//  - "_base" é o arquivo que já existia antes (do jogo ou instalado à mão).
//  - Ao remover o topo, a camada de baixo volta para o lugar.
//
// Tudo que é movido fica dentro da pasta do jogo, então mover é instantâneo
// e não ocupa espaço extra.

const fsp = require('fs').promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const F = require('./fsutil');
const L = require('./layout');
const A = require('./archive');

const BASE = '_base';

class ModManager {
  /**
   * @param {object} opts
   * @param {string} opts.dataDir  pasta de dados do app (mods.json, imagens...)
   * @param {() => string} opts.getGameDir  devolve a pasta do jogo atual
   */
  constructor({ dataDir, getGameDir }) {
    this.dataDir = dataDir;
    this.getGameDir = getGameDir;
    this.state = null; // { mods: {}, stacks: {} }
    this.plans = new Map();
    this.queue = Promise.resolve();
  }

  // ---------- estado ----------

  get stateFile() {
    return path.join(this.dataDir, 'mods.json');
  }

  async load() {
    if (!this.state) {
      this.state = await F.readJson(this.stateFile, { mods: {}, stacks: {} });
      this.state.mods ||= {};
      this.state.stacks ||= {};
    }
    return this.state;
  }

  async save() {
    await F.writeJson(this.stateFile, this.state);
  }

  /** Garante que operações que mexem em arquivos rodem uma de cada vez. */
  run(fn) {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => {});
    return p;
  }

  game() {
    const g = this.getGameDir();
    if (!g) throw new Error('Pasta do jogo não configurada. Abra as Configurações.');
    return g;
  }

  mm(...parts) {
    return path.join(this.game(), '_modmanager', ...parts);
  }

  modDataDir(id) {
    return path.join(this.dataDir, 'mods', id);
  }

  async listMods() {
    await this.load();
    return Object.values(this.state.mods);
  }

  async getMod(id) {
    await this.load();
    return this.state.mods[id] || null;
  }

  async stats() {
    const mods = await this.listMods();
    return {
      count: mods.length,
      enabled: mods.filter((m) => m.enabled).length,
      size: mods.reduce((s, m) => s + (m.size || 0), 0),
    };
  }

  modName(owner) {
    if (owner === BASE) return 'Arquivo original / não gerenciado';
    return this.state.mods[owner]?.name || owner;
  }

  // ---------- pilha por arquivo ----------

  /** Coloca um arquivo no jogo, guardando o que estava lá. */
  async push(rel, owner, src, mode) {
    const key = F.keyOf(rel);
    const game = this.game();
    const gamePath = path.join(game, rel);
    let stack = this.state.stacks[key];

    if (await F.exists(gamePath)) {
      if (!stack || !stack.length) stack = [{ owner: BASE }];
      const top = stack[stack.length - 1].owner;
      await F.moveFile(gamePath, this.mm('layers', top, rel));
    } else if (!stack) {
      stack = [];
    }

    if (mode === 'copy') await F.copyFile(src, gamePath);
    else await F.moveFile(src, gamePath);

    stack.push({ owner, rel });
    this.state.stacks[key] = stack;
  }

  /**
   * Retira um arquivo de um dono.
   * dispose: 'delete' ou caminho absoluto para onde mover o arquivo do dono.
   */
  async pull(rel, owner, dispose) {
    const key = F.keyOf(rel);
    const stack = this.state.stacks[key];
    const gamePath = path.join(this.game(), rel);
    const disposeFile = async (p) => {
      if (!(await F.exists(p))) return;
      if (dispose === 'delete') await fsp.rm(p, { force: true });
      else await F.moveFile(p, dispose);
    };

    if (!stack) {
      await disposeFile(gamePath);
      return;
    }
    let idx = -1;
    for (let i = stack.length - 1; i >= 0; i--) if (stack[i].owner === owner) { idx = i; break; }
    if (idx === -1) return;

    if (idx === stack.length - 1) {
      await disposeFile(gamePath);
      stack.pop();
      if (stack.length) {
        const below = stack[stack.length - 1].owner;
        const layer = this.mm('layers', below, rel);
        if (await F.exists(layer)) await F.moveFile(layer, gamePath);
      }
    } else {
      await disposeFile(this.mm('layers', owner, rel));
      stack.splice(idx, 1);
    }

    if (!stack.length || (stack.length === 1 && stack[0].owner === BASE)) delete this.state.stacks[key];
    else this.state.stacks[key] = stack;
  }

  /** Quem está no topo de um arquivo (ou BASE se existe sem dono, ou null). */
  async ownerOf(rel) {
    const stack = this.state.stacks[F.keyOf(rel)];
    if (stack && stack.length) return stack[stack.length - 1].owner;
    return (await F.exists(path.join(this.game(), rel))) ? BASE : null;
  }

  async conflictsFor(rels, selfId) {
    const byOwner = new Map();
    for (const rel of rels) {
      const owner = await this.ownerOf(rel);
      if (!owner || owner === selfId) continue;
      if (!byOwner.has(owner)) byOwner.set(owner, []);
      byOwner.get(owner).push(rel);
    }
    return [...byOwner.entries()].map(([owner, files]) => ({ owner, name: this.modName(owner), files }));
  }

  /** Pastas de contêiner que têm arquivos rastreados de outro mod. */
  dirUsedByOthers(dirRel, selfId) {
    const prefix = F.keyOf(dirRel) + '/';
    for (const [key, stack] of Object.entries(this.state.stacks)) {
      if (key.startsWith(prefix) && stack.some((s) => s.owner !== selfId && s.owner !== BASE)) return true;
    }
    return false;
  }

  async cleanupDirs(rels, ownedDirs = []) {
    for (const d of ownedDirs) await F.removeEmptyTree(path.join(this.game(), d));
    const dirs = new Set(rels.map((r) => path.posix.dirname(r)));
    const sorted = [...dirs].sort((a, b) => b.length - a.length);
    for (const d of sorted) await F.removeEmptyParents(this.game(), d, L.PROTECTED);
  }

  // ---------- instalação ----------

  /**
   * Etapa 1: extrai e analisa. Não mexe no jogo.
   * Devolve um plano com conflitos para a interface confirmar.
   */
  async prepareInstall(source, onProgress = () => {}) {
    await this.load();
    this.game();
    const stat = await fsp.stat(source);
    const isDir = stat.isDirectory();
    if (!isDir && !A.isArchive(source)) {
      throw new Error('Formato não suportado. Use .zip, .7z, .rar ou uma pasta.');
    }

    const parsed = A.parseNexusFilename(source);
    const name = isDir ? path.basename(source) : parsed.name;
    const planId = crypto.randomUUID();
    let staging = source;
    let tmp = null;

    if (!isDir) {
      tmp = path.join(os.tmpdir(), 'cp2077-modhub', planId);
      onProgress({ stage: 'extraindo', percent: 0 });
      await A.extract(source, tmp, (p) => onProgress({ stage: 'extraindo', percent: p }));
      staging = tmp;
    }

    onProgress({ stage: 'analisando' });
    const layout = await L.detectLayout(staging, name);
    if (!layout.mappings.length) {
      if (tmp) await fsp.rm(tmp, { recursive: true, force: true });
      throw new Error('Não reconheci a estrutura deste mod. Nenhum arquivo foi instalado.');
    }

    const rels = layout.mappings.map((m) => m.rel);
    const conflicts = await this.conflictsFor(rels, null);
    let size = 0;
    for (const m of layout.mappings) size += await F.fileSize(m.src);

    let md5 = null;
    if (!isDir) md5 = await A.md5File(source);

    const plan = {
      planId,
      name,
      source,
      sourceType: isDir ? 'pasta' : 'arquivo',
      nexusIdFromName: isDir ? null : parsed.nexusId,
      md5,
      tmp,
      mappings: layout.mappings,
      ignored: layout.ignored,
      method: layout.method,
      size,
      conflicts,
    };
    this.plans.set(planId, plan);
    return this.publicPlan(plan);
  }

  publicPlan(plan) {
    return {
      planId: plan.planId,
      name: plan.name,
      fileCount: plan.mappings.length,
      files: plan.mappings.map((m) => m.rel),
      ignored: plan.ignored,
      method: plan.method,
      size: plan.size,
      conflicts: plan.conflicts,
      nexusIdFromName: plan.nexusIdFromName,
    };
  }

  /** Etapa 2: copia os arquivos para o jogo e registra o mod. */
  async commitInstall(planId) {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error('Plano de instalação não encontrado (talvez já cancelado).');
    this.plans.delete(planId);
    await this.load();

    const id = crypto.randomUUID();
    const game = this.game();

    // Pastas de contêiner que o mod vai criar (para limpeza na desinstalação).
    const ownedDirs = new Set();
    for (const m of plan.mappings) {
      const cand = L.ownedDirCandidate(m.rel);
      if (cand && !(await F.exists(path.join(game, cand)))) ownedDirs.add(cand);
    }

    const mod = {
      id,
      name: plan.name,
      source: plan.sourceType,
      sourceFile: path.basename(plan.source),
      md5: plan.md5,
      installedAt: new Date().toISOString(),
      enabled: true,
      files: plan.mappings.map((m) => m.rel),
      ownedDirs: [...ownedDirs],
      kinds: [...new Set(plan.mappings.map((m) => L.kindOf(m.rel)))],
      size: plan.size,
      nexus: plan.nexusIdFromName ? { modId: plan.nexusIdFromName, status: 'pendente' } : null,
      commands: [],
      notes: '',
    };
    this.state.mods[id] = mod;

    try {
      for (const m of plan.mappings) {
        await this.push(m.rel, id, m.src, plan.tmp ? 'move' : 'copy');
      }
    } catch (err) {
      // Desfaz o que já entrou para não deixar o jogo pela metade.
      await this.save();
      await this.uninstallNow(id).catch(() => {});
      throw err;
    } finally {
      if (plan.tmp) await fsp.rm(plan.tmp, { recursive: true, force: true });
    }

    await this.save();
    return mod;
  }

  async cancelInstall(planId) {
    const plan = this.plans.get(planId);
    this.plans.delete(planId);
    if (plan?.tmp) await fsp.rm(plan.tmp, { recursive: true, force: true });
  }

  // ---------- liga / desliga ----------

  async disable(id) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    if (!mod.enabled) return mod;
    const game = this.game();

    for (const rel of mod.files) await this.pull(rel, id, this.mm('disabled', id, rel));

    // Resíduos criados pelo mod (configs, logs) vão junto, para voltar ao religar.
    for (const dir of mod.ownedDirs) {
      if (this.dirUsedByOthers(dir, id)) continue;
      for (const f of await F.walkFiles(path.join(game, dir))) {
        const rel = `${dir}/${f}`;
        if (this.state.stacks[F.keyOf(rel)]) continue;
        await F.moveFile(path.join(game, rel), this.mm('disabled', id, rel));
      }
    }

    await this.cleanupDirs([...mod.files, ...mod.ownedDirs.map((d) => `${d}/x`)], mod.ownedDirs);
    mod.enabled = false;
    await this.save();
    return mod;
  }

  async enableConflicts(id) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    return this.conflictsFor(mod.files, id);
  }

  async enable(id) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    if (mod.enabled) return mod;
    const game = this.game();
    const store = this.mm('disabled', id);

    for (const rel of mod.files) {
      const src = path.join(store, rel);
      if (await F.exists(src)) await this.push(rel, id, src, 'move');
    }
    // Resíduos guardados voltam para o lugar.
    for (const rel of await F.walkFiles(store)) {
      const dest = path.join(game, rel);
      if (!(await F.exists(dest))) await F.moveFile(path.join(store, rel), dest);
    }
    await fsp.rm(store, { recursive: true, force: true });

    mod.enabled = true;
    await this.save();
    return mod;
  }

  // ---------- desinstalação ----------

  async uninstall(id) {
    return this.uninstallNow(id);
  }

  async uninstallNow(id) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    const game = this.game();

    if (mod.enabled) {
      for (const rel of mod.files) await this.pull(rel, id, 'delete');
      // Apaga as pastas que o mod criou, inclusive arquivos gerados em jogo.
      for (const dir of mod.ownedDirs) {
        if (this.dirUsedByOthers(dir, id)) continue;
        const full = path.join(game, dir);
        for (const f of await F.walkFiles(full)) {
          const rel = `${dir}/${f}`;
          if (!this.state.stacks[F.keyOf(rel)]) await fsp.rm(path.join(game, rel), { force: true });
        }
      }
    } else {
      // Desligado: os arquivos dele estão só no depósito; os de baixo já estão no jogo.
      for (const rel of mod.files) {
        const stack = this.state.stacks[F.keyOf(rel)];
        if (stack && stack.some((s) => s.owner === id)) await this.pull(rel, id, 'delete');
      }
    }

    await fsp.rm(this.mm('disabled', id), { recursive: true, force: true });
    await fsp.rm(this.mm('layers', id), { recursive: true, force: true });
    await this.cleanupDirs([...mod.files, ...mod.ownedDirs.map((d) => `${d}/x`)], mod.ownedDirs);

    await F.removeEmptyTree(this.mm());

    delete this.state.mods[id];
    await this.save();
    await fsp.rm(this.modDataDir(id), { recursive: true, force: true });
    return true;
  }

  // ---------- mods instalados à mão ----------

  /** Entradas no jogo que nenhum mod gerenciado reivindica. */
  async scanUnmanaged() {
    await this.load();
    const game = this.game();
    const entries = await L.scanGame(game);
    return entries
      .filter((e) => !e.files.some((f) => this.state.stacks[F.keyOf(f)]))
      .map((e) => ({ ...e, name: L.sanitizeName(path.posix.basename(e.rel).replace(/\.(archive|xl)$/i, '')) }));
  }

  /** Passa a gerenciar entradas encontradas pelo scan. */
  async adopt(entries) {
    await this.load();
    const game = this.game();
    const created = [];
    for (const e of entries) {
      const id = crypto.randomUUID();
      let size = 0;
      for (const f of e.files) size += await F.fileSize(path.join(game, f));
      for (const f of e.files) this.state.stacks[F.keyOf(f)] = [{ owner: id, rel: f }];
      const mod = {
        id,
        name: e.name,
        source: 'importado',
        sourceFile: null,
        md5: null,
        installedAt: new Date().toISOString(),
        enabled: true,
        files: e.files,
        ownedDirs: e.isDir && L.ownedDirCandidate(`${e.rel}/x`) === e.rel ? [e.rel] : [],
        kinds: [e.kind],
        size,
        nexus: null,
        commands: [],
        notes: '',
      };
      this.state.mods[id] = mod;
      created.push(mod);
    }
    await this.save();
    return created;
  }

  async updateMod(id, patch) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    const allowed = ['name', 'nexus', 'commands', 'notes', 'category'];
    for (const k of allowed) if (k in patch) mod[k] = patch[k];
    await this.save();
    return mod;
  }
}

module.exports = { ModManager, BASE };
