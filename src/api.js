// Acesso à ponte do Electron. Fora do Electron (navegador, para testar o
// visual) usa dados de exemplo.
import { createMock } from './mock.js';

export const api = window.modhub || createMock();
export const isMock = !window.modhub;

export function formatSize(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
}

export function formatDate(iso, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  return withTime
    ? d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : d.toLocaleDateString('pt-BR');
}

export function timeAgo(iso) {
  if (!iso) return null;
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return 'agora mesmo';
  if (diff < 3600) return `há ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `há ${Math.floor(diff / 3600)} h`;
  const days = Math.floor(diff / 86400);
  return days === 1 ? 'ontem' : `há ${days} dias`;
}

export const coverUrl = (mod) =>
  mod?.nexus?.cover ? (isMock ? mod.nexus.cover : `modhub://asset/${mod.id}/${mod.nexus.cover}`) : null;

export const KIND_LABEL = {
  archive: 'Archive',
  cet: 'CET',
  redscript: 'Redscript',
  red4ext: 'RED4ext',
  redmod: 'REDmod',
  tweak: 'Tweak',
  bin: 'Binário',
  engine: 'Engine',
  outro: 'Outro',
};
