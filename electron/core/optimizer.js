// Otimizador: monta perfis gráficos para o PC do usuário e os compara no
// benchmark do próprio jogo. Só escolhe entre opções e valores que o arquivo de
// configurações desta versão do jogo oferece; o que faltar vira aviso.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');
const Graphics = require('./graphics');
const Benchmark = require('./benchmark');

const PROFILES = ['bonito', 'equilibrado', 'fluido'];

/** "UI-Settings-Video-QualitySetting-Ultra_Performance" → "ultraperformance" */
const norm = (v) => String(v).split('-').pop().toLowerCase().replace(/[^a-z0-9]/g, '');

/** Força da placa: 1 (entrada), 2 (intermediária) ou 3 (forte). */
function gpuLevel(name = '', vram = 0) {
  let m;
  let level = 1;
  if ((m = /RTX\s*(\d)0(\d)0/i.exec(name))) {
    const [gen, tier] = [Number(m[1]), Number(m[2])];
    level = tier >= 8 || (gen >= 4 && tier >= 7) ? 3 : tier <= 5 || (gen === 2 && tier <= 6) ? 1 : 2;
  } else if ((m = /RX\s*(\d)(\d)\d0/i.exec(name))) {
    const [gen, tier] = [Number(m[1]), Number(m[2])];
    if (gen === 9) level = tier === 0 && /RX\s*907/i.test(name) ? 3 : 2;
    else if (gen >= 6) level = tier >= 8 ? 3 : tier >= 6 ? 2 : 1;
  }
  return vram && vram < 6 ? 1 : level;
}

const RANK = ['off', 'low', 'medium', 'high', 'ultra', 'psycho'];
const rankOf = (v) => (norm(v) === 'insane' ? 5 : RANK.indexOf(norm(v)));

/** Valor da lista com a qualidade pedida; sem ela, a mais próxima abaixo, depois acima. */
function quality(values, want) {
  const target = RANK.indexOf(want);
  const known = values.map((v) => ({ v, r: rankOf(v) })).filter((x) => x.r >= 0);
  const below = known.filter((x) => x.r <= target).sort((a, b) => b.r - a.r)[0];
  return (below || known.sort((a, b) => a.r - b.r)[0])?.v;
}
const first = (values, tests) => {
  for (const t of tests) {
    const hit = values.find((v) => (t instanceof RegExp ? t.test(norm(v)) : norm(v) === t));
    if (hit !== undefined) return hit;
  }
  return undefined;
};

function targets(profile, hw) {
  const i = PROFILES.indexOf(profile); // 0 bonito, 1 equilibrado, 2 fluido
  const level = gpuLevel(hw.gpu, hw.vram);
  const rtx = /RTX/i.test(hw.gpu || '');
  const frameGen = /RTX\s*[45]0/i.test(hw.gpu || '');
  const fullHd = (hw.height || 1080) <= 1200;
  const fewCores = (hw.cores || 6) <= 6;
  const q = (...three) => ({ q: three[i] });
  const t = [
    [/^QuickPresets$/i, { pick: ['custom'] }],
    [/^TextureQuality$/i, { q: hw.vram && hw.vram < 6 ? 'low' : hw.vram && hw.vram < 8 ? 'medium' : 'high' }],
    // Efeitos de câmera que só tiram nitidez
    [/^FilmGrain$/i, false],
    [/^ChromaticAberration$/i, false],
    [/^DepthOfField$/i, false],
    [/^MotionBlur$/i, { q: 'off' }],
    [/^DynamicResolutionScaling$/i, false],
    [/^ContactShadows$/i, true],
    [/^FacialTangentUpdates$/i, true],
    [/^Anisotropy$/i, { max: i === 2 && level === 1 ? 8 : 16 }],
    // Processador
    [/^CrowdDensity$/i, q(fewCores ? 'medium' : 'high', 'medium', 'low')],
    // Os dois que mais pesam na placa, depois o resto
    [/^ScreenSpaceReflectionsQuality$/i, level === 3 ? q('ultra', 'high', 'low') : level === 2 ? q('high', 'low', 'low') : q('low', 'low', 'off')],
    [/^VolumetricFogResolution$/i, level === 3 ? q('ultra', 'high', 'medium') : level === 2 ? q('high', 'medium', 'low') : q('medium', 'low', 'low')],
    [/^VolumetricCloudsQuality$/i, level === 3 ? q('high', 'medium', 'low') : q('medium', 'medium', 'low')],
    [/^AmbientOcclusion$/i, level === 3 ? q('high', 'medium', 'low') : q('medium', 'low', 'low')],
    [/^ShadowMeshQuality$/i, q('high', 'high', 'medium')],
    [/^LocalShadowsQuality$/i, level === 1 ? q('high', 'medium', 'low') : q('high', 'high', 'medium')],
    [/^CascadedShadowsRange$/i, q('high', 'high', 'medium')],
    [/^CascadedShadowsResolution$/i, q('high', 'medium', 'low')],
    [/^DistantShadowsResolution$/i, q('high', 'high', 'low')],
    [/^MaxDynamicDecals$/i, q('ultra', 'high', 'medium')],
    [/^SubsurfaceScatteringQuality$/i, q('high', 'high', 'medium')],
    [/^ColorPrecision$/i, q('high', 'medium', 'medium')],
    [/^MirrorQuality$/i, q('high', 'medium', 'low')],
    [/^LODPreset$/i, q('high', 'high', level === 1 ? 'medium' : 'high')],
    // Ray tracing só no perfil bonito de placa forte
    [/^RayTracing$/i, i === 0 && level === 3 && rtx],
    [/^RayTracedPathTracing$/i, false],
  ];
  if (i === 0 && level === 3 && rtx) t.push([/^RayTracedReflections$/i, true], [/^RayTracedLighting$/i, { q: 'medium' }]);
  if (rtx) {
    // Em 1080p, DLAA (sem reduzir a resolução) é o que dá mais nitidez.
    const dlss = [
      level >= 2 && fullHd ? ['dlaa', 'quality'] : ['quality'],
      ['quality'],
      level === 1 ? ['performance', 'balanced'] : fullHd ? ['quality'] : ['balanced', 'quality'],
    ][i];
    t.push(
      [/^ResolutionScaling$/i, { pick: ['dlss', /dlss$/] }, 'upscaler'],
      [/^DLSS$/i, { pick: dlss }, 'dlss'],
      [/^DLSS_?(Backend)?Preset$/i, { pick: frameGen ? [/transformer2$/, /transformer$/] : [/transformer$/, /transformer2$/] }, 'model'],
      [/^DLSS_?(New)?Sharpness$/i, { part: 0.3 }],
    );
  }
  if (frameGen) {
    const on = (hw.hz || 60) >= 100;
    t.push(
      [/^FrameGeneration$/i, { pick: on ? ['dlss', /^dlssframegen/] : ['off', 'none'] }],
      [/^DLSS_?Frame_?Gen(eration)?$/i, on, on ? 'framegen' : undefined],
      [/^(NVIDIA_?)?Reflex(_?Mode)?$/i, { pick: ['on', /reflexon$/, /enabled$/], yes: true }, 'reflex'],
    );
  }
  return t;
}

