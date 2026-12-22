// Converte a descrição do Nexus (BBCode, às vezes com HTML) em HTML seguro.
// Tudo é escapado primeiro; só as tags conhecidas voltam como HTML.

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const safeUrl = (u) => (/^https?:\/\//i.test(u) ? u.replace(/"/g, '%22') : '#');

export function bbcodeToHtml(input) {
  let s = String(input || '')
    // A API às vezes manda HTML: quebras viram \n antes de escapar.
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
  s = esc(s);

  // Blocos de código primeiro (o conteúdo não é interpretado).
  const codes = [];
  s = s.replace(/\[code\]([\s\S]*?)\[\/code\]/gi, (_, c) => {
    codes.push(c.replace(/^\n+|\n+$/g, ''));
    return `\u0000${codes.length - 1}\u0000`;
  });

  const rules = [
    [/\[b\]([\s\S]*?)\[\/b\]/gi, '<b>$1</b>'],
    [/\[i\]([\s\S]*?)\[\/i\]/gi, '<i>$1</i>'],
    [/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>'],
    [/\[s\]([\s\S]*?)\[\/s\]/gi, '<s>$1</s>'],
    [/\[center\]([\s\S]*?)\[\/center\]/gi, '<div class="bb-center">$1</div>'],
    [/\[right\]([\s\S]*?)\[\/right\]/gi, '<div class="bb-right">$1</div>'],
    [/\[quote(?:=[^\]]*)?\]([\s\S]*?)\[\/quote\]/gi, '<blockquote>$1</blockquote>'],
    [/\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi, '<details><summary>Spoiler</summary>$1</details>'],
    [/\[heading\]([\s\S]*?)\[\/heading\]/gi, '<h4>$1</h4>'],
    [/\[line\]/gi, '<hr/>'],
    [/\[(?:size|color|font)=[^\]]*\]([\s\S]*?)\[\/(?:size|color|font)\]/gi, '$1'],
    [/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, ''], // imagens aparecem na galeria
    [/\[youtube\]([\s\S]*?)\[\/youtube\]/gi, ''],
  ];
  for (let pass = 0; pass < 3; pass++) for (const [re, rep] of rules) s = s.replace(re, rep);

  s = s.replace(/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_, u, t) => `<a href="${safeUrl(u)}" target="_blank" rel="noreferrer">${t}</a>`);
  s = s.replace(/\[url\]([\s\S]*?)\[\/url\]/gi, (_, u) => `<a href="${safeUrl(u)}" target="_blank" rel="noreferrer">${u}</a>`);
  s = s.replace(/\[list(?:=[^\]]*)?\]([\s\S]*?)\[\/list\]/gi, (_, body) => {
    const items = body.split(/\[\*\]/).map((x) => x.trim()).filter(Boolean);
    return `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  });
  s = s.replace(/\[\/?[a-z]+(?:=[^\]]*)?\]/gi, ''); // tags desconhecidas somem
  s = s.replace(/\n{3,}/g, '\n\n').replace(/\n/g, '<br/>');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<pre class="bb-code">${codes[Number(i)]}</pre>`);
  return s;
}
