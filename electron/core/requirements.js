// Requisitos de cada mod. Só avisa: nunca impede o jogo de abrir.
//  1) Pelo tipo de arquivo (sempre funciona, mesmo sem Nexus):
//     .reds → redscript, mod de CET → CET, plugin → RED4ext, .xl → ArchiveXL,
//     tweaks → TweakXL, REDmod → ferramenta REDmod + argumento -modded.
//     Scripts .reds que usam Virtual Atelier ou Codeware também contam.
//  2) Pela lista de requisitos do Nexus (quando o mod está vinculado).
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');

/** Frameworks conhecidos: como saber se estão instalados e o ID no Nexus. */
const FRAMEWORKS = {
  cet: { name: 'Cyber Engine Tweaks', nexusId: 107, files: ['bin/x64/plugins/cyber_engine_tweaks.asi'] },
  red4ext: { name: 'RED4ext', nexusId: 2380, files: ['red4ext/RED4ext.dll'] },
  redscript: { name: 'redscript', nexusId: 1511, files: ['engine/tools/scc.exe', 'engine/tools/scc_lib.dll'] },
  archivexl: { name: 'ArchiveXL', nexusId: 4198, files: ['red4ext/plugins/ArchiveXL/ArchiveXL.dll'], dirs: ['red4ext/plugins/ArchiveXL'] },
  tweakxl: { name: 'TweakXL', nexusId: 4197, files: ['red4ext/plugins/TweakXL/TweakXL.dll'], dirs: ['red4ext/plugins/TweakXL'] },
  codeware: { name: 'Codeware', nexusId: 7780, dirs: ['red4ext/plugins/Codeware'] },
  audioxl: { name: 'AudioXL', nexusId: 33442, files: ['red4ext/plugins/AudioXL/AudioXL.dll'] },
  audioware: { name: 'Audioware', nexusId: null, files: ['red4ext/plugins/audioware/audioware.dll'] },
  atelier: { name: 'Virtual Atelier', nexusId: 2987 },
  redmod: { name: 'REDmod (DLC gratuita)', nexusId: null, files: ['tools/redmod/bin/redMod.exe'] },
};

/** Quais frameworks um mod precisa, pelo que ele instala. */
function frameworksFor(mod) {
  const need = new Set();
  for (const rel of mod.files || []) {
    const k = rel.toLowerCase();
    if (k.startsWith('bin/x64/plugins/cyber_engine_tweaks/mods/')) need.add('cet');
    if (k.startsWith('red4ext/plugins/')) need.add('red4ext');
    if (k.startsWith('r6/scripts/') || k.endsWith('.reds')) need.add('redscript');
    if (k.endsWith('.xl') && k.startsWith('archive/')) need.add('archivexl');
    if (k.startsWith('r6/tweaks/')) need.add('tweakxl');
    if (k.startsWith('red4ext/plugins/audioxl/sounds/')) need.add('audioxl');
    if (k.startsWith('r6/audioware/')) need.add('audioware');
    if (k.startsWith('mods/')) need.add('redmod');
  }
  // Um framework não exige a si mesmo.
  for (const [id, fw] of Object.entries(FRAMEWORKS)) {
    if ((fw.files || []).some((f) => (mod.files || []).some((r) => r.toLowerCase() === f.toLowerCase()))) need.delete(id);
    if ((fw.dirs || []).some((d) => (mod.files || []).some((r) => r.toLowerCase().startsWith(d.toLowerCase() + '/')))) need.delete(id);
  }
  return [...need];
}

