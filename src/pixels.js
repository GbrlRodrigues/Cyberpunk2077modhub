const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/**
 * Desfaz a multiplicação das cores pela transparência (RGBA, 8 bits), do jeito
 * que o WolvenKit faz: em texturas sRGB (gamma) a conta é em luz linear.
 * Devolve false, sem mexer, se os pixels não parecem multiplicados: aí a cor
 * passaria do limite que a conta permite. A folga cobre os erros da compressão.
 */
export function unpremultiply(d, gamma = true) {
  const limit = Array.from({ length: 256 }, (_, a) => (gamma ? toSrgb(a / 255) * 255 : a) + 12);
  let soft = 0;
  let over = 0;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 255) continue;
    soft++;
    if (Math.max(d[i], d[i + 1], d[i + 2]) > limit[a]) over++;
  }
  if (!soft || over > soft * 0.02) return false;
  const linear = Array.from({ length: 256 }, (_, v) => toLinear(v / 255));
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (!a || a === 255) continue;
    for (let k = 0; k < 3; k++) {
      const v = gamma ? toSrgb(Math.min(1, (linear[d[i + k]] * 255) / a)) * 255 : (d[i + k] * 255) / a;
      d[i + k] = Math.min(255, Math.round(v));
    }
  }
  return true;
}
