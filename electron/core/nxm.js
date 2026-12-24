// Links nxm:// (botão "Mod Manager Download" do Nexus) e download dos arquivos.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const F = require('./fsutil');

const GAME = 'cyberpunk2077';

/** nxm://cyberpunk2077/mods/123/files/456?key=...&expires=... */
function parseNxm(input) {
  let u;
  try {
    u = new URL(String(input));
  } catch {
    throw new Error('Link do Nexus inválido.');
  }
  if (u.protocol !== 'nxm:') throw new Error('Link do Nexus inválido.');
  if (u.hostname.toLowerCase() !== GAME) throw new Error('Esse download é de outro jogo. O ModHub só recebe mods do Cyberpunk 2077.');
  const m = u.pathname.match(/^\/mods\/(\d+)\/files\/(\d+)\/?$/i);
  if (!m) throw new Error('Link do Nexus inválido.');
  const key = u.searchParams.get('key');
  const expires = u.searchParams.get('expires');
  return { modId: Number(m[1]), fileId: Number(m[2]), key: /^[\w-]+$/.test(key || '') ? key : null, expires: /^\d+$/.test(expires || '') ? Number(expires) : null };
}

const isNxm = (arg) => /^nxm:\/\//i.test(String(arg));

/** "Meu Mod v1.2 (hotfix)" e "meu mod 1.3" são o mesmo arquivo em versões diferentes. */
const plain = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\bv?\d+(?:[._]\d+)*[a-z]?\b/g, '')
    .replace(/[^\p{L}]+/gu, ' ')
    .trim();

/**
 * Entre os mods instalados da mesma página, qual este arquivo substitui?
 * Uma página pode ter vários arquivos que convivem (principal, opcionais,
 * variantes), então "mesma página" não basta.
 * list: resposta de files.json. installed: [{ id, fileId, sourceFile }]
 */
function findReplaced(list, fileId, installed) {
  const files = list?.files || [];
  const byId = new Map(files.map((f) => [Number(f.file_id), f]));
  const target = byId.get(Number(fileId));
  const next = new Map((list?.file_updates || []).map((u) => [Number(u.old_file_id), Number(u.new_file_id)]));
  const leadsTo = (from) => {
    const seen = new Set();
    for (let id = from; next.has(id) && !seen.has(id); ) {
      seen.add(id);
      id = next.get(id);
      if (id === Number(fileId)) return true;
    }
    return false;
  };
  const known = installed.map((m) => ({ ...m, file: byId.get(Number(m.fileId)) || files.find((f) => f.file_name && f.file_name === m.sourceFile) || null }));

  const same = known.find((m) => Number(m.fileId ?? m.file?.file_id) === Number(fileId));
  if (same) return same.id;
  const older = known.find((m) => m.file && leadsTo(Number(m.file.file_id)));
  if (older) return older.id;
  if (!target) return null;
  const gone = (f) => !f || !['MAIN', 'OPTIONAL', 'MISCELLANEOUS', 'UPDATE'].includes(f.category_name);
  // Nome igual fora os números. Se os dois ainda estão à venda, são partes ou tamanhos ("2K", "4K"), não versões.
  const alike = known.find((m) => m.file && plain(target.name) && plain(m.file.name) === plain(target.name) && (gone(m.file) || gone(target)));
  if (alike) return alike.id;
  // Principal novo no lugar de um que saiu da lista atual. Outro principal
  // ainda à venda na página é uma variante: os dois ficam.
  if (target.category_name !== 'MAIN') return null;
  return known.find((m) => gone(m.file))?.id || null;
}

/** Baixa um arquivo, com andamento e cancelamento. */
async function download({ url, dest, fetch, signal, onProgress = () => {} }) {
  if (new URL(url).protocol !== 'https:' && !process.env.MODHUB_TEST_API) throw new Error('Link do Nexus inválido.');
  await F.ensureDir(path.dirname(dest));
  let out;
  try {
    const res = await fetch(new URL(url).toString(), { signal });
    if (!res.ok || !res.body) throw new Error(`O servidor de downloads respondeu ${res.status}.`);
    const total = Number(res.headers.get('content-length')) || 0;
    out = await fsp.open(dest, 'w');
    let received = 0;
    let last = 0;
    for await (const part of res.body) {
      if (signal?.aborted) throw new Error('cancelado');
      await out.write(part);
      received += part.length;
      if (Date.now() - last > 250) {
        last = Date.now();
        onProgress({ received, total });
      }
    }
    if (total && received !== total) throw new Error('incompleto');
    onProgress({ received, total });
    return received;
  } catch (err) {
    if (signal?.aborted || /^O servidor/.test(err.message)) throw err;
    throw new Error('O download foi interrompido. Confira a internet e tente de novo.');
  } finally {
    await out?.close();
  }
}

/** Nome vindo da internet → nome seguro dentro da pasta de downloads. */
function safeName(name) {
  const clean = path.win32
    .basename(String(name || ''))
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^\.+|[. ]+$/g, '');
  return clean || 'arquivo.zip';
}

/** No máximo `n` ao mesmo tempo; o resto espera a vez. */
function limiter(n) {
  let free = n;
  const queue = [];
  return async (fn) => {
    if (free > 0) free--;
    else await new Promise((r) => queue.push(r));
    try {
      return await fn();
    } finally {
      if (queue.length) queue.shift()();
      else free++;
    }
  };
}

module.exports = { parseNxm, isNxm, findReplaced, download, safeName, limiter };
