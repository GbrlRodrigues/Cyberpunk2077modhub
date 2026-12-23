const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const Png = require('../electron/core/png');
const T = require('../electron/core/textures');
const { TexMaker, slug } = require('../electron/core/texmaker');
const A = require('../electron/core/archive');

const chunk = (type, data) => {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0);
  b.write(type, 4, 'latin1');
  data.copy(b, 8);
  b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
};
function png(w, h, extra = [], px = () => [10, 20, 30, 255]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(px(x, y), y * (1 + w * 4) + 1 + x * 4);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), ...extra, chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const gama = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return chunk('gAMA', b);
};
const AV = 'base\\gameplay\\gui\\common\\icons\\avatars\\';

test('PNG: tamanho e troca das marcações de cor', () => {
  const original = png(8, 4, [gama(100000)]);
  assert.deepEqual(Png.size(original), { width: 8, height: 4 });
  const { image, color } = Png.splitColor(original);
  assert.ok(!image.includes('gAMA') && color.includes('gAMA'));
  const mine = png(8, 4, [chunk('sRGB', Buffer.from([0]))]);
  const out = Png.withColor(mine, color);
  assert.deepEqual(Png.chunks(out).map((c) => c.type), ['IHDR', 'gAMA', 'IDAT', 'IEND']);
  assert.throws(() => Png.size(Buffer.from('nada')), /PNG/);
});

test('catálogo: junta resoluções, liga o atlas e separa as categorias', () => {
  const s = 'base\\environment\\decoration\\advertising\\signage\\textures\\';
  const ix = T.buildIndex([
    { archive: 'a', paths: [`${AV}avatars0.xbm`, `${AV}avatars0_1080p.xbm`, `${AV}avatars0.inkatlas`, 'base\\gameplay\\gui\\world\\adverts\\cirrus\\cirrus_atlas1.xbm', `${s}pizza_a.xbm`, `${s}pizza_n.xbm`, `${s}pizza_g01.xbm`, 'base\\gameplay\\gui\\widgets\\minimap\\x.xbm'] },
    { archive: 'ep1', paths: [`${AV}avatars0_1080p.xbm`] },
  ]);
  assert.deepEqual(ix.map((i) => [i.cat, i.group, i.name, i.textures.length]), [['contacts', '', 'avatars0', 2], ['ads', 'cirrus', 'cirrus_atlas1', 1], ['signs', 'signage', 'pizza_a', 1]]);
  assert.equal(ix[0].atlas.archive, 'a');
  assert.deepEqual(ix[0].textures.map((t) => [t.path.split('\\').pop(), t.archive]), [['avatars0.xbm', 'a'], ['avatars0_1080p.xbm', 'ep1']]);
});

test('nome do arquivo do mod', () => {
  assert.equal(slug('Meus Anúncios: vol. 2!'), 'Meus_Anuncios_vol_2');
  assert.equal(slug('///'), 'mod');
});

