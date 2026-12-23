(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement, body = document.body, base = body.dataset.base, ui = JSON.parse(body.dataset.ui);
  const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;

  /* theme */
  $('.theme').onclick = () => { root.dataset.theme = isDark() ? 'light' : 'dark'; store.set('theme', root.dataset.theme); draw(); };
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => draw());

  /* contents drawer on small screens */
  const menu = $('.menu');
  const drawer = on => { body.classList.toggle('navopen', on); menu.setAttribute('aria-expanded', on); };
  if (menu) {
    menu.onclick = () => { const on = !body.classList.contains('navopen'); drawer(on); if (on) $('#nav .on, #nav [aria-current]')?.scrollIntoView({ block: 'center' }); };
    $('#nav').addEventListener('click', e => { if (e.target.closest('a')) drawer(false); });
  }

  /* where the reader is: contents highlight, language link, resume */
  const lang = $('.lang'), langHref = lang.getAttribute('href');
  const heads = $$('.prose [id]').filter(h => /^H[1-4]$/.test(h.tagName));
  const links = new Map($$('.toc a').map(a => [a.hash.slice(1), a]));
  let now = '';
  function track() {
    let cur = heads[0];
    for (const h of heads) { if (h.getBoundingClientRect().top > 120) break; cur = h; }
    if (!cur || cur.id === now) return;
    now = cur.id;
    lang.href = cur === heads[0] ? langHref : langHref + '#' + now;
    $$('.toc .on').forEach(a => a.classList.remove('on')); $$('.toc .open').forEach(a => a.classList.remove('open'));
    let i = heads.indexOf(cur); while (i >= 0 && !links.has(heads[i].id)) i--;
    const a = i >= 0 && links.get(heads[i].id);
    if (a) {
      a.classList.add('on'); a.closest('.toc>li').classList.add('open');
      const n = $('#nav'), r = a.getBoundingClientRect(), b = n.getBoundingClientRect();
      if (n.offsetParent !== null && (r.top < b.top + 40 || r.bottom > b.bottom - 40)) n.scrollTop += r.top - b.top - b.height / 3;
    }
    if (cur !== heads[0]) store.set('last', JSON.stringify({ f: location.pathname.split('/').pop(), id: now }));
  }
  if (heads.length) {
    let wait; addEventListener('scroll', () => { wait ||= requestAnimationFrame(() => { wait = 0; track(); }); }, { passive: true });
    track();
  }

  /* copy */
  document.addEventListener('click', async e => {
    const b = e.target.closest('.copy'); if (!b) return;
    const old = b.dataset.t ||= b.textContent, code = $('code', b.parentNode);
    let ok = false;
    try { await navigator.clipboard.writeText(code.textContent); ok = true; } catch {
      const s = getSelection(), r = document.createRange(); r.selectNodeContents(code); s.removeAllRanges(); s.addRange(r);
      try { ok = document.execCommand('copy'); } catch {}
      if (ok) s.removeAllRanges();
    }
    b.textContent = ok ? ui.copied : ui.copyFail; setTimeout(() => { b.textContent = old; }, 1600);
  });

  /* images */
  const zoom = $('.zoom'), big = $('.zoom img');
  $$('.prose figure img').forEach(i => {
    i.tabIndex = 0; i.setAttribute('role', 'button');
    const open = () => { big.src = i.src; big.alt = i.alt; big.className = ''; zoom.showModal(); };
    i.onclick = open; i.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  });
  big.onclick = () => big.classList.toggle('full');

  /* diagrams */
  const dia = $$('.mermaid').map(el => ({ el, src: el.textContent }));
  let run = 0;
  // shrink a wide diagram to the column, but never below a readable size: past that it scrolls
  function fit(el) {
    const svg = $('svg', el), box = svg.viewBox.baseVal, room = el.clientWidth, k = Math.min(1, Math.max(room / box.width, .62));
    svg.style.maxWidth = 'none'; svg.setAttribute('width', box.width * k); svg.setAttribute('height', box.height * k);
    const f = el.closest('.diagram'); f.scrollLeft = (f.scrollWidth - f.clientWidth) / 2;
    f.tabIndex = f.scrollWidth > f.clientWidth ? 0 : -1;
  }
  async function draw() {
    if (!dia.length) return;
    const me = ++run;
    try { if (!window.mermaid) await load(base + 'assets/mermaid.min.js'); } catch { return; }
    await document.fonts.ready;
    const c = n => getComputedStyle(root).getPropertyValue('--' + n).trim();
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', fontFamily: 'Plex,PlexAr,Tahoma,sans-serif', flowchart: { useMaxWidth: false, htmlLabels: true },
      themeVariables: { darkMode: isDark(), fontSize: '15px', background: c('surface'), primaryColor: c('tint'), primaryTextColor: c('ink'), primaryBorderColor: c('accent'), lineColor: c('muted'), textColor: c('ink'), edgeLabelBackground: c('surface'), clusterBkg: c('paper'), clusterBorder: c('line'), actorBkg: c('tint'), actorBorder: c('accent'), noteBkgColor: c('tint'), noteTextColor: c('ink'), noteBorderColor: c('line'), signalColor: c('ink'), signalTextColor: c('ink') } });
    for (const [i, d] of dia.entries()) {
      if (me !== run) return;
      try { d.el.innerHTML = (await mermaid.render('m' + me + '-' + i, d.src)).svg; $$('foreignObject span, foreignObject p', d.el).forEach(x => { if (/[\u0600-\u06FF]/.test(x.textContent)) x.dir = 'rtl'; }); fit(d.el); } catch (e) { console.error('diagram', i, e.message); d.el.textContent = d.src; }
    }
    if (me === 1 && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  draw();

  /* search: same-length folding so highlights line up with the original text */
  const fold = s => s.toLowerCase().replace(/[أإآٱ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x6f0));
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function hit(s, words) {
    const f = fold(s), on = new Uint8Array(s.length);
    for (const w of words) for (let i = f.indexOf(w); i >= 0; i = f.indexOf(w, i + w.length)) on.fill(1, i, i + w.length);
    let out = '', i = 0;
    while (i < s.length) { let j = i; while (j < s.length && on[j] === on[i]) j++; out += on[i] ? `<mark>${esc(s.slice(i, j))}</mark>` : esc(s.slice(i, j)); i = j; }
    return out;
  }
  let data;
  const ready = () => data ||= load(base + `assets/search-${ui.lang}.js`).then(() => { const d = window.SEARCH; d.f = d.s.map(x => [fold(x[2]), fold(x[3])]); return d; });
  function wire(input, count, list) {
    let timer;
    async function go() {
      const q = input.value.trim(), words = fold(q).split(/\s+/).filter(Boolean);
      if (q.length < 2) { count.textContent = ''; list.innerHTML = ''; return; }
      let d; try { d = await ready(); } catch { data = null; count.textContent = ui.fail; return; }
      if (input.value.trim() !== q) return;
      const res = [];
      d.f.forEach(([h, t], i) => {
        let score = 0;
        for (const w of words) { const a = h.includes(w), b = t.includes(w); if (!a && !b) return; score += a ? 10 : 1; }
        if (h.includes(fold(q))) score += 10; else if (t.includes(fold(q))) score += 3;
        res.push([score, i]);
      });
      res.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
      const max = 60;
      if (!res.length) {
        count.textContent = ui.none.replace('{q}', q);
        list.innerHTML = `<li><a href="${base ? '../' : 'en/'}index.html?q=${encodeURIComponent(q)}">${ui.other}</a></li>`; return;
      }
      count.textContent = (res.length > max ? ui.first : ui.count).replace('{n}', res.length).replace('{m}', max);
      list.innerHTML = res.slice(0, max).map(([, i]) => {
        const [n, id, h, t] = d.s[i], f = d.f[i][1];
        const at = Math.max(0, Math.min(...words.map(w => { const k = f.indexOf(w); return k < 0 ? 1e9 : k; })));
        const s = at > 1e8 ? 0 : Math.max(0, at - 50);
        const snip = (s ? '…' : '') + t.slice(s, s + 170) + (t.length > s + 170 ? '…' : '');
        return `<li><a href="${d.notes[n][0]}.html#${id}"><i dir="ltr">${esc(d.notes[n][1])}</i><b>${hit(h, words)}</b><span>${hit(snip, words)}</span></a></li>`;
      }).join('');
      list.scrollTop = 0;
    }
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(go, 90); });
    const box = input.closest('dialog,.homefind');
    box.addEventListener('keydown', e => {
      const all = $$('a', list), i = all.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && all.length) { e.preventDefault(); all[Math.min(i + 1, all.length - 1)].focus(); }
      else if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); i ? all[i - 1].focus() : input.focus(); }
      else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); clearTimeout(timer); go().then(() => $('a', list)?.click()); }
    });
    return go;
  }
  const dlg = $('.search'), dq = $('input', dlg), home = $('#q');
  wire(dq, $('.count', dlg), $('.results', dlg));
  const openSearch = () => { if (home) { home.focus(); home.select(); home.scrollIntoView({ block: 'center' }); } else if (!dlg.open) { drawer(false); dlg.showModal(); dq.select(); ready().catch(() => { data = null; }); } };
  $('.find').onclick = openSearch;
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('.results a')) dlg.close(); });
  addEventListener('keydown', e => {
    if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !/INPUT|TEXTAREA/.test(e.target.tagName))) { e.preventDefault(); openSearch(); }
    if (e.key === 'Escape' && body.classList.contains('navopen')) { drawer(false); menu.focus(); }
  });
  if (home) {
    const go = wire(home, $('.homefind .count'), $('.homefind .results'));
    const q = new URLSearchParams(location.search).get('q'); if (q) { home.value = q; go(); }
    try {
      const last = JSON.parse(store.get('last') || 'null');
      if (last) ready().then(d => {
        const s = d.s.find(x => x[1] === last.id); if (!s) return;
        const p = $('.resume'), a = $('a', p); a.href = `${d.notes[s[0]][0]}.html#${s[1]}`; a.textContent = `${d.notes[s[0]][1]}: ${s[2]}`; p.hidden = false;
      }).catch(() => {});
    } catch {}
  }
})();
