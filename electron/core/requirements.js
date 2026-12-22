// Requisitos de cada mod. Só avisa: nunca impede o jogo de abrir.
//  1) Pelo tipo de arquivo (sempre funciona, mesmo sem Nexus):
//     .reds → redscript, mod de CET → CET, plugin → RED4ext, .xl → ArchiveXL,
//     tweaks → TweakXL, REDmod → ferramenta REDmod + argumento -modded.
//  2) Pela lista de requisitos do Nexus (quando o mod está vinculado).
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
    if (k.startsWith('mods/')) need.add('redmod');
  }
  // Um framework não exige a si mesmo.
  for (const [id, fw] of Object.entries(FRAMEWORKS)) {
    if ((fw.files || []).some((f) => (mod.files || []).some((r) => r.toLowerCase() === f.toLowerCase()))) need.delete(id);
    if ((fw.dirs || []).some((d) => (mod.files || []).some((r) => r.toLowerCase().startsWith(d.toLowerCase() + '/')))) need.delete(id);
  }
  // Plugins do RED4ext já indicam o RED4ext; o CET precisa do RED4ext? Não: o CET é independente.
  return [...need];
}

async function isInstalled(gameDir, fwId) {
  const fw = FRAMEWORKS[fwId];
  for (const f of fw.files || []) if (await F.exists(path.join(gameDir, f))) return true;
  for (const d of fw.dirs || []) if (await F.exists(path.join(gameDir, d))) return true;
  return false;
}

/**
 * Calcula os requisitos de todos os mods.
 * Devolve { [modId]: [{ name, ok, source: 'tipo'|'nexus', url, notes }] }
 */
async function computeRequirements(gameDir, mods, settings = {}) {
  const installedFw = {};
  for (const id of Object.keys(FRAMEWORKS)) installedFw[id] = await isInstalled(gameDir, id);
  const byNexusId = new Map(mods.filter((m) => m.nexus?.modId).map((m) => [Number(m.nexus.modId), m]));
  const fwByNexusId = new Map(Object.entries(FRAMEWORKS).filter(([, f]) => f.nexusId).map(([id, f]) => [f.nexusId, id]));
  const out = {};

  for (const mod of mods) {
    const list = [];
    const seen = new Set();
    for (const fwId of frameworksFor(mod)) {
      const fw = FRAMEWORKS[fwId];
      let ok = installedFw[fwId];
      let notes = '';
      if (fwId === 'redmod') {
        const args = String(settings.launchArgs || '');
        if (!/-modded\b/.test(args)) {
          ok = false;
          notes = 'args';
        }
      }
      list.push({ key: fwId, name: fw.name, ok, source: 'tipo', notes, url: fw.nexusId ? `https://www.nexusmods.com/cyberpunk2077/mods/${fw.nexusId}` : null });
      if (fw.nexusId) seen.add(fw.nexusId);
    }
    for (const r of mod.nexus?.requirements || []) {
      const rid = Number(r.modId);
      if (r.external || !rid || seen.has(rid) || rid === Number(mod.nexus?.modId)) continue;
      seen.add(rid);
      const fwId = fwByNexusId.get(rid);
      const ok = (fwId && installedFw[fwId]) || (byNexusId.has(rid) && byNexusId.get(rid).enabled) || false;
      list.push({ key: `nexus:${rid}`, name: r.modName, ok, source: 'nexus', url: r.url || `https://www.nexusmods.com/cyberpunk2077/mods/${rid}`, notes: r.notes || '' });
    }
    out[mod.id] = list;
  }
  return out;
}

module.exports = { FRAMEWORKS, frameworksFor, computeRequirements };
