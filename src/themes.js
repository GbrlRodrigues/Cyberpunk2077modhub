// Temas do ModHub. Cada um vira um conjunto de variáveis CSS aplicadas no <html>.
// Inspirados nas referências enviadas (editorial monocromático, neon violeta,
// vermelho samurai, Space Pink, synthwave, amarelo futurista, sci-fi claro).

export const THEMES = [
  {
    id: 'padrao',
    name: { pt: 'Padrão', en: 'Default' },
    font: 'orbitron',
    vars: {
      bar: '#001840', bg: '#170733', 'bg-home': '#250c55', panel: '#1e1b3f', 'panel-2': '#16133a',
      'card-top': '#241f4e', 'card-bottom': '#3f347e', 'card-disabled': '#2f2a5c',
      accent: '#fff200', 'accent-ink': '#0b1e6b', 'accent-2': '#3ad6ff',
      text: '#eceaff', muted: '#a49fcf', border: '#3b3370', 'input-bg': '#120a2c', 'chip-bg': '#2d2766', 'chip-text': '#d6d1ff',
      'logo-main': '#fff200', 'logo-shadow': '#3ad6ff', tint: '#3a1080', glow: 'rgba(255, 242, 0, 0.35)',
    },
  },
  {
    id: 'nightcity',
    name: { pt: 'Night City', en: 'Night City' },
    font: 'rajdhani',
    vars: {
      bar: '#0a0a0b', bg: '#111113', 'bg-home': '#0d0d0f', panel: '#19191c', 'panel-2': '#141416',
      'card-top': '#1f1f23', 'card-bottom': '#2a2a2f', 'card-disabled': '#1c1c20',
      accent: '#fcee0a', 'accent-ink': '#111111', 'accent-2': '#5ed0e8',
      text: '#f2f2f2', muted: '#9a9aa0', border: '#34343a', 'input-bg': '#0c0c0e', 'chip-bg': '#2c2c31', 'chip-text': '#e5e5e5',
      'logo-main': '#fcee0a', 'logo-shadow': '#5ed0e8', tint: '#1a1700', glow: 'rgba(252, 238, 10, 0.3)',
    },
  },
  {
    id: 'arasaka',
    name: { pt: 'Arasaka', en: 'Arasaka' },
    font: 'chakra',
    vars: {
      bar: '#100506', bg: '#170809', 'bg-home': '#1f0a0c', panel: '#221012', 'panel-2': '#1a0b0d',
      'card-top': '#2a1214', 'card-bottom': '#4a1a1e', 'card-disabled': '#2a1517',
      accent: '#ff2e3f', 'accent-ink': '#ffffff', 'accent-2': '#ffb3b8',
      text: '#f6e9e9', muted: '#b48c8f', border: '#4b2226', 'input-bg': '#120607', 'chip-bg': '#3a171a', 'chip-text': '#f5cfd2',
      'logo-main': '#ff2e3f', 'logo-shadow': '#f6e9e9', tint: '#700010', glow: 'rgba(255, 46, 63, 0.4)',
    },
  },
  {
    id: 'neon',
    name: { pt: 'Neon Violeta', en: 'Violet Neon' },
    font: 'grotesk',
    vars: {
      bar: '#09061a', bg: '#07050f', 'bg-home': '#0b0718', panel: '#120d22', 'panel-2': '#0e0a1c',
      'card-top': '#151026', 'card-bottom': '#2a1d52', 'card-disabled': '#17122a',
      accent: '#a77bff', 'accent-ink': '#0b0616', 'accent-2': '#6a45e6',
      text: '#ece8ff', muted: '#8f86b8', border: '#2c2350', 'input-bg': '#0a0716', 'chip-bg': '#231a45', 'chip-text': '#d8ccff',
      'logo-main': '#c3a3ff', 'logo-shadow': '#5d3bd6', tint: '#3b1d99', glow: 'rgba(167, 123, 255, 0.45)',
    },
  },
  {
    id: 'spacepink',
    name: { pt: 'Space Pink', en: 'Space Pink' },
    font: 'grotesk',
    vars: {
      bar: '#120d19', bg: '#171120', 'bg-home': '#1b1426', panel: '#211a2d', 'panel-2': '#1b1525',
      'card-top': '#241c31', 'card-bottom': '#3a2c4d', 'card-disabled': '#251e30',
      accent: '#ff83cd', 'accent-ink': '#171120', 'accent-2': '#8bbae9',
      text: '#ffffff', muted: '#b6a9c9', border: '#3a2f4b', 'input-bg': '#120d19', 'chip-bg': '#33284a', 'chip-text': '#f3e6ff',
      'logo-main': '#ff83cd', 'logo-shadow': '#8bbae9', tint: '#5a2a6a', glow: 'rgba(255, 131, 205, 0.4)',
    },
  },
  {
    id: 'synthwave',
    name: { pt: 'Synthwave', en: 'Synthwave' },
    font: 'oxanium',
    vars: {
      bar: '#0a0830', bg: '#0d0b3d', 'bg-home': '#120e4a', panel: '#16135a', 'panel-2': '#120f4c',
      'card-top': '#1b1766', 'card-bottom': '#3b2a8f', 'card-disabled': '#1c1960',
      accent: '#ff4fd8', 'accent-ink': '#ffffff', 'accent-2': '#4fd2ff',
      text: '#eef0ff', muted: '#a7a3e6', border: '#3a35a0', 'input-bg': '#0a0830', 'chip-bg': '#2a248a', 'chip-text': '#e3e0ff',
      'logo-main': '#ff4fd8', 'logo-shadow': '#4fd2ff', tint: '#2a1aa0', glow: 'rgba(255, 79, 216, 0.55)',
    },
  },
  {
    id: 'mono',
    name: { pt: 'Monocromático', en: 'Monochrome' },
    font: 'grotesk',
    bgFilter: 'grayscale(1) contrast(1.1)',
    vars: {
      bar: '#050505', bg: '#0e0e0e', 'bg-home': '#0a0a0a', panel: '#1a1a1a', 'panel-2': '#141414',
      'card-top': '#1f1f1f', 'card-bottom': '#2c2c2c', 'card-disabled': '#1a1a1a',
      accent: '#f2f2f2', 'accent-ink': '#0e0e0e', 'accent-2': '#9a9a9a',
      text: '#f2f2f2', muted: '#8a8a8a', border: '#333333', 'input-bg': '#0a0a0a', 'chip-bg': '#2a2a2a', 'chip-text': '#e0e0e0',
      'logo-main': '#ffffff', 'logo-shadow': '#6b6b6b', tint: '#000000', glow: 'rgba(255, 255, 255, 0.25)',
    },
  },
  {
    id: 'scifi',
    name: { pt: 'Sci-fi Claro', en: 'Sci-fi Light' },
    font: 'rajdhani',
    light: true,
    vars: {
      bar: '#cfd2d7', bg: '#e4e6e9', 'bg-home': '#d9dce0', panel: '#f3f4f6', 'panel-2': '#eceef1',
      'card-top': '#d6d9de', 'card-bottom': '#c4c8cf', 'card-disabled': '#dcdee2',
      accent: '#ff6a13', 'accent-ink': '#ffffff', 'accent-2': '#1d1f24',
      text: '#1d1f24', muted: '#5e636e', border: '#b9bdc4', 'input-bg': '#ffffff', 'chip-bg': '#dfe2e7', 'chip-text': '#30343c',
      'logo-main': '#1d1f24', 'logo-shadow': '#ff6a13', tint: '#e4e6e9', glow: 'rgba(255, 106, 19, 0.35)',
    },
  },
];

