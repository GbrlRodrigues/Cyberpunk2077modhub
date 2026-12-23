// Monta a textura final: original do jogo + imagens do usuário.
import { isMock } from './api.js';
import { unpremultiply } from './pixels.js';

export const texUrl = (p) => (isMock ? p : `modhub://tex/${p.split('/').map(encodeURIComponent).join('/')}`);

async function bitmap(url, options) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Não consegui abrir a imagem.');
  return createImageBitmap(await res.blob(), options);
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: false });
  ctx.imageSmoothingQuality = 'high';
  return [c, ctx];
}

/** Retângulo do recorte em pixels (mesmo arredondamento do WolvenKit). */
export function partRect(rect, w, h) {
  const x = Math.round(rect[0] * w);
  const y = Math.round(rect[1] * h);
  return { x, y, w: Math.max(1, Math.round(rect[2] * w) - x), h: Math.max(1, Math.round(rect[3] * h) - y) };
}

export async function loadOriginal(tex) {
  const bmp = await bitmap(texUrl(tex.url), { colorSpaceConversion: 'none' });
  const [c, ctx] = makeCanvas(tex.width, tex.height);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  // Neste formato o jogo guarda as cores já multiplicadas pela transparência, e
  // o WolvenKit multiplica de novo ao importar: sem isto as bordas escurecem.
  if (tex.compression === 'TCM_DXTAlpha') {
    const img = ctx.getImageData(0, 0, tex.width, tex.height);
    if (unpremultiply(img.data, tex.gamma)) ctx.putImageData(img, 0, 0);
  }
  return c;
}

/** Desenha a imagem dentro do retângulo, sem vazar para os recortes vizinhos. */
function place(ctx, img, r, fit) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.clearRect(r.x, r.y, r.w, r.h);
  let { w, h } = r;
  if (fit !== 'stretch') {
    const k = (fit === 'contain' ? Math.min : Math.max)(r.w / img.width, r.h / img.height);
    w = img.width * k;
    h = img.height * k;
  }
  ctx.drawImage(img, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
  ctx.restore();
}

/** Os recortes ficam em lugares diferentes nas duas resoluções? */
const sameLayout = (parts, a, b) => parts.every((p) => !p.rects[a] || !p.rects[b] || p.rects[a].every((v, i) => Math.abs(v - p.rects[b][i]) < 0.004));

const userCache = new Map();
export function userImage(url) {
  if (!userCache.has(url)) {
    if (userCache.size > 24) userCache.clear();
    const p = bitmap(url);
    p.catch(() => userCache.delete(url));
    userCache.set(url, p);
  }
  return userCache.get(url);
}

/** edits: [{ part, fit, url }] desta textura. Devolve um canvas do tamanho original. */
export async function compose(detail, tex, edits) {
  const base = await loadOriginal(tex);
  const ctx = base.getContext('2d');
  const main = detail.textures[0];
  const whole = edits.find((e) => e.part === null);
  if (whole) {
    const all = { x: 0, y: 0, w: tex.width, h: tex.height };
    if (tex === main || sameLayout(detail.parts, main.path, tex.path)) {
      place(ctx, await userImage(whole.url), all, whole.fit);
    } else {
      const [big, bctx] = makeCanvas(main.width, main.height);
      place(bctx, await userImage(whole.url), { x: 0, y: 0, w: main.width, h: main.height }, whole.fit);
      for (const p of detail.parts) {
        if (!p.rects[main.path] || !p.rects[tex.path]) continue;
        const a = partRect(p.rects[main.path], main.width, main.height);
        const b = partRect(p.rects[tex.path], tex.width, tex.height);
        ctx.clearRect(b.x, b.y, b.w, b.h);
        ctx.drawImage(big, a.x, a.y, a.w, a.h, b.x, b.y, b.w, b.h);
      }
    }
  }
  for (const e of edits) {
    const rect = e.part !== null && detail.parts.find((p) => p.name === e.part)?.rects[tex.path];
    if (rect) place(ctx, await userImage(e.url), partRect(rect, tex.width, tex.height), e.fit);
  }
  return base;
}

export function crop(canvas, r) {
  const [c, ctx] = makeCanvas(r.w, r.h);
  ctx.drawImage(canvas, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  return c;
}

export async function toPng(canvas) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Não consegui gerar a imagem.');
  return new Uint8Array(await blob.arrayBuffer());
}
