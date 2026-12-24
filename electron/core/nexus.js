// Cliente mínimo da API v1 do Nexus Mods.
// Cada mod é consultado uma vez; o resultado e a capa ficam salvos localmente.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');

const API = process.env.MODHUB_TEST_API || 'https://api.nexusmods.com/v1'; // a variável só existe nos testes (ver main.js)
const GRAPHQL = process.env.MODHUB_TEST_API ? `${API}/graphql` : 'https://api.nexusmods.com/v2/graphql';
const MAX_GALLERY = 12;

// O Nexus recusa consultas com complexidade acima de 10.000, e ela cresce com
// (mods pedidos × requisitos por mod). Por isso os dois limites são explícitos e
// pequenos: sem eles, até a consulta de um mod só era recusada.
const BATCH = 20;
const MAX_REQS = 30;
const MODS_QUERY = (count) => `query ModHubMods($ids: [CompositeDomainWithIdInput!]!) {
  legacyModsByDomain(ids: $ids, count: ${count}) {
    nodes {
      modId
      name
      version
      updatedAt
      modRequirements {
        nexusRequirements(count: ${MAX_REQS}) { nodes { modId modName url externalRequirement notes } }
        dlcRequirements { gameExpansion { name } notes }
      }
    }
  }
}`;

const COLLECTION_QUERY = (rev) => `query ModHubCollection($slug: String!${rev ? ', $revision: Int' : ''}) {
  collectionRevision(slug: $slug${rev ? ', revision: $revision' : ''}, viewAdultContent: true) {
    id
    revisionNumber
    downloadLink
    collection {
      slug
      name
      summary
      user { name }
      game { domainName }
      tileImage { url }
      latestPublishedRevision { revisionNumber }
    }
  }
}`;

/** URLs de imagens embutidas na descrição (BBCode ou HTML). */
function descriptionImages(description) {
  const urls = [];
  const text = String(description || '');
  for (const m of text.matchAll(/\[img[^\]]*\]\s*(https?:\/\/[^\s\[]+?)\s*\[\/img\]/gi)) urls.push(m[1]);
  for (const m of text.matchAll(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/gi)) urls.push(m[1]);
  return [...new Set(urls.map((u) => u.replace(/&amp;/g, '&')))];
}
const GAME = 'cyberpunk2077';
const APP_NAME = 'Cyberpunk2077ModHub';
const APP_VERSION = require('../../package.json').version;

class NexusClient {
  constructor({ dataDir, getApiKey }) {
    this.dataDir = dataDir;
    this.getApiKey = getApiKey;
    this.categories = null;
    this.rateLimit = null;
  }

  async request(url) {
    const key = this.getApiKey();
    if (!key) throw new Error('Chave da API do Nexus não configurada.');
    const res = await fetch(url, {
      headers: {
        apikey: key,
        Accept: 'application/json',
        'Application-Name': APP_NAME,
        'Application-Version': APP_VERSION,
      },
    });
    this.rateLimit = {
      hourly: Number(res.headers.get('x-rl-hourly-remaining')) || null,
      daily: Number(res.headers.get('x-rl-daily-remaining')) || null,
    };
    if (res.status === 404) return null;
    if (res.status === 401) throw new Error('Chave da API do Nexus inválida.');
    if (res.status === 429) throw new Error('Limite de consultas ao Nexus atingido. Tente mais tarde.');
    if (!res.ok) throw new Error(`Nexus respondeu ${res.status}.`);
    return res.json();
  }

  /** Valida a chave e devolve o nome do usuário. */
  async validate() {
    const data = await this.request(`${API}/users/validate.json`);
    return { name: data?.name, premium: !!data?.is_premium };
  }

  async getCategories() {
    if (this.categories) return this.categories;
    const file = path.join(this.dataDir, 'nexus-categories.json');
    let cats = await F.readJson(file, null);
    if (!cats) {
      const game = await this.request(`${API}/games/${GAME}.json`);
      cats = {};
      for (const c of game?.categories || []) cats[c.category_id] = c.name;
      await F.writeJson(file, cats);
    }
    this.categories = cats;
    return cats;
  }

