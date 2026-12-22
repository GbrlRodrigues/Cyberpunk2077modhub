// Backup dos saves: existe um só, substituído a cada novo backup.
// A cópia nova é feita numa pasta temporária e só então troca a antiga,
// para um backup interrompido nunca apagar o anterior.
const fsp = require('fs').promises;
const path = require('path');
const os = require('os');
const F = require('./fsutil');

function defaultSavesDir() {
  return path.join(os.homedir(), 'Saved Games', 'CD Projekt Red', 'Cyberpunk 2077');
}

async function dirSize(dir) {
  let total = 0;
  for (const f of await F.walkFiles(dir)) total += await F.fileSize(path.join(dir, f));
  return total;
}

async function info(backupDir) {
  const meta = await F.readJson(path.join(backupDir, 'modhub-backup.json'), null);
  return meta && (await F.exists(backupDir)) ? meta : null;
}

/** Copia a pasta de saves para `backupDir` (substituindo o backup anterior). */
async function backup(savesDir, backupDir) {
  if (!(await F.exists(savesDir))) throw new Error(`Pasta de saves não encontrada: ${savesDir}`);
  const tmp = `${backupDir}.novo`;
  const old = `${backupDir}.antigo`;
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.rm(old, { recursive: true, force: true });
  await F.ensureDir(path.dirname(backupDir));
  await fsp.cp(savesDir, tmp, { recursive: true, preserveTimestamps: true });
  const files = (await F.walkFiles(tmp)).length;
  const size = await dirSize(tmp);
  const meta = { date: new Date().toISOString(), from: savesDir, files, size };
  await F.writeJson(path.join(tmp, 'modhub-backup.json'), meta);
  if (await F.exists(backupDir)) await fsp.rename(backupDir, old);
  await fsp.rename(tmp, backupDir);
  await fsp.rm(old, { recursive: true, force: true });
  return meta;
}

module.exports = { defaultSavesDir, backup, info };
