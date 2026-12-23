// Leitura mínima de PNG: tamanho e marcações de cor. Não decodifica a imagem.
//
// Por que mexer nas marcações: o WolvenKit decide se a textura é sRGB pelo que
// está escrito no PNG. Se a imagem que volta não tiver a mesma marcação da que
// saiu, ele "corrige" as cores e a textura fica lavada ou escura no jogo.
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const COLOR = ['gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP'];

function chunks(buf) {
  if (buf.length < 33 || !buf.subarray(0, 8).equals(SIG)) throw new Error('A imagem não é um PNG válido.');
  const out = [];
  for (let p = 8; p + 12 <= buf.length; ) {
    const len = buf.readUInt32BE(p);
    const end = p + 12 + len;
    if (end > buf.length) throw new Error('A imagem não é um PNG válido.');
    out.push({ type: buf.toString('latin1', p + 4, p + 8), raw: buf.subarray(p, end) });
    p = end;
  }
  return out;
}

function size(buf) {
  chunks(buf.subarray(0, 33)); // assinatura + IHDR
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Separa a imagem das marcações de cor. */
function splitColor(buf) {
  const all = chunks(buf);
  return {
    image: Buffer.concat([SIG, ...all.filter((c) => !COLOR.includes(c.type)).map((c) => c.raw)]),
    color: Buffer.concat(all.filter((c) => COLOR.includes(c.type)).map((c) => c.raw)),
  };
}

/** Troca as marcações de cor pelas de outra imagem (as de `splitColor`). */
function withColor(buf, color) {
  const [ihdr, ...rest] = chunks(splitColor(buf).image);
  return Buffer.concat([SIG, ihdr.raw, color, ...rest.map((c) => c.raw)]);
}

module.exports = { size, splitColor, withColor, chunks };
