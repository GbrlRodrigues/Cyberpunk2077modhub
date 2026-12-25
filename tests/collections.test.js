const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const F = require('../electron/core/fsutil');
const A = require('../electron/core/archive');
const X = require('../electron/core/xml');
const Fomod = require('../electron/core/fomod');
const R = require('../electron/core/replicate');
const { ModManager } = require('../electron/core/modManager');
const C = require('../electron/core/collections');

process.env.MODHUB_TEST_API = 'http://127.0.0.1'; // libera http nos downloads de teste
const FX = {"old": "dmVsb2NpZGFkZSA9IDEwCmNvciA9ICJhenVsIgp2ZWxvY2lkYWRlID0gMTAKY29yID0gImF6dWwiCnZlbG9jaWRhZGUgPSAxMApjb3IgPSAiYXp1bCIKdmVsb2NpZGFkZSA9IDEwCmNvciA9ICJhenVsIgp2ZWxvY2lkYWRlID0gMTAKY29yID0gImF6dWwiCnZlbG9jaWRhZGUgPSAxMApjb3IgPSAiYXp1bCIK", "new": "dmVsb2NpZGFkZSA9IDEwCmNvciA9ICJhbWFyZWxvIgp2ZWxvY2lkYWRlID0gMTAKY29yID0gImFtYXJlbG8iCnZlbG9jaWRhZGUgPSAxMApjb3IgPSAiYXp1bCIKdmVsb2NpZGFkZSA9IDEwCmNvciA9ICJhenVsIgp2ZWxvY2lkYWRlID0gMTAKY29yID0gImF6dWwiCnZlbG9jaWRhZGUgPSAxMApjb3IgPSAiYXp1bCIKZmltID0gdHJ1ZQo=", "patch": "QlNESUZGNDA7AAAAAAAAACcAAAAAAAAAvwAAAAAAAABCWmg5MUFZJlNZRQGh3gAAFeDAWQgAUCGAQAAgACI9RGnppCAaaaEljyGgBk1UbO/F3JFOFCQRQGh3gEJaaDkxQVkmU1kpPJdwAAAAQBBAAAQAIAAhAIKDF3JFOFCQKTyXcEJaaDkxQVkmU1lFK5C/AAAH2YAAEEAAAAIjJpYAIAAhqD1B6n6kIBoAfW8KhE4vZghUT4u5IpwoSCKVyF+A", "crc": "8DB14EDB", "xx": "XhBmLPTJthA="};
const b64 = (s) => Buffer.from(s, 'base64');
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'col-'));
function write(root, files) {
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), data);
  }
  return root;
}

test('xml: codificações, comentários e entidades', () => {
  const s = '<?xml version="1.0"?><!-- <x/> --><a:Config n="1 &gt; 0"><File Source=\'a\\b\'/><t>x &amp; <![CDATA[<y>]]></t></a:Config>';
  for (const buf of [Buffer.from(s), Buffer.from('\ufeff' + s), Buffer.from('\ufeff' + s, 'utf16le'), Buffer.from('\ufeff' + s, 'utf16le').swap16()]) {
    const n = X.parse(buf);
    assert.deepEqual([n.name, n.attrs.n, n.children[0].attrs.source, n.children[1].text], ['config', '1 > 0', 'a\\b', 'x & <y>']);
  }
});

