// Testes do núcleo usando uma pasta que imita a do Cyberpunk 2077.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');
const { ModManager } = require('../electron/core/modManager');
const { parseNexusFilename } = require('../electron/core/archive');

const bin = require('7zip-bin').path7za;
try { fs.chmodSync(bin, 0o755); } catch {}

async function write(root, rel, content) {
  const p = path.join(root, rel);
  await fsp.mkdir(path.dirname(p), { recursive: true });
  await fsp.writeFile(p, content);
}
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const has = (root, rel) => fs.existsSync(path.join(root, rel));

/** Cria um .zip a partir de um mapa { caminho: conteúdo }. */
async function makeZip(dir, name, files) {
  const src = path.join(dir, `src-${name}`);
  for (const [rel, content] of Object.entries(files)) await write(src, rel, content);
  const zip = path.join(dir, name);
  execFileSync(bin, ['a', '-tzip', zip, '.'], { cwd: src, stdio: 'ignore' });
  return zip;
}

async function setup() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'modhub-test-'));
  const game = path.join(root, 'Cyberpunk 2077');
  await write(game, 'bin/x64/Cyberpunk2077.exe', 'exe');
  await write(game, 'archive/pc/content/basegame.archive', 'base');
  await fsp.mkdir(path.join(game, 'archive/pc/mod'), { recursive: true });
  await write(game, 'r6/config/settings.ini', 'ORIGINAL');
  const mm = new ModManager({ dataDir: path.join(root, 'data'), getGameDir: () => game });
  return { root, game, mm };
}

async function install(mm, src) {
  const plan = await mm.prepareInstall(src);
  return { plan, mod: await mm.commitInstall(plan.planId) };
}

test('nome de arquivo do Nexus vira nome + ID', () => {
  assert.deepStrictEqual(parseNexusFilename('Ultimate Mod-12345-1-2-1700000000.zip'), { name: 'Ultimate Mod', nexusId: 12345 });
  assert.deepStrictEqual(parseNexusFilename('Simple_Mod-987-1700000000.7z'), { name: 'Simple Mod', nexusId: 987 });
  assert.strictEqual(parseNexusFilename('qualquer.zip').nexusId, null);
});

test('instala zip com estrutura de raiz e pasta embrulho', async () => {
  const { root, game, mm } = await setup();
  const zip = await makeZip(root, 'Cool-100-1-0-1700000000.zip', {
    'Cool Mod/archive/pc/mod/cool.archive': 'A',
    'Cool Mod/r6/scripts/Cool/cool.reds': 'R',
    'Cool Mod/README.txt': 'leia',
  });
  const { plan, mod } = await install(mm, zip);
  assert.strictEqual(plan.fileCount, 2);
  assert.deepStrictEqual(plan.ignored, ['README.txt']);
  assert.strictEqual(mod.nexus.modId, 100);
  assert.ok(has(game, 'archive/pc/mod/cool.archive'));
  assert.ok(has(game, 'r6/scripts/Cool/cool.reds'));
  assert.deepStrictEqual(mod.ownedDirs, ['r6/scripts/Cool']);
  assert.ok(mod.size > 0);
});

