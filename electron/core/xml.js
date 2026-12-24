// Leitor de XML pequeno, suficiente para os instaladores FOMOD. Não resolve
// entidades externas nem DTDs (o arquivo vem da internet).
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le', 2);
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  if (buf[0] === 0xef && buf[1] === 0xbb) return buf.toString('utf8', 3);
  if (buf[1] === 0 && buf[0] === 0x3c) return buf.toString('utf16le');
  return buf.toString('utf8');
}

const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const text = (s) =>
  s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? all;
    const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
  });

/** Devolve a raiz: { name, attrs, children, text }. Nomes em minúsculas, sem prefixo. */
function parse(input) {
  const src = Buffer.isBuffer(input) ? decode(input) : input;
  const top = { name: '', attrs: {}, children: [], text: '' };
  const stack = [top];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
  const clean = (n) => n.replace(/^.*:/, '').toLowerCase();
  for (const m of src.matchAll(re)) {
    const cur = stack[stack.length - 1];
    if (m[1] !== undefined) cur.text += m[1];
    else if (m[2]) {
      const i = stack.findLastIndex((n) => n.name === clean(m[2]));
      if (i > 0) stack.length = i;
    } else if (m[3]) {
      const node = { name: clean(m[3]), attrs: {}, children: [], text: '' };
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[clean(a[1])] = text(a[2] ?? a[3]);
      cur.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6]) cur.text += text(m[6]);
  }
  if (!top.children[0]) throw new Error('XML vazio');
  return top.children[0];
}

const child = (n, name) => n?.children.find((c) => c.name === name) || null;
const kids = (n, name) => (n ? n.children.filter((c) => !name || c.name === name) : []);

module.exports = { parse, child, kids };
