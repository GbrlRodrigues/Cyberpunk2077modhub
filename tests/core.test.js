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
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks.asi', 'cet instalado');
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
  await write(game, 'archive/pc/mod/solto.archive', 'm');
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/Manual/init.lua', 'l');
  await write(game, 'r6/scripts/ManualReds/x.reds', 'r');
  const found = await mm.scanUnmanaged();
  assert.deepStrictEqual(found.map((f) => f.name).sort(), ['Manual', 'ManualReds', 'solto']);
  const mods = await mm.adopt(found);
  assert.strictEqual((await mm.scanUnmanaged()).length, 0, 'já importados não aparecem de novo');
  for (const m of mods) await mm.uninstall(m.id);
  assert.ok(!has(game, 'archive/pc/mod/solto.archive'));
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

// ---------- importação agrupada, frameworks e reconhecimento pelo zip ----------

/** Simula um mod "instalado à mão": extrai o zip direto na pasta do jogo. */
function handInstall(zip, game) {
  execFileSync(bin, ['x', '-y', `-o${game}`, zip], { stdio: 'ignore' });
}

async function frameworkZips(root) {
  return {
    cet: await makeZip(root, 'CyberEngineTweaks_1_39_2.zip', {
      'bin/x64/plugins/cyber_engine_tweaks.asi': 'asi',
      'bin/x64/version.dll': 'v',
      'bin/x64/global.ini': 'g',
      'bin/x64/plugins/cyber_engine_tweaks/fonts/a.ttf': 'f',
    }),
    red4ext: await makeZip(root, 'RED4ext_1.32.3.zip', { 'bin/x64/winmm.dll': 'w', 'red4ext/RED4ext.dll': 'r' }),
    redscript: await makeZip(root, 'redscript_0.5.32.zip', {
      'engine/tools/scc.exe': 's',
      'engine/config/base/scripts.ini': 'i',
      'r6/config/cybercmd/scc.toml': 't',
    }),
    equip: await makeZip(root, 'Equipment-EX_1.3.3.zip', {
      'archive/pc/mod/EquipmentEx.archive': 'a',
      'archive/pc/mod/EquipmentEx.archive.xl': 'x',
      'r6/config/redsUserHints/EquipmentEx.toml': 'h',
      'r6/scripts/EquipmentEx/EquipmentEx.reds': 'r',
    }),
    tweakxl: await makeZip(root, 'TweakXL_1.13.0.zip', { 'red4ext/plugins/TweakXL/TweakXL.dll': 'd' }),
    cetmod: await makeZip(root, 'CetMod.zip', { 'bin/x64/plugins/cyber_engine_tweaks/mods/CetMod/init.lua': 'l' }),
  };
}

test('importação agrupa por nome e reconhece CET, RED4ext e redscript', async () => {
  const { root, game, mm } = await setup();
  const z = await frameworkZips(root);
  for (const zip of Object.values(z)) handInstall(zip, game);
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/bindings.json', '{}'); // criado pelo CET em uso
  const found = await mm.scanUnmanaged();
  const byName = Object.fromEntries(found.map((f) => [f.name, f]));
  assert.deepStrictEqual(Object.keys(byName).sort(), ['CetMod', 'Cyber Engine Tweaks', 'EquipmentEx', 'RED4ext', 'TweakXL', 'redscript']);
  assert.strictEqual(byName.EquipmentEx.files.length, 4, 'archive + .xl + scripts + dica do redscript');
  assert.ok(byName['Cyber Engine Tweaks'].files.includes('bin/x64/plugins/cyber_engine_tweaks/bindings.json'));
  assert.ok(!byName['Cyber Engine Tweaks'].files.some((f) => f.includes('/mods/')), 'mods do CET não são do CET');
  assert.ok(!byName.RED4ext.files.some((f) => f.includes('/plugins/')), 'plugins não são do RED4ext');
});

