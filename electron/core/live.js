// Lado do app no mod menu: envia pedidos ao Companion, lê o estado do jogo e
// guarda o resumo de cada sessão.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');
const { REL_DIR, luaStr } = require('./companion');

const FRESH = 6000; // o Companion escreve a cada segundo; passou disso, o jogo não está rodando
const between = (min, max) => (v) => Number.isFinite(v) && v >= min && v <= max;
const whole = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
const WEATHER = ['reset', ...['sunny', 'light_clouds', 'cloudy', 'heavy_clouds', 'fog', 'rain', 'toxic_rain', 'pollution', 'sandstorm'].map((w) => `24h_weather_${w}`)];
const coord = between(-100000, 100000);

/** O que o mod menu pode pedir, com os limites de cada valor. */
const ACTIONS = {
  time: { a: whole(0, 23), b: whole(0, 59) },
  weather: { s: (v) => WEATHER.includes(v) },
  speed: { a: between(0.05, 1) },
  money: { a: whole(1, 100_000_000) },
  heal: {},
  ammo: {},
  cheat: { s: (v) => ['ammo', 'ram', 'stamina', 'heals', 'grenades', 'cyberware'].includes(v), a: (v) => v === 0 || v === 1 },
  god: { a: (v) => v === 0 || v === 1 },
  arcade: { a: (v) => v === 0 || v === 1 },
  wanted: {},
  level: { a: whole(1, 60) },
  streetcred: { a: whole(1, 50) },
  attributes: { a: whole(1, 100) },
  perks: { a: whole(1, 100) },
  vehicles: {},
  summon: { s: (v) => ['car', 'bike'].includes(v) },
  teleport: { a: coord, b: coord, c: coord, d: between(-360, 360) },
  run: { s: (v) => typeof v === 'string' && v.length > 0 && v.length < 4000 },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Live {
  constructor({ getGameDir, sessionsFile, timeout = 4000 }) {
    this.getGameDir = getGameDir;
    this.sessionsFile = sessionsFile;
    this.timeout = timeout;
    this.inbox = [];
    this.lastId = 0;
    this.importing = Promise.resolve([]);
  }

  dir() {
    const g = this.getGameDir();
    return g ? path.join(g, REL_DIR) : null;
  }

  /** Estado do jogo, ou { running: false }. */
  async state() {
    const dir = this.dir();
    if (!dir) return { running: false };
    const file = path.join(dir, 'state.json');
    const st = await fsp.stat(file).catch(() => null);
    if (!st || Date.now() - st.mtimeMs > FRESH) return { running: false };
    const data = await F.readJson(file, null); // pode pegar o arquivo no meio da escrita
    if (data) this.lastState = data;
    return { ...(data || this.lastState || {}), running: true };
  }

  async send(action, args = {}) {
    const rules = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : null;
    if (!rules) throw new Error('Ação desconhecida.');
    for (const [k, ok] of Object.entries(rules)) if (!ok(args[k])) throw new Error('Valor inválido para esta ação.');
    if (!(await this.state()).running) throw new Error('O jogo não está aberto (ou o overlay do ModHub está desativado).');

    const id = Math.max(Date.now(), this.lastId + 1);
    this.lastId = id;
    const fields = Object.keys(rules).map((k) => `${k} = ${typeof args[k] === 'string' ? luaStr(args[k]) : args[k]}`);
    this.inbox = [...this.inbox, `  { ${[`id = ${id}`, `action = "${action}"`, ...fields].join(', ')} },`].slice(-20);
    await this.write(path.join(this.dir(), 'inbox.lua'), `return {\n${this.inbox.join('\n')}\n}\n`);

    const until = Date.now() + this.timeout;
    while (Date.now() < until) {
      await sleep(150);
      const { ack } = await this.state();
      // Um pedido seguinte já respondido quer dizer que este também foi executado.
      if (ack && Number(ack.id) > id) return true;
      if (ack && Number(ack.id) === id) {
        if (ack.ok) return true;
        if (ack.msg === 'nosave') throw new Error('Carregue um save no jogo primeiro.');
        if (ack.msg === 'codeware') throw new Error('Mudar o clima precisa do mod Codeware instalado.');
        if (ack.msg === 'arcade') throw new Error('Não consegui alterar o fliperama nesta versão do jogo.');
        throw new Error(`O jogo recusou o comando: ${ack.msg}`);
      }
    }
    throw new Error('O jogo não respondeu. Ele pode estar pausado ou carregando.');
  }

  /** Troca o arquivo de uma vez; no Windows o jogo pode estar lendo, então insiste. */
  async write(file, text) {
    const tmp = `${file}.tmp`;
    await fsp.writeFile(tmp, text, 'utf8');
    for (let i = 0; ; i++) {
      try {
        return await fsp.rename(tmp, file);
      } catch (err) {
        if (i >= 10) throw err;
        await sleep(30);
      }
    }
  }

  async sessions() {
    return F.readJson(this.sessionsFile, []);
  }

  /**
   * O jogo avisou que estava fechando e parou de responder há um tempo? O
   * processo do Cyberpunk às vezes fica preso no Windows depois de fechar.
   */
  async finished(quiet = 15_000) {
    const dir = this.dir();
    if (!dir) return false;
    const st = await fsp.stat(path.join(dir, 'state.json')).catch(() => null);
    if (!st || Date.now() - st.mtimeMs < quiet) return false;
    for (const f of (await fsp.readdir(dir).catch(() => [])).filter((x) => /^session-\d+\.json$/.test(x))) {
      const s = await F.readJson(path.join(dir, f), null);
      if (s?.ended && (await fsp.stat(path.join(dir, f))).mtimeMs >= st.mtimeMs - 5000) return true;
    }
    return false;
  }

  /** Guarda as sessões que terminaram. Devolve só as novas. */
  importSessions() {
    this.importing = this.importing.then(() => this.importNow()).catch(() => []);
    return this.importing;
  }

  async importNow() {
    const dir = this.dir();
    if (!dir || (await this.state()).running) return [];
    const files = (await fsp.readdir(dir).catch(() => [])).filter((f) => /^session-\d+\.json$/.test(f));
    if (!files.length) return [];
    const all = await this.sessions();
    const fresh = [];
    for (const f of files) {
      const file = path.join(dir, f);
      const st = await fsp.stat(file);
      if (Date.now() - st.mtimeMs < FRESH) continue;
      const s = await F.readJson(file, null);
      // Menos de um minuto jogando não vira resumo.
      // A mesma sessão mais completa troca a que foi guardada pela metade.
      const old = all.findIndex((x) => x.id === s?.id);
      if (s && s.played >= 60 && (old < 0 || s.played > all[old].played)) {
        if (old >= 0) all.splice(old, 1);
        fresh.push({ ...s, districts: s.districts || {}, end: st.mtime.toISOString(), start: new Date(st.mtimeMs - s.elapsed * 1000).toISOString() });
      }
      if (s) await fsp.rm(file, { force: true });
    }
    if (fresh.length) await F.writeJson(this.sessionsFile, [...all, ...fresh].sort((a, b) => new Date(b.end) - new Date(a.end)).slice(0, 1000));
    return fresh;
  }
}

module.exports = { Live, ACTIONS, WEATHER };