/** O que os scripts .reds usam de outros mods. Uso condicional (ModuleExists) não é requisito. */
const scriptCache = new Map();
async function scanScripts(gameDir, mod) {
  const scripts = (mod.files || []).filter((f) => f.toLowerCase().endsWith('.reds'));
  const found = { need: new Set(), gives: new Set() };
  if (!scripts.length) return found;
  const root = mod.enabled ? gameDir : path.join(gameDir, '_modmanager', 'disabled', mod.id);
  const stats = await Promise.all(scripts.map((f) => fsp.stat(path.join(root, f)).catch(() => null)));
  const sig = scripts.map((f, i) => `${f}:${stats[i]?.mtimeMs}:${stats[i]?.size}`).join('|');
  const old = scriptCache.get(mod.id);
  if (old?.sig === sig) return old.found;
  for (const [i, f] of scripts.entries()) {
    if (!stats[i] || stats[i].size > 2_000_000) continue;
    const text = (await fsp.readFile(path.join(root, f), 'utf8').catch(() => '')).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    if (/\bclass\s+VirtualShopRegistration\b/.test(text)) found.gives.add('atelier');
    else if (/\bVirtualShopRegistration\b/.test(text) && !/ModuleExists\("VirtualAtelier/.test(text)) found.need.add('atelier');
    if (/^\s*import\s+Codeware\b/m.test(text) && !/ModuleExists\("Codeware/.test(text)) found.need.add('codeware');
  }
  for (const id of found.gives) found.need.delete(id);
  scriptCache.set(mod.id, { sig, found });
  return found;
}

async function isInstalled(gameDir, fwId) {
  const fw = FRAMEWORKS[fwId];
  for (const f of fw.files || []) if (await F.exists(path.join(gameDir, f))) return true;
  for (const d of fw.dirs || []) if (await F.exists(path.join(gameDir, d))) return true;
  if (fwId === 'atelier') return (await fsp.readdir(path.join(gameDir, 'r6/scripts')).catch(() => [])).some((n) => /^virtual-?atelier(-(full|core))?$/i.test(n));
  return false;
}

/** O mod instala o próprio framework? */
function givesFramework(mod, fw) {
  const files = (mod.files || []).map((f) => f.toLowerCase());
  return (fw.files || []).some((f) => files.includes(f.toLowerCase())) || (fw.dirs || []).some((d) => files.some((f) => f.startsWith(`${d.toLowerCase()}/`) && f.endsWith('.dll')));
}

/** O autor marcou como opcional ou recomendado nas notas do Nexus? */
const isOptional = (notes) => /^\W*(optional|opcional|recommended|recomendado)\b/i.test(notes || '') || /\b(is|are|but|é|mas) (optional|opcional)\b/i.test(notes || '');

const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Calcula os requisitos de todos os mods.
 * Devolve { [modId]: [{ key, name, ok, source: 'tipo'|'nexus', url, notes, providers, optional?, external? }] }
 * ok: null = o app não tem como conferir (requisito fora do Nexus).
 * providers: ids dos mods daqui que atendem o requisito (ligados ou não).
 */
async function computeRequirements(gameDir, mods, settings = {}) {
  const scripts = new Map();
  for (const m of mods) scripts.set(m.id, await scanScripts(gameDir, m));
  for (const id of scriptCache.keys()) if (!scripts.has(id)) scriptCache.delete(id);

  const byNexusId = new Map();
  const byName = new Map();
  const add = (map, key, m) => key && map.set(key, [...(map.get(key) || []), m]);
  for (const m of mods) {
    add(byNexusId, Number(m.nexus?.modId) || null, m);
    for (const n of new Set([plain(m.name), plain(m.nexus?.name)])) add(byName, n, m);
  }

  const fws = {};
  for (const [id, fw] of Object.entries(FRAMEWORKS)) {
    const from = mods.filter((m) => givesFramework(m, fw) || scripts.get(m.id).gives.has(id) || (fw.nexusId && Number(m.nexus?.modId) === fw.nexusId));
    fws[id] = { providers: from, ok: (await isInstalled(gameDir, id)) || (id === 'atelier' && from.some((m) => m.enabled)) };
  }
  const fwByNexusId = new Map(Object.entries(FRAMEWORKS).filter(([, f]) => f.nexusId).map(([id, f]) => [f.nexusId, id]));
  const fwByName = new Map(Object.entries(FRAMEWORKS).map(([id, f]) => [plain(f.name), id]));
  const out = {};

  for (const mod of mods) {
    const list = [];
    const others = (l) => l.filter((m) => m.id !== mod.id);
    const push = (item, from) => {
      const providers = others(from).map((m) => m.id);
      if (!item.ok && !item.notes && providers.length) item.notes = 'off';
      list.push({ ...item, providers });
    };
    const need = new Set([...frameworksFor(mod), ...scripts.get(mod.id).need]);
    const addFramework = (fwId, extra = {}) => {
      const fw = FRAMEWORKS[fwId];
      let { ok } = fws[fwId];
      let notes = '';
      if (fwId === 'redmod' && !/-modded\b/.test(String(settings.launchArgs || ''))) {
        ok = false;
        notes = 'args';
      }
      push({ key: fwId, name: fw.name, ok, source: 'tipo', notes, url: fw.nexusId ? `https://www.nexusmods.com/cyberpunk2077/mods/${fw.nexusId}` : null, ...extra }, fws[fwId].providers);
    };
    for (const fwId of need) addFramework(fwId);

    const seen = new Set();
    for (const r of mod.nexus?.requirements || []) {
      const rid = Number(r.modId) || null;
      const optional = isOptional(r.notes);
      if (r.external || !rid) {
        const url = /^https?:\/\//i.test(r.url || '') ? r.url : null;
        if (!r.modName || seen.has(r.modName)) continue;
        seen.add(r.modName);
        list.push({ key: `ext:${r.modName}`, name: r.modName, ok: null, source: 'nexus', url, notes: '', providers: [], external: true, ...(optional && { optional }) });
        continue;
      }
      if (seen.has(rid) || rid === Number(mod.nexus?.modId)) continue;
      seen.add(rid);
      const fwId = fwByNexusId.get(rid) || fwByName.get(plain(r.modName));
      if (fwId) {
        if (!need.has(fwId)) addFramework(fwId, { source: 'nexus', ...(optional && { optional }) });
        continue;
      }
      const from = byNexusId.get(rid) || byName.get(plain(r.modName)) || [];
      push(
        { key: `nexus:${rid}`, name: r.modName, ok: from.some((m) => m.enabled), source: 'nexus', url: r.url || `https://www.nexusmods.com/cyberpunk2077/mods/${rid}`, notes: '', ...(optional && { optional }) },
        from,
      );
    }
    out[mod.id] = list;
  }
  return out;
}

module.exports = { FRAMEWORKS, frameworksFor, computeRequirements, isOptional };