// WolvenKit de mentira: responde como o de verdade, sem converter nada.
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tex-'));
  const game = path.join(dir, 'game');
  const content = path.join(game, 'archive', 'pc', 'content');
  fs.mkdirSync(content, { recursive: true });
  for (const f of ['basegame_1.archive', 'audio_1.archive', 'lang_en_text.archive']) fs.writeFileSync(path.join(content, f), 'x');
  const files = { [`${AV}avatars0.xbm`]: [16, 16], [`${AV}avatars0_1080p.xbm`]: [8, 8] };
  const calls = [];
  const opt = (args, k) => args[args.indexOf(k) + 1];
  const put = (root, rel, data) => {
    const f = path.join(root, ...rel.split('\\'));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, data);
  };
  const state = { calls, failImport: false, streamable: 1 };
  const run = async (args, onLine) => {
    calls.push(args);
    if (args[0] === 'archive') {
      if (args[1].includes('build')) for (const l of fs.readFileSync(args[1], 'utf8').split('\n')) onLine(l);
      else for (const l of ['[ 0: Information ] - oi', ...Object.keys(files), `${AV}avatars0.inkatlas`]) onLine(l);
    }
    if (args[0] === 'uncook' && args.includes('-s')) {
      const part = (n, r) => ({ partName: { $value: n }, clippingRectInUVCoords: { Left: r[0], Top: r[1], Right: r[2], Bottom: r[3] } });
      const slot = (p, parts) => ({ texture: { DepotPath: { $value: p } }, parts });
      put(opt(args, '-o'), `${AV}avatars0.inkatlas.json`, JSON.stringify({ Data: { RootChunk: { slots: { Elements: [slot(`${AV}avatars0.xbm`, [part('judy', [0, 0, 0.5, 0.5])]), slot(`${AV}avatars0_1080p.xbm`, [part('judy', [0.5, 0, 1, 0.5])]), slot('', [])] } } } }));
    } else if (args[0] === 'uncook') {
      const re = new RegExp(opt(args, '-r'));
      for (const [p, [w, h]] of Object.entries(files))
        if (re.test(p)) {
          put(opt(args, '-o'), p, `CR2W\0isStreamable\0TCM_QualityColor\0orig ${p}`);
          put(opt(args, '-or'), p.replace('.xbm', '.png'), png(w, h, [gama(45455)]));
        }
    }
    if (args[0] === 'import' && !state.failImport) {
      const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
      for (const f of walk(args[1])) {
        assert.ok(fs.readFileSync(f).includes('gAMA'), 'o PNG vai com a marcação da original');
        const to = path.join(opt(args, '-o'), path.relative(args[1], f)).replace('.png', '.xbm');
        assert.ok(fs.existsSync(to), 'a original precisa estar lá para o -k');
        fs.writeFileSync(to, 'novo');
      }
    }
    if (args[0] === 'convert' && args[1] === 'serialize') {
      const isNew = fs.readFileSync(args[2], 'utf8').startsWith('novo');
      fs.writeFileSync(path.join(opt(args, '-o'), `${path.basename(args[2])}.json`), JSON.stringify({ Data: { RootChunk: { setup: { isStreamable: isNew ? 1 : 0 } } } }));
    }
    if (args[0] === 'convert' && args[1] === 'deserialize') {
      const d = JSON.parse(fs.readFileSync(args[2], 'utf8'));
      fs.writeFileSync(path.join(opt(args, '-o'), path.basename(args[2], '.json')), `novo streamable=${d.Data.RootChunk.setup.isStreamable}`);
    }
    if (args[0] === 'pack') {
      state.packed = Object.keys(files).map((p) => fs.readFileSync(path.join(args[1], ...p.split('\\')), 'utf8'));
      fs.writeFileSync(path.join(opt(args, '-o'), `${path.basename(args[1])}.archive`), Object.keys(files).join('\n'));
    }
    return { code: 1, tail: state.failImport ? '[ 0: Error       ] - deu ruim' : '' };
  };
  const tex = new TexMaker({ dir: path.join(dir, 'data'), getGameDir: () => game, extract: A.extract, compress: A.compress, run });
  return { dir, tex, state, content };
}
const ID = `${AV}avatars0`;

test('abre a textura com as duas resoluções e os recortes de cada uma, e guarda em cache', async () => {
  const { tex, state, content } = setup();
  const items = await tex.index();
  assert.equal(items.length, 1);
  assert.equal(state.calls.length, 1, 'áudio e idiomas ficam de fora');
  const o = await tex.open(ID);
  assert.deepEqual(o.textures.map((t) => [t.width, t.compression]), [[16, 'TCM_QualityColor'], [8, 'TCM_QualityColor']]);
  assert.deepEqual(o.parts, [{ name: 'judy', rects: { [`${AV}avatars0.xbm`]: [0, 0, 0.5, 0.5], [`${AV}avatars0_1080p.xbm`]: [0.5, 0, 1, 0.5] } }]);
  assert.ok(!fs.readFileSync(path.join(tex.dir, o.textures[0].url)).includes('gAMA'));
  const n = state.calls.length;
  await tex.open(ID);
  await tex.index();
  assert.equal(state.calls.length, n, 'a segunda vez não chama o WolvenKit');
  // Patch do jogo muda o arquivo: relê tudo.
  fs.writeFileSync(path.join(content, 'basegame_1.archive'), 'patch novo');
  await tex.index();
  assert.equal(state.calls.length, n + 1);
});

