// Coleções do Nexus: lista de mods de um autor, com versões, opções de
// instalação e ordem dos conflitos.
//
// Pasta: <dados>/collections/<slug>/
//   record.json   andamento e escolhas
//   files/        o que veio na coleção (collection.json, bundled/, patches/)
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');
const A = require('./archive');
const Nxm = require('./nxm');

const GAME = 'cyberpunk2077';
const PARALLEL = 4;
const ARCHIVE_ORDER = 'cyberpunk2077-archive';
const TOPS = ['archive', 'bin', 'r6', 'red4ext', 'mods', 'engine'];

/** Link do site ou nxm:// → { slug, revision } (revision null = a mais nova). */
function parseCollectionUrl(input) {
  const s = String(input || '').trim();
  const m =
    s.match(/^nxm:\/\/([\w-]+)\/collections\/([\w-]+)(?:\/revisions\/(\d+|latest))?/i) ||
    s.match(/^https?:\/\/(?:www\.|next\.)?nexusmods\.com\/(?:games\/)?([\w-]+)\/collections\/([\w-]+)(?:\/revisions\/(\d+|latest))?/i);
  if (!m) return null;
  if (m[1].toLowerCase() !== GAME) throw new Error('Essa coleção é de outro jogo. O ModHub só recebe as do Cyberpunk 2077.');
  return { slug: m[2], revision: /^\d+$/.test(m[3] || '') ? Number(m[3]) : null };
}

