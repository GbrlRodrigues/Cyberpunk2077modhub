// Separa um logo de duas cores (ex.: amarelo + sombra ciano) em duas máscaras,
// para cada camada ser pintada com as cores do tema.
import { useEffect, useState } from 'react';

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max / 255];
}

const hueDist = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * Devolve { width, height, main, second } — main/second são data URLs de máscaras
 * (branco com a transparência original). `second` é null para logos de uma cor.
 */
export async function buildLogoMasks(src) {
  const img = await loadImage(src);
  const scale = Math.min(1, 1600 / img.width);
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Histograma de matiz ponderado por saturação e opacidade.
  const bins = new Float64Array(36);
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3] / 255;
    if (a < 0.15) continue;
    const [hue, sat, val] = rgbToHsv(data[i], data[i + 1], data[i + 2]);
    if (sat < 0.25 || val < 0.15) continue;
    const wgt = a * sat;
    bins[Math.floor(hue / 10) % 36] += wgt;
    total += wgt;
  }
  let p1 = 0;
  for (let i = 1; i < 36; i++) if (bins[i] > bins[p1]) p1 = i;
  let p2 = -1;
  for (let i = 0; i < 36; i++) {
    if (hueDist(i * 10, p1 * 10) < 50) continue;
    if (p2 === -1 || bins[i] > bins[p2]) p2 = i;
  }
  const hasSecond = total > 0 && p2 !== -1 && bins[p2] > total * 0.06;
  const h1 = p1 * 10 + 5;
  const h2 = hasSecond ? p2 * 10 + 5 : null;

  const mainImg = ctx.createImageData(w, h);
  const secondImg = hasSecond ? ctx.createImageData(w, h) : null;
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (!a) continue;
    let target = mainImg;
    if (hasSecond) {
      const [hue, sat] = rgbToHsv(data[i], data[i + 1], data[i + 2]);
      if (sat >= 0.2 && hueDist(hue, h2) < hueDist(hue, h1)) target = secondImg;
    }
    target.data[i] = target.data[i + 1] = target.data[i + 2] = 255;
    target.data[i + 3] = a;
  }
  const toUrl = (imgData) => {
    ctx.clearRect(0, 0, w, h);
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  };
  return { width: w, height: h, main: toUrl(mainImg), second: secondImg ? toUrl(secondImg) : null };
}

/** Hook: carrega o logo do usuário e, se pedido, as máscaras para recolorir. */
export function useLogo(getData, version, recolor) {
  const [state, setState] = useState(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const src = await getData().catch(() => null);
      if (!src) return alive && setState(null);
      const img = await loadImage(src).catch(() => null);
      if (!img) return alive && setState(null);
      const masks = recolor ? await buildLogoMasks(src).catch(() => null) : null;
      if (alive) setState({ src, ratio: img.width / img.height, masks });
    })();
    return () => {
      alive = false;
    };
  }, [version, recolor]);
  return state;
}