const FOMOD = `<config><moduleName>M</moduleName>
<requiredInstallFiles><file source="core\\base.archive" destination="archive\\pc\\mod\\base.archive"/></requiredInstallFiles>
<installSteps order="Explicit">
 <installStep name="Cor"><optionalFileGroups><group name="Qual" type="SelectExactlyOne"><plugins order="Explicit">
  <plugin name="Azul"><files><folder source="azul" destination="archive\\pc\\mod"/></files><conditionFlags><flag name="cor">azul</flag></conditionFlags><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
  <plugin name="Rosa"><files><folder source="ROSA" destination="archive/pc/mod"/></files><conditionFlags><flag name="cor">rosa</flag></conditionFlags><typeDescriptor><type name="Recommended"/></typeDescriptor></plugin>
 </plugins></group></optionalFileGroups></installStep>
 <installStep name="Brilho"><visible><flagDependency flag="cor" value="azul"/></visible><optionalFileGroups><group name="Extra" type="SelectAny"><plugins>
  <plugin name="Neon"><files><file source="neon.reds" destination="r6\\scripts\\m\\"/></files><typeDescriptor><type name="Optional"/></typeDescriptor></plugin>
 </plugins></group></optionalFileGroups></installStep>
</installSteps>
<conditionalFileInstalls><patterns><pattern><dependencies operator="And"><flagDependency flag="cor" value="rosa"/><fileDependency file="r6\\x.reds" state="Missing"/></dependencies><files><file source="fuga" destination="..\\..\\fora.dll"/><file source="cond.xl" destination="archive\\pc\\mod\\cond.xl"/></files></pattern></patterns></conditionalFileInstalls></config>`;
const FILES = { 'Pasta/fomod/ModuleConfig.xml': FOMOD, 'Pasta/Core/base.archive': 'b', 'Pasta/azul/cor.archive': 'azul', 'Pasta/rosa/cor.archive': 'rosa', 'Pasta/neon.reds': 'n', 'Pasta/cond.xl': 'c', 'Pasta/fuga': 'f' };

test('fomod: escolhas da coleção, padrões do autor e condições', async () => {
  const f = await Fomod.find(write(temp(), FILES));
  const run = (choices, has) => {
    const r = Fomod.resolve(f, choices, has);
    return [r.copies.map((c) => `${c.rel}=${fs.readFileSync(c.src, 'utf8')}`).sort(), r.defaulted];
  };
  assert.deepEqual(run(null), [['archive/pc/mod/base.archive=b', 'archive/pc/mod/cond.xl=c', 'archive/pc/mod/cor.archive=rosa'], true]);
  assert.deepEqual(run(null, () => true)[0].length, 2, 'condição de arquivo do jogo');
  const azul = [{ name: 'Cor', groups: [{ name: 'Qual', choices: [{ name: 'Azul', idx: 0 }] }] }, { name: 'Brilho', groups: [{ name: 'Extra', choices: [{ name: 'neon', idx: 0 }] }] }];
  assert.deepEqual(run(azul), [['archive/pc/mod/base.archive=b', 'archive/pc/mod/cor.archive=azul', 'r6/scripts/m/neon.reds=n'], false]);
  assert.equal(await Fomod.find(write(temp(), { 'archive/pc/mod/a.archive': 'x' })), null);
});

test('réplica: acha arquivos pelo hash e aplica os ajustes do autor', async () => {
  const root = write(temp(), { 'v1/init.lua': 'errado', 'v2/init.lua': b64(FX.old), 'x.archive': 'x' });
  const lua = 'bin/x64/plugins/cyber_engine_tweaks/mods/m/init.lua';
  const r = await R.pickByHash(root, [{ path: lua.replaceAll('/', '\\'), xxh64: FX.xx }, { path: 'archive/pc/mod/novo.archive', md5: '9DD4E461268C8034F5C8564E155C67A6' }, { path: '..\\fora', md5: 'x' }, { path: 'some.txt', md5: '0' }]);
  assert.deepEqual(r.copies.map((c) => [path.relative(root, c.src).replaceAll('\\', '/'), c.rel]), [['v2/init.lua', lua], ['x.archive', 'archive/pc/mod/novo.archive']]);
  assert.deepEqual(r.missing, ['some.txt']);
  assert.deepEqual(R.bspatch(b64(FX.old), b64(FX.patch)), b64(FX.new));
  assert.throws(() => R.bspatch(b64(FX.old), b64(FX.patch).subarray(0, 40)));
  const patches = write(temp(), { [`${lua}.diff`]: b64(FX.patch) });
  const map = [{ src: r.copies[0].src, rel: lua }];
  assert.deepEqual(await R.applyPatches(map, { [lua]: FX.crc, 'nada.lua': '0' }, patches), ['nada.lua']);
  assert.deepEqual(fs.readFileSync(map[0].src), b64(FX.new));
  assert.deepEqual(await R.applyPatches(map, { [lua]: FX.crc }, patches), [lua], 'não aplica em cima de outra versão');
});