const webUrl = (u) => (/^https?:\/\//i.test(String(u || '')) ? String(u) : null);

/** collection.json → lista de mods do ModHub. */
function readManifest(json) {
  if (!Array.isArray(json?.mods)) throw new Error('A lista de mods desta coleção veio num formato que não reconheço.');
  if (json.info?.domainName && json.info.domainName.toLowerCase() !== GAME) throw new Error('Essa coleção é de outro jogo. O ModHub só recebe as do Cyberpunk 2077.');
  return json.mods.map((m, i) => {
    const s = m.source || {};
    const nexus = s.type === 'nexus' && s.modId && s.fileId && (m.domainName || GAME).toLowerCase() === GAME;
    return {
      key: String(i),
      name: String(m.name || s.logicalFilename || `Mod ${i + 1}`),
      version: m.version ? String(m.version) : null,
      author: m.author || null,
      optional: !!m.optional,
      selected: true,
      phase: Number(m.phase) || 0,
      kind: nexus ? 'nexus' : s.type === 'bundle' ? 'bundle' : 'externo',
      modId: nexus ? Number(s.modId) : null,
      fileId: nexus ? Number(s.fileId) : null,
      policy: s.updatePolicy || 'exact',
      md5: s.md5 ? String(s.md5).toLowerCase() : null,
      size: Number(s.fileSize) || 0,
      bundle: s.type === 'bundle' ? String(s.fileExpression || '') : null,
      url: webUrl(s.url) || (s.type === 'nexus' && s.modId ? `https://www.nexusmods.com/${encodeURIComponent(m.domainName || GAME)}/mods/${Number(s.modId)}` : null),
      instructions: m.instructions || s.instructions || '',
      state: 'pendente',
      installed: null, // id do mod no ModHub
      had: false, // já era do usuário: não sai junto com a coleção
      message: '',
    };
  });
}

/** Uma referência das regras aponta para este mod da coleção? */
function refersTo(ref, raw) {
  const s = raw?.source || {};
  if (!ref) return false;
  if (ref.tag && s.tag) return ref.tag === s.tag;
  if (ref.fileMD5 && s.md5) return ref.fileMD5 === s.md5;
  if (ref.repo?.fileId && s.fileId) return String(ref.repo.fileId) === String(s.fileId) && String(ref.repo.modId) === String(s.modId);
  if (ref.md5Hint && s.md5 && ref.md5Hint === s.md5) return true;
  if (ref.repo?.modId && s.modId) return String(ref.repo.modId) === String(s.modId);
  if (ref.logicalFileName && s.logicalFilename) return ref.logicalFileName === s.logicalFilename;
  if (ref.fileExpression && s.fileExpression) return ref.fileExpression === s.fileExpression;
  return !!ref.idHint && !!raw.name && ref.idHint.startsWith(raw.name);
}

/** Ordem de conflito: quem vem depois ganha. Regras em círculo são ignoradas. */
function conflictOrder(manifest) {
  const mods = manifest.mods;
  const before = mods.map(() => new Set()); // before[i]: quem precisa vir antes de i
  for (const r of manifest.modRules || []) {
    if (r.type !== 'after' && r.type !== 'before') continue;
    const a = mods.findIndex((m) => refersTo(r.source, m));
    const b = mods.findIndex((m) => refersTo(r.reference, m));
    if (a < 0 || b < 0 || a === b) continue;
    if (r.type === 'after') before[a].add(b);
    else before[b].add(a);
  }
  const base = mods.map((_, i) => i).sort((a, b) => (Number(mods[a].phase) || 0) - (Number(mods[b].phase) || 0) || a - b);
  const left = [...base];
  const placed = new Set();
  const out = [];
  while (left.length) {
    let i = left.findIndex((x) => [...before[x]].every((d) => placed.has(d)));
    if (i < 0) i = 0;
    const [x] = left.splice(i, 1);
    placed.add(x);
    out.push(x);
  }
  return out;
}

/** Arquivos em que o mod deve perder (caminho a partir da raiz do jogo). */
function losingFiles(raw) {
  return new Set(
    (raw.fileOverrides || [])
      .map((f) => {
        const parts = String(f).replace(/\\/g, '/').split('/').filter(Boolean);
        const i = parts.findIndex((p) => TOPS.includes(p.toLowerCase()));
        return i < 0 ? null : F.keyOf(parts.slice(i).join('/'));
      })
      .filter(Boolean),
  );
}

/** Ordem dos .archive definida pelo autor (só quando foge da alfabética, que é a do jogo). */
function archiveOrder(manifest) {
  const entries = (manifest.fbLoadOrders || []).find((l) => l?.id === ARCHIVE_ORDER)?.entries;
  if (!Array.isArray(entries)) return null;
  const names = entries.filter((e) => e?.enabled !== false).map((e) => String(e?.id || '')).filter((n) => /^[^\\/:*?"<>|\r\n]+\.archive$/i.test(n));
  return names.length > 1 && names.some((n, i) => i && names[i - 1] > n) ? names : null;
}

const compareVersions = (a, b) => {
  const p = (v) => String(v || '').match(/\d+/g)?.map(Number) || [];
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

/** Segue a cadeia de atualizações do Nexus a partir de um arquivo. */
function newerFiles(list, fileId) {
  const next = new Map((list?.file_updates || []).map((u) => [Number(u.old_file_id), Number(u.new_file_id)]));
  const out = [];
  for (let id = Number(fileId); next.has(id) && !out.includes(next.get(id)); ) out.push((id = next.get(id)));
  return out;
}

class Collections {
  /**
   * install({ source, name, nexus, spec }) → { mod, notes }: instala sem perguntar.
   * openPage(url): abre no navegador (conta grátis). onChange(view)
   */
  constructor({ dir, nexus, manager, install, openPage, fetch, extract = A.extract, onChange = () => {} }) {
    Object.assign(this, { dir, nexus, manager, install, openPage, fetch, extract, onChange });
    this.records = null;
    this.run = null; // { slug, abort, premium, active, wake }
  }

  // ---------- registro ----------

  at(slug, ...p) {
    if (!/^[\w-]{1,80}$/.test(String(slug))) throw new Error('Coleção não encontrada.');
    return path.join(this.dir, slug, ...p);
  }

  async load() {
    if (this.records) return this.records;
    const out = new Map();
    for (const slug of await fsp.readdir(this.dir).catch(() => [])) {
      const r = await F.readJson(path.join(this.dir, slug, 'record.json'), null);
      if (!r) continue;
      // O app fechou no meio: volta como pausada.
      if (r.status === 'rodando') r.status = 'pausada';
      for (const m of r.mods) if (['baixando', 'na-fila', 'instalando'].includes(m.state)) m.state = 'pendente';
      out.set(r.slug, r);
    }
    return (this.records ||= out);
  }

  async get(slug) {
    const r = (await this.load()).get(slug);
    if (!r) throw new Error('Coleção não encontrada.');
    return r;
  }

  async save(r) {
    await F.writeJson(this.at(r.slug, 'record.json'), r);
  }

  manifest(r) {
    return F.readJson(this.at(r.slug, 'files', 'collection.json'), null);
  }

  /** O que a interface mostra. */
  async view(r) {
    const mods = new Map((await this.manager.listMods()).map((m) => [m.id, m]));
    const list = r.mods.map((m) => (m.state === 'ok' && !mods.has(m.installed) ? { ...m, state: 'removido' } : { ...m, enabled: mods.get(m.installed)?.enabled }));
    const wanted = list.filter((m) => m.selected);
    const ids = [...new Set([...r.mods.map((m) => m.installed), r.extra])].filter((id) => mods.has(id));
    const on = ids.filter((id) => mods.get(id).enabled);
    const own = on.filter((id) => !this.keepsOn(id, r));
    const step = this.run?.slug === r.slug && !this.run.premium ? this.run.waiting : null;
    return {
      ...r,
      mods: list,
      waiting: step,
      total: wanted.length,
      done: wanted.filter((m) => m.state === 'ok').length,
      failed: wanted.filter((m) => m.state === 'erro').length,
      size: wanted.reduce((n, m) => n + m.size, 0),
      // Podem valer os dois ao mesmo tempo: parte dos mods ligada, parte não.
      canEnable: on.length < ids.length,
      canDisable: own.length > 0,
      keptOn: on.length - own.length,
      running: this.run?.slug === r.slug,
    };
  }

  async list() {
    const all = [...(await this.load()).values()].sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));
    return Promise.all(all.map((r) => this.view(r)));
  }

  /** Avisa a interface, sem inundar durante os downloads. */
  changed(r, now = false) {
    this.dirty = r;
    if (now) {
      clearTimeout(this.timer);
      this.timer = null;
      return this.view(r).then(this.onChange, () => {});
    }
    this.timer ||= setTimeout(() => {
      this.timer = null;
      this.view(this.dirty).then(this.onChange, () => {});
    }, 300);
  }

  // ---------- adicionar / atualizar ----------

  /** Baixa a lista da coleção. Não instala nada. */
  async add(input) {
    const link = typeof input === 'string' ? parseCollectionUrl(input) : input;
    if (!link) throw new Error('Link inválido. Cole o endereço da coleção no Nexus.');
    await this.load();
    if (this.run?.slug === link.slug) return this.view(await this.get(link.slug));
    const info = await this.nexus.getCollection(link.slug, link.revision);
    if (!info) throw new Error('Coleção não encontrada no Nexus.');
    const domain = info.collection?.game?.domainName;
    if (domain && domain.toLowerCase() !== GAME) throw new Error('Essa coleção é de outro jogo. O ModHub só recebe as do Cyberpunk 2077.');

    const old = this.records.get(link.slug);
    const latest = info.collection?.latestPublishedRevision?.revisionNumber || info.revisionNumber;
    if (old && old.revision === info.revisionNumber) {
      old.latest = latest;
      await this.save(old);
      return this.view(old);
    }

    const tmp = this.at(link.slug, 'new');
    await fsp.rm(tmp, { recursive: true, force: true });
    let mods;
    let manifest;
    let cover = null;
    try {
      const url = await this.nexus.collectionArchive(info.downloadLink);
      const name = Nxm.safeName(decodeURIComponent(new URL(url).pathname));
      const file = path.join(tmp, A.isArchive(name) ? name : `${name}.7z`);
      await Nxm.download({ url, dest: file, fetch: this.fetch });
      await this.extract(file, path.join(tmp, 'files'));
      await fsp.rm(file, { force: true });
      manifest = await F.readJson(path.join(tmp, 'files', 'collection.json'), null);
      mods = readManifest(manifest);
      const image = info.collection?.tileImage?.url;
      if (image && (await this.nexus.downloadTo(image, this.at(link.slug, 'cover.img')).catch(() => false))) cover = `${link.slug}/cover.img?${info.revisionNumber}`;
      await fsp.rm(this.at(link.slug, 'files'), { recursive: true, force: true });
      await fsp.rename(path.join(tmp, 'files'), this.at(link.slug, 'files'));
    } finally {
      await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }

    const r = {
      slug: link.slug,
      name: info.collection?.name || manifest.info?.name || link.slug,
      author: info.collection?.user?.name || manifest.info?.author || '',
      summary: info.collection?.summary || '',
      instructions: manifest.info?.installInstructions || '',
      url: `https://www.nexusmods.com/games/${GAME}/collections/${link.slug}`,
      revision: info.revisionNumber,
      latest,
      cover: cover || old?.cover || null,
      status: 'nova',
      addedAt: old?.addedAt || new Date().toISOString(),
      checkedAt: new Date().toISOString(),
      installedAt: old?.installedAt || null,
      extra: old?.extra || null,
      dropped: old?.dropped || [],
      mods,
    };
    if (old) this.carryOver(old, r);
    this.records.set(r.slug, r);
    await this.save(r);
    return this.view(r);
  }

  /** Revisão nova: aproveita o que não mudou e separa o que saiu da coleção. */
  carryOver(old, r) {
    const used = new Set();
    for (const m of r.mods) {
      const same = (o) => !used.has(o) && (m.fileId ? o.fileId === m.fileId : o.kind === m.kind && o.name === m.name && o.version === m.version);
      const prev = old.mods.find(same) || old.mods.find((o) => !used.has(o) && m.modId && o.modId === m.modId && o.name === m.name);
      if (!prev) continue;
      used.add(prev);
      m.selected = prev.selected;
      m.had = prev.had;
      if (prev.state === 'ok' && same.call(null, { ...prev })) Object.assign(m, { state: 'ok', installed: prev.installed, message: prev.message });
      else if (prev.installed) m.replaces = prev.installed; // versão nova do mesmo mod
    }
    const kept = new Set(r.mods.flatMap((m) => [m.installed, m.replaces]).filter(Boolean));
    for (const o of old.mods) if (o.installed && !o.had && !kept.has(o.installed)) r.dropped.push(o.installed);
  }

  /** Existe revisão nova? */
  async check(slug, maxAge = 0) {
    const r = await this.get(slug);
    if (Date.now() - new Date(r.checkedAt || 0) < maxAge) return this.view(r);
    const info = await this.nexus.getCollection(slug, null);
    r.checkedAt = new Date().toISOString();
    if (info) r.latest = info.collection?.latestPublishedRevision?.revisionNumber || info.revisionNumber;
    await this.save(r);
    return this.view(r);
  }

  async select(slug, keys, on) {
    const r = await this.get(slug);
    for (const m of r.mods) if (m.optional && keys.includes(m.key) && m.state !== 'ok') m.selected = !!on;
    await this.save(r);
    return this.view(r);
  }

  // ---------- instalar ----------

  async start(slug, { premium }) {
    const r = await this.get(slug);
    if (this.run) throw new Error(this.run.slug === slug ? 'Esta coleção já está instalando.' : 'Espere a outra coleção terminar, ou pause.');
    const run = (this.run = { slug, premium, abort: new AbortController(), active: new Map(), waiting: null, wake: () => {} });
    for (const m of r.mods) {
      if (!m.selected || m.state === 'ok') {
        if (m.state !== 'ok' || (await this.manager.getMod(m.installed))) continue;
      }
      if (m.kind === 'externo' && m.state !== 'erro') m.state = 'manual';
      else Object.assign(m, { state: m.kind === 'externo' ? 'manual' : 'pendente', message: '', percent: 0 });
    }
    r.status = 'rodando';
    r.off = false;
    r.error = '';
    await this.save(r);
    this.changed(r, true);
    run.done = this.work(r, run)
      .catch((err) => {
        if (!run.abort.signal.aborted) r.error = err.message;
        run.abort.abort();
      })
      .then(() => this.finish(r, run));
    return this.view(r);
  }

  async work(r, run) {
    const manifest = await this.manifest(r);
    if (!manifest) throw new Error('Os arquivos desta coleção sumiram. Remova e adicione de novo.');
    run.manifest = manifest;
    const pending = () => r.mods.filter((m) => m.selected && m.state === 'pendente');

    await this.recognize(r, run);
    for (const m of pending().filter((x) => x.kind === 'bundle')) {
      if (run.abort.signal.aborted) return;
      await this.one(r, run, m, () => this.bundle(r, m));
    }

    const nexusMods = pending().filter((m) => m.kind === 'nexus');
    if (run.premium) {
      let next = 0;
      const worker = async () => {
        while (next < nexusMods.length && !run.abort.signal.aborted) {
          const m = nexusMods[next++];
          await this.one(r, run, m, () => this.fromNexus(r, run, m));
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      return;
    }

    // Conta grátis: abre uma página por vez e espera o link do site chegar.
    for (;;) {
      const m = nexusMods.find((x) => x.state === 'pendente');
      if (!m || run.abort.signal.aborted) break;
      run.waiting = m.key;
      this.changed(r, true);
      await this.openPage(this.pageOf(m));
      if (m.state !== 'pendente') continue; // o link chegou enquanto a página abria
      await new Promise((resolve) => {
        run.wake = resolve;
        run.abort.signal.addEventListener('abort', resolve, { once: true });
      });
    }
    run.waiting = null;
    this.changed(r);
    await Promise.all(run.active.values());
  }

  pageOf(m) {
    return `https://www.nexusmods.com/${GAME}/mods/${m.modId}?tab=files&file_id=${m.fileId}&nmm=1`;
  }

  /** Conta grátis: abre de novo a página, ou pula este mod. */
  async free(slug, action) {
    const r = await this.get(slug);
    const run = this.run;
    const m = run?.slug === slug && r.mods.find((x) => x.key === run.waiting);
    if (!m) return this.view(r);
    if (action === 'open') await this.openPage(this.pageOf(m));
    if (action === 'skip') {
      Object.assign(m, { state: 'erro', message: 'Você pulou este mod.' });
      run.wake();
    }
    return this.view(r);
  }

  /** Um link nxm:// chegou. É de um mod que a coleção está esperando? */
  takeLink(link) {
    const run = this.run;
    if (!run || run.premium || run.abort.signal.aborted) return false;
    const r = this.records.get(run.slug);
    const open = r.mods.filter((m) => m.selected && m.kind === 'nexus' && m.modId === link.modId && ['pendente', 'baixando', 'na-fila', 'instalando'].includes(m.state));
    const m = open.find((x) => x.fileId === link.fileId) || (open.length === 1 ? open[0] : null);
    if (!m) return false;
    if (m.state !== 'pendente') return true; // clicou duas vezes
    m.state = 'na-fila';
    const p = this.one(r, run, m, () => this.fromNexus(r, run, m, link));
    run.active.set(m.key, p);
    if (run.waiting === m.key) run.wake();
    return true;
  }

  /** Roda a instalação de um mod e registra o resultado. Um erro não para os outros. */
  async one(r, run, m, fn) {
    try {
      const { mod, message, had } = await fn();
      const replaced = m.replaces && !(await this.manager.getMod(m.replaces));
      Object.assign(m, { state: 'ok', installed: mod.id, message: message || '', percent: 100 });
      if (had) m.had = true;
      if (m.replaces && !replaced && m.replaces !== mod.id && !m.had) r.dropped.push(m.replaces);
      delete m.replaces;
    } catch (err) {
      if (run.abort.signal.aborted) Object.assign(m, { state: 'pendente', message: '', percent: 0 });
      else Object.assign(m, { state: 'erro', message: err.message });
      if (/Limite de consultas|Chave da API/.test(err.message) && !run.abort.signal.aborted) {
        m.state = 'pendente';
        r.error = err.message;
        run.abort.abort();
      }
    }
    await this.save(r);
    this.changed(r);
  }

  /** Mods que o usuário já tem (o mesmo arquivo, ou um mais novo) não são baixados de novo. */
  async recognize(r, run) {
    const mine = await this.manager.listMods();
    for (const m of r.mods) {
      if (run.abort.signal.aborted) return;
      if (!m.selected || m.state !== 'pendente' || m.kind !== 'nexus') continue;
      const exact = mine.find((x) => (Number(x.nexus?.modId) === m.modId && x.nexusFile?.id === m.fileId) || (m.md5 && x.md5 === m.md5));
      if (exact) {
        if (!exact.enabled) await this.manager.run(() => this.manager.enable(exact.id));
        await this.one(r, run, m, async () => ({ mod: exact, had: !this.ownedByCollection(exact.id), message: 'Você já tinha este mod.' }));
        continue;
      }
      const page = mine.filter((x) => Number(x.nexus?.modId) === m.modId);
      if (!page.length) continue;
      const list = await this.nexus.getFiles(m.modId).catch(() => null);
      const newer = this.newerOf(list, m, page);
      if (newer) await this.one(r, run, m, async () => ({ mod: newer, had: !this.ownedByCollection(newer.id), message: 'Mantive a sua versão, que é mais nova.' }));
    }
  }

  newerOf(list, m, page) {
    const files = new Map((list?.files || []).map((f) => [Number(f.file_id), f]));
    const chain = newerFiles(list, m.fileId);
    const fileOf = (x) => files.get(Number(x.nexusFile?.id)) || [...files.values()].find((f) => f.file_name && f.file_name === x.sourceFile);
    return page.find((x) => {
      const f = fileOf(x);
      if (f) return chain.includes(Number(f.file_id));
      // Instalado à mão, sem saber qual arquivo: compara as versões.
      const target = files.get(m.fileId);
      return (!target || target.category_name !== 'OPTIONAL') && x.installedVersion && m.version && compareVersions(x.installedVersion, m.version) > 0;
    });
  }

  ownedByCollection(modId, except = null) {
    return [...this.records.values()].some((r) => r.slug !== except && r.mods.some((m) => m.installed === modId && !m.had));
  }

  async fromNexus(r, run, m, link = null) {
    const signal = run.abort.signal;
    const list = await this.nexus.getFiles(m.modId).catch((err) => {
      if (/Limite|Chave/.test(err.message)) throw err;
      return null;
    });
    const files = new Map((list?.files || []).map((f) => [Number(f.file_id), f]));
    let fileId = link?.fileId || m.fileId;
    if (!link) {
      const chain = newerFiles(list, m.fileId).filter((id) => files.has(id));
      const gone = list && !files.has(m.fileId);
      if (chain.length && (m.policy === 'latest' || (gone && m.policy !== 'exact'))) fileId = chain[chain.length - 1];
    }
    const file = files.get(fileId);
    const dir = this.at(r.slug, 'downloads', m.key);
    try {
      m.state = 'baixando';
      this.changed(r);
      const get = async () => {
        const url = await this.nexus.downloadUrl({ modId: m.modId, fileId, key: link?.key, expires: link?.expires });
        const dest = path.join(dir, Nxm.safeName(file?.file_name || decodeURIComponent(new URL(url).pathname)));
        await Nxm.download({
          url,
          dest,
          fetch: this.fetch,
          signal,
          onProgress: ({ received, total }) => {
            m.percent = total ? Math.floor((received / total) * 100) : 0;
            this.changed(r);
          },
        });
        return dest;
      };
      const source = await get().catch((err) => {
        if (signal.aborted || !/interrompido|respondeu 5/.test(err.message)) throw err;
        return get(); // uma segunda chance para quedas de internet
      });
      if (signal.aborted) throw new Error('cancelado');
      m.state = 'instalando';
      this.changed(r);
      return await this.put(r, run.manifest, m, source, {
        modId: m.modId,
        file: { id: fileId, name: file?.name || m.name, category: file?.category_name || 'MAIN', version: file?.version || m.version },
        // Outro arquivo da mesma página que também é desta coleção não é versão antiga deste.
        pick: (installed) => Nxm.findReplaced(list, fileId, installed.filter((x) => !r.mods.some((o) => o !== m && o.installed === x.id && o.state === 'ok'))),
      });
    } finally {
      await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async bundle(r, m) {
    const root = this.at(r.slug, 'files', 'bundled');
    const source = path.join(root, path.basename(m.bundle || ''));
    if (!m.bundle || !(await F.exists(source))) throw new Error('A coleção não trouxe este arquivo.');
    m.state = 'instalando';
    this.changed(r);
    return this.put(r, await this.manifest(r), m, source, null);
  }

  /** Mod de fora do Nexus: o usuário baixou e escolheu o arquivo. */
  async external(slug, key, source) {
    const r = await this.get(slug);
    const m = r.mods.find((x) => x.key === key);
    if (!m) throw new Error('Mod não encontrado.');
    m.state = 'instalando';
    this.changed(r, true);
    const nexus = m.modId && { modId: m.modId, file: { id: m.fileId, name: m.name, category: 'MAIN', version: m.version }, pick: (l) => l.find((x) => x.fileId === m.fileId)?.id || null };
    await this.one(r, { abort: new AbortController() }, m, async () => this.put(r, await this.manifest(r), m, source, nexus || null));
    if (m.state === 'ok' && !this.run) await this.applyOrder(r);
    return this.view(r);
  }

  async put(r, manifest, m, source, nexus) {
    const raw = manifest.mods[Number(m.key)] || {};
    const mine = new Set((await this.manager.listMods()).map((x) => x.id));
    const { mod, notes = [], replaced } = await this.install({
      source,
      name: m.kind === 'nexus' ? null : m.name,
      nexus,
      spec: {
        choices: raw.choices?.options || null,
        hashes: Array.isArray(raw.hashes) ? raw.hashes : null,
        patches: raw.patches && Object.keys(raw.patches).length ? raw.patches : null,
        patchDir: this.at(r.slug, 'files', 'patches', path.basename(String(raw.name || '')) || '_'),
      },
    });
    // Atualizou um mod que era do usuário: continua sendo dele.
    const had = !!replaced && mine.has(replaced) && !m.replaces && !this.ownedByCollection(replaced);
    if (replaced) this.remap(replaced, mod.id);
    const message = notes
      .map((n) =>
        n.kind === 'defaults' ? 'O autor não informou as opções deste instalador; usei as recomendadas.'
          : n.kind === 'missing' ? `${n.files.length} arquivo(s) da lista do autor não estavam no download.`
          : `Não consegui aplicar ${n.files.length} ajuste(s) do autor.`,
      )
      .join(' ');
    return { mod, had, message };
  }

  /** Um mod atualizado ganha id novo: conserta quem apontava para o antigo. */
  remap(oldId, newId) {
    for (const r of this.records?.values() || []) {
      let hit = false;
      for (const m of r.mods) {
        if (m.installed === oldId) (m.installed = newId), (hit = true);
        if (m.replaces === oldId) (m.replaces = newId), (hit = true);
      }
      if (r.dropped.includes(oldId)) (r.dropped = r.dropped.filter((x) => x !== oldId)), (hit = true);
      if (r.extra === oldId) (r.extra = newId), (hit = true);
      if (hit) this.save(r).catch(() => {});
    }
  }

  async finish(r, run) {
    await Promise.allSettled(run.active.values());
    const stopped = run.abort.signal.aborted;
    try {
      if (!stopped) {
        await this.dropOld(r);
        await this.archiveOrder(r, run.manifest);
      }
      await this.applyOrder(r, run.manifest);
    } catch (err) {
      r.error ||= err.message;
    }
    const left = r.mods.some((m) => m.selected && m.state === 'pendente');
    r.status = stopped || left ? 'pausada' : 'pronta';
    if (r.status === 'pronta') r.installedAt = new Date().toISOString();
    await fsp.rm(this.at(r.slug, 'downloads'), { recursive: true, force: true }).catch(() => {});
    await this.save(r).catch(() => {});
    this.run = null;
    await this.changed(r, true);
  }

  /** Mods que saíram da coleção na revisão nova. */
  async dropOld(r) {
    for (const id of [...new Set(r.dropped)]) {
      if (!this.ownedByCollection(id, r.slug) && !r.mods.some((m) => m.installed === id) && (await this.manager.getMod(id))) await this.manager.run(() => this.manager.uninstall(id));
    }
    r.dropped = [];
  }

  /** Ordem dos .archive do autor: vira um "mod" próprio com o modlist.txt, que sai junto com a coleção. */
  async archiveOrder(r, manifest) {
    const names = archiveOrder(manifest || {});
    if (r.extra && (await this.manager.getMod(r.extra))) await this.manager.run(() => this.manager.uninstall(r.extra));
    r.extra = null;
    if (!names) return;
    const dir = this.at(r.slug, 'order');
    try {
      const file = path.join(dir, 'archive', 'pc', 'mod', 'modlist.txt');
      await F.ensureDir(path.dirname(file));
      await fsp.writeFile(file, `${names.join('\r\n')}\r\n`);
      r.extra = (await this.install({ source: dir, name: `${r.name} (ordem dos arquivos)`, nexus: null, spec: null })).mod.id;
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }

  async applyOrder(r, manifest = null) {
    manifest ||= await this.manifest(r);
    if (!manifest) return;
    const ids = [];
    const losers = new Map();
    for (const i of conflictOrder(manifest)) {
      const m = r.mods[i];
      if (m?.state !== 'ok' || !m.installed) continue;
      if (!ids.includes(m.installed)) ids.push(m.installed);
      const lose = losingFiles(manifest.mods[i]);
      if (lose.size) losers.set(m.installed, lose);
    }
    await this.manager.run(() => this.manager.reorder(ids, losers));
  }

  /** Depois de religar um mod à mão, ele volta para o lugar dele na ordem. */
  async afterEnable(modId) {
    for (const r of (await this.load()).values()) if (r.mods.some((m) => m.installed === modId)) await this.applyOrder(r);
  }

  async pause(slug) {
    const run = this.run;
    if (run?.slug === slug) {
      run.abort.abort();
      await run.done;
    }
    return this.view(await this.get(slug));
  }

  // ---------- liga / desliga / remove ----------

  idle() {
    if (this.run) throw new Error('Espere a coleção terminar de instalar, ou pause.');
  }

  /** Mods da coleção que ela pode ligar, desligar ou tirar. */
  async members(r, { exclusive = false, turningOff = false } = {}) {
    const out = [];
    for (const id of [...new Set([...r.mods.map((m) => m.installed), r.extra])]) {
      const mod = id && (await this.manager.getMod(id));
      if (!mod) continue;
      if (turningOff && this.keepsOn(id, r)) continue;
      if (exclusive && (this.wasMine(id, r) || this.usedElsewhere(id, r.slug))) continue;
      out.push(mod);
    }
    return out;
  }

  usedElsewhere(modId, slug) {
    return [...this.records.values()].some((r) => r.slug !== slug && r.mods.some((m) => m.installed === modId));
  }

  wasMine(modId, r) {
    return r.mods.some((m) => m.installed === modId && m.had);
  }

  /** Fica ligado ao desligar a coleção: já era do usuário, ou outra coleção ligada usa. */
  keepsOn(modId, r) {
    return this.wasMine(modId, r) || [...this.records.values()].some((o) => o.slug !== r.slug && !o.off && o.mods.some((m) => m.installed === modId));
  }

  /** Desligar mantém ligados os mods que já eram do usuário e os de outra coleção ligada. */
  async toggle(slug, on) {
    this.idle();
    const r = await this.get(slug);
    for (const mod of await this.members(r, { turningOff: !on })) {
      if (mod.enabled !== on) await this.manager.run(() => (on ? this.manager.enable(mod.id) : this.manager.disable(mod.id)));
    }
    r.off = !on;
    await this.save(r);
    if (on) await this.applyOrder(r);
    return this.view(r);
  }

  async remove(slug, { uninstall }) {
    this.idle();
    const r = await this.get(slug);
    const list = await this.members(r, { exclusive: true });
    // O que outra coleção também usa passa a ser dela.
    for (const other of this.records.values()) {
      if (other.slug === slug) continue;
      let hit = false;
      for (const m of other.mods) if (m.had && r.mods.some((x) => x.installed === m.installed && !x.had)) (m.had = false), (hit = true);
      if (hit) await this.save(other);
    }
    const extra = r.extra;
    for (const mod of list) if (uninstall || mod.id === extra) await this.manager.run(() => this.manager.uninstall(mod.id));
    this.records.delete(slug);
    await fsp.rm(this.at(slug), { recursive: true, force: true });
    return this.list();
  }
}

module.exports = { Collections, parseCollectionUrl, readManifest, conflictOrder, losingFiles, archiveOrder, refersTo };
