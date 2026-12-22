// Overlay no jogo: o "ModHub Companion" é um mod de CET que o app instala e
// mantém atualizado. Ele lê data.lua (gerado aqui) com os comandos dos mods ativos.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');

const FOLDER = 'ModHubCompanion';
const REL_DIR = `bin/x64/plugins/cyber_engine_tweaks/mods/${FOLDER}`;
const TEMPLATE = path.join(__dirname, '..', 'companion', 'init.lua');

/** String Lua segura (aspas, barras e quebras de linha escapadas). */
function luaStr(s) {
  return (
    '"' +
    String(s ?? '')
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\r/g, '')
      .replace(/\n/g, '\\n')
      .replace(/\0/g, '') +
    '"'
  );
}

function buildData(mods, labels = {}) {
  const list = mods
    .filter((m) => m.enabled && ((m.commands || []).length || (m.overlayNotes && m.notes)))
    .map((m) => ({
      name: m.nexus?.name || m.name,
      hotkeys: (m.commands || []).filter((c) => c.type === 'hotkey'),
      console: (m.commands || []).filter((c) => c.type === 'console'),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const lines = ['-- Gerado pelo Cyberpunk 2077 ModHub. Não edite.', 'return {'];
  lines.push(
    `  labels = { search = ${luaStr(labels.search || 'Buscar')}, run = ${luaStr(labels.run || 'Executar')}, empty = ${luaStr(
      labels.empty || 'Nenhum comando salvo ainda. Adicione na aba Comandos de cada mod no ModHub.',
    )} },`,
  );
  lines.push('  mods = {');
  for (const m of list) {
    lines.push(`    { name = ${luaStr(m.name)},`);
    lines.push('      hotkeys = {');
    for (const h of m.hotkeys) lines.push(`        { keys = ${luaStr(h.keys)}, desc = ${luaStr(h.desc)} },`);
    lines.push('      },');
    lines.push('      console = {');
    for (const c of m.console) lines.push(`        { code = ${luaStr(c.code)}, desc = ${luaStr(c.desc)} },`);
    lines.push('      },');
    lines.push('    },');
  }
  lines.push('  },', '}');
  return lines.join('\n') + '\n';
}

async function cetInstalled(gameDir) {
  return F.exists(path.join(gameDir, 'bin/x64/plugins/cyber_engine_tweaks.asi'));
}

/** Instala/atualiza o companion. Não mexe em nada se o CET não estiver instalado. */
async function sync(gameDir, mods, labels) {
  if (!gameDir || !(await cetInstalled(gameDir))) return { installed: false, reason: 'cet' };
  const dir = path.join(gameDir, REL_DIR);
  await F.ensureDir(dir);
  await fsp.copyFile(TEMPLATE, path.join(dir, 'init.lua'));
  const data = buildData(mods, labels);
  const file = path.join(dir, 'data.lua');
  const tmp = `${file}.tmp`;
  await fsp.writeFile(tmp, data, 'utf8');
  await fsp.rename(tmp, file);
  return { installed: true, path: dir };
}

async function remove(gameDir) {
  if (!gameDir) return;
  await fsp.rm(path.join(gameDir, REL_DIR), { recursive: true, force: true });
}

module.exports = { FOLDER, REL_DIR, buildData, luaStr, sync, remove, cetInstalled };