test('projeto: troca, refaz e desfaz sem deixar imagens sobrando', async () => {
  const { dir, tex } = setup();
  const img = path.join(dir, 'foto.png');
  fs.writeFileSync(img, png(4, 4));
  const p = await tex.createProject('Meus contatos');
  await assert.rejects(tex.createProject('meus CONTATOS'), /Já existe/);
  await assert.rejects(tex.project('../../x'), /não encontrado/);
  await tex.setEdit(p.id, { item: ID, part: 'judy', source: img });
  let r = await tex.setEdit(p.id, { item: ID, part: 'judy', source: img });
  assert.equal(r.edits.length, 1);
  assert.equal(fs.readdirSync(path.join(tex.projectDir(p.id), 'img')).length, 1);
  r = await tex.setEdit(p.id, { item: ID, part: 'judy', fit: 'contain' });
  assert.equal(r.edits[0].fit, 'contain');
  await assert.rejects(tex.setEdit(p.id, { item: ID, source: path.join(dir, 'x.exe') }), /PNG, JPG/);
  assert.equal((await tex.projects())[0].count, 1);
  r = await tex.removeEdit(p.id, { item: ID, part: 'judy' });
  assert.equal(r.edits.length, 0);
  assert.equal(fs.readdirSync(path.join(tex.projectDir(p.id), 'img')).length, 0);
});

test('gera um .zip que o ModHub instala, com a marca da interface preservada', async () => {
  const { dir, tex, state } = setup();
  const p = await tex.createProject('Meus contatos');
  const renders = [{ path: `${AV}avatars0.xbm`, data: png(16, 16) }, { path: `${AV}avatars0_1080p.xbm`, data: png(8, 8) }];
  const zip = await tex.build(p.id, renders);
  assert.equal(path.basename(zip), 'Meus_contatos.zip');
  assert.deepEqual(state.packed, ['novo streamable=0', 'novo streamable=0']);
  await A.extract(zip, path.join(dir, 'un'));
  assert.ok(fs.existsSync(path.join(dir, 'un', 'archive', 'pc', 'mod', 'Meus_contatos.archive')));
  assert.equal(fs.readdirSync(path.join(tex.dir, 'build')).length, 0, 'limpa a pasta de trabalho');

  await assert.rejects(tex.build(p.id, [{ path: `${AV}avatars0.xbm`, data: png(8, 8) }]), /tamanho diferente/);
  await assert.rejects(tex.build(p.id, [{ path: '..\\..\\x.xbm', data: png(8, 8) }]), /não encontrada/);
  state.failImport = true;
  await assert.rejects(tex.build(p.id, renders), /não conseguiu converter avatars0\.xbm\. \(deu ruim\)/);
});

test('ferramentas: confere o que baixou e não deixa lixo se vier errado', async () => {
  const { tex } = setup();
  tex.fetch = async () => new Response(Buffer.from('arquivo trocado'));
  assert.equal(await tex.toolsReady(), false);
  await assert.rejects(tex.installTools(), /diferente do esperado/);
  assert.deepEqual(fs.readdirSync(tex.at('tools')), []);
  tex.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(tex.installTools(), /Confira a internet/);
});

test('transparência: desfaz só quando as cores vieram multiplicadas', async () => {
  const { unpremultiply } = await import('../src/pixels.js');
  const mult = Uint8ClampedArray.from([50, 25, 0, 100, 255, 0, 9, 255, 0, 0, 0, 0]);
  assert.equal(unpremultiply(mult, false), true);
  assert.deepEqual([...mult], [128, 64, 0, 100, 255, 0, 9, 255, 0, 0, 0, 0]);
  // sRGB: 200 com 50% de transparência vira 147 em luz linear, e tem que voltar a 200
  const srgb = Uint8ClampedArray.from([147, 0, 0, 128, 0, 0, 0, 255]);
  assert.equal(unpremultiply(srgb, true), true);
  assert.ok(Math.abs(srgb[0] - 200) <= 1, `deu ${srgb[0]}`);
  const normal = Uint8ClampedArray.from([250, 25, 0, 100, 255, 0, 9, 255]);
  assert.equal(unpremultiply(normal, true), false);
  assert.deepEqual([...normal], [250, 25, 0, 100, 255, 0, 9, 255]);
});