export const FONTS = [
  { id: 'orbitron', name: 'Orbitron', display: "'Orbitron'", body: "'Segoe UI', system-ui", num: "'Oswald'", numItalic: true },
  { id: 'rajdhani', name: 'Rajdhani', display: "'Rajdhani'", body: "'Rajdhani', 'Segoe UI'", num: "'Rajdhani'", bodySize: '15px' },
  { id: 'chakra', name: 'Chakra Petch', display: "'Chakra Petch'", body: "'Chakra Petch', 'Segoe UI'", num: "'Chakra Petch'" },
  { id: 'grotesk', name: 'Space Grotesk', display: "'Space Grotesk'", body: "'Space Grotesk', 'Segoe UI'", num: "'Space Grotesk'" },
  { id: 'oxanium', name: 'Oxanium', display: "'Oxanium'", body: "'Oxanium', 'Segoe UI'", num: "'Oxanium'" },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/** Fonte do sistema, usada como opção de texto e como reserva para letras que faltarem. */
export const SYSTEM_FONT = { id: 'system', name: 'Segoe UI', display: "'Segoe UI'", body: "'Segoe UI', system-ui" };

const customFamily = (file) => `MH-${file.replace(/[^\w]/g, '_')}`;
const loaded = new Set();

/** Registra as fontes próprias do usuário (arquivos servidos por modhub://fonts/...). */
export function loadCustomFonts(customFonts = [], urlFor) {
  for (const f of customFonts) {
    const family = customFamily(f.file);
    if (loaded.has(family)) continue;
    loaded.add(family);
    const face = new FontFace(family, `url("${urlFor(f.file)}")`);
    face.load().then((ff) => document.fonts.add(ff)).catch(() => loaded.delete(family));
  }
}

/** Resolve uma escolha de fonte ('auto', id embutido ou 'custom:<arquivo>') para uma pilha CSS. */
function resolve(choice, theme, kind) {
  const themeFont = FONTS.find((f) => f.id === theme.font) || FONTS[0];
  if (choice?.startsWith('custom:')) {
    const fallback = kind === 'body' ? themeFont.body : themeFont.display;
    return { stack: `'${customFamily(choice.slice(7))}', ${fallback}`, font: null };
  }
  if (choice === 'system') return { stack: SYSTEM_FONT.body, font: SYSTEM_FONT };
  const f = FONTS.find((x) => x.id === choice) || themeFont;
  return { stack: kind === 'body' ? f.body : f.display, font: f };
}

/** Aplica tema + fontes como variáveis CSS no documento. */
export function applyAppearance({ theme: themeId, font, titleFont, bodyFont, tint = 45 }) {
  const theme = themeById(themeId);
  const title = resolve(titleFont || font || 'auto', theme, 'display');
  const body = resolve(bodyFont || 'auto', theme, 'body');
  const root = document.documentElement;
  for (const [k, v] of Object.entries(theme.vars)) root.style.setProperty(`--${k}`, v);
  root.style.setProperty('--font-display', `${title.stack}, 'Segoe UI', sans-serif`);
  root.style.setProperty('--font-body', `${body.stack}, 'Segoe UI', sans-serif`);
  // Números (contador, última sessão) seguem a fonte dos títulos.
  const num = title.font?.num ? `${title.font.num}, ` : `${title.stack}, `;
  root.style.setProperty('--font-num', `${num}'Segoe UI', sans-serif`);
  root.style.setProperty('--num-style', title.font?.numItalic ? 'italic' : 'normal');
  root.style.setProperty('--body-size', body.font?.bodySize || '14px');
  root.style.setProperty('--bg-filter', theme.bgFilter || 'none');
  root.style.setProperty('--tint-strength', String(Math.max(0, Math.min(100, tint)) / 100));
  root.dataset.theme = theme.id;
  root.dataset.light = theme.light ? '1' : '0';
  return { theme };
}