test('coleção: links do site e do botão', () => {
  const p = C.parseCollectionUrl;
  for (const u of ['https://www.nexusmods.com/games/cyberpunk2077/collections/abc123', 'https://next.nexusmods.com/cyberpunk2077/collections/abc123/revisions/latest?tab=mods', 'nxm://cyberpunk2077/collections/abc123']) assert.deepEqual(p(u), { slug: 'abc123', revision: null });
  assert.deepEqual(p('nxm://cyberpunk2077/collections/abc123/revisions/12'), { slug: 'abc123', revision: 12 });
  assert.throws(() => p('nxm://skyrim/collections/a/revisions/1'), /outro jogo/);
  for (const u of ['https://evil.com/games/cyberpunk2077/collections/a', 'nxm://cyberpunk2077/mods/1/files/2', '']) assert.equal(p(u), null);
});

test('coleção: ordem das regras, sem travar em círculos', () => {
  const mods = [1, 2, 3, 4].map((i) => ({ name: `m${i}`, source: { type: 'nexus', modId: i, fileId: i * 10, tag: `t${i}` }, phase: i === 1 ? 1 : 0 }));
  const rule = (a, type, b) => ({ source: { tag: `t${a}` }, type, reference: { repo: { modId: b, fileId: b * 10 } } });
  assert.deepEqual(C.conflictOrder({ mods, modRules: [rule(2, 'after', 4), rule(3, 'before', 4)] }), [2, 3, 1, 0]);
  assert.equal(C.conflictOrder({ mods, modRules: [rule(2, 'after', 3), rule(3, 'after', 2)] }).length, 4);
  assert.deepEqual([...C.losingFiles({ fileOverrides: ['C:\\Games\\CP\\archive\\pc\\mod\\A.archive', 'r6/x.reds', 'nada'] })], ['archive/pc/mod/a.archive', 'r6/x.reds']);
  const order = (l) => C.archiveOrder({ fbLoadOrders: [{ id: 'cyberpunk2077-archive', entries: l.map((id) => ({ id, enabled: true })) }] });
  assert.equal(order(['a.archive', 'b.archive']), null);
  assert.deepEqual(order(['b.archive', '..\\x.archive', 'a.archive']), ['b.archive', 'a.archive']);
});

// ---------- instalação completa com um Nexus de mentira ----------

