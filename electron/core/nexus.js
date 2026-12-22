// Cliente mínimo da API v1 do Nexus Mods.
// Cada mod é consultado uma vez; o resultado e a capa ficam salvos localmente.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');

const API = 'https://api.nexusmods.com/v1';
const GAME = 'cyberpunk2077';
const APP_NAME = 'Cyberpunk2077ModHub';
const APP_VERSION = '0.1.0';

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

  async getMod(modId) {
    return this.request(`${API}/games/${GAME}/mods/${modId}.json`);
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

    return {
      modId: mod.mod_id,
      status: 'ok',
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

module.exports = { NexusClient, parseNexusUrl };
