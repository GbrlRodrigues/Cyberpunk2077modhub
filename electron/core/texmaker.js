// Criador de mods de textura. Usa o WolvenKit (linha de comando) para ler as
// texturas do jogo e gerar o .archive. Nunca altera arquivos do jogo.
//
// Pasta: <dados>/texmaker/
//   tools/     WolvenKit e .NET, baixados na primeira vez
//   cache/     texturas já abertas (pode ser apagado à vontade)
//   projects/  <id>/project.json e as imagens do usuário
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const F = require('./fsutil');
const Png = require('./png');
const T = require('./textures');

const WK_VERSION = '9.1.0';
const TOOLS = {
  wolvenkit: {
    url: `https://github.com/WolvenKit/WolvenKit/releases/download/${WK_VERSION}/WolvenKit.Console-${WK_VERSION}.zip`,
    sha256: '7caf49cdf0f478b484b1a5a27e5aef261b879fabea7e72e33ca60eff3b834f4f',
    size: 45_266_516,
    file: 'WolvenKit.CLI.dll',
  },
  // Endereço oficial da Microsoft que sempre aponta para a última correção do .NET 10.
  dotnet: { url: 'https://aka.ms/dotnet/10.0/dotnet-runtime-win-x64.zip', size: 35_000_000, file: process.platform === 'win32' ? 'dotnet.exe' : 'dotnet' },
};
const IMAGES = ['.png', '.jpg', '.jpeg', '.webp'];
const CACHE_LIMIT = 2 * 1024 ** 3;
const OLD = new Date('2001-01-01T00:00:00Z');
const FITS = ['cover', 'contain', 'stretch'];

const escapeRe = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const disk = (gamePath) => gamePath.split('\\').join(path.sep);
const url = (p) => p.split(path.sep).join('/');

/** Nome do mod → nome de arquivo aceito pelo Windows e pelo jogo. */
function slug(name) {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'mod'
  );
}

class TexMaker {
  /**
   * extract(zip, dest): descompacta. compress(dir, zip): compacta o conteúdo de dir.
   * fetch: o do Electron no app (respeita o proxy do sistema).
   */
  constructor({ dir, getGameDir, extract, compress, fetch = globalThis.fetch, run = null }) {
    this.dir = dir;
    this.getGameDir = getGameDir;
    this.extract = extract;
    this.compress = compress;
    this.fetch = fetch;
    if (run) this.run = run;
    this.opening = new Map();
  }

  at(...p) {
    return path.join(this.dir, ...p);
  }

  // ---------- ferramentas ----------

  async toolsReady() {
    for (const [name, t] of Object.entries(TOOLS)) if (!(await F.exists(this.at('tools', name, t.file)))) return false;
    return (await F.readJson(this.at('tools', 'version.json'), {})).wolvenkit === WK_VERSION;
  }

  /** Baixa o que falta. onProgress({ percent, step }) */
  installTools(onProgress = () => {}) {
    this.installing ||= this.installNow(onProgress).finally(() => (this.installing = null));
    return this.installing;
  }

  async installNow(onProgress) {
    const have = await F.readJson(this.at('tools', 'version.json'), {});
    const need = [];
    for (const [name, t] of Object.entries(TOOLS)) {
      const stale = name === 'wolvenkit' && have.wolvenkit !== WK_VERSION;
      if (stale || !(await F.exists(this.at('tools', name, t.file)))) need.push([name, t]);
    }
    const total = need.reduce((n, [, t]) => n + t.size, 0) || 1;
    let before = 0;
    for (const [name, t] of need) {
      const zip = this.at('tools', `${name}.zip`);
      const tmp = this.at('tools', `${name}.tmp`);
      const dest = this.at('tools', name);
      await F.ensureDir(path.dirname(zip));
      try {
        const hash = await this.download(t.url, zip, (n) => onProgress({ step: 'download', percent: Math.min(99, Math.round(((before + n) / total) * 100)) }));
        if (t.sha256 && hash !== t.sha256) throw new Error('O arquivo baixado do WolvenKit veio diferente do esperado. Tente de novo.');
        onProgress({ step: 'extract', percent: Math.min(99, Math.round(((before + t.size) / total) * 100)) });
        await fsp.rm(tmp, { recursive: true, force: true });
        await this.extract(zip, tmp);
        if (!(await F.exists(path.join(tmp, t.file)))) throw new Error('O download das ferramentas veio incompleto. Tente de novo.');
        await fsp.rm(dest, { recursive: true, force: true });
        await fsp.rename(tmp, dest);
      } finally {
        await fsp.rm(zip, { force: true });
        await fsp.rm(tmp, { recursive: true, force: true });
      }
      before += t.size;
    }
    await F.writeJson(this.at('tools', 'version.json'), { wolvenkit: WK_VERSION });
    onProgress({ step: 'done', percent: 100 });
  }

