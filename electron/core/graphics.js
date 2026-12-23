// Gráficos do jogo: lê e altera o UserSettings.json do Cyberpunk.
// O arquivo descreve cada opção (tipo, mínimo, máximo, passo, valores), então
// a tela é montada a partir dele e acompanha o que cada versão do jogo oferece.
// Ao salvar, só o texto dos valores alterados é trocado: todo o resto fica
// byte a byte como o jogo escreveu.
const fsp = require('fs').promises;
const path = require('path');
const os = require('os');
const F = require('./fsutil');

function defaultFile() {
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(local, 'CD Projekt Red', 'Cyberpunk 2077', 'UserSettings.json');
}

/** Leitor de JSON que guarda a posição de cada valor no texto. */
function parseWithPositions(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const ws = () => {
    while (i < text.length && ' \t\r\n'.includes(text[i])) i++;
  };
  const fail = () => {
    throw new Error('O arquivo de configurações do jogo está num formato inesperado.');
  };
  const string = () => {
    const start = i;
    if (text[i] !== '"') fail();
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    if (i >= text.length) fail();
    i++;
    return JSON.parse(text.slice(start, i));
  };
  const value = () => {
    ws();
    const start = i;
    let v;
    if (text[i] === '{') {
      v = {};
      i++;
      ws();
      if (text[i] === '}') i++;
      else
        for (;;) {
          ws();
          const k = string();
          ws();
          if (text[i++] !== ':') fail();
          v[k] = value();
          ws();
          const c = text[i++];
          if (c === '}') break;
          if (c !== ',') fail();
        }
    } else if (text[i] === '[') {
      v = [];
      i++;
      ws();
      if (text[i] === ']') i++;
      else
        for (;;) {
          v.push(value());
          ws();
          const c = text[i++];
          if (c === ']') break;
          if (c !== ',') fail();
        }
    } else if (text[i] === '"') v = string();
    else {
      const m = /^(true|false|null|-?\d+(\.\d+)?([eE][+-]?\d+)?)/.exec(text.slice(i, i + 40));
      if (!m) fail();
      i += m[0].length;
      v = JSON.parse(m[0]);
    }
    return { v, start, end: i };
  };
  const root = value();
  ws();
  if (i < text.length) fail();
  return root;
}

const plain = (n) => {
  if (!n) return undefined;
  if (Array.isArray(n.v)) return n.v.map(plain);
  if (n.v && typeof n.v === 'object') return Object.fromEntries(Object.entries(n.v).map(([k, x]) => [k, plain(x)]));
  return n.v;
};

const SHOWN = (g) => g === '/graphics' || g.startsWith('/graphics/') || g.startsWith('/video/') || g === '/gameplay/performance';

function collect(text) {
  const root = parseWithPositions(text);
  const out = [];
  for (const g of root.v.data?.v || []) {
    const group = g.v.group_name?.v;
    if (!group || !SHOWN(group)) continue;
    for (const o of g.v.options?.v || []) out.push({ group, node: o.v, opt: plain(o) });
  }
  return out;
}

const keyOf = (group, name) => `${group}/${name}`;
const isList = (o) => /_list$/.test(o.type);

function describe({ group, opt }) {
  const values = Array.isArray(opt.values) ? opt.values : [];
  const list = isList(opt);
  return {
    key: keyOf(group, opt.name),
    group,
    name: opt.name,
    type: opt.type === 'bool' ? 'bool' : list ? 'list' : ['int', 'float'].includes(opt.type) ? opt.type : 'other',
    value: opt.value,
    defaultValue: list ? values[opt.default_index] ?? null : opt.default_value ?? null,
    min: opt.min_value,
    max: opt.max_value,
    step: opt.step_value,
    values,
    // Listas montadas pelo jogo na hora (monitor, resolução) vêm vazias: só dá para mostrar.
    editable: opt.type === 'bool' || ['int', 'float'].includes(opt.type) || (list && values.length > 0),
  };
}

async function read(file) {
  let text;
  try {
    text = await fsp.readFile(file, 'utf8');
  } catch {
    throw new Error('Não achei as configurações do jogo. Abra o Cyberpunk uma vez para ele criar o arquivo.');
  }
  return collect(text).map(describe);
}

/** Texto JSON do novo valor, respeitando o tipo (float sempre com ponto). */
function literal(type, value) {
  if (type === 'float') {
    const s = String(Math.round(value * 1e6) / 1e6);
    return /[.e]/.test(s) ? s : `${s}.0`;
  }
  return JSON.stringify(value);
}

/** Troca só os valores pedidos. Ignora opções ou valores que o jogo não conhece. */
function patchText(text, changes) {
  const edits = [];
  const applied = [];
  const skipped = [];
  const found = new Map(collect(text).map((x) => [keyOf(x.group, x.opt.name), x]));
  for (const [key, wanted] of Object.entries(changes)) {
    const x = found.get(key);
    if (!x || !describe(x).editable) {
      skipped.push(key);
      continue;
    }
    const { node, opt } = x;
    let value = wanted;
    if (opt.type === 'bool') {
      if (typeof value !== 'boolean') { skipped.push(key); continue; }
    } else if (isList(opt)) {
      const idx = opt.values.findIndex((v) => v === value);
      if (idx === -1) { skipped.push(key); continue; }
      if (node.index) edits.push({ ...node.index, text: String(idx) });
    } else {
      value = Number(value);
      if (!Number.isFinite(value)) { skipped.push(key); continue; }
      if (typeof opt.min_value === 'number') value = Math.max(opt.min_value, value);
      if (typeof opt.max_value === 'number') value = Math.min(opt.max_value, value);
      if (opt.type === 'int') value = Math.round(value);
    }
    if (value !== opt.value) applied.push(key);
    edits.push({ ...node.value, text: literal(opt.type, value) });
  }
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  JSON.parse(out.replace(/^\uFEFF/, '')); // nunca grava um arquivo quebrado
  return { text: out, applied, skipped };
}

/** Aplica mudanças, guardando antes uma cópia do arquivo para desfazer. */
async function apply(file, changes, undoFile) {
  const text = await fsp.readFile(file, 'utf8');
  const r = patchText(text, changes);
  if (r.applied.length) {
    await F.ensureDir(path.dirname(undoFile));
    await fsp.copyFile(file, undoFile);
    await fsp.writeFile(`${file}.modhub`, r.text, 'utf8');
    await fsp.rename(`${file}.modhub`, file);
  }
  return { applied: r.applied.length, skipped: r.skipped };
}

async function undo(file, undoFile) {
  if (!(await F.exists(undoFile))) throw new Error('Não há alteração para desfazer.');
  await fsp.copyFile(undoFile, file);
  await fsp.rm(undoFile, { force: true });
}

/** Valores editáveis atuais, no formato de um preset (sem monitor e janela). */
const snapshot = (options) => Object.fromEntries(options.filter((o) => o.editable && !o.group.startsWith('/video/')).map((o) => [o.key, o.value]));

module.exports = { defaultFile, read, patchText, apply, undo, snapshot, parseWithPositions };
