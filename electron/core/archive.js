// Extração de .zip, .7z e .rar, e cálculo de MD5.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const SUPPORTED = ['.zip', '.7z', '.rar'];

function isArchive(file) {
  return SUPPORTED.includes(path.extname(file).toLowerCase());
}

function sevenZipPath() {
  // Dentro de um app empacotado o binário precisa estar fora do .asar.
  return require('7zip-bin').path7za.replace('app.asar', 'app.asar.unpacked');
}

async function extract(src, dest, onProgress = () => {}) {
  await fsp.mkdir(dest, { recursive: true });
  const ext = path.extname(src).toLowerCase();

  if (ext === '.rar') {
    const { createExtractorFromFile } = require('node-unrar-js');
    const extractor = await createExtractorFromFile({ filepath: src, targetPath: dest });
    const { files } = extractor.extract();
    // A extração acontece ao percorrer o iterador.
    let n = 0;
    for (const _ of files) {
      n++;
      if (n % 20 === 0) onProgress(null);
    }
    onProgress(100);
    return;
  }

  const bin = sevenZipPath();
  try {
    await fsp.chmod(bin, 0o755);
  } catch {
    /* no Windows não precisa */
  }
  const Seven = require('node-7z');
  await new Promise((resolve, reject) => {
    const stream = Seven.extractFull(src, dest, { $bin: bin, $progress: true, recursive: true });
    stream.on('progress', (p) => onProgress(p.percent));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  onProgress(100);
}

/** Cria um .zip com o conteúdo de uma pasta. */
async function compress(dir, zip) {
  const bin = sevenZipPath();
  await fsp.chmod(bin, 0o755).catch(() => {});
  await new Promise((resolve, reject) => {
    execFile(bin, ['a', '-tzip', '-mx=1', zip, '.'], { cwd: dir, windowsHide: true }, (err) => (err ? reject(new Error('Não consegui criar o .zip do mod.')) : resolve()));
  });
}

function md5File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('md5');
    fs.createReadStream(file)
      .on('data', (d) => hash.update(d))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

/**
 * Arquivos baixados do Nexus costumam ter o nome no formato
 * "Nome do Mod-12345-1-2-1700000000.zip". Daqui sai o ID e um nome legível.
 */
function parseNexusFilename(file) {
  const base = path.basename(file).replace(/\.(zip|7z|rar)$/i, '');
  const m = base.match(/^(.*?)-(\d+)-([\w.-]*?)-?(\d{9,11})$/);
  if (m && m[1]) {
    return { name: m[1].replace(/[_]+/g, ' ').trim(), nexusId: Number(m[2]) };
  }
  // "ArchiveXL_1.29.3" / "CyberEngineTweaks_1_39_2" → sem a versão no fim
  const clean = base.replace(/[ _-]+v?\d+([._]\d+)+[a-z]?$/i, '') || base;
  return { name: clean.replace(/[_]+/g, ' ').trim(), nexusId: null };
}

module.exports = { SUPPORTED, isArchive, extract, compress, md5File, parseNexusFilename };
