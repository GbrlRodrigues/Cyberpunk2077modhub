// Detecta quando o Cyberpunk foi atualizado (patch), lendo a versão do .exe.
const fsp = require('fs').promises;
const { execFile } = require('child_process');

function powershellVersion(exe) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve(null);
    const cmd = `(Get-Item -LiteralPath '${exe.replace(/'/g, "''")}').VersionInfo.ProductVersion`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 8000, windowsHide: true }, (err, out) => {
      resolve(err ? null : String(out).trim() || null);
    });
  });
}

/** { version, fingerprint } — a impressão digital serve quando a versão não pode ser lida. */
async function readGameVersion(exe) {
  try {
    const st = await fsp.stat(exe);
    const fingerprint = `${st.size}-${Math.round(st.mtimeMs)}`;
    const version = await powershellVersion(exe);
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

module.exports = { readGameVersion, changed };
