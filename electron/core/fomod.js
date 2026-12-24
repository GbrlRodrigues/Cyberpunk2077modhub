// Instaladores FOMOD (fomod/ModuleConfig.xml): zips com opções, em que só parte
// dos arquivos vai para o jogo. Aqui as escolhas vêm prontas (de uma coleção) ou
// são as recomendadas pelo autor do mod.
const fsp = require('fs').promises;
const path = require('path');
const F = require('./fsutil');
const { parse, child, kids } = require('./xml');

const slash = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.?\//, '');
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

/** Procura fomod/ModuleConfig.xml. Devolve { base, config } ou null. */
async function find(root) {
  const files = await F.walkFiles(root);
  const hit = files.filter((f) => /(^|\/)fomod\/moduleconfig\.xml$/i.test(f)).sort((a, b) => a.length - b.length)[0];
  if (!hit) return null;
  const base = hit.replace(/fomod\/moduleconfig\.xml$/i, '');
  let config;
  try {
    config = parse(await fsp.readFile(path.join(root, hit)));
  } catch {
    return null;
  }
  if (config.name !== 'config') return null;
  return { config, files: files.filter((f) => f.startsWith(base)).map((f) => ({ rel: f.slice(base.length), src: path.join(root, f) })) };
}

function meets(node, flags, gameHas) {
  if (!node) return true;
  const tests = node.children
    .map((c) => {
      if (c.name === 'flagdependency') return same(flags.get(c.attrs.flag) ?? '', c.attrs.value);
      if (c.name === 'filedependency') return gameHas(slash(c.attrs.file)) === same(c.attrs.state || 'Active', 'Active');
      if (c.name === 'dependencies') return meets(c, flags, gameHas);
      return null; // versão do jogo ou do gerenciador: não limita
    })
    .filter((x) => x !== null);
  if (!tests.length) return true;
  return same(node.attrs.operator, 'Or') ? tests.some(Boolean) : tests.every(Boolean);
}

/** "Ascending" é o padrão do formato; "Explicit" mantém a ordem do arquivo. */
function ordered(list, order) {
  if (same(order, 'Explicit')) return list;
  const s = [...list].sort((a, b) => (a.attrs.name || '').localeCompare(b.attrs.name || '', 'en'));
  return same(order, 'Descending') ? s.reverse() : s;
}

function typeOf(plugin, flags, gameHas) {
  const d = child(plugin, 'typedescriptor');
  const plain = child(d, 'type');
  if (plain) return plain.attrs.name || 'Optional';
  const dep = child(d, 'dependencytype');
  for (const p of kids(child(dep, 'patterns'), 'pattern')) if (meets(child(p, 'dependencies'), flags, gameHas)) return child(p, 'type')?.attrs.name || 'Optional';
  return child(dep, 'defaulttype')?.attrs.name || 'Optional';
}

/** Sem escolha pronta: o que o autor marcou como obrigatório ou recomendado. */
function defaults(plugins, kind, type) {
  if (same(kind, 'SelectAll')) return plugins;
  const must = plugins.filter((p) => same(type(p), 'Required'));
  const good = plugins.filter((p) => same(type(p), 'Recommended'));
  const usable = plugins.filter((p) => !same(type(p), 'NotUsable'));
  let pick = [...must, ...good];
  if (!pick.length && /^Select(ExactlyOne|AtLeastOne)$/i.test(kind)) pick = usable.slice(0, 1);
  if (/^Select(ExactlyOne|AtMostOne)$/i.test(kind)) pick = pick.slice(0, 1);
  return pick;
}

/** Pega (e marca como usado) o item com esse nome: nomes repetidos são tratados na ordem. */
function takeNamed(list, name) {
  const i = (list || []).findIndex((x) => !x.used && same(x.name, name));
  if (i === -1) return null;
  list[i].used = true;
  return list[i];
}

/**
 * Decide os arquivos. choices: opções no formato das coleções
 * [{ name, groups: [{ name, choices: [{ name, idx }] }] }] ou null.
 * Devolve { copies: [{ src, rel }], defaulted } (defaulted: houve opção sem escolha pronta).
 */
