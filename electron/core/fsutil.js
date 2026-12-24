// Utilitários de sistema de arquivos usados pelo núcleo.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

/** Converte um caminho relativo para o formato interno (barras normais). */
function toRel(p) {
  return p.split(path.sep).join('/').replace(/^\/+/, '');
}

/** Chave para comparar caminhos: o Windows não diferencia maiúsculas. */
function keyOf(rel) {
  return toRel(rel).toLowerCase();
}

async function exists(p) {
  try {
    await fsp.lstat(p);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(p) {
  await fsp.mkdir(p, { recursive: true });
}

/**
 * Move um arquivo. Dentro do mesmo disco é só um rename (instantâneo);
 * entre discos cai para copiar + apagar.
 */
async function moveFile(src, dest) {
  await ensureDir(path.dirname(dest));
  try {
    await fsp.rename(src, dest);
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    await fsp.copyFile(src, dest);
    await fsp.unlink(src);
  }
}

async function copyFile(src, dest) {
  await ensureDir(path.dirname(dest));
  await fsp.copyFile(src, dest);
}

/** Lista todos os arquivos dentro de uma pasta (caminhos relativos a ela). */
async function walkFiles(root) {
  const out = [];
  async function walk(dir) {
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() || e.isSymbolicLink()) out.push(toRel(path.relative(root, full)));
    }
  }
  await walk(root);
  return out;
}

async function isDirEmpty(dir) {
  try {
    const entries = await fsp.readdir(dir);
    return entries.length === 0;
  } catch {
    return false;
  }
}

/**
 * Apaga pastas vazias subindo a partir de `relDir`, parando em `stopAt`
 * (conjunto de chaves de pastas que nunca devem ser apagadas).
 */
async function removeEmptyParents(root, relDir, stopAt) {
  let cur = toRel(relDir);
  while (cur && cur !== '.' && !stopAt.has(keyOf(cur))) {
    const full = path.join(root, cur);
    if (!(await isDirEmpty(full))) break;
    await fsp.rmdir(full).catch(() => {});
    const parent = path.posix.dirname(cur);
    if (parent === cur || parent === '.') break;
    cur = parent;
  }
}

/** Apaga recursivamente as subpastas vazias (e a própria pasta, se ficar vazia). */
async function removeEmptyTree(dir) {
  let entries;
  try {
    entries = await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) if (e.isDirectory()) await removeEmptyTree(path.join(dir, e.name));
  if (await isDirEmpty(dir)) await fsp.rmdir(dir).catch(() => {});
}

/** Apaga a pasta só se não houver nenhum arquivo em toda a árvore dela. */
async function removeIfNoFiles(dir) {
  if (!(await exists(dir))) return;
  if ((await walkFiles(dir)).length) return;
  await fsp.rm(dir, { recursive: true, force: true });
}

async function fileSize(p) {
  try {
    return (await fsp.stat(p)).size;
  } catch {
    return 0;
  }
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Grava JSON de forma atômica (arquivo temporário + rename). */
const writing = new Map(); // arquivo → última gravação pedida

/** Grava inteiro ou não grava. Pedidos simultâneos para o mesmo arquivo entram em fila. */
function writeJson(file, data) {
  const text = JSON.stringify(data, null, 2);
  const job = (writing.get(file) || Promise.resolve())
    .catch(() => {})
    .then(async () => {
      await ensureDir(path.dirname(file));
      const tmp = `${file}.${process.pid}.tmp`;
      await fsp.writeFile(tmp, text, 'utf8');
      await fsp.rename(tmp, file);
    });
  writing.set(file, job);
  const done = () => writing.get(file) === job && writing.delete(file);
  job.then(done, done);
  return job;
}

module.exports = {
  toRel,
  keyOf,
  exists,
  ensureDir,
  moveFile,
  copyFile,
  walkFiles,
  isDirEmpty,
  removeEmptyParents,
  removeEmptyTree,
  removeIfNoFiles,
  fileSize,
  readJson,
  writeJson,
};
