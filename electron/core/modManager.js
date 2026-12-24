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

const { existsSync, promises: fsp } = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const F = require('./fsutil');
const L = require('./layout');
const A = require('./archive');
const Fomod = require('./fomod');
const R = require('./replicate');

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

  /**
   * A pasta tem arquivos rastreados de outro mod? Ignora contêineres aninhados
   * (ex.: os mods dentro da pasta do CET não contam como "da pasta do CET").
   */
  dirUsedByOthers(dirRel, selfId, ignore = new Set()) {
    const prefix = F.keyOf(dirRel) + '/';
    for (const [key, stack] of Object.entries(this.state.stacks)) {
      if (!key.startsWith(prefix) || L.inNestedContainer(key, dirRel)) continue;
      if (stack.some((s) => s.owner !== selfId && s.owner !== BASE && !ignore.has(s.owner))) return true;
    }
    return false;
  }

  /** Arquivos não rastreados (configs, logs) dentro de uma pasta do mod. */
  async leftovers(dir) {
    const out = [];
    for (const f of await F.walkFiles(path.join(this.game(), dir))) {
      const rel = `${dir}/${f}`;
      if (L.inNestedContainer(rel, dir) || this.state.stacks[F.keyOf(rel)]) continue;
      out.push(rel);
    }
    return out;
  }

  async sameFile(a, b) {
    const [sa, sb] = await Promise.all([F.fileSize(a), F.fileSize(b)]);
    if (sa !== sb) return false;
    if (!(await F.exists(b))) return false;
    const [ha, hb] = await Promise.all([A.md5File(a), A.md5File(b)]);
    return ha === hb;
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
  async prepareInstall(source, onProgress = () => {}, nexus = null, spec = null) {
    await this.load();
    this.game();
    const stat = await fsp.stat(source);
    const isDir = stat.isDirectory();
    if (!isDir && !A.isArchive(source)) {
      throw new Error('Formato não suportado. Use .zip, .7z, .rar ou uma pasta.');
    }

    const parsed = A.parseNexusFilename(source);
    const name = spec?.name ? L.sanitizeName(spec.name) : isDir ? path.basename(source) : parsed.name;
    const planId = crypto.randomUUID();
    let staging = source;
    let tmp = null;

    if (!isDir) {
      tmp = path.join(os.tmpdir(), 'cp2077-modhub', planId);
      onProgress({ stage: 'extraindo', percent: 0 });
      staging = path.join(tmp, 'zip');
      await A.extract(source, staging, (p) => onProgress({ stage: 'extraindo', percent: p })).catch(async (err) => {
        await fsp.rm(tmp, { recursive: true, force: true });
        throw err;
      });
    }

    onProgress({ stage: 'analisando' });
    // Zips com opções (FOMOD) ou com a lista de arquivos definida por uma coleção.
    const notes = [];
    let copies = null;
    if (spec?.hashes?.length) {
      const r = await R.pickByHash(staging, spec.hashes);
      copies = r.copies;
      if (r.missing.length) notes.push({ kind: 'missing', files: r.missing });
    } else {
      const fomod = await Fomod.find(staging);
      if (fomod) {
        const game = this.game();
        const r = Fomod.resolve(fomod, spec?.choices, (rel) => existsSync(path.join(game, rel)));
        if (r.copies.length) copies = r.copies;
        if (r.defaulted) notes.push({ kind: 'defaults' });
      }
    }
    if (copies || (spec?.patches && !tmp)) {
      tmp ||= path.join(os.tmpdir(), 'cp2077-modhub', planId);
      copies ||= (await F.walkFiles(staging)).map((rel) => ({ src: path.join(staging, rel), rel }));
      // Nunca vincula arquivos de uma pasta do usuário: a instalação move o que está aqui.
      if (isDir) for (const c of copies) await F.copyFile(c.src, path.join(tmp, 'sel', c.rel));
      else await R.stage(copies, path.join(tmp, 'sel'));
      staging = path.join(tmp, 'sel');
    }
    const layout = await L.detectLayout(staging, name);
    if (spec?.patches) {
      const failed = await R.applyPatches(layout.mappings, spec.patches, spec.patchDir);
      if (failed.length) notes.push({ kind: 'patches', files: failed });
    }
    if (!layout.mappings.length) {
      if (tmp) await fsp.rm(tmp, { recursive: true, force: true });
      throw new Error('Não reconheci a estrutura deste mod. Nenhum arquivo foi instalado.');
    }

    // Versão nova de um mod que já existe? (mesmo ID do Nexus, ou mesmo nome)
    // Vindo do Nexus, `nexus.pick` decide entre os arquivos da mesma página.
    const sameName = (m) => !isDir && m.source === 'arquivo' && m.name.toLowerCase() === name.toLowerCase();
    const all = Object.values(this.state.mods);
    let existing;
    if (nexus) {
      const same = all.filter((m) => Number(m.nexus?.modId) === Number(nexus.modId));
      const picked = nexus.pick(same.map((m) => ({ id: m.id, fileId: m.nexusFile?.id, sourceFile: m.sourceFile })));
      existing = same.find((m) => m.id === picked) || all.find((m) => !m.nexus?.modId && sameName(m));
    } else {
      existing = all.find((m) => (parsed.nexusId && Number(m.nexus?.modId) === Number(parsed.nexusId)) || sameName(m));
    }
    const replaces = existing ? { id: existing.id, name: existing.nexus?.name || existing.name } : null;

    // Arquivos idênticos que já estão no jogo (instalados à mão ou importados)
    // são assumidos por este mod, sem copiar nada.
    const game = this.game();
    const absorb = [];
    const toInstall = [];
    for (const m of layout.mappings) {
      const owner = await this.ownerOf(m.rel);
      const adoptable = owner === BASE || this.state.mods[owner]?.source === 'importado';
      if (adoptable && (await this.sameFile(m.src, path.join(game, m.rel)))) absorb.push({ rel: m.rel, owner });
      else toInstall.push(m.rel);
    }
    const conflicts = await this.conflictsFor(toInstall, replaces?.id || null);
    let size = 0;
    for (const m of layout.mappings) size += await F.fileSize(m.src);

    let md5 = null;
    if (!isDir) md5 = await A.md5File(source);

    const plan = {
      planId,
      name,
      source,
      sourceType: isDir ? 'pasta' : 'arquivo',
      nexusIdFromName: nexus ? nexus.modId : isDir ? null : parsed.nexusId,
      nexusFile: nexus?.file || null,
      md5,
      tmp,
      mappings: layout.mappings,
      ignored: layout.ignored,
      method: layout.method,
      notes,
      size,
      conflicts,
      absorb,
      replaces,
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
      notes: plan.notes,
      size: plan.size,
      conflicts: plan.conflicts,
      absorb: this.absorbSummary(plan.absorb),
      replaces: plan.replaces,
      nexusIdFromName: plan.nexusIdFromName,
    };
  }

  absorbSummary(absorb) {
    const byOwner = new Map();
    for (const a of absorb) byOwner.set(a.owner, (byOwner.get(a.owner) || 0) + 1);
    return {
      count: absorb.length,
      mods: [...byOwner.entries()]
        .filter(([o]) => o !== BASE)
        .map(([owner, count]) => ({ owner, name: this.modName(owner), count })),
      handInstalled: byOwner.get(BASE) || 0,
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

    // Atualização no lugar: remove a versão antiga (guardando notas, comandos e capa).
    let old = null;
    if (plan.replaces && this.state.mods[plan.replaces.id]) {
      old = { ...this.state.mods[plan.replaces.id] };
      await this.uninstallNow(plan.replaces.id, { keepData: true });
      plan.absorb = plan.absorb.filter((a) => a.owner !== plan.replaces.id);
    }

    // Pastas candidatas a "do mod" (para limpar resíduos na desinstalação).
    const candidates = new Map();
    for (const m of plan.mappings) {
      const cand = L.ownedDirCandidate(m.rel);
      if (cand && !candidates.has(cand)) candidates.set(cand, await F.exists(path.join(game, cand)));
    }
    const absorbed = new Map(plan.absorb.map((a) => [F.keyOf(a.rel), a.owner]));

    const mod = {
      id,
      name: plan.name,
      source: plan.sourceType,
      sourceFile: path.basename(plan.source),
      md5: plan.md5,
      installedAt: new Date().toISOString(),
      enabled: true,
      files: plan.mappings.map((m) => m.rel),
      ownedDirs: [],
      kinds: L.kindsOf(plan.mappings.map((m) => m.rel)),
      size: plan.size,
      nexus: plan.nexusIdFromName ? { modId: plan.nexusIdFromName, status: 'pendente' } : null,
      nexusFile: plan.nexusFile,
      commands: [],
      notes: '',
    };
    if (old) {
      mod.commands = old.commands || [];
      mod.notes = old.notes || '';
      if (old.nexus?.status === 'ok') mod.nexus = { ...old.nexus, needsRefresh: true };
      mod.replaced = { name: old.nexus?.name || old.name, version: old.installedVersion || old.nexus?.version || null };
      const from = this.modDataDir(old.id);
      if (await F.exists(from)) {
        await F.ensureDir(path.dirname(this.modDataDir(id)));
        await fsp.rename(from, this.modDataDir(id));
      }
    }
    this.state.mods[id] = mod;

    try {
      for (const m of plan.mappings) {
        const key = F.keyOf(m.rel);
        if (absorbed.has(key)) {
          // Já está no jogo e é idêntico: só muda o dono.
          const st = this.state.stacks[key];
          if (st && st.length) st[st.length - 1] = { owner: id, rel: m.rel };
          else this.state.stacks[key] = [{ owner: id, rel: m.rel }];
        } else {
          await this.push(m.rel, id, m.src, plan.tmp ? 'move' : 'copy');
        }
      }
    } catch (err) {
      // Desfaz o que já entrou para não deixar o jogo pela metade.
      await this.save();
      await this.uninstallNow(id).catch(() => {});
      throw err;
    } finally {
      if (plan.tmp) await fsp.rm(plan.tmp, { recursive: true, force: true });
    }

    // Uma pasta é "do mod" se ele a criou, ou se ninguém mais tem arquivos nela
    // e ele não substituiu arquivos soltos que já estavam lá.
    // Mods importados que este zip está assumindo não contam como "outros".
    const absorbing = new Set(plan.absorb.map((a) => a.owner).filter((o) => o !== BASE));
    for (const [cand, existed] of candidates) {
      const prefix = F.keyOf(cand) + '/';
      const overBase = plan.conflicts.some((c) => c.owner === BASE && c.files.some((f) => F.keyOf(f).startsWith(prefix)));
      if (!existed || (!overBase && !this.dirUsedByOthers(cand, id, absorbing))) mod.ownedDirs.push(cand);
    }

    mod.mergedFrom = await this.absorbImported(plan.absorb, mod);
    await this.save();
    return mod;
  }

  /** Tira dos mods importados os arquivos assumidos; os que ficarem vazios somem. */
  async absorbImported(absorb, mod) {
    const keys = new Set(absorb.map((a) => F.keyOf(a.rel)));
    const owners = new Set(absorb.map((a) => a.owner).filter((o) => o !== BASE));
    const merged = [];
    for (const owner of owners) {
      const other = this.state.mods[owner];
      if (!other) continue;
      merged.push(other.name);
      other.files = other.files.filter((f) => !keys.has(F.keyOf(f)));
      // Configs e logs dentro das pastas do mod novo passam a ser resíduos dele.
      const inOwned = (f) => mod.ownedDirs.some((d) => F.keyOf(f).startsWith(F.keyOf(d) + '/') && !L.inNestedContainer(f, d));
      for (const f of other.files.filter(inOwned)) delete this.state.stacks[F.keyOf(f)];
      other.files = other.files.filter((f) => !inOwned(f));
      if (other.files.length) {
        let size = 0;
        for (const f of other.files) size += await F.fileSize(path.join(this.game(), f));
        other.size = size;
        other.ownedDirs = other.ownedDirs.filter((d) => !mod.ownedDirs.includes(d));
        continue;
      }
      // Herda o vínculo com o Nexus e as anotações, se o novo não tiver.
      if (other.nexus?.status === 'ok' && mod.nexus?.status !== 'ok') {
        mod.nexus = other.nexus;
        const from = this.modDataDir(owner);
        if (await F.exists(from)) {
          await fsp.rm(this.modDataDir(mod.id), { recursive: true, force: true });
          await F.ensureDir(path.dirname(this.modDataDir(mod.id)));
          await fsp.rename(from, this.modDataDir(mod.id));
        }
      }
      if (other.notes && !mod.notes) mod.notes = other.notes;
      delete this.state.mods[owner];
      await fsp.rm(this.modDataDir(owner), { recursive: true, force: true });
    }
    return merged;
  }

  async cancelInstall(planId) {
    const plan = this.plans.get(planId);
    this.plans.delete(planId);
    if (plan?.tmp) await fsp.rm(plan.tmp, { recursive: true, force: true });
  }

  // ---------- ordem dos conflitos ----------

  /**
   * Reordena quem ganha entre estes mods (o último da lista ganha), sem mexer
   * na posição de mods de fora. losers: Map<modId, Set<chave de arquivo>> com
   * arquivos em que o mod deve perder dos outros da lista.
   */
  async reorder(ids, losers = new Map()) {
    await this.load();
    const rank = new Map(ids.map((id, i) => [id, i]));
    let changed = 0;
    for (const [key, stack] of Object.entries(this.state.stacks)) {
      const slots = stack.map((s, i) => (rank.has(s.owner) ? i : -1)).filter((i) => i >= 0);
      if (slots.length < 2) continue;
      const loses = (s) => (losers.get(s.owner)?.has(key) ? 0 : 1);
      const sorted = slots.map((i) => stack[i]).sort((a, b) => loses(a) - loses(b) || rank.get(a.owner) - rank.get(b.owner));
      const next = [...stack];
      slots.forEach((slot, i) => (next[slot] = sorted[i]));
      const [oldTop, newTop] = [stack[stack.length - 1], next[next.length - 1]];
      if (next.every((s, i) => s === stack[i])) continue;
      if (oldTop !== newTop) {
        const gamePath = path.join(this.game(), oldTop.rel);
        const layer = this.mm('layers', newTop.owner, newTop.rel);
        if (!(await F.exists(layer))) continue;
        await F.moveFile(gamePath, this.mm('layers', oldTop.owner, oldTop.rel));
        await F.moveFile(layer, path.join(this.game(), newTop.rel));
      }
      this.state.stacks[key] = next;
      changed++;
    }
    if (changed) await this.save();
    return changed;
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
      for (const rel of await this.leftovers(dir)) {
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

  async uninstallNow(id, { keepData = false } = {}) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    const game = this.game();

    if (mod.enabled) {
      for (const rel of mod.files) await this.pull(rel, id, 'delete');
      // Apaga as pastas que o mod criou, inclusive arquivos gerados em jogo.
      for (const dir of mod.ownedDirs) {
        if (this.dirUsedByOthers(dir, id)) continue;
        for (const rel of await this.leftovers(dir)) await fsp.rm(path.join(game, rel), { force: true });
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
    for (const d of L.MOD_ONLY_DIRS) await F.removeIfNoFiles(path.join(game, d));

    delete this.state.mods[id];
    await this.save();
    if (!keepData) await fsp.rm(this.modDataDir(id), { recursive: true, force: true });
    return true;
  }

  // ---------- mods instalados à mão ----------

  /** Mods na pasta do jogo que o ModHub ainda não gerencia (já agrupados). */
  async scanUnmanaged() {
    await this.load();
    const entries = await L.scanGame(this.game());
    return entries
      .map((e) => ({ ...e, files: e.files.filter((f) => !this.state.stacks[F.keyOf(f)]) }))
      .filter((e) => e.files.length);
  }

  /** Passa a gerenciar entradas encontradas pelo scan (cada uma vira um mod). */
  async adopt(entries) {
    await this.load();
    const game = this.game();
    const created = [];
    for (const e of entries) {
      const id = crypto.randomUUID();
      const files = e.files.filter((f) => !this.state.stacks[F.keyOf(f)]);
      if (!files.length) continue;
      let size = 0;
      for (const f of files) size += await F.fileSize(path.join(game, f));
      for (const f of files) this.state.stacks[F.keyOf(f)] = [{ owner: id, rel: f }];
      const mod = {
        id,
        name: L.sanitizeName(e.name),
        source: 'importado',
        sourceFile: null,
        md5: null,
        installedAt: new Date().toISOString(),
        enabled: true,
        files,
        ownedDirs: (e.ownedDirs || []).filter((d) => !this.dirUsedByOthers(d, id)),
        kinds: e.kinds?.length ? e.kinds : L.kindsOf(files),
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

  /**
   * Para de gerenciar um mod importado SEM apagar nada do jogo.
   * Os arquivos voltam a ser "instalados à mão".
   */
  async forget(id) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    if (mod.source !== 'importado') throw new Error('Só mods importados podem deixar de ser gerenciados sem desinstalar.');
    if (!mod.enabled) throw new Error('Ligue o mod antes de deixar de gerenciá-lo.');
    for (const rel of mod.files) {
      const key = F.keyOf(rel);
      const st = this.state.stacks[key];
      if (!st) continue;
      const idx = st.findIndex((x) => x.owner === id);
      if (idx === -1) continue;
      if (idx !== st.length - 1) {
        const layer = this.mm('layers', id, rel);
        if (await F.exists(layer)) await F.moveFile(layer, this.mm('layers', BASE, rel));
      }
      st[idx] = { owner: BASE, rel };
      if (st.every((x) => x.owner === BASE)) delete this.state.stacks[key];
    }
    await F.removeEmptyTree(this.mm());
    delete this.state.mods[id];
    await this.save();
    await fsp.rm(this.modDataDir(id), { recursive: true, force: true });
    return true;
  }

  async updateMod(id, patch) {
    await this.load();
    const mod = this.state.mods[id];
    if (!mod) throw new Error('Mod não encontrado.');
    const allowed = ['name', 'nexus', 'commands', 'notes', 'category', 'installedVersion', 'updateInfo'];
    for (const k of allowed) if (k in patch) mod[k] = patch[k];
    await this.save();
    return mod;
  }
}

module.exports = { ModManager, BASE };
