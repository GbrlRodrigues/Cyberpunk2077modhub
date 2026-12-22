const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const Saves = require('../electron/core/saves');
const { diagnose } = require('../electron/core/diagnostics');
const Companion = require('../electron/core/companion');
const { parseCommands } = require('../electron/core/commands');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'tools-'));
const write = (root, rel, c) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), c);
};

test('backup dos saves: um só, substituído a cada vez', async () => {
  const root = tmp();
  const saves = path.join(root, 'saves');
  const dest = path.join(root, 'Backup dos saves');
  write(saves, 'ManualSave-1/sav.dat', 'v1');
  const m1 = await Saves.backup(saves, dest);
  assert.strictEqual(m1.files, 1);
  fs.rmSync(path.join(saves, 'ManualSave-1'), { recursive: true });
  write(saves, 'AutoSave-2/sav.dat', 'v2');
  await Saves.backup(saves, dest);
  assert.ok(fs.existsSync(path.join(dest, 'AutoSave-2/sav.dat')));
  assert.ok(!fs.existsSync(path.join(dest, 'ManualSave-1')), 'o backup anterior foi substituído');
  assert.deepStrictEqual(fs.readdirSync(root).sort(), ['Backup dos saves', 'saves'], 'nada de pastas temporárias sobrando');
  assert.ok((await Saves.info(dest)).date);
});

test('diagnóstico: só erros recentes, ligados ao mod certo', async () => {
  const game = tmp();
  write(game, 'red4ext/logs/red4ext.log', '[info] ok\n[error] Failed to load plugin ArchiveXL\n[warning] slow');
  write(game, 'r6/logs/redscript_rCURRENT.log', 'ERROR at EquipmentEx/Main.reds:10: undefined type');
  write(game, 'bin/x64/plugins/cyber_engine_tweaks/cyber_engine_tweaks.log', '[info] all good');
  const old = path.join(game, 'red4ext/logs/velho.log');
  write(game, 'red4ext/logs/velho.log', '[error] antigo');
  const t = new Date(Date.now() - 3 * 86400_000);
  fs.utimesSync(old, t, t);
  const mods = [
    { id: 'a', name: 'ArchiveXL', installedAt: new Date(Date.now() - 3600_000).toISOString(), ownedDirs: ['red4ext/plugins/ArchiveXL'] },
    { id: 'b', name: 'Equipment-EX', installedAt: new Date(Date.now() - 5 * 86400_000).toISOString(), ownedDirs: ['r6/scripts/EquipmentEx'] },
  ];
  const r = await diagnose(game, mods, { lastSession: new Date(Date.now() - 1800_000).toISOString(), previousSession: new Date(Date.now() - 86400_000).toISOString() });
  assert.strictEqual(r.totalErrors, 2);
  assert.ok(!r.sources.some((s) => s.file.endsWith('velho.log')), 'log antigo ignorado');
  const all = r.sources.flatMap((s) => s.errors);
  assert.strictEqual(all.find((e) => /ArchiveXL/.test(e.text)).mod.id, 'a');
  assert.strictEqual(all.find((e) => /EquipmentEx/.test(e.text)).mod.id, 'b');
  assert.deepStrictEqual(r.recentMods.map((m) => m.id), ['a']);
});

test('overlay: instala só com CET e gera os comandos dos mods ligados', async () => {
  const game = tmp();
  const mods = [{ id: 'x', enabled: true, name: 'X', commands: parseCommands('F5 - abrir\nGame.AddToInventory("Items.money", 10)').hotkeys.map((h) => ({ type: 'hotkey', ...h })) }];
  assert.strictEqual((await Companion.sync(game, mods)).installed, false, 'sem CET não instala');
  write(game, 'bin/x64/plugins/cyber_engine_tweaks.asi', 'x');
  const r = await Companion.sync(game, mods);
  assert.ok(r.installed);
  const data = fs.readFileSync(path.join(game, Companion.REL_DIR, 'data.lua'), 'utf8');
  assert.match(data, /keys = "F5", desc = "abrir"/);
  assert.ok(fs.existsSync(path.join(game, Companion.REL_DIR, 'init.lua')));
  await Companion.remove(game);
  assert.ok(!fs.existsSync(path.join(game, Companion.REL_DIR)));
});
