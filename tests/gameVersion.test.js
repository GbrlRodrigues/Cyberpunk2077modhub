const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const G = require('../electron/core/gameVersion');

test('lê a versão de um .exe do Windows sem abrir processos', async () => {
  const exe = path.join(__dirname, '..', 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
  assert.strictEqual(await G.readPeVersion(exe), '21.07');
  const first = await G.readGameVersion(exe);
  assert.strictEqual(await G.readGameVersion(exe, first), first, 'arquivo igual: usa o que já estava salvo');
});

test('detecta patch pela versão, ou pela impressão digital quando não há versão', () => {
  assert.ok(G.changed({ version: '2.3', fingerprint: 'a' }, { version: '2.31', fingerprint: 'b' }));
  assert.ok(!G.changed({ version: '2.3', fingerprint: 'a' }, { version: '2.3', fingerprint: 'b' }));
  assert.ok(G.changed({ version: null, fingerprint: 'a' }, { version: '2.3', fingerprint: 'b' }));
  assert.ok(!G.changed({ version: null, fingerprint: 'a' }, { version: '2.3', fingerprint: 'a' }));
});
