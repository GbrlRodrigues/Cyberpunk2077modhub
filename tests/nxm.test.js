const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseNxm, findReplaced, download, safeName, limiter } = require('../electron/core/nxm');

test('nxm: lê o link do site e recusa o que não serve', () => {
  assert.deepEqual(parseNxm('nxm://cyberpunk2077/mods/107/files/456?key=aB-c_1&expires=1700000000&user_id=9'), { modId: 107, fileId: 456, key: 'aB-c_1', expires: 1700000000 });
  assert.deepEqual(parseNxm('nxm://Cyberpunk2077/mods/107/files/456'), { modId: 107, fileId: 456, key: null, expires: null });
  assert.throws(() => parseNxm('nxm://skyrim/mods/1/files/2'), /outro jogo/);
  for (const bad of ['nxm://cyberpunk2077/mods/../files/1', 'nxm://cyberpunk2077/collections/abc/revisions/3', 'https://nexusmods.com', 'x', '']) assert.throws(() => parseNxm(bad), /inválido/);
});

const file = (file_id, name, category_name, file_name = `${name}-1-${file_id}.zip`) => ({ file_id, name, category_name, file_name });
test('nxm: atualiza o arquivo certo e deixa opcionais e variantes conviverem', () => {
  const list = {
    files: [file(1, 'Mod 1.0', 'OLD_VERSION'), file(2, 'Mod 2.0', 'MAIN'), file(3, 'Mod lite', 'MAIN'), file(4, 'Cores extras', 'OPTIONAL'), file(5, 'Nome totalmente novo', 'MAIN'), file(6, 'Antigão', 'ARCHIVED')],
    file_updates: [{ old_file_id: 6, new_file_id: 1 }, { old_file_id: 1, new_file_id: 2 }],
  };
  const pick = (id, ...installed) => findReplaced(list, id, installed);
  assert.equal(pick(2, { id: 'a', fileId: 6 }), 'a', 'segue a cadeia de atualizações');
  assert.equal(pick(2, { id: 'a', fileId: 2 }), 'a', 'mesmo arquivo: reinstala');
  assert.equal(pick(2, { id: 'a', sourceFile: 'Mod 1.0-1-1.zip' }), 'a', 'instalado à mão antes: acha pelo nome do arquivo');
  assert.equal(pick(4, { id: 'a', fileId: 2 }), null, 'opcional não substitui o principal');
  assert.equal(pick(3, { id: 'a', fileId: 2 }), null, 'variante atual convive');
  assert.equal(pick(2, { id: 'op', fileId: 4 }, { id: 'a', fileId: 1 }), 'a', 'escolhe o certo entre dois');
  assert.equal(pick(5, { id: 'a', fileId: 1 }), 'a', 'principal com outro nome no lugar do que saiu');
  assert.equal(pick(2, { id: 'a' }), 'a', 'instalação antiga sem registro do arquivo');
  assert.equal(pick(4, { id: 'a' }), null);
  const parts = { files: [file(1, 'Roupas 2K', 'MAIN'), file(2, 'Roupas 4K', 'MAIN'), file(3, 'Parte 1', 'OPTIONAL'), file(4, 'Parte 2', 'OPTIONAL'), file(5, 'Parte 1', 'OLD_VERSION')] };
  assert.equal(findReplaced(parts, 2, [{ id: 'a', fileId: 1 }]), null, '2K e 4K não são versões');
  assert.equal(findReplaced(parts, 4, [{ id: 'a', fileId: 3 }]), null, 'partes convivem');
  assert.equal(findReplaced(parts, 3, [{ id: 'a', fileId: 5 }]), 'a');
  assert.equal(findReplaced({ files: [], file_updates: [{ old_file_id: 1, new_file_id: 2 }, { old_file_id: 2, new_file_id: 1 }] }, 9, [{ id: 'a', fileId: 1 }]), null, 'ciclo não trava');
});

test('nxm: nome de arquivo da internet não escapa da pasta', () => {
  assert.equal(safeName('..\\..\\x/../Mod: bom?.zip'), 'Mod_ bom_.zip'.replace('Mod_ ', 'Mod_ '));
  assert.equal(safeName('../..'), 'arquivo.zip');
  assert.equal(safeName(''), 'arquivo.zip');
});

test('nxm: baixa com andamento, cancela e percebe arquivo incompleto', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nxm-'));
  const dest = path.join(dir, 'a', 'x.zip');
  const ok = (body, headers = {}) => async () => new Response(body, { headers });
  const seen = [];
  await download({ url: 'https://cdn/Um Mod.zip', dest, fetch: ok('12345', { 'content-length': '5' }), onProgress: (p) => seen.push(p) });
  assert.equal(fs.readFileSync(dest, 'utf8'), '12345');
  assert.deepEqual(seen.at(-1), { received: 5, total: 5 });
  await assert.rejects(download({ url: 'https://cdn/x', dest, fetch: ok('123', { 'content-length': '5' }) }), /interrompido/);
  await assert.rejects(download({ url: 'http://cdn/x', dest, fetch: ok('1') }), /inválido/);
  await assert.rejects(download({ url: 'https://cdn/x', dest, fetch: async () => new Response('', { status: 503 }) }), /respondeu 503/);
  const c = new AbortController();
  const slow = new ReadableStream({ async pull(s) { s.enqueue(new Uint8Array(10)); c.abort(); } });
  await assert.rejects(download({ url: 'https://cdn/x', dest, fetch: ok(slow), signal: c.signal }));
});

test('nxm: fila respeita o limite, mesmo com erro no meio', async () => {
  const slot = limiter(2);
  let now = 0;
  let max = 0;
  const job = (i) => slot(async () => { max = Math.max(max, ++now); await new Promise((r) => setTimeout(r, 5)); now--; if (i === 1) throw new Error('x'); return i; });
  const r = await Promise.allSettled([0, 1, 2, 3, 4].map(job));
  assert.equal(max, 2);
  assert.deepEqual(r.map((x) => x.status === 'fulfilled'), [true, false, true, true, true]);
});
