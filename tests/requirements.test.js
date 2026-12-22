const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { frameworksFor, computeRequirements } = require('../electron/core/requirements');

const touch = (root, rel) => {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), 'x');
};

test('frameworks deduzidos pelos arquivos do mod', () => {
  assert.deepStrictEqual(frameworksFor({ files: ['archive/pc/mod/a.archive.xl', 'r6/scripts/A/a.reds', 'r6/tweaks/A/a.yaml'] }).sort(), ['archivexl', 'redscript', 'tweakxl']);
  assert.deepStrictEqual(frameworksFor({ files: ['bin/x64/plugins/cyber_engine_tweaks/mods/X/init.lua'] }), ['cet']);
  assert.deepStrictEqual(frameworksFor({ files: ['red4ext/plugins/ArchiveXL/ArchiveXL.dll', 'r6/scripts/ArchiveXL/x.reds'] }).sort(), ['red4ext', 'redscript'], 'o ArchiveXL não exige ele mesmo');
});

test('aponta o que falta, incluindo requisitos do Nexus e -modded', async () => {
  const game = fs.mkdtempSync(path.join(os.tmpdir(), 'req-'));
  touch(game, 'red4ext/RED4ext.dll');
  touch(game, 'engine/tools/scc.exe');
  const mods = [
    { id: 'a', enabled: true, files: ['archive/pc/mod/a.xl', 'r6/scripts/a/a.reds'], nexus: { modId: 10, requirements: [{ modId: 4885, modName: 'Mod Settings' }, { modId: 11, modName: 'Outro mod' }] } },
    { id: 'b', enabled: true, files: ['archive/pc/mod/b.archive'], nexus: { modId: 11 } },
    { id: 'c', enabled: true, files: ['mods/Cool/info.json'] },
  ];
  const r = await computeRequirements(game, mods, { launchArgs: '' });
  const a = Object.fromEntries(r.a.map((x) => [x.name, x.ok]));
  assert.deepStrictEqual(a, { ArchiveXL: false, redscript: true, 'Mod Settings': false, 'Outro mod': true });
  assert.strictEqual(r.b.length, 0);
  assert.strictEqual(r.c[0].ok, false);
  assert.strictEqual(r.c[0].notes, 'args');
});