async function world(t, { mods, extra = {}, bundled = {}, revs = null }) {
  const root = temp();
  const game = write(path.join(root, 'game'), { 'bin/x64/Cyberpunk2077.exe': 'x', 'archive/pc/content/a': 'a' });
  const zips = {};
  const zip = async (name, files) => {
    const out = path.join(root, `${name}.zip`);
    fs.rmSync(out, { force: true });
    await A.compress(write(fs.mkdtempSync(path.join(root, 's')), files), out);
    return fs.readFileSync(out);
  };
  const w = { root, game, hits: [], pages: [], fail: new Set(), lists: {}, zips, zip, slow: 0 };
  const srv = http.createServer(async (q, r) => {
    const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    w.hits.push(u);
    if (w.slow) await new Promise((res) => setTimeout(res, w.slow));
    const data = zips[path.posix.basename(u, '.zip')];
    r.writeHead(data ? 200 : 404, data ? { 'content-length': data.length } : {});
    r.end(data);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => (srv.closeAllConnections(), srv.close()));
  const url = (n) => `http://127.0.0.1:${srv.address().port}/${n}.zip`;
  const publish = async (rev, list, more = {}) => (zips[`rev${rev}`] = await zip(`rev${rev}`, { 'collection.json': JSON.stringify({ info: { name: 'Minha', author: 'Eu', domainName: 'cyberpunk2077' }, mods: list, modRules: [], ...more }), ...bundled }));
  await publish(1, mods, extra);
  w.latest = 1;
  w.publish = async (rev, list, more) => (await publish(rev, list, more), (w.latest = rev));
  const nexus = {
    getCollection: async (slug, rev) => (slug === 'abc' ? { revisionNumber: rev || w.latest, downloadLink: `/rev${rev || w.latest}`, collection: { name: 'Minha coleção', user: { name: 'Eu' }, latestPublishedRevision: { revisionNumber: w.latest }, game: { domainName: 'cyberpunk2077' } } } : null),
    collectionArchive: async (l) => url(l.slice(1)),
    getFiles: async (id) => w.lists[id] || null,
    downloadUrl: async ({ fileId, key }) => {
      if (w.fail.has(fileId)) throw new Error(w.fail.get?.(fileId) || 'Esse arquivo não está mais disponível no Nexus.');
      if (w.free && key !== 'boa') throw new Error('sem chave');
      return url(`f${fileId}`);
    },
    downloadTo: async () => false,
  };
  const manager = new ModManager({ dataDir: path.join(root, 'data'), getGameDir: () => game });
  const install = ({ source, name, nexus: nx, spec }) =>
    manager.run(async () => {
      const plan = await manager.prepareInstall(source, () => {}, nx, { ...spec, name });
      return { mod: await manager.commitInstall(plan.planId), notes: plan.notes, replaced: plan.replaces?.id || null };
    });
  const make = () => new C.Collections({ dir: path.join(root, 'collections'), nexus, manager, install, openPage: async (p) => w.pages.push(p), fetch });
  Object.assign(w, { manager, nexus, make, col: make(), install });
  w.read = (rel) => (fs.existsSync(path.join(game, rel)) ? fs.readFileSync(path.join(game, rel), 'utf8') : null);
  w.go = async (premium = true) => {
    await w.col.start('abc', { premium });
    await w.col.run.done;
    return w.col.view(await w.col.get('abc'));
  };
  return w;
}
const nx = (id, name, more = {}) => ({ name, version: '1.0', domainName: 'cyberpunk2077', source: { type: 'nexus', modId: id, fileId: id * 10, tag: `t${id}`, fileSize: 5 }, ...more });
const states = (v) => v.mods.map((m) => m.state).join(' ');
const MOD = 'archive/pc/mod/';

test('coleção premium: baixa, aplica regras e opções, e sai sem deixar rastro', async (t) => {
  const ref = (id) => ({ tag: `t${id}` });
  const w = await world(t, {
    mods: [
      nx(1, 'Perde'),
      nx(2, 'Ganha', { fileOverrides: [`${MOD}y.archive`] }),
      nx(3, 'Com opções', { choices: { type: 'fomod', options: [{ name: 'Cor', groups: [{ name: 'Qual', choices: [{ name: 'Azul', idx: 0 }] }] }] } }),
      nx(4, 'Opcional', { optional: true }),
      { name: 'Embutido', source: { type: 'bundle', fileExpression: 'Cfg' } },
      { name: 'De fora', source: { type: 'browse', url: 'https://site.com', instructions: 'baixe lá' } },
      nx(5, 'Sumiu'),
    ],
    extra: { modRules: [{ source: ref(2), type: 'after', reference: ref(1) }], fbLoadOrders: [{ id: 'cyberpunk2077-archive', entries: [{ id: 'x.archive' }, { id: 'cor.archive' }] }] },
    bundled: { 'bundled/Cfg/r6/tweaks/c/c.yaml': 'cfg' },
  });
  w.zips.f10 = await w.zip('f10', { [`${MOD}x.archive`]: 'um', [`${MOD}y.archive`]: 'um' });
  w.zips.f20 = await w.zip('f20', { [`${MOD}x.archive`]: 'dois', [`${MOD}y.archive`]: 'dois' });
  w.zips.f30 = await w.zip('f30', FILES);
  w.zips.f40 = await w.zip('f40', { [`${MOD}op.archive`]: 'op' });
  w.fail.add(50);
  let v = await w.col.add('https://www.nexusmods.com/games/cyberpunk2077/collections/abc');
  assert.deepEqual([v.name, v.revision, v.status, v.total], ['Minha coleção', 1, 'nova', 7]);
  v = await w.col.select('abc', ['3'], false);
  await assert.rejects(w.col.add('https://www.nexusmods.com/games/cyberpunk2077/collections/zzz'), /não encontrada/);
  v = await w.go();
  assert.equal(states(v), 'ok ok ok pendente ok manual erro');
  assert.equal(v.status, 'pronta');
  assert.deepEqual([w.read(`${MOD}x.archive`), w.read(`${MOD}y.archive`), w.read(`${MOD}cor.archive`), w.read('r6/tweaks/c/c.yaml'), w.read(`${MOD}op.archive`)], ['dois', 'um', 'azul', 'cfg', null]);
  assert.equal(w.read(`${MOD}modlist.txt`), 'x.archive\r\ncor.archive\r\n');
  assert.ok(!fs.existsSync(path.join(w.root, 'collections', 'abc', 'downloads')), 'apaga os downloads');

  // O que falhou volta na segunda tentativa, sem baixar o resto de novo, e o de fora entra à mão.
  w.fail.clear();
  w.zips.f50 = await w.zip('f50', { [`${MOD}e.archive`]: 'e' });
  w.hits.length = 0;
  v = await w.go();
  assert.deepEqual(w.hits, ['/f50.zip']);
  const out = path.join(w.root, 'fora.zip');
  fs.writeFileSync(out, await w.zip('fora1', { [`${MOD}fora.archive`]: 'fora' }));
  v = await w.col.external('abc', '5', out);
  assert.equal(states(v), 'ok ok ok pendente ok ok ok');

  v = await w.col.toggle('abc', false);
  assert.equal(w.read(`${MOD}x.archive`), null);
  v = await w.col.toggle('abc', true);
  assert.deepEqual([w.read(`${MOD}x.archive`), w.read(`${MOD}y.archive`)], ['dois', 'um'], 'religar mantém quem ganha');
  // Desligar e ligar só um mod à mão também.
  const first = v.mods[0].installed;
  await w.manager.disable(first);
  await w.manager.enable(first);
  assert.equal(w.read(`${MOD}x.archive`), 'um');
  await w.col.afterEnable(first);
  assert.equal(w.read(`${MOD}x.archive`), 'dois');

  assert.deepEqual(await w.col.remove('abc', { uninstall: true }), []);
  assert.deepEqual((await w.manager.listMods()).length, 0);
  assert.deepEqual((await F.walkFiles(w.game)).sort(), ['archive/pc/content/a', 'bin/x64/Cyberpunk2077.exe']);
});

test('coleção: respeita o que já era do usuário, inclusive versões mais novas', async (t) => {
  const w = await world(t, { mods: [nx(1, 'Igual'), nx(2, 'Mais novo'), nx(3, 'Mais velho'), nx(4, 'Novo')] });
  for (const id of [10, 20, 21, 30, 29, 40]) w.zips[`f${id}`] = await w.zip(`f${id}`, { [`${MOD}m${Math.ceil(id / 10) === 3 && id !== 29 && id !== 30 ? 2 : Math.ceil(id / 10)}.archive`]: `arq${id}` });
  const file = (file_id, category_name = 'MAIN') => ({ file_id, name: `A ${file_id}`, category_name, file_name: `a${file_id}.zip` });
  w.lists[2] = { files: [file(20, 'OLD_VERSION'), file(21)], file_updates: [{ old_file_id: 20, new_file_id: 21 }] };
  w.lists[3] = { files: [file(29, 'OLD_VERSION'), file(30)], file_updates: [{ old_file_id: 29, new_file_id: 30 }] };
  const mine = {};
  for (const [modId, id] of [[1, 10], [2, 21], [3, 29]]) {
    const src = path.join(w.root, `mine${id}.zip`);
    fs.writeFileSync(src, w.zips[`f${id}`]);
    mine[modId] = (await w.install({ source: src, name: null, nexus: { modId, file: { id }, pick: () => null } })).mod.id;
  }
  await w.manager.disable(mine[1]);
  await w.col.add('nxm://cyberpunk2077/collections/abc/revisions/1');
  w.hits.length = 0;
  let v = await w.go();
  assert.equal(states(v), 'ok ok ok ok');
  assert.deepEqual(w.hits.sort(), ['/f30.zip', '/f40.zip']);
  assert.deepEqual(v.mods.map((m) => m.had), [true, true, true, false]);
  assert.deepEqual([1, 2, 3, 4].map((i) => w.read(`${MOD}m${i}.archive`)), ['arq10', 'arq21', 'arq30', 'arq40'], 'liga o que estava desligado e só atualiza o velho');
  // Desligar deixa os que já eram do usuário, e mesmo assim dá para ligar de novo.
  assert.deepEqual([v.canEnable, v.canDisable], [false, true]);
  v = await w.col.toggle('abc', false);
  assert.deepEqual([v.canEnable, v.canDisable, v.keptOn, w.read(`${MOD}m1.archive`), w.read(`${MOD}m4.archive`)], [true, false, 3, 'arq10', null]);
  v = await w.col.toggle('abc', true);
  assert.deepEqual([v.canEnable, v.canDisable, w.read(`${MOD}m4.archive`)], [false, true, 'arq40']);
  await w.col.remove('abc', { uninstall: true });
  assert.deepEqual([1, 2, 3, 4].map((i) => w.read(`${MOD}m${i}.archive`)), ['arq10', 'arq21', 'arq30', null]);
});

test('coleção na conta grátis: uma página por vez, na ordem dos cliques', async (t) => {
  const w = await world(t, { mods: [nx(1, 'A'), nx(2, 'B'), nx(3, 'C')] });
  w.free = true;
  for (const id of [1, 2, 3]) w.zips[`f${id * 10}`] = await w.zip(`f${id}0`, { [`${MOD}m${id}.archive`]: String(id) });
  await w.col.add('nxm://cyberpunk2077/collections/abc');
  await w.col.start('abc', { premium: false });
  const { done } = w.col.run;
  const until = async (fn) => { for (let i = 0; i < 400 && !fn(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(fn()); };
  await until(() => w.pages.length === 1);
  assert.match(w.pages[0], /mods\/1\?tab=files&file_id=10&nmm=1$/);
  const link = (id, key = 'boa') => ({ modId: id, fileId: id * 10, key, expires: 1 });
  assert.equal(w.col.takeLink(link(9)), false, 'mod de fora da coleção segue o caminho normal');
  assert.equal(w.col.takeLink(link(3)), true, 'adiantou um: não abre a página dele depois');
  assert.equal(w.col.takeLink(link(1)), true);
  assert.equal(w.col.takeLink(link(1)), true, 'clique repetido não instala de novo');
  await until(() => w.pages.length === 2);
  assert.match(w.pages[1], /mods\/2\?/);
  await w.col.free('abc', 'skip');
  await done;
  const v = await w.col.view(await w.col.get('abc'));
  assert.equal(states(v), 'ok erro ok');
  assert.equal(w.pages.length, 2);
  assert.equal((await w.manager.listMods()).length, 2);
});

test('coleção: pausa no meio e continua depois de fechar o app', async (t) => {
  const w = await world(t, { mods: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => nx(i, `M${i}`)) });
  for (let i = 1; i <= 8; i++) w.zips[`f${i * 10}`] = await w.zip(`f${i}0`, { [`${MOD}m${i}.archive`]: String(i) });
  await w.col.add('nxm://cyberpunk2077/collections/abc');
  w.slow = 80;
  await w.col.start('abc', { premium: true });
  await assert.rejects(w.col.start('abc', { premium: true }), /já está instalando/);
  await assert.rejects(w.col.remove('abc', {}), /pause/);
  await new Promise((r) => setTimeout(r, 130));
  let v = await w.col.pause('abc');
  assert.equal(v.status, 'pausada');
  assert.ok(v.done < 8);
  assert.ok(!/baixando|instalando|erro/.test(states(v)), states(v));
  w.col = w.make(); // app reaberto
  w.slow = 0;
  v = await w.go();
  assert.deepEqual([v.status, v.done], ['pronta', 8]);
  // Limite do Nexus: pausa em vez de marcar tudo como erro.
  await w.manager.uninstall(v.mods[0].installed);
  assert.equal(states(await w.col.view(await w.col.get('abc'))).split(' ')[0], 'removido');
  w.nexus.downloadUrl = async () => { throw new Error('Limite de consultas ao Nexus atingido. Tente mais tarde.'); };
  v = await w.go();
  assert.deepEqual([v.status, v.failed, /Limite/.test(v.error)], ['pausada', 0, true]);
});

test('coleção: revisão nova troca só o que mudou e tira o que saiu', async (t) => {
  const w = await world(t, { mods: [nx(1, 'Fica'), nx(2, 'Muda'), nx(3, 'Sai')] });
  for (const id of [10, 20, 25, 30, 40]) w.zips[`f${id}`] = await w.zip(`f${id}`, { [`${MOD}m${id === 25 ? 2 : id / 10}.archive`]: `arq${id}` });
  await w.col.add('nxm://cyberpunk2077/collections/abc');
  let v = await w.go();
  const newer = nx(2, 'Muda');
  newer.source.fileId = 25;
  await w.publish(2, [nx(1, 'Fica'), newer, nx(4, 'Entra')]);
  v = await w.col.check('abc');
  assert.deepEqual([v.revision, v.latest], [1, 2]);
  v = await w.col.add('nxm://cyberpunk2077/collections/abc/revisions/latest');
  assert.equal(states(v), 'ok pendente pendente');
  w.hits.length = 0;
  v = await w.go();
  assert.deepEqual(w.hits.sort(), ['/f25.zip', '/f40.zip']);
  assert.deepEqual([1, 2, 3, 4].map((i) => w.read(`${MOD}m${i}.archive`)), ['arq10', 'arq25', null, 'arq40']);
  assert.equal((await w.manager.listMods()).length, 3);
});

test('duas coleções com o mesmo mod: tirar uma não quebra a outra', async (t) => {
  const w = await world(t, { mods: [nx(1, 'A'), nx(2, 'B')] });
  for (const id of [1, 2]) w.zips[`f${id}0`] = await w.zip(`f${id}0`, { [`${MOD}m${id}.archive`]: String(id) });
  await w.col.add('nxm://cyberpunk2077/collections/abc');
  await w.go();
  const get = w.nexus.getCollection;
  w.nexus.getCollection = (s, r) => get('abc', r);
  await w.col.add('nxm://cyberpunk2077/collections/outra');
  await w.col.start('outra', { premium: true });
  await w.col.run.done;
  // O mod em comum só desliga quando as duas estão desligadas; ligar uma já o traz de volta.
  await w.manager.disable((await w.col.get('abc')).mods[1].installed);
  assert.deepEqual(((v) => [v.canEnable, v.canDisable])(await w.col.view(await w.col.get('abc'))), [true, false]);
  await w.col.toggle('abc', false);
  assert.equal(w.read(`${MOD}m1.archive`), '1');
  await w.col.toggle('outra', false);
  assert.equal(w.read(`${MOD}m1.archive`), null);
  await w.col.toggle('abc', true);
  assert.deepEqual([w.read(`${MOD}m1.archive`), w.read(`${MOD}m2.archive`)], ['1', '2']);
  await w.col.toggle('outra', true);
  await w.col.remove('abc', { uninstall: true });
  assert.equal(w.read(`${MOD}m1.archive`), '1');
  await w.col.remove('outra', { uninstall: true });
  assert.equal((await w.manager.listMods()).length, 0);
});

test('gravações simultâneas do mesmo arquivo não se atropelam', async () => {
  const f = path.join(temp(), 'a.json');
  await Promise.all(Array.from({ length: 30 }, (_, i) => F.writeJson(f, { i, x: 'y'.repeat(5000 - i) })));
  assert.equal((await F.readJson(f)).i, 29);
});
