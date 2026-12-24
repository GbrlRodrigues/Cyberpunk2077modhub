// Quem depende de quem, a partir dos requisitos calculados pelo app.

/** Algum outro mod (fora dos removidos) ainda atende este requisito? */
const lost = (req, gone) => req.providers?.length > 0 && req.providers.every((p) => gone.has(p));

/**
 * Mods que deixam de funcionar sem o mod `id`, inclusive em cadeia (loja → roupa).
 * Uso opcional aparece por último e não puxa outros. Devolve [{ mod, via, optional }].
 */
export function dependentsOf(id, mods, requirements) {
  const gone = new Set([id]);
  const names = new Map(mods.map((m) => [m.id, m.name]));
  const out = [];
  for (let grew = true; grew; ) {
    grew = false;
    for (const mod of mods) {
      if (gone.has(mod.id)) continue;
      const req = (requirements[mod.id] || []).find((r) => !r.optional && lost(r, gone));
      if (!req) continue;
      gone.add(mod.id);
      out.push({ mod, via: names.get(req.providers[0]) || req.name, optional: false });
      grew = true;
    }
  }
  for (const mod of mods) {
    if (gone.has(mod.id)) continue;
    const req = (requirements[mod.id] || []).find((r) => r.optional && lost(r, new Set([id])));
    if (req) out.push({ mod, via: names.get(id) || req.name, optional: true });
  }
  return out;
}

/** Mods que só serviam aos removidos: ninguém mais usa. O CET fica de fora porque o mod menu depende dele. */
export function orphansOf(removed, mods, requirements) {
  const gone = new Set(removed);
  const used = new Set();
  const wasUsed = new Set();
  for (const mod of mods) for (const r of requirements[mod.id] || []) for (const p of r.providers || []) (gone.has(mod.id) ? wasUsed : used).add(p);
  const cet = new Set(Object.values(requirements).flatMap((l) => l.filter((r) => r.key === 'cet').flatMap((r) => r.providers || [])));
  return mods.filter((m) => wasUsed.has(m.id) && !used.has(m.id) && !gone.has(m.id) && !cet.has(m.id));
}