  /** Consulta vários mods de uma vez na API GraphQL (versão, data e requisitos). */
  async graphqlMods(modIds) {
    const key = this.getApiKey();
    if (!key) throw new Error('Chave da API do Nexus não configurada.');
    const out = new Map();
    let size = BATCH;
    for (let i = 0; i < modIds.length; ) {
      const ids = modIds.slice(i, i + size).map((modId) => ({ gameDomain: GAME, modId: Number(modId) }));
      const res = await fetch(GRAPHQL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key, 'Application-Name': APP_NAME, 'Application-Version': APP_VERSION },
        body: JSON.stringify({ query: MODS_QUERY(ids.length), variables: { ids } }),
      });
      if (!res.ok) throw new Error(`Nexus respondeu ${res.status}.`);
      const json = await res.json();
      if (!json.data?.legacyModsByDomain) {
        const message = json.errors?.[0]?.message || 'resposta vazia';
        if (/complexity/i.test(message) && ids.length > 1) {
          size = Math.ceil(ids.length / 2);
          continue;
        }
        throw new Error(message);
      }
      for (const n of json.data.legacyModsByDomain.nodes || []) out.set(Number(n.modId), n);
      i += ids.length;
    }
    return out;
  }

  static requirementsFrom(node) {
    const reqs = (node?.modRequirements?.nexusRequirements?.nodes || []).map((r) => ({
      modId: Number(r.modId),
      modName: r.modName,
      url: r.url,
      external: !!r.externalRequirement,
      notes: r.notes || '',
    }));
    const dlc = (node?.modRequirements?.dlcRequirements || []).map((d) => d.gameExpansion?.name).filter(Boolean);
    return { requirements: reqs, dlc };
  }

  /**
   * Verifica atualizações de vários mods.
   * Devolve Map<modId, { latestVersion, updatedAt, requirements, dlc }>.
   */
  async checkUpdates(modIds) {
    let nodes;
    this.reqsError = null;
    try {
      nodes = await this.graphqlMods(modIds);
    } catch (err) {
      // Plano B: API antiga, um por um (só para poucos mods, por causa do limite). Ela não tem requisitos.
      this.reqsError = err.message;
      if (modIds.length > 40) throw err;
      nodes = new Map();
      for (const id of modIds) {
        const m = await this.getMod(id).catch(() => null);
        if (m) nodes.set(Number(id), { modId: id, version: m.version, updatedAt: m.updated_time, modRequirements: null });
      }
    }
    const out = new Map();
    for (const [id, n] of nodes) {
      out.set(id, { latestVersion: n.version || null, updatedAt: n.updatedAt || null, ...(n.modRequirements ? NexusClient.requirementsFrom(n) : {}) });
    }
    return out;
  }

  async downloadTo(url, file) {
    const res = await fetch(url);
    if (!res.ok) return false;
    await F.ensureDir(path.dirname(file));
    await fsp.writeFile(file, Buffer.from(await res.arrayBuffer()));
    return true;
  }

  async getMod(modId) {
    return this.request(`${API}/games/${GAME}/mods/${modId}.json`);
  }

  /** Uma revisão de coleção (sem número: a última publicada). */
  async getCollection(slug, revision = null) {
    const key = this.getApiKey();
    if (!key) throw new Error('Chave da API do Nexus não configurada.');
    const res = await fetch(GRAPHQL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: key, 'Application-Name': APP_NAME, 'Application-Version': APP_VERSION },
      body: JSON.stringify({ query: COLLECTION_QUERY(!!revision), variables: revision ? { slug, revision } : { slug } }),
    });
    if (res.status === 401) throw new Error('Chave da API do Nexus inválida.');
    if (res.status === 429) throw new Error('Limite de consultas ao Nexus atingido. Tente mais tarde.');
    if (!res.ok) throw new Error(`Nexus respondeu ${res.status}.`);
    const json = await res.json();
    if (json.data?.collectionRevision) return json.data.collectionRevision;
    const msg = json.errors?.[0]?.message;
    if (msg && !/not found|n[ãa]o encontrad/i.test(msg)) throw new Error(`O Nexus respondeu: ${msg}`);
    return null;
  }

  /** downloadLink da revisão → endereço do arquivo com a lista. */
  async collectionArchive(link) {
    const u = new URL(String(link || ''), API);
    if (u.origin !== new URL(API).origin) throw new Error('Link do Nexus inválido.');
    const r = await this.request(u.toString());
    const uri = (r?.download_links || (Array.isArray(r) ? r : [r?.download_link]))?.[0]?.URI;
    if (!uri) throw new Error('O Nexus não liberou o download desta coleção.');
    return uri;
  }

  /** Todos os arquivos da página do mod: { files, file_updates }. */
  async getFiles(modId) {
    return this.request(`${API}/games/${GAME}/mods/${modId}/files.json`);
  }

  /** Endereço do arquivo. Conta grátis precisa da chave que vem no link nxm://. */
  async downloadUrl({ modId, fileId, key, expires }) {
    if (expires && expires * 1000 < Date.now()) throw new Error('O link do Nexus venceu. Clique em baixar no site de novo.');
    const query = key && expires ? `?key=${encodeURIComponent(key)}&expires=${expires}` : '';
    let list;
    try {
      list = await this.request(`${API}/games/${GAME}/mods/${modId}/files/${fileId}/download_link.json${query}`);
    } catch (err) {
      if (!/respondeu (400|403|410)/.test(err.message)) throw err;
      throw new Error('O Nexus recusou o download. O link pode ter vencido, ou o site está com outra conta. Clique em baixar no site de novo.');
    }
    const uri = Array.isArray(list) && list[0]?.URI;
    if (!uri) throw new Error('Esse arquivo não está mais disponível no Nexus.');
    return uri;
  }

  /** Descobre o mod a partir do MD5 do arquivo baixado. */
  async findByMd5(md5) {
    const results = await this.request(`${API}/games/${GAME}/mods/md5_search/${md5}.json`);
    if (!Array.isArray(results) || !results.length) return null;
    return results[0].mod?.mod_id ?? null;
  }

  /**
   * Busca os dados do mod, baixa a capa e devolve o objeto `nexus`
   * para ser guardado no registro do mod.
   */
  async fetchAndCache(modId, localId) {
    const mod = await this.getMod(modId);
    if (!mod) throw new Error(`Mod ${modId} não encontrado no Nexus.`);
    const cats = await this.getCategories().catch(() => ({}));

    let cover = null;
    if (mod.picture_url) {
      try {
        const res = await fetch(mod.picture_url);
        if (res.ok) {
          const ext = path.extname(new URL(mod.picture_url).pathname) || '.jpg';
          const dir = path.join(this.dataDir, 'mods', localId);
          await F.ensureDir(dir);
          cover = `cover${ext}`;
          await fsp.writeFile(path.join(dir, cover), Buffer.from(await res.arrayBuffer()));
        }
      } catch {
        cover = null;
      }
    }

    // Galeria: a API não tem a galeria do Nexus; usamos as imagens da descrição.
    const gallery = [];
    const galleryDir = path.join(this.dataDir, 'mods', localId, 'gallery');
    await fsp.rm(galleryDir, { recursive: true, force: true }).catch(() => {});
    let n = 0;
    for (const url of descriptionImages(mod.description)) {
      if (gallery.length >= MAX_GALLERY) break;
      const ext = (path.extname(new URL(url).pathname) || '.jpg').toLowerCase().slice(0, 6);
      const name = `${String(++n).padStart(2, '0')}${/^\.(jpe?g|png|webp|gif)$/.test(ext) ? ext : '.jpg'}`;
      try {
        if (await this.downloadTo(url, path.join(galleryDir, name))) gallery.push(`gallery/${name}`);
      } catch {
        /* imagem fora do ar: ignora */
      }
    }

    // Requisitos pela API nova (se falhar, segue sem eles).
    let reqs = { requirements: null, dlc: null };
    try {
      const nodes = await this.graphqlMods([mod.mod_id]);
      const node = nodes.get(Number(mod.mod_id));
      if (node?.modRequirements) reqs = NexusClient.requirementsFrom(node);
    } catch (err) {
      this.reqsError = err.message;
    }

    return {
      modId: mod.mod_id,
      status: 'ok',
      gallery,
      requirements: reqs.requirements,
      dlc: reqs.dlc,
      name: mod.name,
      summary: mod.summary || '',
      description: mod.description || '',
      author: mod.author || mod.uploaded_by || '',
      version: mod.version || '',
      categoryId: mod.category_id,
      category: cats[mod.category_id] || null,
      url: `https://www.nexusmods.com/${GAME}/mods/${mod.mod_id}`,
      updatedAt: mod.updated_time || null,
      cover,
      fetchedAt: new Date().toISOString(),
    };
  }
}

/** Extrai o ID de um link do Nexus (ou aceita o número direto). */
function parseNexusUrl(input) {
  const s = String(input || '').trim();
  if (/^\d+$/.test(s)) return Number(s);
  const m = s.match(/nexusmods\.com\/cyberpunk2077\/mods\/(\d+)/i);
  return m ? Number(m[1]) : null;
}

module.exports = { NexusClient, parseNexusUrl, descriptionImages };
