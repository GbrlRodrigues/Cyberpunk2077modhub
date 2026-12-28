const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Graphics = require('../electron/core/graphics');
const { plan, gpuLevel, warnings, Tuner } = require('../electron/core/optimizer');
const { bestGpu } = require('../electron/core/hardware');

const Q = ['Low', 'Medium', 'High', 'Ultra'];
const list = (name, value, values) => ({ name, type: 'string_list', value, index: values.indexOf(value), default_index: 0, values });
const bool = (name, value) => ({ name, type: 'bool', value, default_value: value });
const P = 'UI-Settings-Video-QualitySetting-';
const FILE = JSON.stringify({
  version: 65,
  data: [
    { group_name: '/graphics', options: [list('TextureQuality', 'Medium', ['Low', 'Medium', 'High']), list('QuickPresets', 'RT_Ultra', ['Low', 'RT_Ultra', 'Custom'])] },
    { group_name: '/graphics/dynamicresolution', options: [
      list('ResolutionScaling', 'DLSS', ['Off', 'DLSS', 'FSR3']),
      list('DLSS', `${P}Balanced`, [`${P}Auto`, 'UI-Settings-Video-Advanced-DLAA', `${P}Quality`, `${P}Balanced`, `${P}Performance`, `${P}Ultra_Performance`]),
      list('DLSS_BackendPreset', 'X_Legacy', ['X_Transformer', 'X_Transformer2', 'X_Legacy']),
      { name: 'DLSS_NewSharpness', type: 'float', value: 0.0, default_value: 0.0, min_value: 0.0, max_value: 1.0, step_value: 0.05 },
      bool('DLSSFrameGen', false), bool('FSR3_FrameGeneration', false),
    ] },
    { group_name: '/graphics/raytracing', options: [bool('RayTracing', true), bool('RayTracedPathTracing', true)] },
    { group_name: '/graphics/basic', options: [bool('FilmGrain', true), list('MotionBlur', 'High', ['Off', 'Low', 'High'])] },
    { group_name: '/graphics/advanced', options: [list('ScreenSpaceReflectionsQuality', 'Psycho', ['Off', ...Q, 'Psycho']), list('VolumetricFogResolution', 'Ultra', Q), list('ColorPrecision', 'High', ['Medium', 'High']), list('AmbientOcclusion', 'High', ['Off', 'Low', 'Medium', 'High'])] },
    { group_name: '/gameplay/performance', options: [list('CrowdDensity', 'High', ['Low', 'Medium', 'High'])] },
    { group_name: '/video/display', options: [bool('VSync', true), bool('MaximumFPS_OnOff', false)] },
  ],
}, null, 4);
const PC = { gpu: 'NVIDIA GeForce RTX 4060', vram: 8, cores: 6, ram: 16, hz: 144, width: 1920, height: 1080, hags: true };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'opt-'));

async function options(text = FILE) {
  const f = path.join(tmp(), 'u.json');
  fs.writeFileSync(f, text);
  return Graphics.read(f);
}

test('perfis para RTX 4060 + 6 núcleos em 1080p 144 Hz', async () => {
  const opts = await options();
  const p = plan(opts, PC);
  const get = (id, name) => Object.entries(p[id].changes).find(([k]) => k.endsWith(`/${name}`))?.[1];
  assert.match(get('bonito', 'DLSS'), /DLAA$/);
  assert.match(get('equilibrado', 'DLSS'), /Setting-Quality$/);
  for (const id of ['bonito', 'equilibrado', 'fluido']) {
    assert.strictEqual(get(id, 'DLSS_BackendPreset'), 'X_Transformer2');
    assert.strictEqual(get(id, 'DLSS_NewSharpness'), 0.3);
    assert.deepStrictEqual([get(id, 'DLSSFrameGen'), get(id, 'FSR3_FrameGeneration'), get(id, 'RayTracing'), get(id, 'FilmGrain'), get(id, 'MotionBlur'), get(id, 'TextureQuality'), get(id, 'QuickPresets')], [true, undefined, false, false, 'Off', 'High', 'Custom']);
    assert.deepStrictEqual(p[id].manual, ['reflex'], 'o que o arquivo não tem vira aviso');
    assert.ok(!Object.keys(p[id].changes).some((k) => k.startsWith('/video/')));
    assert.deepStrictEqual(Graphics.patchText(FILE, p[id].changes).skipped, [], 'todo valor existe no jogo');
  }
  assert.deepStrictEqual(['bonito', 'equilibrado', 'fluido'].map((id) => get(id, 'CrowdDensity')), ['Medium', 'Medium', 'Low']);
  assert.deepStrictEqual(warnings(opts, { ...PC, hags: false }), ['hags', 'vsync', 'ram']);
});

