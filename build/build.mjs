// Builds the bilingual site from the Markdown notes.
//   Arabic source:  <root>/<note>.md      ->  <root>/<note>.html
//   English source: <root>/en/<note>.md   ->  <root>/en/<note>.html
// Run from anywhere:  node build/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { NOTES, BANDS, UI } from './site-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const { marked } = createRequire(import.meta.url)('./marked.min.js');
const AR = /[\u0600-\u06FF]/;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const text = h => unesc(h.replace(/\u200F/g, '').replace(/<br\s*\/?>/g, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

const external = Object.fromEntries(fs.readFileSync(path.join(HERE, 'external-images.tsv'), 'utf8')
  .trim().split(/\r?\n/).map(l => { const [u, f] = l.split('\t'); return [u, 'images/ext/' + f]; }));

const warnings = [];

/* ---------- images ---------- */
function size(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.toString('latin1', 0, 3) === 'GIF') return [b.readUInt16LE(6), b.readUInt16LE(8)];
  if (b.toString('latin1', 8, 12) === 'WEBP') {
    const k = b.toString('latin1', 12, 16);
    if (k === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
    if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1];
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  return null;
}

/* ---------- code blocks ---------- */
function comments(code, lang) {
  if (!['powershell', 'bash', 'text', 'python', 'c', 'groovy', ''].includes(lang)) return esc(code);
  return code.split('\n').map(line => {
    const m = line.match(/^(.*?)((?:^|\s)(?:#|\/\/|::))(\s.*)$/);
    if (!m || /mimikatz$/.test(m[1])) return AR.test(line) && (/^\s*❌/.test(line) || !/[A-Za-z]{3}/.test(line)) ? `<bdi dir="rtl">${esc(line)}</bdi>` : esc(line);
    const dir = AR.test(m[3]) ? 'rtl' : 'ltr';
    const lead = m[3].match(/^\s*/)[0];
    return `${esc(m[1])}<span class="c">${esc(m[2])}${lead}<bdi dir="${dir}">${dir === 'rtl' ? esc(m[3].slice(lead.length)).replace(/[←→]/g, '<i>$&</i>') : esc(m[3].slice(lead.length))}</bdi></span>`;
  }).join('\n');
}

const keycaps = s => s.replace(/🔟/gu, '10').replace(/(\d)\uFE0F?\u20E3/gu, '$1')
  .replace(/[🅐-🅩]/gu, c => String.fromCodePoint(c.codePointAt(0) - 0x1F150 + 65));
const DECOR = /[\u{1F000}-\u{1F14F}\u{1F16A}-\u{1FAFF}\u2600-\u26FF\u2B50\uFE0F]/gu;

/* ---------- one note ---------- */
function render(md, lang, stem) {
  const base = lang === 'en' ? '../' : '';
  const ui = UI[lang];
  const r = new marked.Renderer();
  r.code = (code, info) => {
    const l = (info || '').trim().split(/\s+/)[0];
    if (l === 'mermaid') return `<figure class="diagram" dir="ltr"><pre class="mermaid" dir="ltr">${esc(code)}</pre></figure>\n`;
    return `<div class="code" dir="ltr"><button type="button" class="copy" lang="${lang}">${ui.copy}</button><pre tabindex="0"><code>${comments(code, l)}</code></pre></div>\n`;
  };
  r.table = (h, b) => `<div class="table" tabindex="0"><table><thead>${h}</thead><tbody>${b}</tbody></table></div>\n`;
  r.image = (href, _t, alt) => {
    if (href.includes('img.shields.io')) return `<img data-badge="${esc(href)}" alt="${esc(alt || '')}">`;
    const local = external[href] || href;
    const file = path.join(ROOT, 'images', local.replace(/^(\.\.\/)?images\//, ''));
    if (!fs.existsSync(file)) { warnings.push(`${stem}: missing image ${href}`); return ''; }
    const s = size(file);
    return `<img src="${base}images/${local.replace(/^(\.\.\/)?images\//, '')}" alt="${esc(alt || '')}"${s ? ` width="${s[0]}" height="${s[1]}"` : ''} loading="lazy" decoding="async">`;
  };
  let html = marked.parse(md, { renderer: r, gfm: true, breaks: false });

  // GitHub badges become plain local links
  html = html.replace(/<a href="([^"]+)"[^>]*><img data-badge="([^"]+)"[^>]*><\/a>/g, (_, href, src) => {
    const raw = decodeURIComponent((src.match(/badge\/([^?]+)/) || [, ''])[1]).replace(/--/g, '\u0001').split('-');
    const label = (raw.length > 2 ? raw.slice(0, -1) : raw);
    const name = (label.length > 1 && /github/i.test(label[0]) ? label.slice(1).join('-') : label.join(' ')).replace(/\u0001/g, '-').replace(/__/g, '\u0002').replace(/_/g, ' ').replace(/\u0002/g, '_');
    const icon = href.includes('github.com') ? '<svg aria-hidden="true"><use href="#i-git"/></svg>' : '';
    return `<a class="tool" dir="ltr" href="${href}">${icon}${esc(name)}</a>`;
  });
  html = html.replace(/<img data-badge="[^"]*"[^>]*>/g, m => { warnings.push(`${stem}: unlinked badge`); return ''; });
  html = html.replace(/<p>((?:\s*<a class="tool"[\s\S]*?<\/a>\s*)+)<\/p>/g, '<p class="tools">$1</p>');

  // note links
  html = html.replace(/href="([A-Za-z-]+)\.md(#[^"]*)?"/g, 'href="$1.html$2"');
  // image + caption
  html = html.replace(/<p>((?:<img [^>]*>\s*)+)([\s\S]*?)<\/p>/g, (_, img, cap) => {
    cap = cap.trim().replace(/^<em>([\s\S]*)<\/em>$|^\*([\s\S]*)\*$/, (_, a, b) => a ?? b);
    return `<figure>${img.trim()}${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
  });

  // several callouts written as one paragraph are separate thoughts
  html = html.replace(/<blockquote>\s*<p>([\s\S]*?)<\/p>/g, (_, b) =>
    '<blockquote>\n' + b.split(/\n(?=[\u{1F300}-\u{1FAFF}⚠ℹ✅])/u)
      .filter(x => !(x.includes('Notion') && x.includes('mermaid'))).map(x => `<p>${x}</p>`).join('\n'));
  html = html.replace(/<p>[^<]*<code>mermaid<\/code>[^\n]*Notion[^\n]*<\/p>\n/g, '');

  html = html.replace(/<p>((?:(?!<\/?p>)[\s\S])*?)<\/p>/g, (m, b) => !/\n[\u{1F300}-\u{1FAFF}⚠ℹ]/u.test(b) ? m :
    b.split(/\n(?=[\u{1F300}-\u{1FAFF}⚠ℹ])/u).map(x => `<p>${x}</p>`).join('\n'));

  // callout kinds, marked in the source by the first emoji
  const kinds = [['🕵', 'opsec'], ['🧪', 'lab'], ['⚠', 'warn'], ['💡', 'tip'], ['📎', 'ref'], ['🔗', 'ref'], ['📌', 'note'], ['🎯', 'target'], ['🛡', 'defend'], ['ℹ', 'tip'], ['📝', 'intro']];
  html = html.replace(/<(p|li)>\s*([\u{1F300}-\u{1FAFF}⚠ℹ])\uFE0F?\s*/gu, (m, tag, e) => {
    const k = kinds.find(x => x[0] === e);
    return k ? `<${tag} class="k k-${k[1]}">` : m;
  });

  // a lab scenario's title stands on its own line
  html = html.replace(/(<p class="k k-lab"><strong>(?:(?!<\/p>)[\s\S])*?<\/strong>)\n/g, '$1<br>\n');

  // headings: first h1 is the title, everything else moves down one level
  let n = 0; const heads = [];
  html = html.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g, (_, d, inner) => {
    d = +d;
    let t = keycaps(inner).replace(DECOR, '').replace(/^\s+|\s+$/g, '');
    const num = t.match(/^(\d+)\.?\s+/);
    if (num) t = `<span class="num">${num[1]}.</span> ${t.slice(num[0].length)}`;
    let id = '';
    if (d <= 3) { id = `${stem}-s${++n}`; heads.push({ id, d, t: text(t) }); }
    if (n === 1 && d === 1) return `<h1 id="${id}">${t}</h1>`;
    const lv = Math.min(d + 1, 6);
    return id ? `<h${lv} id="${id}">${t} <a class="anchor" href="#${id}" aria-label="${ui.anchor}">#</a></h${lv}>` : `<h${lv}>${t}</h${lv}>`;
  });

  // signals, outside tags and code
  const sig = { '🟢': 'low', '🟡': 'med', '🔴': 'high' };
  html = html.split(/(<pre[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>|<[^>]+>)/g).map((p, i) => i % 2 ? p :
    keycaps(p).replace(/[🟢🟡🔴]/gu, c => `<span class="sig ${sig[c]}" role="img" aria-label="${ui.sig[sig[c]]}"></span>`)).join('');
  html = html.replace(/<hr\s*\/?>\n?/g, '');
  // Arabic pages: arrows and commas between two English words must still run right to left
  if (lang === 'ar') html = html.split(/(<pre[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>|<[^>]+>)/g).map((p, i) => i % 2 ? p : p.replace(/[←→،؛]|[.:](?=\s|$)/g, '\u200F$&\u200F')).join('');
  return { html, heads };
}

/* ---------- search index ---------- */
function indexOf(html, heads, i) {
  const out = [];
  const pos = heads.map(h => html.indexOf(`id="${h.id}"`));
  heads.forEach((h, k) => {
    let s = html.slice(html.indexOf('>', html.indexOf(`</h`, pos[k])) + 1, k + 1 < heads.length ? html.lastIndexOf('<h', pos[k + 1]) : undefined);
    s = s.replace(/<button[\s\S]*?<\/button>/g, ' ').replace(/<pre class="mermaid"[\s\S]*?<\/pre>/g, ' ').replace(/<\/(p|li|td|th|pre|figcaption|h\d)>/g, ' $&');
    out.push([i, h.id, h.t, text(s).replace(DECOR, '').trim()]);
  });
  return out;
}

/* ---------- page shell ---------- */
const SPRITE = `<svg class="sprite" aria-hidden="true"><symbol id="i-git" viewBox="0 0 16 16"><path fill="currentColor" d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38l-.01-1.49c-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48l-.01 2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z"/></symbol>
<symbol id="i-search" viewBox="0 0 20 20"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M13.5 13.5 18 18M8.5 15a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Z"/></symbol>
<symbol id="i-menu" viewBox="0 0 20 20"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M2 5h16M2 10h16M2 15h16"/></symbol>
<symbol id="i-theme" viewBox="0 0 20 20"><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M10 3a7 7 0 0 1 0 14Z"/></symbol></svg>`;

function shell({ lang, title, desc, file, body, page }) {
  const ui = UI[lang], base = lang === 'en' ? '../' : '', other = lang === 'en' ? 'ar' : 'en';
  const alt = lang === 'en' ? `../${file}` : `en/${file}`;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${ui.dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="alternate" hreflang="${other}" href="${alt}">
<link rel="icon" href="${base}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${base}assets/site.css">
<script>try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}</script>
</head>
<body class="${page}" data-base="${base}" data-ui="${esc(JSON.stringify(ui.js))}">
${SPRITE}
<a class="skip" href="#main">${ui.skip}</a>
<header class="bar">
${page === 'note' ? `<button type="button" class="ib menu" aria-expanded="false" aria-controls="nav"><svg aria-hidden="true"><use href="#i-menu"/></svg><span>${ui.menu}</span></button>` : ''}
<a class="brand" href="index.html">${ui.brand}</a>
<button type="button" class="ib find" aria-haspopup="dialog"><svg aria-hidden="true"><use href="#i-search"/></svg><span>${ui.search}</span><kbd>/</kbd></button>
<button type="button" class="ib theme" aria-label="${ui.theme}" title="${ui.theme}"><svg aria-hidden="true"><use href="#i-theme"/></svg></button>
<a class="lang" href="${alt}" lang="${other}" hreflang="${other}">${ui.other}</a>
</header>
${body}
<dialog class="search" aria-label="${ui.search}"><form method="dialog"><input type="search" autocomplete="off" spellcheck="false" placeholder="${ui.placeholder}" aria-label="${ui.search}"><button>${ui.close}</button></form><p class="count" role="status"></p><ol class="results"></ol></dialog>
<dialog class="zoom" aria-label="${ui.zoom}"><form method="dialog"><button>${ui.close}</button></form><div tabindex="0"><img alt=""></div></dialog>
<script src="${base}assets/site.js" defer></script>
</body>
</html>
`;
}

/* ---------- build ---------- */
for (const lang of ['ar', 'en']) {
  const ui = UI[lang], dir = lang === 'en' ? path.join(ROOT, 'en') : ROOT;
  const docs = NOTES.map(note => ({ note, ...render(fs.readFileSync(path.join(dir, note.id + '.md'), 'utf8').replace(/\r\n/g, '\n'), lang, note.id) }));

  docs.forEach(({ note, html, heads }, i) => {
    // top-level sections: h1s after the title, or h2s when a note has only one h1
    const rest = heads.slice(1), top = Math.min(...rest.map(h => h.d));
    let toc = '', open = false;
    for (const h of rest) {
      if (h.d === top) { toc += `${open ? '</ol></li>' : ''}<li><a href="#${h.id}">${esc(h.t)}</a><ol>`; open = true; }
      else if (h.d === top + 1) toc += `<li><a href="#${h.id}">${esc(h.t)}</a></li>`;
    }
    toc = `<ol class="toc">${toc}${open ? '</ol></li>' : ''}</ol>`.replace(/<ol><\/ol>/g, '');
    const nav = BANDS.map(b => `<li class="band ${b.id}"><span class="held">${b[lang].held}</span><ol>` + b.notes.map(id => {
      const x = NOTES.find(q => q.id === id), cur = id === note.id;
      return `<li${cur ? ' class="cur"' : ''}><a class="stop" href="${id}.html"${cur ? ' aria-current="page"' : ''} dir="ltr">${x.name}</a>${cur ? toc : ''}</li>`;
    }).join('') + '</ol></li>').join('');
    const prev = NOTES[i - 1], next = NOTES[i + 1];
    const band = BANDS.find(b => b.notes.includes(note.id));
    const at = html.indexOf('</h1>') + 5;
    const body = `<div class="layout">
<nav id="nav" aria-label="${ui.navLabel}"><ol class="path">${nav}</ol></nav>
<main id="main" tabindex="-1"><article class="prose">
${html.slice(0, at)}
<p class="need ${band.id}"><span>${ui.need}</span> ${band[lang].held}</p>
${html.slice(at)}
</article>
<nav class="pager" aria-label="${ui.pager}">${prev ? `<a rel="prev" href="${prev.id}.html"><span>${ui.prev}</span><b dir="ltr">${prev.name}</b></a>` : '<i></i>'}${next ? `<a rel="next" href="${next.id}.html"><span>${ui.next}</span><b dir="ltr">${next.name}</b></a>` : ''}</nav>
</main></div>`;
    fs.writeFileSync(path.join(dir, note.id + '.html'), shell({ lang, title: `${note.name} | ${ui.brand}`, desc: note[lang], file: note.id + '.html', body, page: 'note' }));
  });

  const count = d => d.heads.length - 1;
  const bands = BANDS.map(b => `<li class="band ${b.id}"><div class="head"><h2>${b[lang].held}</h2><p>${b[lang].text}</p></div><ol>` + b.notes.map(id => {
    const d = docs.find(q => q.note.id === id);
    return `<li><a href="${id}.html"><h3 dir="ltr">${d.note.name}</h3><p>${d.note[lang]}</p><small>${ui.sections(count(d))}</small></a></li>`;
  }).join('') + '</ol></li>').join('\n');
  const home = `<main id="main" class="home" tabindex="-1">
<div class="hero"><h1>${ui.h1}</h1><p>${ui.sub}</p>
<div class="homefind"><label for="q">${ui.search}</label><div><svg aria-hidden="true"><use href="#i-search"/></svg><input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="${ui.placeholder}"></div><p class="count" role="status"></p><ol class="results"></ol></div>
<p class="resume" hidden>${ui.resume} <a></a></p></div>
<ol class="path big">
${bands}
</ol>
<section class="key"><h2>${ui.keyTitle}</h2><dl>${['low', 'med', 'high'].map(k => `<div><dt><span class="sig ${k}"></span>${ui.sig[k]}</dt><dd>${ui.key[k]}</dd></div>`).join('')}</dl><p>${ui.legal}</p></section>
</main>`;
  fs.writeFileSync(path.join(dir, 'index.html'), shell({ lang, title: ui.brand, desc: ui.sub, file: 'index.html', body: home, page: 'homepage' }));

  const idx = docs.flatMap((d, i) => indexOf(d.html, d.heads, i));
  fs.writeFileSync(path.join(ROOT, 'assets', `search-${lang}.js`), `window.SEARCH=${JSON.stringify({ notes: NOTES.map(n => [n.id, n.name]), s: idx })};\n`);
  console.log(lang, docs.length, 'notes,', idx.length, 'sections');
}
if (warnings.length) { console.warn(warnings.join('\n')); process.exitCode = 1; }