  async download(from, to, onBytes) {
    const res = await this.fetch(from).catch(() => null);
    if (!res?.ok || !res.body) throw new Error('Não consegui baixar as ferramentas. Confira a internet e tente de novo.');
    const hash = crypto.createHash('sha256');
    const out = await fsp.open(to, 'w');
    let n = 0;
    try {
      for await (const part of res.body) {
        await out.write(part);
        hash.update(part);
        onBytes((n += part.length));
      }
    } finally {
      await out.close();
    }
    return hash.digest('hex');
  }

  /** Roda o WolvenKit. O código de saída dele não é confiável: quem chama confere os arquivos. */
  run(args, onLine) {
    return new Promise((resolve, reject) => {
      const exe = this.at('tools', 'dotnet', TOOLS.dotnet.file);
      const child = spawn(exe, [this.at('tools', 'wolvenkit', TOOLS.wolvenkit.file), ...args], {
        cwd: this.dir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DOTNET_ROOT: this.at('tools', 'dotnet'), DOTNET_MULTILEVEL_LOOKUP: '0' },
      });
      let tail = '';
      let rest = '';
      child.stdout.setEncoding('utf8').on('data', (d) => {
        const lines = (rest + d).split(/\r?\n/);
        rest = lines.pop();
        for (const l of lines) onLine?.(l);
        tail = (tail + d).slice(-4000);
      });
      child.stderr.setEncoding('utf8').on('data', (d) => (tail = (tail + d).slice(-4000)));
      child.on('error', () => reject(new Error('Não consegui abrir o WolvenKit. O antivírus pode ter bloqueado.')));
      child.on('close', (code) => {
        if (rest) onLine?.(rest);
        fsp
          .appendFile(this.at('wolvenkit.log'), `[${new Date().toISOString()}] ${args.join(' ')} → ${code}\n${args.includes('--list') ? '' : tail}\n`)
          .catch(() => {})
          .then(() => resolve({ code, tail }));
      });
    });
  }

  // ---------- lista de texturas ----------

  /** Archives do jogo que podem ter interface/cenário, na ordem em que o jogo carrega. */
  async gameArchives() {
    const game = this.getGameDir();
    if (!game) throw new Error('Pasta do jogo não configurada. Abra as Configurações.');
    const out = [];
    for (const sub of ['content', 'ep1']) {
      const dir = path.join(game, 'archive', 'pc', sub);
      for (const f of (await fsp.readdir(dir).catch(() => [])).sort()) {
        if (!/\.archive$/i.test(f) || /^(audio_|lang_)/i.test(f)) continue;
        const st = await fsp.stat(path.join(dir, f));
        out.push({ file: path.join(dir, f), key: `${sub}/${f}:${st.size}:${Math.round(st.mtimeMs)}` });
      }
    }
    if (!out.length) throw new Error('Não achei os arquivos do jogo em archive\\pc\\content.');
    return out;
  }

  /** Lista as texturas. Demora só na primeira vez (ou depois de um patch). */
  index(onProgress = () => {}) {
    this.indexing ||= this.indexNow(onProgress).finally(() => (this.indexing = null));
    return this.indexing;
  }

  async indexNow(onProgress) {
    const archives = await this.gameArchives();
    const key = [WK_VERSION, ...archives.map((a) => a.key)].join('|');
    if (this.cached?.key !== key) this.cached = await F.readJson(this.at('index.json'), null);
    if (this.cached?.key === key) return this.cached.items;

    // Patch do jogo: as texturas guardadas podem ter mudado.
    await fsp.rm(this.at('cache'), { recursive: true, force: true });
    const lists = new Array(archives.length);
    let done = 0;
    await pool(archives, 3, async ({ file }, i) => {
      const paths = [];
      await this.run(['archive', file, '--list', '-r', T.LIST_REGEX], (l) => /^(base|ep1)\\.*\.(xbm|inkatlas)\s*$/i.test(l) && paths.push(l.trim()));
      lists[i] = { archive: file, paths };
      onProgress({ step: 'index', percent: Math.round((++done / archives.length) * 100) });
    });
    const items = T.buildIndex(lists);
    if (!items.length) throw new Error('O WolvenKit não achou texturas nos arquivos do jogo.');
    this.cached = { key, items };
    await F.writeJson(this.at('index.json'), this.cached);
    return items;
  }

  async item(id) {
    const it = (await this.index()).find((x) => x.id === String(id).toLowerCase());
    if (!it) throw new Error('Textura não encontrada.');
    return it;
  }

  // ---------- abrir uma textura ----------

  xbm(p) {
    return this.at('cache', 'game', disk(p));
  }
  png(p) {
    return this.at('cache', 'raw', disk(p).replace(/\.xbm$/i, '.png'));
  }

  /** Extrai a textura (todas as resoluções) e os recortes. */
  open(id) {
    if (!this.opening.has(id)) this.opening.set(id, this.openNow(id).finally(() => this.opening.delete(id)));
    return this.opening.get(id);
  }

  async openNow(id) {
    const it = await this.item(id);
    await this.trimCache();
    const [parts] = await Promise.all([this.atlasParts(it), this.uncook(it.textures)]);

    const textures = [];
    for (const t of it.textures) {
      const { width, height } = Png.size(await readHead(this.png(t.path)));
      textures.push({ path: t.path, width, height, url: url(path.relative(this.dir, this.png(t.path))), ...(await xbmFlags(this.xbm(t.path))) });
    }
    textures.sort((a, b) => b.width * b.height - a.width * a.height);
    const names = new Map(); // recorte → { textura: retângulo }
    for (const t of textures) {
      for (const p of parts[t.path.toLowerCase()] || []) {
        if (!names.has(p.name)) names.set(p.name, {});
        names.get(p.name)[t.path] = p.rect;
      }
    }
    // Recortes que ocupam a imagem inteira não acrescentam nada.
    const list = [...names].map(([name, rects]) => ({ name, rects })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return { id: it.id, name: it.name, cat: it.cat, group: it.group, textures, parts: list };
  }

  async uncook(textures) {
    const missing = [];
    for (const t of textures) {
      const ok = (await F.exists(this.xbm(t.path))) && (await F.exists(`${this.png(t.path)}.color`));
      if (!ok) missing.push(t);
    }
    for (const archive of new Set(missing.map((t) => t.archive))) {
      const list = missing.filter((t) => t.archive === archive);
      for (const t of list) await fsp.rm(this.xbm(t.path), { force: true });
      const { tail } = await this.run(['uncook', archive, '-r', `^(${list.map((t) => escapeRe(t.path)).join('|')})$`, '--uext', 'png', '-o', this.at('cache', 'game'), '-or', this.at('cache', 'raw')]);
      for (const t of list) {
        const buf = await fsp.readFile(this.png(t.path)).catch(() => null);
        if (!buf) throw new Error(`O WolvenKit não conseguiu abrir esta textura. ${lastError(tail)}`.trim());
        // A tela mostra a imagem sem as marcações de cor; elas voltam na hora de gerar o mod.
        const { image, color } = Png.splitColor(buf);
        await fsp.writeFile(this.png(t.path), image);
        await fsp.writeFile(`${this.png(t.path)}.color`, color);
      }
    }
  }

  async atlasParts(it) {
    if (!it.atlas) return {};
    const out = this.at('cache', 'atlas');
    const json = path.join(out, `${disk(it.atlas.path)}.json`);
    if (!(await F.exists(json))) await this.run(['uncook', it.atlas.archive, '-r', `^${escapeRe(it.atlas.path)}$`, '-s', '-o', out]);
    return T.readAtlas(await F.readJson(json, null));
  }

  async trimCache() {
    if (this.trimmed) return;
    this.trimmed = true;
    let size = 0;
    for (const f of await F.walkFiles(this.at('cache'))) size += await F.fileSize(this.at('cache', f));
    if (size > CACHE_LIMIT) await fsp.rm(this.at('cache'), { recursive: true, force: true });
  }

  // ---------- projetos ----------

  projectDir(id) {
    if (!/^[\w-]{8,64}$/.test(String(id))) throw new Error('Projeto não encontrado.');
    return this.at('projects', id);
  }

  async project(id) {
    const p = await F.readJson(path.join(this.projectDir(id), 'project.json'), null);
    if (!p) throw new Error('Projeto não encontrado.');
    return p;
  }

  async projects() {
    const out = [];
    for (const id of await fsp.readdir(this.at('projects')).catch(() => [])) {
      const p = await F.readJson(this.at('projects', id, 'project.json'), null);
      if (p) out.push({ id: p.id, name: p.name, updatedAt: p.updatedAt, count: p.edits.length });
    }
    return out.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  async saveProject(p) {
    p.updatedAt = new Date().toISOString();
    await F.writeJson(path.join(this.projectDir(p.id), 'project.json'), p);
    return p;
  }

  /** O nome também vira o nome do arquivo do mod: não pode repetir. */
  async freeName(name, id = null) {
    const clean = String(name || '').trim().slice(0, 60);
    if (!clean) throw new Error('Dê um nome ao mod.');
    if ((await this.projects()).some((p) => p.id !== id && slug(p.name).toLowerCase() === slug(clean).toLowerCase())) throw new Error('Já existe um projeto com esse nome.');
    return clean;
  }

  async createProject(name) {
    return this.saveProject({ id: crypto.randomUUID(), name: await this.freeName(name), edits: [] });
  }

  async renameProject(id, name) {
    return this.saveProject({ ...(await this.project(id)), name: await this.freeName(name, id) });
  }

  async deleteProject(id) {
    await fsp.rm(this.projectDir(id), { recursive: true, force: true });
    return this.projects();
  }

  /** Troca a imagem inteira (part = null) ou só um recorte. */
  async setEdit(id, { item, part = null, source, fit }) {
    const p = await this.project(id);
    await this.item(item);
    const old = p.edits.find((e) => e.item === item && e.part === part);
    const edit = { item, part, file: old?.file, fit: FITS.includes(fit) ? fit : old?.fit || 'cover' };
    if (source) {
      const ext = path.extname(source).toLowerCase();
      if (!IMAGES.includes(ext)) throw new Error('Use uma imagem PNG, JPG ou WEBP.');
      edit.file = `${crypto.randomUUID()}${ext}`;
      await F.copyFile(source, path.join(this.projectDir(id), 'img', edit.file));
      if (old) await fsp.rm(path.join(this.projectDir(id), 'img', old.file), { force: true });
    }
    if (!edit.file) throw new Error('Escolha uma imagem.');
    if (old) p.edits[p.edits.indexOf(old)] = edit;
    else p.edits.push(edit);
    return this.saveProject(p);
  }

  async removeEdit(id, { item, part }) {
    const p = await this.project(id);
    const gone = p.edits.filter((e) => e.item === item && (part === undefined || e.part === part));
    p.edits = p.edits.filter((e) => !gone.includes(e));
    for (const e of gone) await fsp.rm(path.join(this.projectDir(id), 'img', e.file), { force: true });
    return this.saveProject(p);
  }

  // ---------- gerar o mod ----------

  /**
   * renders: [{ path, data }] com o PNG final de cada textura (montado na tela).
   * Devolve o caminho do .zip pronto.
   */
  async build(id, renders, onProgress = () => {}) {
    const p = await this.project(id);
    if (!renders.length) throw new Error('Nenhuma textura foi trocada ainda.');
    const known = new Map();
    for (const it of await this.index()) for (const t of it.textures) known.set(t.path, t);
    for (const r of renders) if (!known.has(r.path)) throw new Error('Textura não encontrada.');

    const name = slug(p.name);
    const work = this.at('build', crypto.randomUUID());
    const src = path.join(work, 'src', name);
    const raw = path.join(work, 'raw');
    const out = path.join(work, 'zip', 'archive', 'pc', 'mod');
    try {
      // 1. Original do jogo + imagem nova com as mesmas marcações de cor
      onProgress({ step: 'convert', percent: 5 });
      await F.ensureDir(out);
      const list = [];
      for (const r of renders) {
        await this.uncook([known.get(r.path)]);
        const original = this.xbm(r.path);
        const want = Png.size(await readHead(this.png(r.path)));
        const data = Buffer.from(r.data);
        const got = Png.size(data);
        if (got.width !== want.width || got.height !== want.height) throw new Error('A imagem gerada ficou com tamanho diferente da original.');
        const xbm = path.join(src, disk(r.path));
        const png = path.join(raw, disk(r.path).replace(/\.xbm$/i, '.png'));
        await F.copyFile(original, xbm);
        await F.ensureDir(path.dirname(png));
        await fsp.writeFile(png, Png.withColor(data, await fsp.readFile(`${this.png(r.path)}.color`)));
        await fsp.utimes(xbm, OLD, OLD); // para saber depois se o WolvenKit gravou por cima
        list.push({ path: r.path, xbm, flags: await xbmFlags(original) });
      }

      // 2. PNG → textura do jogo, mantendo compressão e formato da original (-k)
      const { tail } = await this.run(['import', raw, '-o', src, '-k']);
      for (const t of list) if ((await fsp.stat(t.xbm)).mtimeMs === OLD.getTime()) throw new Error(`O WolvenKit não conseguiu converter ${t.path.split('\\').pop()}. ${lastError(tail)}`.trim());

      // 3. O -k do WolvenKit perde a marca "não é carregada aos poucos", usada pela interface do jogo.
      let n = 0;
      await pool(list, 3, async (t, i) => {
        if (t.flags.hasStreamable) await this.copyStreamable(this.xbm(t.path), t.xbm, path.join(work, 'json', String(i)));
        onProgress({ step: 'convert', percent: 40 + Math.round((++n / list.length) * 40) });
      });

      // 4. Empacota e confere o conteúdo
      onProgress({ step: 'pack', percent: 85 });
      const packed = await this.run(['pack', src, '-o', out]);
      const archive = path.join(out, `${name}.archive`);
      if (!(await F.exists(archive))) throw new Error(`O WolvenKit não conseguiu gerar o mod. ${lastError(packed.tail)}`.trim());
      const inside = new Set();
      await this.run(['archive', archive, '--list'], (l) => inside.add(l.trim().toLowerCase()));
      if (!list.every((t) => inside.has(t.path.toLowerCase()))) throw new Error('O mod gerado ficou incompleto. Tente de novo.');

      const zip = path.join(this.projectDir(id), `${name}.zip`);
      await fsp.rm(zip, { force: true });
      await this.compress(path.join(work, 'zip'), zip);
      await this.saveProject({ ...p, builtAt: new Date().toISOString(), zip: `${name}.zip` });
      onProgress({ step: 'done', percent: 100 });
      return zip;
    } finally {
      await fsp.rm(work, { recursive: true, force: true }).catch(() => {});
    }
  }

  async copyStreamable(original, xbm, dir) {
    const read = async (file, sub) => {
      const out = path.join(dir, sub);
      await F.ensureDir(out);
      await this.run(['convert', 'serialize', file, '-o', out]);
      const json = path.join(out, `${path.basename(file)}.json`);
      const data = await F.readJson(json, null);
      if (!data?.Data?.RootChunk?.setup) throw new Error('O WolvenKit não conseguiu ajustar a textura.');
      return { json, data, setup: data.Data.RootChunk.setup };
    };
    const [{ setup }, made] = await Promise.all([read(original, 'original'), read(xbm, 'novo')]);
    const want = setup.isStreamable;
    if (Number(made.setup.isStreamable) === Number(want)) return;
    made.setup.isStreamable = want;
    await fsp.writeFile(made.json, JSON.stringify(made.data));
    await fsp.utimes(xbm, OLD, OLD);
    await this.run(['convert', 'deserialize', made.json, '-o', path.dirname(xbm)]);
    if ((await fsp.stat(xbm)).mtimeMs === OLD.getTime()) throw new Error('O WolvenKit não conseguiu ajustar a textura.');
  }
}

/** Roda fn em cada item, no máximo n ao mesmo tempo. */
async function pool(list, n, fn) {
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      await fn(list[i], i);
    }
  };
  await Promise.all(Array.from({ length: n }, worker));
}

async function readHead(file, n = 33) {
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

/** Lê do começo do .xbm o que interessa. O jogo só grava o que foge do padrão. */
async function xbmFlags(file) {
  const names = (await readHead(file, 4096)).toString('latin1').split('\0');
  return { compression: names.find((n) => /^TCM_\w+$/.test(n)) || 'TCM_None', hasStreamable: names.includes('isStreamable'), gamma: names.includes('isGamma') };
}

function lastError(tail) {
  const line = tail.split(/\r?\n/).filter((l) => /\bError\b/.test(l)).pop();
  return line ? `(${line.replace(/^\[.*?\]\s*-\s*/, '').slice(0, 200)})` : '';
}

module.exports = { TexMaker, slug, TOOLS };
