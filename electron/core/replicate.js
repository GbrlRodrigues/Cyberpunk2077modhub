// Coleções podem trazer, no lugar das opções do instalador, a lista exata de
// arquivos do autor (hashes) ou pequenas mudanças em arquivos (patches).
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const zlib = require('zlib');
const F = require('./fsutil');
const A = require('./archive');

const MAX_PATCHED = 256 * 1024 ** 2;

let xx = null;
/** xxHash64 em base64. A ordem dos bytes não é documentada: devolve as duas. */
async function xxh64(file) {
  xx ||= await require('xxhash-wasm')();
  const h = xx.create64();
  for await (const part of fs.createReadStream(file)) h.update(part);
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(h.digest());
  return [b.toString('base64'), Buffer.from(b).reverse().toString('base64')];
}

/** Acha em `root` cada arquivo da lista. Devolve { copies: [{ src, rel }], missing }. */
async function pickByHash(root, hashes) {
  const files = await F.walkFiles(root);
  const cache = new Map();
  const hash = async (f, kind) => {
    const k = `${kind}:${f}`;
    if (!cache.has(k)) cache.set(k, kind === 'md5' ? [await A.md5File(path.join(root, f))] : await xxh64(path.join(root, f)));
    return cache.get(k);
  };
  const copies = [];
  const missing = [];
  for (const h of hashes) {
    const rel = String(h.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.split('/').includes('..') || /^[a-z]:/i.test(rel)) continue;
    const low = rel.toLowerCase();
    const base = path.posix.basename(low);
    // Primeiro os de caminho parecido: quase sempre acerta sem ler o zip inteiro.
    const score = (f) => (`/${f.toLowerCase()}`.endsWith(`/${low}`) ? 0 : path.posix.basename(f.toLowerCase()) === base ? 1 : 2);
    const kind = h.md5 ? 'md5' : h.xxh64 ? 'xxh64' : null;
    const want = h.md5 ? h.md5.toLowerCase() : h.xxh64;
    let src = null;
    for (const f of [...files].sort((a, b) => score(a) - score(b))) {
      if (!kind ? score(f) === 0 : (await hash(f, kind)).includes(want)) {
        src = f;
        break;
      }
    }
    if (src) copies.push({ src: path.join(root, src), rel });
    else missing.push(rel);
  }
  return { copies, missing };
}

/** Aplica um patch BSDIFF40. */
function bspatch(old, patch) {
  const bz = require('seek-bzip');
  const num = (b, p) => {
    const n = Number(b.readBigUInt64LE(p) & 0x7fffffffffffffffn);
    return b[p + 7] & 0x80 ? -n : n;
  };
  if (patch.toString('latin1', 0, 8) !== 'BSDIFF40') throw new Error('patch inválido');
  const [ctrlLen, diffLen, size] = [num(patch, 8), num(patch, 16), num(patch, 24)];
  if (ctrlLen < 0 || diffLen < 0 || size < 0 || size > MAX_PATCHED || 32 + ctrlLen + diffLen > patch.length) throw new Error('patch inválido');
  const un = (b) => (b.length ? bz.decode(b) : Buffer.alloc(0));
  const ctrl = un(patch.subarray(32, 32 + ctrlLen));
  const diff = un(patch.subarray(32 + ctrlLen, 32 + ctrlLen + diffLen));
  const extra = un(patch.subarray(32 + ctrlLen + diffLen));
  const out = Buffer.alloc(size);
  let [o, n, d, e] = [0, 0, 0, 0];
  for (let c = 0; n < size; c += 24) {
    if (c + 24 > ctrl.length) throw new Error('patch inválido');
    const [add, copy, seek] = [num(ctrl, c), num(ctrl, c + 8), num(ctrl, c + 16)];
    if (add < 0 || copy < 0 || n + add + copy > size || d + add > diff.length || e + copy > extra.length) throw new Error('patch inválido');
    for (let i = 0; i < add; i++) out[n + i] = (diff[d + i] + (old[o + i] || 0)) & 255;
    extra.copy(out, n + add, e, e + copy);
    n += add + copy;
    d += add;
    e += copy;
    o += add + seek;
  }
  return out;
}

const crc = (buf) => zlib.crc32(buf).toString(16).toUpperCase().padStart(8, '0');

/** Aplica as mudanças do autor nos arquivos já extraídos. Devolve os que não deu. */
async function applyPatches(mappings, patches, dir) {
  const failed = [];
  for (const [file, want] of Object.entries(patches || {})) {
    const rel = file.replace(/\\/g, '/');
    try {
      if (rel.split('/').includes('..')) throw new Error('caminho');
      const m = mappings.find((x) => F.keyOf(x.rel) === F.keyOf(rel));
      const old = await fsp.readFile(m.src);
      if (crc(old) !== String(want).toUpperCase().padStart(8, '0')) throw new Error('versão diferente');
      const made = bspatch(old, await fsp.readFile(path.join(dir, `${rel}.diff`)));
      await fsp.rm(m.src); // pode ser um vínculo com a pasta extraída
      await fsp.writeFile(m.src, made);
    } catch {
      failed.push(rel);
    }
  }
  return failed;
}

/** Monta uma pasta com os arquivos escolhidos, sem copiar quando dá para vincular. */
async function stage(copies, dest) {
  for (const { src, rel } of copies) {
    const to = path.join(dest, ...rel.split('/'));
    await F.ensureDir(path.dirname(to));
    await fsp.link(src, to).catch(() => F.copyFile(src, to));
  }
  return dest;
}

module.exports = { pickByHash, bspatch, applyPatches, stage, crc };