test('heurística: CET solto, .archive solto e .reds solto', async () => {
  const { root, game, mm } = await setup();
  const zip = await makeZip(root, 'Mix.zip', {
    'MyCet/init.lua': 'lua',
    'MyCet/data/x.json': '{}',
    'Thing.archive': 'a',
    'logic.reds': 'r',
  });
  await install(mm, zip);
  assert.ok(has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/init.lua'));
  assert.ok(has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/data/x.json'));
  assert.ok(has(game, 'archive/pc/mod/Thing.archive'));
  assert.ok(has(game, 'r6/scripts/Mix/logic.reds'));
});

test('estrutura desconhecida não instala nada', async () => {
  const { root, mm } = await setup();
  const zip = await makeZip(root, 'Nada.zip', { 'leia.txt': 'x' });
  await assert.rejects(mm.prepareInstall(zip), /Não reconheci/);
});

test('desinstalação apaga tudo, inclusive arquivos criados em jogo', async () => {
  const { root, game, mm } = await setup();
  const zip = await makeZip(root, 'Cet.zip', {
    'bin/x64/plugins/cyber_engine_tweaks/mods/Cet/init.lua': 'lua',
  });
  const { mod } = await install(mm, zip);
  // O mod gera config e log quando o jogo roda:
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/Cet/config.json', '{}');
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/Cet/logs/a.log', 'x');
  await mm.uninstall(mod.id);
  assert.ok(!has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/Cet'));
  assert.ok(has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods'), 'pasta de mods do CET continua');
  assert.ok(!has(game, '_modmanager/layers'));
  assert.strictEqual((await mm.listMods()).length, 0);
});

test('desligar guarda arquivos e configs; religar devolve tudo', async () => {
  const { root, game, mm } = await setup();
  const zip = await makeZip(root, 'Cet.zip', { 'MyCet/init.lua': 'lua' });
  const { mod } = await install(mm, zip);
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/settings.json', 'MINHAS');
  await mm.disable(mod.id);
  assert.ok(!has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet'));
  assert.ok(has(game, `_modmanager/disabled/${mod.id}/bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/settings.json`));
  await mm.enable(mod.id);
  assert.strictEqual(read(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/settings.json'), 'MINHAS');
  assert.ok(has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/MyCet/init.lua'));
  assert.ok(!has(game, `_modmanager/disabled/${mod.id}`));
});

test('conflito: B sobrescreve A; remover B devolve o arquivo de A', async () => {
  const { root, game, mm } = await setup();
  const za = await makeZip(root, 'A.zip', { 'archive/pc/mod/shared.archive': 'A', 'archive/pc/mod/a.archive': 'a' });
  const zb = await makeZip(root, 'B.zip', { 'archive/pc/mod/shared.archive': 'B' });
  const { mod: a } = await install(mm, za);
  const planB = await mm.prepareInstall(zb);
  assert.strictEqual(planB.conflicts.length, 1);
  assert.strictEqual(planB.conflicts[0].owner, a.id);
  const b = await mm.commitInstall(planB.planId);
  assert.strictEqual(read(game, 'archive/pc/mod/shared.archive'), 'B');

  await mm.uninstall(b.id);
  assert.strictEqual(read(game, 'archive/pc/mod/shared.archive'), 'A');

  await mm.uninstall(a.id);
  assert.ok(!has(game, 'archive/pc/mod/shared.archive'));
  assert.ok(has(game, 'archive/pc/mod'), 'archive/pc/mod nunca é apagada');
  assert.ok(!has(game, '_modmanager'), 'nada sobra da pasta interna do app');
});

test('conflito em cadeia: remover o do meio mantém o de cima no jogo', async () => {
  const { root, game, mm } = await setup();
  const mk = (n) => makeZip(root, `${n}.zip`, { 'archive/pc/mod/x.archive': n });
  const { mod: a } = await install(mm, await mk('A'));
  const { mod: b } = await install(mm, await mk('B'));
  const { mod: c } = await install(mm, await mk('C'));
  await mm.uninstall(b.id);
  assert.strictEqual(read(game, 'archive/pc/mod/x.archive'), 'C');
  await mm.uninstall(c.id);
  assert.strictEqual(read(game, 'archive/pc/mod/x.archive'), 'A');
  await mm.uninstall(a.id);
  assert.ok(!has(game, 'archive/pc/mod/x.archive'));
});

test('arquivo original do jogo é guardado e restaurado', async () => {
  const { root, game, mm } = await setup();
  const zip = await makeZip(root, 'Ini.zip', { 'r6/config/settings.ini': 'MOD' });
  const plan = await mm.prepareInstall(zip);
  assert.strictEqual(plan.conflicts[0].owner, '_base');
  const mod = await mm.commitInstall(plan.planId);
  assert.strictEqual(read(game, 'r6/config/settings.ini'), 'MOD');
  await mm.disable(mod.id);
  assert.strictEqual(read(game, 'r6/config/settings.ini'), 'ORIGINAL');
  await mm.enable(mod.id);
  assert.strictEqual(read(game, 'r6/config/settings.ini'), 'MOD');
  await mm.uninstall(mod.id);
  assert.strictEqual(read(game, 'r6/config/settings.ini'), 'ORIGINAL');
  assert.ok(has(game, 'r6/config'));
});

test('desinstalar mod desligado que tinha sobrescrito outro', async () => {
  const { root, game, mm } = await setup();
  const { mod: a } = await install(mm, await makeZip(root, 'A.zip', { 'archive/pc/mod/s.archive': 'A' }));
  const { mod: b } = await install(mm, await makeZip(root, 'B.zip', { 'archive/pc/mod/s.archive': 'B' }));
  await mm.disable(b.id);
  assert.strictEqual(read(game, 'archive/pc/mod/s.archive'), 'A');
  await mm.uninstall(b.id);
  assert.strictEqual(read(game, 'archive/pc/mod/s.archive'), 'A');
  assert.ok(!has(game, `_modmanager/disabled/${b.id}`));
  await mm.uninstall(a.id);
  assert.ok(!has(game, 'archive/pc/mod/s.archive'));
});

test('importa mods instalados à mão e depois desinstala limpo', async () => {
  const { game, mm } = await setup();
  await write(game, 'archive/pc/mod/manual.archive', 'm');
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/Manual/init.lua', 'l');
  await write(game, 'r6/scripts/ManualReds/x.reds', 'r');
  const found = await mm.scanUnmanaged();
  assert.deepStrictEqual(found.map((f) => f.name).sort(), ['Manual', 'ManualReds', 'manual']);
  const mods = await mm.adopt(found);
  assert.strictEqual((await mm.scanUnmanaged()).length, 0, 'já importados não aparecem de novo');
  for (const m of mods) await mm.uninstall(m.id);
  assert.ok(!has(game, 'archive/pc/mod/manual.archive'));
  assert.ok(!has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/Manual'));
  assert.ok(!has(game, 'r6/scripts/ManualReds'));
});

test('instala a partir de uma pasta (copia, não move a origem)', async () => {
  const { root, game, mm } = await setup();
  const src = path.join(root, 'PastaMod');
  await write(src, 'archive/pc/mod/p.archive', 'p');
  await install(mm, src);
  assert.ok(has(game, 'archive/pc/mod/p.archive'));
  assert.ok(has(src, 'archive/pc/mod/p.archive'));
});
