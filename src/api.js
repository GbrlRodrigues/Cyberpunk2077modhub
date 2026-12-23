// Acesso à ponte do Electron. Fora do Electron (navegador, para testar o
// visual) usa dados de exemplo.
import { createMock } from './mock.js';

export const api = window.modhub || createMock();
export const isMock = !window.modhub;

export function formatSize(bytes = 0, locale = 'pt-BR') {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString(locale, { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

export function formatDate(iso, locale = 'pt-BR', withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  return withTime ? d.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : d.toLocaleDateString(locale);
}

export function timeAgo(iso, lang = 'pt-BR') {
  if (!iso) return null;
  const rtf = new Intl.RelativeTimeFormat(lang === 'en' ? 'en' : 'pt-BR', { numeric: 'auto' });
  const diff = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  return rtf.format(Math.round(diff / 86400), 'day');
}

export const coverUrl = (mod) =>
  mod?.nexus?.cover ? (isMock ? mod.nexus.cover : `modhub://asset/${mod.id}/${mod.nexus.cover}`) : null;

export const appearanceUrl = (file, version) => (file ? (isMock ? file : `modhub://appearance/${file}?v=${version || 0}`) : null);

export const fontUrl = (file) => (isMock ? window.__mockFontUrls?.[file] || file : `modhub://fonts/${encodeURIComponent(file)}`);

/** Segundos → "2h 40min". */
export function formatDuration(sec = 0) {
  const m = Math.round(sec / 60);
  if (m < 1) return '<1min';
  return m < 60 ? `${m}min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`;
}