test('desinstalar o CET não apaga os mods de CET nem os plugins do RED4ext', async () => {
  const { root, game, mm } = await setup();
  const z = await frameworkZips(root);
  const { mod: cet } = await install(mm, z.cet);
  const { mod: r4 } = await install(mm, z.red4ext);
  await install(mm, z.cetmod);
  await install(mm, z.tweakxl);
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/bindings.json', '{}');
  await write(game, 'red4ext/logs/red4ext.log', 'log');
  await mm.uninstall(cet.id);
  await mm.uninstall(r4.id);
  assert.ok(!has(game, 'bin/x64/plugins/cyber_engine_tweaks.asi'));
  assert.ok(!has(game, 'bin/x64/plugins/cyber_engine_tweaks/bindings.json'), 'config do CET some');
  assert.ok(!has(game, 'red4ext/logs'), 'log do RED4ext some');
  assert.ok(has(game, 'bin/x64/plugins/cyber_engine_tweaks/mods/CetMod/init.lua'), 'mod de CET fica');
  assert.ok(has(game, 'red4ext/plugins/TweakXL/TweakXL.dll'), 'plugin fica');
});

test('arrastar o zip de um mod já instalado junta os cards importados, sem copiar', async () => {
  const { root, game, mm } = await setup();
  const z = await frameworkZips(root);
  handInstall(z.equip, game);
  // Importação manual partida em dois (como na versão antiga)
  const found = await mm.scanUnmanaged();
  const eq = found.find((f) => f.name === 'EquipmentEx');
  await mm.adopt([
    { name: 'EquipmentEx', kinds: ['archive'], files: eq.files.filter((f) => f.startsWith('archive/')) },
    { name: 'Equipment-EX', kinds: ['redscript'], files: eq.files.filter((f) => !f.startsWith('archive/')) },
  ]);
  const [a, b] = await mm.listMods();
  await mm.updateMod(b.id, { notes: 'meus comandos', nexus: { modId: 6940, status: 'ok', name: 'Equipment-EX' } });
  const before = fs.statSync(path.join(game, 'archive/pc/mod/EquipmentEx.archive')).mtimeMs;

  const plan = await mm.prepareInstall(z.equip);
  assert.strictEqual(plan.conflicts.length, 0, 'idêntico não é conflito');
  assert.strictEqual(plan.absorb.count, 4);
  assert.strictEqual(plan.absorb.mods.length, 2);
  const mod = await mm.commitInstall(plan.planId);

  const mods = await mm.listMods();
  assert.strictEqual(mods.length, 1, 'os dois cards viraram um');
  assert.strictEqual(mod.name, 'Equipment-EX');
  assert.strictEqual(mod.files.length, 4);
  assert.strictEqual(mod.notes, 'meus comandos', 'anotações herdadas');
  assert.strictEqual(mod.nexus.modId, 6940, 'vínculo com o Nexus herdado');
  assert.deepStrictEqual(mod.mergedFrom.sort(), ['Equipment-EX', 'EquipmentEx']);
  assert.strictEqual(fs.statSync(path.join(game, 'archive/pc/mod/EquipmentEx.archive')).mtimeMs, before, 'arquivo não foi tocado');

  await mm.uninstall(mod.id);
  assert.ok(!has(game, 'archive/pc/mod/EquipmentEx.archive'));
  assert.ok(!has(game, 'r6/scripts/EquipmentEx'));
  assert.ok(!has(game, 'r6/config/redsUserHints/EquipmentEx.toml'));
});

test('zip de mod instalado à mão (sem importar) também é reconhecido', async () => {
  const { root, game, mm } = await setup();
  const z = await frameworkZips(root);
  handInstall(z.cet, game);
  await write(game, 'bin/x64/plugins/cyber_engine_tweaks/bindings.json', '{}');
  const plan = await mm.prepareInstall(z.cet);
  assert.strictEqual(plan.conflicts.length, 0);
  assert.strictEqual(plan.absorb.handInstalled, 4);
  const mod = await mm.commitInstall(plan.planId);
  assert.strictEqual(mod.name, 'CyberEngineTweaks');
  assert.ok(mod.ownedDirs.includes('bin/x64/plugins/cyber_engine_tweaks'));
  await mm.uninstall(mod.id);
  assert.ok(!has(game, 'bin/x64/plugins/cyber_engine_tweaks'), 'pasta do CET some por inteiro, com a config');
  assert.ok(!has(game, 'bin/x64/version.dll'));
  assert.ok(has(game, 'bin/x64/Cyberpunk2077.exe'));
});

