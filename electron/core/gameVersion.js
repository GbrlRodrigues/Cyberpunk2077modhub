// Detecta quando o Cyberpunk foi atualizado (patch), lendo a versão gravada
// dentro do próprio .exe (recurso de versão do Windows). Não abre nenhum
// processo externo: só lê o arquivo, e só quando ele mudou.
const fs = require('fs');
const fsp = fs.promises;

const KEY = Buffer.from('ProductVersion\0', 'utf16le');
const FIXED_SIG = Buffer.from([0xbd, 0x04, 0xef, 0xfe]); // VS_FIXEDFILEINFO

/** Procura a versão num trecho do arquivo. */
function versionFromBuffer(buf) {
  // 1) Texto "ProductVersion" (o que o Windows mostra em Propriedades → Detalhes)
  let i = buf.indexOf(KEY);
  while (i !== -1) {
    let p = i + KEY.length;
    while (p % 4 !== 0) p++; // alinhamento de 32 bits do recurso
    let end = p;
    while (end + 1 < buf.length && !(buf[end] === 0 && buf[end + 1] === 0)) end += 2;
    const value = buf.slice(p, end).toString('utf16le').trim();
    if (/^[\d.,\s]+$/.test(value) && /\d/.test(value)) return value.replace(/\s*,\s*/g, '.');
    i = buf.indexOf(KEY, i + 2);
  }
  // 2) Versão numérica fixa
  const f = buf.indexOf(FIXED_SIG);
  if (f !== -1 && f + 24 <= buf.length) {
    const ms = buf.readUInt32LE(f + 16);
    const ls = buf.readUInt32LE(f + 20);
    return `${ms >>> 16}.${ms & 0xffff}.${ls >>> 16}.${ls & 0xffff}`;
  }
  return null;
}

/** Lê o arquivo em blocos (o recurso de versão fica perto do fim). */
async function readPeVersion(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const CHUNK = 4 * 1024 * 1024;
    const OVERLAP = 4096;
    // Do fim para o começo: costuma achar no primeiro bloco.
    for (let end = size; end > 0; end -= CHUNK - OVERLAP) {
      const start = Math.max(0, end - CHUNK);
      const buf = Buffer.alloc(end - start);
      await fh.read(buf, 0, buf.length, start);
      const v = versionFromBuffer(buf);
      if (v) return v;
      if (start === 0) break;
    }
    return null;
  } finally {
    await fh.close();
  }
}

/**
 * { version, fingerprint }. A impressão digital (tamanho + data) evita reler
 * o .exe toda vez: se não mudou, devolve o que já estava salvo.
 */
async function readGameVersion(exe, previous = null) {
  try {
    const st = await fsp.stat(exe);
    const fingerprint = `${st.size}-${Math.round(st.mtimeMs)}`;
    if (previous && previous.fingerprint === fingerprint && previous.version) return previous;
    const version = await readPeVersion(exe).catch(() => null);
    return { version, fingerprint };
  } catch {
    return null;
  }
}

/** Compara com o que estava salvo. */
function changed(prev, cur) {
  if (!prev || !cur) return false;
  if (prev.version && cur.version) return prev.version !== cur.version;
  return prev.fingerprint !== cur.fingerprint;
}

module.exports = { readGameVersion, readPeVersion, versionFromBuffer, changed };