function resolve({ config, files }, choices, gameHas = () => false) {
  const byKey = new Map(files.map((f) => [f.rel.toLowerCase(), f]));
  const flags = new Map();
  const queue = []; // { node, priority }
  const addFiles = (node) => {
    for (const c of kids(node)) if (c.name === 'file' || c.name === 'folder') queue.push({ node: c, priority: Number(c.attrs.priority) || 0 });
  };
  addFiles(child(config, 'requiredinstallfiles'));

  let defaulted = false;
  const wanted = Array.isArray(choices) ? structuredClone(choices) : null;
  const steps = child(config, 'installsteps');
  for (const step of ordered(kids(steps, 'installstep'), steps?.attrs.order)) {
    const visible = child(step, 'visible');
    const shown = !visible || meets(visible, flags, gameHas);
    const stepChoice = wanted && takeNamed(wanted, step.attrs.name);
    if (!shown) continue;
    const groups = child(step, 'optionalfilegroups');
    for (const group of ordered(kids(groups, 'group'), groups?.attrs.order)) {
      const list = child(group, 'plugins');
      const plugins = ordered(kids(list, 'plugin'), list?.attrs.order);
      const type = (p) => typeOf(p, flags, gameHas);
      const groupChoice = takeNamed(stepChoice?.groups, group.attrs.name);
      let selected;
      if (groupChoice) {
        const picks = groupChoice.choices || [];
        const chosen = new Set(
          picks.map((c) => {
            const named = plugins.filter((p) => same(p.attrs.name, c.name));
            return named.length === 1 ? named[0] : named.includes(plugins[c.idx]) || !named.length ? plugins[c.idx] : named[0];
          }),
        );
        selected = plugins.filter((p) => chosen.has(p) || same(type(p), 'Required') || same(group.attrs.type, 'SelectAll'));
      } else {
        selected = defaults(plugins, group.attrs.type || '', type);
        if (plugins.length > 1 || !same(group.attrs.type, 'SelectAll')) defaulted = true;
      }
      const on = new Set(selected);
      for (const p of plugins) {
        const fl = child(p, 'files');
        if (on.has(p)) {
          for (const f of kids(child(p, 'conditionflags'), 'flag')) flags.set(f.attrs.name, f.text.trim());
          addFiles(fl);
        } else {
          const usable = !same(type(p), 'NotUsable');
          addFiles({ children: kids(fl).filter((c) => same(c.attrs.alwaysinstall, 'true') || (usable && same(c.attrs.installifusable, 'true'))) });
        }
      }
    }
  }
  for (const p of kids(child(child(config, 'conditionalfileinstalls'), 'patterns'), 'pattern')) {
    if (meets(child(p, 'dependencies'), flags, gameHas)) addFiles(child(p, 'files'));
  }

  // Prioridade maior ganha; empate fica com o último.
  const out = new Map();
  const put = (src, rel) => {
    const clean = slash(rel);
    if (!clean || clean.split('/').includes('..') || /^[a-z]:/i.test(clean)) return;
    out.set(clean.toLowerCase(), { src, rel: clean });
  };
  for (const { node } of queue.sort((a, b) => a.priority - b.priority)) {
    const source = slash(node.attrs.source).replace(/\/$/, '');
    const dest = node.attrs.destination;
    if (node.name === 'file') {
      const f = byKey.get(source.toLowerCase());
      if (!f) continue;
      const d = dest === undefined ? source : slash(dest);
      put(f.src, !d || d.endsWith('/') ? d + path.posix.basename(f.rel) : d);
    } else {
      const prefix = source ? `${source.toLowerCase()}/` : '';
      const d = (dest === undefined ? source : slash(dest)).replace(/\/$/, '');
      for (const f of files) if (f.rel.toLowerCase().startsWith(prefix)) put(f.src, `${d}/${f.rel.slice(prefix.length)}`);
    }
  }
  return { copies: [...out.values()], defaulted };
}

module.exports = { find, resolve, meets };
