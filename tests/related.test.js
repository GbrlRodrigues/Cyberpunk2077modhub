const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NexusClient } = require('../electron/core/nexus');
const { computeRequirements, isOptional } = require('../electron/core/requirements');

/** Imita a regra do Nexus: recusa consulta com complexidade acima de 10.000. */
function fakeNexus(t, seen = []) {
  const real = global.fetch;
  t.after(() => (global.fetch = real));
  global.fetch = async (_url, opt) => {
    const { query, variables } = JSON.parse(opt.body);
    const outer = Number(/legacyModsByDomain\([^)]*count:\s*(\d+)/.exec(query)?.[1] || variables.count || 20);
    const inner = Number(/nexusRequirements\s*\(\s*count:\s*(\d+)/.exec(query)?.[1] || 20);
    const cost = outer * (10 + inner * 5);
    seen.push({ cost, ids: variables.ids.length, outer });
    const body =
      cost > 10_000
        ? { errors: [{ message: `Query has complexity of ${cost}, which exceeds max complexity of 10000` }] }
        : { data: { legacyModsByDomain: { nodes: variables.ids.slice(0, outer).map(({ modId }) => ({ modId, version: '1', updatedAt: null, modRequirements: { nexusRequirements: { nodes: [{ modId: '33442', modName: 'AudioXL', url: 'u', externalRequirement: false, notes: null }] }, dlcRequirements: [] } })) } } };
    return { ok: true, status: 200, headers: new Map(), json: async () => body };
  };
  return seen;
}

test('requisitos do Nexus: passa no limite de complexidade, com 1 ou com 130 mods', async (t) => {
  const seen = fakeNexus(t);
  const nx = new NexusClient({ dataDir: os.tmpdir(), getApiKey: () => 'k' });
  for (const n of [1, 130]) {
    const r = await nx.checkUpdates(Array.from({ length: n }, (_, i) => i + 1));
    assert.strictEqual(r.size, n);
    for (const v of r.values()) assert.strictEqual(v.requirements[0].modName, 'AudioXL');
  }
  assert.ok(seen.every((s) => s.cost <= 10_000 && s.ids <= s.outer));
});

test('AudioXL e Virtual Atelier deduzidos pelos arquivos', async () => {
  const game = fs.mkdtempSync(path.join(os.tmpdir(), 'rel-'));
  const w = (rel, text) => (fs.mkdirSync(path.dirname(path.join(game, rel)), { recursive: true }), fs.writeFileSync(path.join(game, rel), text));
  w('r6/scripts/loja.reds', '@addMethod(gameuiInGameMenuGameController)\nprotected cb func RegisterX(event: ref<VirtualShopRegistration>) -> Bool {}');
  w('r6/scripts/opc.reds', '// VirtualShopRegistration\n@if(ModuleExists("Codeware"))\nimport Codeware.UI.*');
  w('r6/scripts/va/core.reds', 'public class VirtualShopRegistration extends Event {}');
  const mods = [
    { id: 'voz', enabled: true, files: ['red4ext/plugins/AudioXL/sounds/Voz/sounds.json'] },
    { id: 'loja', enabled: true, files: ['r6/scripts/loja.reds'] },
    { id: 'opc', enabled: true, files: ['r6/scripts/opc.reds'] },
    { id: 'va', enabled: true, name: 'Virtual Atelier', files: ['r6/scripts/va/core.reds'] },
  ];
  const r = await computeRequirements(game, mods, {});
  const audio = r.voz.find((x) => x.name === 'AudioXL');
  assert.strictEqual(audio.ok, false);
  const va = r.loja.find((x) => x.name === 'Virtual Atelier');
  assert.deepStrictEqual([va.ok, va.providers], [true, ['va']]);
  assert.deepStrictEqual(r.opc.map((x) => x.key), ['redscript'], 'comentário e uso condicional não contam');
  assert.ok(!r.va.some((x) => x.name === 'Virtual Atelier'));
  mods[3].enabled = false;
  fs.mkdirSync(path.join(game, '_modmanager/disabled/va/r6/scripts/va'), { recursive: true });
  fs.renameSync(path.join(game, 'r6/scripts/va/core.reds'), path.join(game, '_modmanager/disabled/va/r6/scripts/va/core.reds'));
  const off = (await computeRequirements(game, mods, {})).loja.find((x) => x.name === 'Virtual Atelier');
  assert.deepStrictEqual([off.ok, off.notes], [false, 'off']);
});

test('requisito opcional e externo não contam como faltando', async () => {
  assert.ok(isOptional('Optional, required for the Voice Navigation'));
  assert.ok(isOptional('Recommended, to see street names.'));
  assert.ok(!isOptional('Required. Recommended version 1.2'));
  assert.ok(!isOptional('NOT optional'));
  const mods = [{ id: 'a', enabled: true, files: [], nexus: { modId: 1, requirements: [{ modId: 5, modName: 'X', notes: 'Optional' }, { external: true, modName: 'Site', url: 'https://x.y' }] } }];
  const r = (await computeRequirements(os.tmpdir(), mods, {})).a;
  assert.deepStrictEqual(r.map((x) => [x.name, x.ok, !!x.optional, !!x.external]), [['X', false, true, false], ['Site', null, false, true]]);
});

test('desinstalar: quem depende (em cadeia) e o que fica sem uso', async () => {
  const { dependentsOf, orphansOf } = await import('../src/related.mjs');
  const mods = ['cet', 'atelier', 'loja', 'roupa', 'audioxl', 'voz', 'solto'].map((id) => ({ id, name: id }));
  const need = (p, extra) => ({ key: p, name: p, ok: true, providers: [p], ...extra });
  const reqs = { atelier: [need('cet')], loja: [need('atelier')], roupa: [need('loja'), need('cet')], voz: [need('audioxl')], solto: [need('atelier', { optional: true })] };
  const deps = dependentsOf('atelier', mods, reqs);
  assert.deepStrictEqual(deps.map((d) => [d.mod.id, d.via, d.optional]), [['loja', 'atelier', false], ['roupa', 'loja', false], ['solto', 'atelier', true]]);
  assert.deepStrictEqual(orphansOf(['voz'], mods, reqs).map((o) => o.id), ['audioxl']);
  assert.deepStrictEqual(orphansOf(['loja'], mods, reqs), [], 'o atelier ainda é usado pelo solto');
  assert.deepStrictEqual(dependentsOf('voz', mods, reqs), []);
});
