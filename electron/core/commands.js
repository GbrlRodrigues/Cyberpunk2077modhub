// Lê texto colado (ou a descrição do Nexus) e separa:
//  - comandos de console do CET (Game.AddToInventory(...) etc.)
//  - atalhos de teclado ("F5 - abrir menu", "Ctrl + X: ativar")
// O resto vira anotação. O usuário sempre confere antes de salvar.

const KEY =
  '(?:L?R?Ctrl|Control|Shift|L?R?Alt|LShift|RShift|Tab|Space|Enter|Esc(?:ape)?|Backspace|Caps\\s?Lock|' +
  'Home|End|Insert|Ins|Delete|Del|Page\\s?Up|Page\\s?Down|PgUp|PgDn|Up|Down|Left|Right|' +
  'F(?:1[0-2]|[1-9])|Num(?:pad)?\\s?[0-9+\\-*/.]|Mouse\\s?[1-5]|LMB|RMB|MMB|[A-Z0-9~`])';
const COMBO = `${KEY}(?:\\s*\\+\\s*${KEY})*`;
const SEP = '\\s*(?:[-–—:=]|->|→)\\s*';

const RE_KEY_FIRST = new RegExp(`^\\s*[-*•>]?\\s*\\[?(${COMBO})\\]?${SEP}(.{2,})$`, 'i');
const RE_KEY_LAST = new RegExp(`^\\s*[-*•>]?\\s*(.{2,}?)${SEP}\\[?(${COMBO})\\]?\\s*$`, 'i');
const RE_PRESS = new RegExp(`(?:press|hold|pressione|aperte|segure)\\s+\\[?(${COMBO})\\]?\\s+(?:to|para|pra)?\\s*(.+)`, 'i');
const RE_CONSOLE = /((?:Game|GetMod|GetPlayer|Game\.GetPlayer)\s*[.:]\s*[A-Za-z_][\w.:]*\s*\(.*\))\s*;?/;

/** Normaliza "ctrl+x" → "Ctrl + X". */
function normalizeKeys(combo) {
  return combo
    .split('+')
    .map((k) => k.trim())
    .map((k) => (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1)))
    .join(' + ');
}

/** Uma "palavra comum" sozinha não é atalho (evita "A - Introdução" virar atalho). */
function plausibleKey(combo, line) {
  const keys = combo.split('+').map((k) => k.trim());
  if (keys.length > 1) return true;
  const k = keys[0];
  if (k.length > 1) return true; // F5, Numpad 1, Ctrl…
  // Tecla de uma letra/dígito: só se a linha soar como atalho.
  return /\b(key|tecla|press|hotkey|atalho|bind|toggle|abre|abrir|open|ativa|desativa)\b/i.test(line) || /^[A-Z0-9]$/.test(k);
}

/**
 * Converte texto em { hotkeys: [{keys, desc}], console: [{code, desc}], notes: string }.
 */
function parseCommands(text) {
  const hotkeys = [];
  const consoleCmds = [];
  const notes = [];
  const lines = String(text || '')
    .replace(/\r/g, '')
    .split('\n');
  let lastHeading = '';

  for (const raw of lines) {
    const line = raw.replace(/\[\/?(?:b|i|u|code|size[^\]]*|color[^\]]*|font[^\]]*|center|quote|list|\*)\]/gi, '').trim();
    if (!line) continue;

    // Comando de console
    const c = line.match(RE_CONSOLE);
    if (c) {
      const code = c[1].trim();
      const rest = line.replace(c[0], '').replace(/^\s*[-–—:=>]+\s*|\s*[-–—:=]+\s*$/g, '').replace(/^\s*--\s*/, '').trim();
      consoleCmds.push({ code, desc: rest || lastHeading });
      continue;
    }

    // Atalho
    let m = line.match(RE_PRESS);
    if (m && plausibleKey(m[1], line)) {
      hotkeys.push({ keys: normalizeKeys(m[1]), desc: m[2].replace(/[.;]\s*$/, '').trim() });
      continue;
    }
    m = line.match(RE_KEY_FIRST);
    if (m && plausibleKey(m[1], line)) {
      hotkeys.push({ keys: normalizeKeys(m[1]), desc: m[2].trim() });
      continue;
    }
    m = line.match(RE_KEY_LAST);
    if (m && plausibleKey(m[2], line) && m[1].split(/\s+/).length <= 8) {
      hotkeys.push({ keys: normalizeKeys(m[2]), desc: m[1].trim() });
      continue;
    }

    notes.push(line);
    // Linha curta terminada em ":" costuma ser o título do comando seguinte.
    lastHeading = /:\s*$/.test(line) && line.length < 80 ? line.replace(/:\s*$/, '') : '';
  }

  return { hotkeys: dedupe(hotkeys, (h) => h.keys + h.desc), console: dedupe(consoleCmds, (c) => c.code), notes: notes.join('\n') };
}

function dedupe(list, key) {
  const seen = new Set();
  return list.filter((x) => {
    const k = key(x).toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/**
 * Da descrição do Nexus (BBCode), pega só o que costuma ser comando:
 * blocos [code] e linhas com atalhos/comandos.
 */
function suggestFromDescription(bbcode) {
  const text = String(bbcode || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'");
  const parsed = parseCommands(text);
  return { hotkeys: parsed.hotkeys, console: parsed.console };
}

module.exports = { parseCommands, suggestFromDescription, normalizeKeys };