test('outras placas: AMD não mexe no upscaler, 60 Hz não liga geração de quadros', async () => {
  const opts = await options();
  const amd = plan(opts, { ...PC, gpu: 'AMD Radeon RX 6700 XT', vram: 12 }).equilibrado;
  assert.ok(!Object.keys(amd.changes).some((k) => /DLSS|ResolutionScaling/.test(k)));
  assert.deepStrictEqual(amd.manual, []);
  assert.strictEqual(plan(opts, { ...PC, hz: 60 }).fluido.changes['/graphics/dynamicresolution/DLSSFrameGen'], false);
  const strong = plan(opts, { ...PC, gpu: 'NVIDIA GeForce RTX 4080', vram: 16 }).bonito.changes;
  assert.strictEqual(strong['/graphics/raytracing/RayTracing'], true);
  assert.deepStrictEqual(['NVIDIA GeForce RTX 4060', 'NVIDIA GeForce RTX 4070', 'NVIDIA GeForce GTX 1660', 'AMD Radeon RX 9070 XT', 'NVIDIA GeForce RTX 3050'].map((g) => gpuLevel(g, 8)), [2, 3, 1, 3, 1]);
  assert.strictEqual(bestGpu([{ name: 'AMD Radeon(TM) Graphics', vram: 5e8 }, { name: 'NVIDIA GeForce RTX 4060', vram: 8e9 }]).name, 'NVIDIA GeForce RTX 4060');
});

function rig({ fail, hang } = {}) {
  const root = tmp();
  const file = path.join(root, 'UserSettings.json');
  const benchDir = path.join(root, 'docs');
  fs.mkdirSync(benchDir);
  fs.writeFileSync(file, FILE);
  const seen = [];
  let open = false;
  let kills = 0;
  const t = new Tuner({
    file, benchDir, dataDir: path.join(root, 'data'), poll: 5,
    running: async () => open,
    kill: () => (kills++, (open = false)),
    launch: async () => {
      const text = fs.readFileSync(file, 'utf8');
      seen.push(/"DLSS",\s+"type": "string_list",\s+"value": "([^"]+)"/.exec(text)[1].split('-').pop());
      open = !!hang;
      if (fail === seen.length) return;
      const dir = path.join(benchDir, 'benchmarkResults', `b${seen.length}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify({ Data: { averageFps: 60 + seen.length, minFps: 40, maxFps: 90, frameGenerationType: seen.length > 1 ? 1 : 0 } }));
      fs.writeFileSync(file, text.replace('"version": 65', '"version": 66')); // o jogo reescreve ao sair
    },
  });
  return { t, file, seen, kills: () => kills };
}

test('teste automático: mede cada perfil e devolve as configurações', async () => {
  const r = rig();
  const plans = plan(await Graphics.read(r.file), PC);
  const got = await r.t.start(plans);
  assert.deepStrictEqual(r.seen, ['Balanced', 'DLAA', 'Quality', 'Quality']);
  assert.deepStrictEqual(Object.values(got).map((x) => [x.avg, x.frameGen]), [[61, false], [62, true], [63, true], [64, true]]);
  assert.strictEqual(fs.readFileSync(r.file, 'utf8'), FILE);
  assert.strictEqual((await r.t.results()).results.fluido.avg, 64);
  assert.strictEqual(r.t.run, null);
});

test('teste automático: jogo preso, falha, cancelamento e app fechado no meio', async () => {
  const hung = rig({ hang: true });
  const plans = plan(await Graphics.read(hung.file), PC);
  await hung.t.start(plans);
  assert.ok(hung.kills() >= 4);
  assert.strictEqual(fs.readFileSync(hung.file, 'utf8'), FILE);

  const bad = rig({ fail: 2 });
  await assert.rejects(bad.t.start(plans), /não gerou resultado/);
  assert.strictEqual(fs.readFileSync(bad.file, 'utf8'), FILE);
  assert.deepStrictEqual(await bad.t.results(), {});

  const stop = rig();
  stop.t.onUpdate = (run) => run?.step === 1 && !run.cancelled && stop.t.cancel();
  await assert.rejects(stop.t.start(plans), /cancelado/);
  assert.strictEqual(fs.readFileSync(stop.file, 'utf8'), FILE);

  const dead = rig();
  fs.mkdirSync(path.dirname(dead.t.copy), { recursive: true });
  fs.writeFileSync(dead.t.copy, FILE);
  fs.writeFileSync(dead.file, '{}');
  assert.strictEqual(await dead.t.recover(), true);
  assert.strictEqual(fs.readFileSync(dead.file, 'utf8'), FILE);
  assert.strictEqual(await dead.t.recover(), false);
});
