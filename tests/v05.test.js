const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { ModHistory } = require('../electron/core/modHistory');
const { listSaves } = require('../electron/core/saveList');
const Graphics = require('../electron/core/graphics');
const { listBenchmarks } = require('../electron/core/benchmark');
const { Live } = require('../electron/core/live');
const { REL_DIR } = require('../electron/core/companion');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'v05-'));
const write = (root, rel, c, date) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof c === 'string' ? c : JSON.stringify(c));
  if (date) fs.utimesSync(p, date, date);
};
const mod = (name, enabled = true, nexusId) => ({ name, enabled, nexus: nexusId ? { modId: nexusId, name } : null });
const day = (n) => new Date(Date.UTC(2026, 11, n, 12));

test('saves: informações, mods da época e o que falta hoje', async () => {
  const root = tmp();
  const h = new ModHistory(path.join(root, 'h.json'));
  await h.record([mod('A'), mod('B', true, 7), mod('C')], day(10));
  await h.record([mod('A'), mod('B', true, 7), mod('C')], day(11));
  assert.strictEqual((await h.load()).length, 1, 'conjunto igual não gera foto nova');
  const meta = { Data: { metadata: { level: 23.0, streetCred: 40, playthroughTime: 7200.5, lifePath: 'Nomad', trackedQuestEntry: 'LocKey#123', buildPatch: '2.31' } } };
  write(root, 's/ManualSave-3/sav.dat', 'x', day(12));
  write(root, 's/ManualSave-3/metadata.9.json', meta);
  write(root, 's/AutoSave-0/sav.dat', 'x', day(5));
  write(root, 's/AutoSave-0/metadata.9.json', '{quebrado');
  write(root, 's/vazia/nada.txt', 'x');
  // B mudou de nome mas é o mesmo no Nexus; C foi desligado; A foi removido; D é novo
  const saves = await listSaves(path.join(root, 's'), [mod('B novo nome', true, 7), mod('C', false), mod('D')], h);
  assert.deepStrictEqual(saves.map((s) => s.folder), ['ManualSave-3', 'AutoSave-0']);
  const [m, a] = saves;
  assert.strictEqual(m.level, 23);
  assert.strictEqual(m.playTime, 7201);
  assert.strictEqual(m.quest, null, 'chave interna não aparece');
  assert.deepStrictEqual(m.missing, [{ name: 'A', state: 'removido' }, { name: 'C', state: 'desligado' }]);
  assert.deepStrictEqual(m.added, ['D']);
  assert.strictEqual(a.mods, null, 'antes do histórico: não inventa');
  assert.strictEqual(a.type, 'auto');
});

const SETTINGS = `\uFEFF{
    "version": 65,
    "data": [
        { "group_name": "/graphics/basic", "options": [
            { "name": "FieldOfView", "type": "float", "value": 80.0, "default_value": 80.0, "min_value": 70.0, "max_value": 100.0, "step_value": 5.0 },
            { "name": "FilmGrain", "type": "bool", "value": true, "default_value": true },
            { "name": "MotionBlur", "type": "string_list", "is_dynamic": false, "value": "Low", "index": 1, "default_index": 1, "values": ["Off", "Low", "High"] },
            { "name": "Anisotropy", "type": "int_list", "value": 8, "index": 2, "default_index": 0, "values": [1, 4, 8, 16] } ] },
        { "group_name": "/video/display", "options": [ { "name": "Resolution", "type": "string_list", "is_dynamic": true, "value": "1920x1080", "index": 3 } ] },
        { "group_name": "/key_bindings/x", "options": [ { "name": "FilmGrain", "type": "name", "value": "IK_\\"N", "default_value": "IK_N" } ] }
    ]
}`;

test('gráficos: muda só os valores pedidos, byte a byte', async () => {
  const same = Graphics.patchText(SETTINGS, {});
  assert.strictEqual(same.text, SETTINGS);
  const r = Graphics.patchText(SETTINGS, {
    '/graphics/basic/FieldOfView': 95,
    '/graphics/basic/FilmGrain': false,
    '/graphics/basic/MotionBlur': 'High',
    '/graphics/basic/Anisotropy': 16,
    '/video/display/Resolution': '3840x2160',
    '/graphics/basic/NaoExiste': 1,
    '/key_bindings/x/FilmGrain': 'IK_A',
  });
  const expected = SETTINGS.replace('"value": 80.0', '"value": 95.0')
    .replace('"bool", "value": true', '"bool", "value": false')
    .replace('"value": "Low", "index": 1', '"value": "High", "index": 2')
    .replace('"value": 8, "index": 2', '"value": 16, "index": 3');
  assert.strictEqual(r.text, expected);
  assert.strictEqual(r.applied.length, 4);
  assert.deepStrictEqual(r.skipped, ['/video/display/Resolution', '/graphics/basic/NaoExiste', '/key_bindings/x/FilmGrain']);
  assert.match(Graphics.patchText(SETTINGS, { '/graphics/basic/FieldOfView': 500 }).text, /"value": 100\.0/, 'respeita o máximo');
  assert.throws(() => Graphics.patchText('{ "data": [', {}), /inesperado/);
});