test('zip com versão diferente substitui o que estava à mão e restaura ao desinstalar', async () => {
  const { root, game, mm } = await setup();
  await write(game, 'r6/scripts/Old/x.reds', 'VERSAO ANTIGA');
  const zip = await makeZip(root, 'Old_2.0.zip', { 'r6/scripts/Old/x.reds': 'VERSAO NOVA' });
  const plan = await mm.prepareInstall(zip);
  assert.strictEqual(plan.conflicts.length, 1);
  assert.strictEqual(plan.absorb.count, 0);
  const mod = await mm.commitInstall(plan.planId);
  assert.ok(!mod.ownedDirs.includes('r6/scripts/Old'), 'não é dono da pasta: havia arquivos de antes');
  await mm.uninstall(mod.id);
  assert.strictEqual(read(game, 'r6/scripts/Old/x.reds'), 'VERSAO ANTIGA');
});

test('parar de gerenciar não apaga nada', async () => {
  const { game, mm } = await setup();
  await write(game, 'archive/pc/mod/keep.archive', 'k');
  const [mod] = await mm.adopt(await mm.scanUnmanaged());
  await mm.forget(mod.id);
  assert.strictEqual((await mm.listMods()).length, 0);
  assert.ok(has(game, 'archive/pc/mod/keep.archive'));
  assert.strictEqual((await mm.scanUnmanaged()).length, 1, 'volta a aparecer para importar');
});

test('zip novo do mesmo mod atualiza no lugar e mantém notas, comandos e vínculo', async () => {
  const { root, game, mm } = await setup();
  const v1 = await makeZip(root, 'Cool Mod-555-1-0-1700000000.zip', { 'archive/pc/mod/cool.archive': 'v1', 'r6/scripts/Cool/old.reds': 'velho' });
  const { mod: m1 } = await install(mm, v1);
  await mm.updateMod(m1.id, { notes: 'minhas notas', commands: [{ type: 'hotkey', keys: 'F5', desc: 'menu' }], nexus: { modId: 555, status: 'ok', name: 'Cool Mod', version: '1.0' }, installedVersion: '1.0' });
  const v2 = await makeZip(root, 'Cool Mod-555-2-0-1700000001.zip', { 'archive/pc/mod/cool.archive': 'v2', 'r6/scripts/Cool/new.reds': 'novo' });
  const plan = await mm.prepareInstall(v2);
  assert.strictEqual(plan.replaces.id, m1.id);
  assert.strictEqual(plan.conflicts.length, 0, 'a versão antiga não conta como conflito');
  const m2 = await mm.commitInstall(plan.planId);
  const mods = await mm.listMods();
  assert.strictEqual(mods.length, 1);
  assert.strictEqual(read(game, 'archive/pc/mod/cool.archive'), 'v2');
  assert.ok(!has(game, 'r6/scripts/Cool/old.reds'), 'arquivo que só existia na versão antiga sai');
  assert.ok(has(game, 'r6/scripts/Cool/new.reds'));
  assert.strictEqual(m2.notes, 'minhas notas');
  assert.strictEqual(m2.commands.length, 1);
  assert.strictEqual(m2.nexus.needsRefresh, true);
  assert.strictEqual(m2.replaced.version, '1.0');
  await mm.uninstall(m2.id);
  assert.ok(!has(game, 'archive/pc/mod/cool.archive'));
  assert.ok(!has(game, 'r6/scripts/Cool'));
});
