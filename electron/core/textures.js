// Quais texturas do jogo aparecem no criador de mods, e como são agrupadas.
// Os caminhos vêm da lista real dos arquivos do jogo.
const GUI = String.raw`^(?:base|ep1)\\gameplay\\gui\\`;

// A ordem importa: a primeira regra que casar define a categoria.
const RULES = [
  ['contacts', String.raw`${GUI}common\\icons\\avatars\\`],
  ['contacts', String.raw`${GUI}widgets\\phone\\atlas_phone_portraits`],
  ['contacts', String.raw`${GUI}quests\\assets\\hacking_avatars`],
  ['tv', String.raw`${GUI}global_tv\\`],
  ['tv', String.raw`${GUI}world\\quests\\.*_tv[_.]`],
  ['tv', String.raw`${GUI}world\\internet\\templates\\(?:news_54|wns_news)\\`],
  ['ads', String.raw`${GUI}world\\adverts\\`],
  ['vending', String.raw`${GUI}world\\vending_machines(?:_ads)?\\`],
  ['internet', String.raw`${GUI}world\\internet\\`],
  ['computers', String.raw`${GUI}world\\(?:computers|elevators|data_terms)\\`],
  ['arcade', String.raw`${GUI}world\\arcade_games\\`],
  ['loading', String.raw`${GUI}world\\loading_screens\\`],
  ['signs', String.raw`^(?:base|ep1)\\environment\\decoration\\advertising\\`],
  ['graffiti', String.raw`^(?:base|ep1)\\surfaces\\textures\\decals\\graffiti\\`],
].map(([cat, re]) => [cat, new RegExp(re, 'i')]);

/** Para o WolvenKit já filtrar na listagem. */
const LIST_REGEX = String.raw`^(base|ep1)\\(gameplay\\gui|environment\\decoration\\advertising|surfaces\\textures\\decals\\graffiti)\\.*\.(xbm|inkatlas)$`;

const CATEGORIES = [...new Set(RULES.map(([c]) => c))];
// Mapas de relevo, brilho, máscara etc.: não são a imagem que se vê.
const NOT_IMAGE = /(?:_(?:n|r|m|g|l|h|ao|rm|nm)\d*|_mask[^\\]*)\.xbm$/i;
const RESOLUTION = /_(?:2160p|1080p|720p)(?=\.xbm$)/i;

const categoryOf = (p) => RULES.find(([, re]) => re.test(p))?.[0] || null;
const baseOf = (xbm) => xbm.replace(RESOLUTION, '').replace(/\.xbm$/i, '');
const isGui = (p) => /\\gameplay\\gui\\/i.test(p);

/** Pasta que agrupa dentro da categoria: a marca do anúncio, a gangue da pichação... */
function groupOf(p, cat) {
  const rest = p.replace(RULES.find(([c, re]) => c === cat && re.test(p))[1], '').split('\\');
  return rest.length > 1 ? rest[0] : '';
}

/**
 * Junta as resoluções da mesma imagem num item só e liga o atlas de recortes.
 * `lists`: [{ archive, paths }] na ordem em que o jogo carrega (o último ganha).
 */
function buildIndex(lists) {
  const archiveOf = new Map();
  for (const { archive, paths } of lists) for (const p of paths) archiveOf.set(p.toLowerCase(), { path: p, archive });

  const items = new Map();
  for (const { path: p, archive } of archiveOf.values()) {
    if (!/\.xbm$/i.test(p)) continue;
    const cat = categoryOf(p);
    if (!cat || (!isGui(p) && NOT_IMAGE.test(p))) continue;
    const base = baseOf(p);
    const id = base.toLowerCase();
    if (!items.has(id)) items.set(id, { id, cat, group: groupOf(p, cat), name: base.split('\\').pop(), textures: [], atlas: null });
    items.get(id).textures.push({ path: p, archive });
  }
  for (const it of items.values()) {
    it.atlas = archiveOf.get(`${it.id}.inkatlas`) || null;
    // A de nome sem sufixo é a de maior resolução.
    it.textures.sort((a, b) => resolution(b.path) - resolution(a.path));
  }
  return [...items.values()].sort(
    (a, b) => CATEGORIES.indexOf(a.cat) - CATEGORIES.indexOf(b.cat) || a.group.localeCompare(b.group) || a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}
const resolution = (p) => Number(p.match(/_(\d+)p\.xbm$/i)?.[1] || 9999);

/** Recortes de um .inkatlas (JSON do WolvenKit): { textura: [{ name, rect: [l, t, r, b] }] } */
function readAtlas(json) {
  const root = json?.Data?.RootChunk || {};
  const val = (x) => x?.$value ?? (typeof x === 'string' ? x : '');
  const slots = [...(root.slots?.Elements || root.slots || []), { texture: root.texture, parts: root.parts }];
  const out = {};
  for (const s of slots) {
    const tex = val(s?.texture?.DepotPath).toLowerCase();
    if (!tex || !s.parts?.length || out[tex]) continue;
    out[tex] = s.parts
      .map((p) => {
        const r = p.clippingRectInUVCoords || {};
        return { name: val(p.partName), rect: [r.Left, r.Top, r.Right, r.Bottom].map((n) => Math.min(1, Math.max(0, Number(n) || 0))) };
      })
      .filter((p) => p.name && p.rect[2] > p.rect[0] && p.rect[3] > p.rect[1]);
  }
  return out;
}

module.exports = { LIST_REGEX, CATEGORIES, categoryOf, buildIndex, readAtlas };