function resolve(o, want) {
  if (o.type === 'bool') return typeof want === 'boolean' ? want : want.yes;
  if (o.type === 'list') {
    if (want === false) want = { q: 'off' };
    if (want === true) want = { pick: ['on', /enabled$/, 'dlss'] };
    if (want.q) return quality(o.values, want.q);
    if (want.pick) return first(o.values, want.pick);
    if (want.max) return o.values.filter((v) => Number(v) <= want.max).sort((a, b) => b - a)[0];
  }
  if (want.part !== undefined && typeof o.max === 'number') return Math.round((o.min || 0) * 100 + (o.max - (o.min || 0)) * want.part * 100) / 100;
  return undefined;
}

/** Perfis para este PC: { bonito: { changes: {chave: valor}, manual: ['model', …] }, … } */
function plan(options, hw) {
  const out = {};
  for (const profile of PROFILES) {
    const changes = {};
    const manual = [];
    for (const [name, want, important] of targets(profile, hw)) {
      const o = options.find((x) => name.test(x.name) && x.editable && !x.group.startsWith('/video/'));
      const value = o && resolve(o, want);
      if (value !== undefined) changes[o.key] = value;
      else if (important) manual.push(important);
    }
    // Jogo antigo tem só um dos dois controles de geração de quadros.
    if (Object.keys(changes).some((k) => /\/FrameGeneration$/i.test(k))) manual.splice(0, manual.length, ...manual.filter((m) => m !== 'framegen'));
    // Sem a escolha do upscaler no arquivo (jogo antigo), o próprio DLSS já é a escolha.
    if (!manual.includes('dlss')) manual.splice(0, manual.length, ...manual.filter((m) => m !== 'upscaler'));
    out[profile] = { changes, manual };
  }
  return out;
}

/** O que está limitando o FPS ou a geração de quadros fora do nosso alcance. */
function warnings(options, hw) {
  const val = (n) => options.find((o) => o.name === n)?.value;
  const w = [];
  if (hw.hags === false && /RTX\s*[45]0/i.test(hw.gpu || '')) w.push('hags');
  if (val('VSync') !== undefined && !['off', 'false'].includes(norm(val('VSync')))) w.push('vsync');
  if (val('MaximumFPS_OnOff') === true) w.push('limit');
  if (hw.ram && hw.ram <= 17) w.push('ram');
  return w;
}