test('gráficos: aplica com cópia para desfazer', async () => {
  const root = tmp();
  const f = path.join(root, 'UserSettings.json');
  const u = path.join(root, 'd', 'undo.json');
  fs.writeFileSync(f, SETTINGS);
  await Graphics.apply(f, { '/graphics/basic/FilmGrain': false }, u);
  assert.strictEqual((await Graphics.read(f)).find((o) => o.name === 'FilmGrain').value, false);
  assert.strictEqual((await Graphics.apply(f, { '/graphics/basic/FilmGrain': false }, u)).applied, 0, 'sem mudança não troca a cópia');
  await Graphics.undo(f, u);
  assert.strictEqual(fs.readFileSync(f, 'utf8'), SETTINGS);
});

test('benchmark: ordem e o que mudou entre os testes', async () => {
  const root = tmp();
  const h = new ModHistory(path.join(root, 'h.json'));
  await h.record([mod('A')], day(1));
  await h.record([mod('A'), mod('HD')], day(3));
  const run = (avg, dlss) => ({ RootType: 'worldBenchmarkSummary', Data: { gameVersion: '2.31', gpuName: 'RTX 4060', averageFps: avg, minFps: 40, maxFps: 99, renderWidth: 1920, renderHeight: 1080, DLSSQuality: dlss } });
  write(root, 'b/benchmarkResults/b1/summary.json', run(78, 1), day(2));
  write(root, 'b/benchmarkResults/b2/summary.json', run(71, 2), day(4));
  write(root, 'b/outra/summary.json', { nada: 1 });
  const [last, first] = await listBenchmarks(path.join(root, 'b'), h);
  assert.strictEqual(last.avg, 71);
  assert.strictEqual(last.changes.fps, -7);
  assert.deepStrictEqual(last.changes.mods, { added: ['HD'], removed: [] });
  assert.deepStrictEqual(last.changes.settings, [{ name: 'DLSSQuality', from: 1, to: 2 }]);
  assert.strictEqual(first.changes, undefined);
});

test('mod menu: valida o pedido e só envia com o jogo aberto', async () => {
  const game = tmp();
  const live = new Live({ getGameDir: () => game, sessionsFile: path.join(game, 's.json'), timeout: 400 });
  await assert.rejects(live.send('time', { a: 12, b: 0 }), /não está aberto/);
  write(game, `${REL_DIR}/state.json`, { playing: true });
  await assert.rejects(live.send('time', { a: 99, b: 0 }), /inválido/);
  await assert.rejects(live.send('weather', { s: 'x"); os.exit(' }), /inválido/);
  await assert.rejects(live.send('constructor'), /desconhecida|inválido/i);
  await assert.rejects(live.send('time', { a: 12, b: 0 }), /não respondeu/);
  assert.match(fs.readFileSync(path.join(game, REL_DIR, 'inbox.lua'), 'utf8'), /action = "time", a = 12, b = 0/);
});

test('sessões: importa só as terminadas, uma vez', async () => {
  const game = tmp();
  const live = new Live({ getGameDir: () => game, sessionsFile: path.join(game, 's.json') });
  const old = new Date(Date.now() - 60_000);
  write(game, `${REL_DIR}/session-100.json`, { id: 100, elapsed: 700, played: 600, earned: 48000, districts: { Watson: 600 } }, old);
  write(game, `${REL_DIR}/session-101.json`, { id: 101, elapsed: 20, played: 5 }, old);
  write(game, `${REL_DIR}/state.json`, { playing: true });
  assert.strictEqual((await live.importSessions()).length, 0, 'jogo aberto: espera');
  fs.utimesSync(path.join(game, REL_DIR, 'state.json'), old, old);
  const [a, b] = await Promise.all([live.importSessions(), live.importSessions()]);
  assert.strictEqual(a.length + b.length, 1);
  assert.strictEqual((await live.sessions())[0].earned, 48000);
  assert.strictEqual(fs.readdirSync(path.join(game, REL_DIR)).filter((f) => f.startsWith('session-')).length, 0);
});