/** Roda o benchmark do jogo com cada perfil e devolve tudo como estava. */
class Tuner {
  /**
   * launch(): abre o jogo no benchmark; resolve quando o processo fecha.
   * kill(): encerra o jogo aberto por launch(). running(): o jogo está aberto?
   */
  constructor({ file, dataDir, benchDir, launch, kill, running, onUpdate = () => {}, log = () => {}, limit = 12 * 60_000, poll = 2000 }) {
    Object.assign(this, { file, benchDir, launch, kill, running, onUpdate, log, limit, poll });
    this.copy = path.join(dataDir, 'optimizer-original.json');
    this.store = path.join(dataDir, 'optimizer.json');
    this.run = null;
  }

  results() {
    return F.readJson(this.store, {});
  }

  /** Se o app fechou no meio de um teste, devolve as configurações do usuário. */
  async recover() {
    if (this.run || !(await F.exists(this.copy)) || (await this.running())) return false;
    await this.restore();
    this.log('otimizador: configurações devolvidas depois de um teste interrompido');
    return true;
  }

  async restore() {
    await fsp.copyFile(this.copy, this.file);
    await fsp.rm(this.copy, { force: true });
  }

  update(patch) {
    if (this.run) Object.assign(this.run, patch);
    this.onUpdate(this.run && { ...this.run });
  }

  async start(plans) {
    if (this.run) throw new Error('O teste já está em andamento.');
    const steps = ['atual', ...PROFILES];
    this.run = { steps, step: 0, cancelled: false, startedAt: Date.now() };
    const results = {};
    try {
      // Sobra de um teste interrompido: ela é a configuração verdadeira do usuário.
      if (await F.exists(this.copy)) await this.restore();
      await F.ensureDir(path.dirname(this.copy));
      await fsp.copyFile(this.file, this.copy);
      const original = await fsp.readFile(this.copy, 'utf8');
      for (const [i, id] of steps.entries()) {
        this.update({ step: i });
        const text = id === 'atual' ? original : Graphics.patchText(original, plans[id].changes).text;
        await fsp.writeFile(this.file, text, 'utf8');
        const r = await this.measure();
        if (this.run.cancelled) throw new Error('Teste cancelado.');
        if (!r) throw new Error('O benchmark do jogo não gerou resultado.');
        results[id] = r;
        this.log(`otimizador: ${id} ${r.avg.toFixed(1)} FPS (mín. ${Number(r.min).toFixed(1)})`);
      }
      await F.writeJson(this.store, { at: new Date().toISOString(), results });
      return results;
    } finally {
      await this.closed();
      if (await F.exists(this.copy)) await this.restore();
      this.run = null;
      this.onUpdate(null);
    }
  }

  async measure() {
    const old = new Set((await this.summaries()).map((s) => s.id));
    if (this.run.cancelled) return null;
    let timer;
    const late = new Promise((r) => (timer = setTimeout(() => r('late'), this.limit)));
    const end = await Promise.race([this.launch(), late]).finally(() => clearTimeout(timer));
    if (end === 'late') {
      this.log('otimizador: o benchmark passou do tempo');
      return null;
    }
    // O processo aberto pode ser só um lançador: espera o jogo de verdade fechar.
    const until = Date.now() + this.limit;
    let r = null;
    for (let quiet = 0; Date.now() < until && !this.run.cancelled; ) {
      if (await this.running()) {
        // Já tem resultado e não fechou: processo preso.
        r = r || (await this.newest(old));
        if (r && ++this.stuck > 15) break;
        quiet = 0;
      } else {
        r = await this.newest(old);
        if (r || ++quiet > 5) break;
      }
      await new Promise((x) => setTimeout(x, this.poll));
    }
    this.stuck = 0;
    await this.closed();
    return r;
  }

  stuck = 0;

  async closed() {
    for (let i = 0; i < 10 && (await this.running()); i++) {
      this.kill();
      await new Promise((x) => setTimeout(x, this.poll / 2));
    }
  }

  /** Resultados do benchmark no disco; o id muda se o jogo regravar o arquivo. */
  async summaries() {
    const out = [];
    for (const rel of await F.walkFiles(this.benchDir).catch(() => [])) {
      if (path.posix.basename(rel).toLowerCase() !== 'summary.json') continue;
      const file = path.join(this.benchDir, rel);
      const st = await fsp.stat(file).catch(() => null);
      if (st) out.push({ id: `${rel}:${st.mtimeMs}`, file, at: st.mtimeMs, mtime: st.mtime });
    }
    return out.sort((a, b) => b.at - a.at);
  }

  async newest(old) {
    for (const { id, file, at, mtime } of await this.summaries()) {
      if (old.has(id)) continue;
      const run = Benchmark.parse(await F.readJson(file, null), file, mtime);
      if (run) return { at, avg: run.avg, min: run.min, max: run.max, gameVersion: run.gameVersion, frameGen: Number(run.settings.frameGenerationType) > 0 || run.settings.DLSSFrameGenEnabled === true };
    }
    return null;
  }

  cancel() {
    if (!this.run) return;
    this.run.cancelled = true;
    this.update({});
    this.kill();
  }
}

module.exports = { PROFILES, gpuLevel, plan, warnings, Tuner };
