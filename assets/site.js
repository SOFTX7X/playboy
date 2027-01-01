/* Shared interactions for the Portuguese and English pages.
   Pointer-tracked card lighting adapted from WWV Biblioteca (cards-spotlight). */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 801px)');
  

  const menu = document.querySelector('.menu-toggle');
  const menuBody = document.querySelector('#nav-body');
  function setMenu(open) {
    menuBody.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? menu.dataset.closeLabel : menu.dataset.openLabel);
  }
  menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      setMenu(false); menu.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!event.target.closest('.nav') && menu.getAttribute('aria-expanded') === 'true') setMenu(false);
  });
  menuBody.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));
  desktop.addEventListener('change', () => setMenu(false));

  // Keep the current section when switching languages. Both versions are fully static pages.
  const localeLinks = document.querySelectorAll('a[data-language]');
  localeLinks.forEach(a => a.addEventListener('click', () => {
    if (location.hash && document.getElementById(location.hash.slice(1))) {
      const url = new URL(a.href);
      url.hash = location.hash;
      a.href = url.href;
    }
  }));

  // WWV Manifesto: Words reveal in sequence while scrolling. No pinned screen or glow.
  const mText = document.getElementById('mText');
  if (mText && !reduce.matches) {
    (function splitWords(node) {
      [...node.childNodes].forEach(c => {
        if(c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach(p => {
            if(!p) return;
            if(/^\s+$/.test(p)) frag.append(p);
            else { const span = document.createElement('span'); span.className='w';span.textContent=p;frag.append(span); }
          });
          c.replaceWith(frag);
        } else if(c.nodeType === 1) splitWords(c);
      });
    })(mText);
    const words = [...mText.querySelectorAll('.w')];
    let ticking = false;
    const paint = () => {
      const rect=mText.getBoundingClientRect();
      const progress=Math.max(0,Math.min(1,(innerHeight*.84-rect.top)/(innerHeight*.48)));
      words.forEach((w,i)=>w.classList.toggle('is-active', (i+1)/words.length<=progress));
      ticking=false;
    };
    window.addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(paint)}},{passive:true});
    window.addEventListener('resize',paint,{passive:true});paint();
  }

  const navigation = [...document.querySelectorAll('.nav-link[href^="#"], .nav-cta[href^="#"]')];
  let scrollFrame = false;
  function updateActive() {
    const mark = window.scrollY + Math.max(100, window.innerHeight * .24);
    let current = '';
    for (const link of navigation) {
      const id = link.getAttribute('href').slice(1), section = document.getElementById(id);
      if (section && section.offsetTop <= mark) current = id;
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3) current = 'contato';
    for (const link of navigation) {
      const active = current && link.getAttribute('href') === '#' + current;
      link.classList.toggle('active', !!active);
      if (active) link.setAttribute('aria-current','location'); else link.removeAttribute('aria-current');
    }
    scrollFrame = false;
  }
  window.addEventListener('scroll', () => {
    if (!scrollFrame) { scrollFrame = true; requestAnimationFrame(updateActive); }
  }, {passive:true});
  updateActive();

  const form = document.getElementById('project-form');
  const project = document.getElementById('project');
  const plan = document.getElementById('plan');
  const planField = document.getElementById('plan-field');
  document.querySelectorAll('[data-project]').forEach(a => a.addEventListener('click', () => {
    project.value = a.dataset.project;
  }));
  document.querySelectorAll('[data-plan]').forEach(a => a.addEventListener('click', () => {
    planField.hidden = false;
    plan.value = a.dataset.plan;
  }));
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const details = String(data.get('details') || '').trim();
    const pt = document.documentElement.lang === 'pt-BR';
    if (!name || !details) {
      const input = !name ? document.getElementById('name') : document.getElementById('details');
      input.setCustomValidity(pt ? 'Preencha este campo.' : 'Please fill in this field.');
      input.reportValidity();
      input.addEventListener('input', () => input.setCustomValidity(''), {once:true});
      return;
    }
    const lang = form.dataset;
    let message = lang.messageStart + '\n\n' + lang.messageName + ': ' + name + '\n' +
      lang.messageType + ': ' + project.options[project.selectedIndex].text;
    if (plan.value !== '') message += '\n' + lang.messagePlan + ': ' + plan.options[plan.selectedIndex].text;
    message += '\n\n' + lang.messageDetails + ': ' + details;
    const email = event.submitter && event.submitter.value === 'email';
    if (email) {
      const subject = pt ? 'Solicitação de orçamento' : 'Project quote request';
      location.href = 'mailto:olynwillz@gmail.com?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(message);
    } else {
      location.href = 'https://wa.me/5592981083928?text=' + encodeURIComponent(message);
    }
  });
  const copy = document.querySelector('.copy-email');
  const status = document.querySelector('.copy-status');
  if (copy && status) copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(copy.dataset.email);
      status.textContent = copy.dataset.copied;
    } catch {
      status.textContent = copy.dataset.failed;
    }
  });
  document.getElementById('year').textContent = String(new Date().getFullYear());
})();

/* WWV Studio — Recursos com Diagramas Vivos (integrated, localized, neutral palette). */
if(document.getElementById("wrRoot")) {

/* ================= CONFIG: troque aqui ================= */
const isPT = document.documentElement.lang === 'pt-BR';
const CONFIG = {
  tema: 'escuro', marca: 'olynwallz', etiqueta: isPT ? 'Demonstração' : 'Demo',
  titulo: isPT ? 'Tecnologia em ação' : 'Technology in action',
  colaboracao: { titulo: isPT ? 'Fluxos de trabalho' : 'Workflows', texto: isPT ? 'Centralize tarefas e informações em um sistema feito para sua operação.' : 'Centralize tasks and information in a system designed for your operations.' },
  relatorios: { titulo: isPT ? 'Relatórios automáticos' : 'Automated reporting', texto: isPT ? 'Organize seus dados e gere relatórios com menos trabalho manual.' : 'Organize your data and generate reports with less manual work.' },
  integracoes: { titulo: isPT ? 'Integrações sob medida' : 'Custom integrations', texto: isPT ? 'Conecte ferramentas, arquivos e bancos de dados conforme seu projeto.' : 'Connect tools, files and databases as your project requires.', ferramentas: isPT ? ['Planilhas', 'Arquivos', 'Documentos', 'Busca'] : ['Sheets', 'Files', 'Documents', 'Search'] },
  previsoes: { titulo: isPT ? 'Painéis de análise' : 'Analytics dashboards', texto: isPT ? 'Passe o cursor ou toque no gráfico para explorar valores de exemplo.' : 'Hover or touch the chart to explore example values.', valores: [22, 26, 24, 31, 29, 36, 34, 41, 39, 47, 52, 58], previsaoDesde: 8 },
  equipe: isPT ? ['Colaboração', 'Revisão', 'Publicação', 'Análise', 'Tarefas'] : ['Collaboration', 'Review', 'Publishing', 'Analysis', 'Tasks'],
  relatorioInicial: 1
};
/* ======================================================= */

(() => {
  const root = document.getElementById('wrRoot');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* tema */
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = () => { root.dataset.theme = CONFIG.tema === 'auto' ? (scheme.matches ? 'dark' : 'light') : CONFIG.tema === 'claro' ? 'light' : 'dark'; };
  applyTheme(); scheme.addEventListener?.('change', applyTheme);

  /* cabeçalho */
  document.getElementById('wrTag').textContent = CONFIG.etiqueta;
  document.getElementById('wrTitle').innerHTML = CONFIG.titulo.split(/\n|\\n/).map(line =>
    '<span>' + line.split('*').map((t, i) => !t ? '' : i % 2 ? '<span class="wr-muted" style="display:inline">' + esc(t) + '</span>' : esc(t)).join('') + '</span>').join('');

  const BRACKETS = '<span class="wr-c wr-c-tl" aria-hidden="true"></span><span class="wr-c wr-c-tr" aria-hidden="true"></span><span class="wr-c wr-c-bl" aria-hidden="true"></span><span class="wr-c wr-c-br" aria-hidden="true"></span>';
  // o símbolo da marca: um W
  const mark = (x, y, s) => `<svg x="${x}" y="${y}" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="12" r="7.5" fill="none" stroke="var(--wr-ink)" stroke-width="3.1"/><circle cx="21" cy="19" r="1.65" fill="var(--wr-accent-2)"/></svg>`;

  /* retratos desenhados, em tons frios para combinar com a paleta */
  const PORTRAITS = [
    { hair: 'short', beard: true, glasses: false, skin: '#b9b2ab', hairC: '#24262c', shirt: '#2b3550', bg: '#d6dbe6' },
    { hair: 'long', beard: false, glasses: false, skin: '#d6cfc8', hairC: '#7d6a55', shirt: '#56678f', bg: '#e1e5ee' },
    { hair: 'buzz', beard: false, glasses: true, skin: '#a59d95', hairC: '#33353b', shirt: '#151b2e', bg: '#cbd1dc' },
    { hair: 'bun', beard: false, glasses: true, skin: '#998d82', hairC: '#1b1c20', shirt: '#3c4a6e', bg: '#d9dde6' },
    { hair: 'curly', beard: false, glasses: false, skin: '#7f7369', hairC: '#17181b', shirt: '#7385ad', bg: '#ced4df' },
  ];
  function portrait(index, uid) {
    const p = PORTRAITS[index % PORTRAITS.length], id = 'wrpt' + uid + index;
    let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="#8f97aa"/></linearGradient></defs><rect width="64" height="64" fill="url(#${id})"/>`;
    if (p.hair === 'long') s += `<path d="M18 30c0-12 6-19 14-19s14 7 14 19v20H18z" fill="${p.hairC}"/>`;
    if (p.hair === 'curly') s += [[22, 20], [28, 15], [36, 15], [42, 20], [45, 28], [19, 28]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="${p.hairC}"/>`).join('');
    s += `<path d="M8 64c2-12 12-18 24-18s22 6 24 18z" fill="${p.shirt}"/><rect x="27.5" y="36" width="9" height="11" rx="3" fill="${p.skin}"/><path d="M27.5 44c3 2.5 6 2.5 9 0v3h-9z" fill="#000" opacity=".12"/><ellipse cx="32" cy="28" rx="11" ry="13" fill="${p.skin}"/>`;
    if (p.hair === 'short') s += `<path d="M21 25c0-9 5-13 11-13s11 4 11 13c-2-4-6-6-11-6s-9 2-11 6z" fill="${p.hairC}"/>`;
    if (p.hair === 'buzz') s += `<path d="M21.5 24c.5-8 5-11.5 10.5-11.5S42 16 42.5 24c-3-3-6.5-4-10.5-4s-7.5 1-10.5 4z" fill="${p.hairC}" opacity=".85"/>`;
    if (p.hair === 'bun') s += `<circle cx="32" cy="11" r="6" fill="${p.hairC}"/><path d="M21 26c0-10 5-14 11-14s11 4 11 14c-2-5-6-7.5-11-7.5S23 21 21 26z" fill="${p.hairC}"/>`;
    if (p.hair === 'long') s += `<path d="M21 27c0-10 5-15 11-15s11 5 11 15c-3-6-8-8-14-7-3 .5-6 3-8 7z" fill="${p.hairC}"/>`;
    if (p.beard) s += `<path d="M21.5 30c1 9 5 12 10.5 12s9.5-3 10.5-12c-2 4-5 5-10.5 5s-8.5-1-10.5-5z" fill="${p.hairC}" opacity=".9"/>`;
    s += `<circle cx="27.5" cy="28" r="1.2" fill="#14161c"/><circle cx="36.5" cy="28" r="1.2" fill="#14161c"/>`;
    if (p.glasses) s += `<g fill="none" stroke="#14161c" stroke-width="1.1"><circle cx="27.5" cy="28" r="3.6"/><circle cx="36.5" cy="28" r="3.6"/><path d="M31.1 28h1.8"/></g>`;
    s += `<path d="M29 34.5c1.8 1.2 4.2 1.2 6 0" fill="none" stroke="#14161c" stroke-width="1" stroke-linecap="round" opacity=".7"/>`;
    return s;
  }

  /* ícones das ferramentas: planilha, arquivos, documento, busca */
  function toolGlyph(k) {
    const g = [
      '<rect x="-6" y="-6" width="12" height="12" rx="1.5"/><path d="M-6 -2h12M-6 2h12M-1.5 -6v12"/>',
      '<path d="M-6.5 -4.5h4.5l1.5 1.8h7v7.7h-13z"/><path d="M-6.5 -1h13"/>',
      '<path d="M-4.5 -6.5h6l3 3v10h-9z"/><path d="M-2 0h4.5M-2 3h4.5"/>',
      '<circle cx="-1" cy="-1" r="4.5"/><path d="M2.4 2.4 6 6"/>',
    ][k % 4];
    return `<g fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${g}</g>`;
  }

  /* ---------------- 1. equipe → central → relatórios ---------------- */
  const flowEl = document.getElementById('wrFlow');
  const brand = CONFIG.marca;
  const chip = brand.split(' ')[0].toUpperCase();
  const chipLong = chip.length * 6.7 > 58;
  const team = [{ x: 58, y: 38 }, { x: 104, y: 22 }, { x: 150, y: 40 }, { x: 46, y: 92 }, { x: 146, y: 114 }].map((m, i) => ({ ...m, name: CONFIG.equipe[i] || '' }));
  const L1 = 'M117,67 C196,67 210,100 262,100', L2 = 'M117,73 C186,73 206,120 262,120';
  const R1 = 'M378,100 C412,100 418,86 450,86', R2 = 'M378,120 C412,120 418,134 450,134';
  const rad = a => a * Math.PI / 180;
  const rays = [-62, -38, -14, 14, 38, 62].map(a => `<path d="M320,110 L${(320 + Math.sin(rad(a)) * 260).toFixed(1)},${(110 - Math.cos(rad(a)) * 260).toFixed(1)} L${(320 + Math.sin(rad(a + 7)) * 260).toFixed(1)},${(110 - Math.cos(rad(a + 7)) * 260).toFixed(1)}Z" fill="url(#wrRays)" opacity=".5"/>`).join('');
  const teamSvg = team.map((m, i) => `<line x1="${m.x}" y1="${m.y}" x2="104" y2="70" stroke="var(--wr-line-strong)" stroke-dasharray="2 3"/>`).join('')
    + `<g transform="translate(91,57)"><rect width="26" height="26" rx="5" class="wr-node"/>${mark(5, 5, 16)}</g>`
    + team.map((m, i) => `<g class="wr-av" tabindex="0" role="img" aria-label="${esc(m.name)}">
        <svg x="${m.x - 11}" y="${m.y - 11}" width="22" height="22" viewBox="0 0 22 22" overflow="visible"><clipPath id="wrAvc${i}"><circle cx="11" cy="11" r="11"/></clipPath>
          <g clip-path="url(#wrAvc${i})"><svg width="22" height="22" viewBox="0 0 64 64">${portrait(i, 'f')}</svg></g>
          <circle cx="11" cy="11" r="10.5" fill="none" stroke="var(--wr-paper)" stroke-width="1.5"/></svg>
        <circle cx="${m.x + 8}" cy="${m.y + 8}" r="2.6" fill="${i === 4 ? 'var(--wr-faint)' : 'var(--wr-accent-2)'}" stroke="var(--wr-paper)"${i === 4 ? '' : ' class="wr-presence"'}/>
        <g class="wr-av-tip" transform="translate(${m.x},${m.y - 18})"><rect x="${(-m.name.length * 2.45 - 6).toFixed(1)}" y="-9" width="${(m.name.length * 4.9 + 12).toFixed(1)}" height="14" rx="2" fill="var(--wr-inv)"/>
          <text x="0" y="1" text-anchor="middle" font-size="7.5" fill="var(--wr-inv-ink)" font-family="var(--wr-sans)">${esc(m.name)}</text></g>
      </g>`).join('');
  const pkts = reduced ? '' : [L1, L2, R1, R2].map((d, i) => `<circle r="2.2" class="wr-pkt"><animateMotion dur="${2.2 + (i % 2) * 0.6}s" begin="${i * 0.35}s" repeatCount="indefinite" path="${d}"/></circle>`).join('');
  flowEl.innerHTML = BRACKETS + `<div class="wr-card wr-card--flush">
    <svg class="wr-diagram" viewBox="0 0 640 178" role="img" aria-label="${isPT ? "Exemplo de fluxo automatizado" : "Example automated workflow"}">
      <defs>
        <radialGradient id="wrGlow" cx="320" cy="110" r="190" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="var(--wr-raise)" stop-opacity="1"/><stop offset="1" stop-color="var(--wr-raise)" stop-opacity="0"/></radialGradient>
        <linearGradient id="wrRays" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--wr-line-strong)" stop-opacity=".55"/><stop offset="1" stop-color="var(--wr-line-strong)" stop-opacity="0"/></linearGradient>
      </defs>
      <rect x="0" y="0" width="640" height="178" fill="var(--wr-card)"/>
      <g id="wrTeam"><rect x="20" y="8" width="170" height="130" fill="transparent"/>${teamSvg}</g>
      <path d="${L1}" class="wr-flow" data-side="left"/><path d="${L2}" class="wr-flow wr-dash" data-side="left"/>
      <path d="${R1}" class="wr-flow" data-side="right"/><path d="${R2}" class="wr-flow wr-dash" data-side="right"/>
      ${pkts}
      <g transform="translate(262,88)">
        <rect x="-4" y="-4" width="124" height="52" rx="8" fill="none" stroke="var(--wr-line)"${reduced ? '' : ' class="wr-glow"'}/>
        <rect width="116" height="44" rx="6" class="wr-node" style="filter:drop-shadow(0 6px 10px rgba(0,0,0,.12))"/>
        ${mark(13, 14, 16)}
        <text x="36" y="26" font-size="8.5" letter-spacing="1.4" font-weight="600" fill="var(--wr-accent-2)" font-family="var(--wr-sans)"${chipLong ? ' textLength="58" lengthAdjust="spacingAndGlyphs"' : ''}>${esc(chip)}</text>

      </g>
      <g id="wrStack"><rect x="440" y="10" width="190" height="140" fill="transparent"/><g id="wrSheets"></g></g>
    </svg>
    <div class="wr-wide-copy">
      <div><h3>${esc(CONFIG.colaboracao.titulo)}</h3><p>${esc(CONFIG.colaboracao.texto)}</p></div>
      <div><h3>${esc(CONFIG.relatorios.titulo)}</h3><p>${esc(CONFIG.relatorios.texto)}</p></div>
    </div>
  </div>`;
  const flows = [...flowEl.querySelectorAll('.wr-flow')];
  const lightSide = side => flows.forEach(f => f.classList.toggle('wr-flow-on', f.dataset.side === side));
  const teamG = flowEl.querySelector('#wrTeam'), stackG = flowEl.querySelector('#wrStack'), sheetsG = flowEl.querySelector('#wrSheets');
  teamG.addEventListener('mouseenter', () => lightSide('left')); teamG.addEventListener('mouseleave', () => lightSide(''));
  stackG.addEventListener('mouseenter', () => lightSide('right')); stackG.addEventListener('mouseleave', () => lightSide(''));
  let reports = CONFIG.relatorioInicial;
  function drawSheets() {
    sheetsG.innerHTML = [2, 1, 0].map(k => `<g transform="translate(${450 + k * 12},${40 - k * 10})" opacity="${1 - k * 0.25}"><g${k === 0 ? ' class="wr-sheet-new"' : ''}>
      <rect width="138" height="102" rx="3" fill="var(--wr-raise)" stroke="var(--wr-line-strong)"/>
      ${k === 0 ? `<text x="10" y="16" font-size="7" fill="var(--wr-muted)" font-family="var(--wr-mono)">${isPT ? "RELATÓRIO" : "REPORT"} #${reports}</text>
        <rect x="10" y="24" width="64" height="5" rx="1" fill="var(--wr-ink)" opacity=".75"/>
        <rect x="10" y="33" width="92" height="3" rx="1" fill="var(--wr-line-strong)"/><rect x="10" y="39" width="80" height="3" rx="1" fill="var(--wr-line-strong)"/>
        ${[18, 26, 14, 30, 22, 34].map((h, j) => `<rect x="${12 + j * 13}" y="${92 - h}" width="8" height="${h}" fill="var(--wr-accent)" opacity="${(0.3 + j * 0.12).toFixed(2)}"/>`).join('')}
        <path d="M92 64h34M92 72h28M92 80h32" stroke="var(--wr-line-strong)" stroke-width="2.5"/>` : ''}
    </g></g>`).join('');
  }
  drawSheets();

  /* ---------------- 2. central de integrações ---------------- */
  const integEl = document.getElementById('wrInteg');
  const tools = CONFIG.integracoes.ferramentas;
  const tiles = [{ x: 66, y: 34 }, { x: 66, y: 116 }, { x: 234, y: 34 }, { x: 234, y: 116 }];
  const tpath = i => { const t = tiles[i], dir = t.x < 150 ? -1 : 1; return `M${150 + dir * 17},75 H${150 + dir * 42} V${t.y} H${t.x - dir * 15}`; };
  integEl.innerHTML = BRACKETS + `<div class="wr-card">
    <svg class="wr-diagram" viewBox="0 0 300 150" role="group" aria-label="${isPT ? "Integrações" : "Integrations"}">
      ${tiles.map((_, i) => `<path d="${tpath(i)}" class="wr-flow" data-i="${i}"/>`).join('')}
      <g id="wrIntPkt"></g>
      <g transform="translate(133,58)"><rect width="34" height="34" rx="7" class="wr-node" style="filter:drop-shadow(0 4px 8px rgba(0,0,0,.12))"/>${mark(8, 8, 18)}</g>
      ${tiles.map((t, i) => `<g class="wr-tool" data-i="${i}" tabindex="0" role="img" aria-label="${esc(tools[i] || (isPT ? 'Ferramenta' : 'Tool'))}">
        <rect x="${t.x - 15}" y="${t.y - 15}" width="30" height="30" rx="6" class="wr-node"/>
        <g transform="translate(${t.x},${t.y})" style="color:var(--wr-ink)">${toolGlyph(i)}</g>
        <text class="wr-tool-label" x="${t.x}" y="${t.y + (t.y < 75 ? -21 : 28)}" text-anchor="middle" font-size="8" fill="var(--wr-muted)" font-family="var(--wr-sans)" opacity="0">${esc(tools[i] || '')}</text>
      </g>`).join('')}
      <text id="wrIntStatus" x="150" y="112" text-anchor="middle" font-size="7" fill="var(--wr-faint)" font-family="var(--wr-mono)"></text>
    </svg>
    <div class="wr-bottom"><h3>${esc(CONFIG.integracoes.titulo)}</h3><p>${esc(CONFIG.integracoes.texto)}</p></div>
  </div>`;
  const intPaths = [...integEl.querySelectorAll('.wr-flow')], intTools = [...integEl.querySelectorAll('.wr-tool')];
  const intPkt = integEl.querySelector('#wrIntPkt'), intStatus = integEl.querySelector('#wrIntStatus');
  let hover = -1, auto = 0, shown = -2;
  function paintInteg() {
    const on = hover >= 0 ? hover : reduced ? -1 : auto;
    if (on === shown) return; shown = on;
    intPaths.forEach((p, i) => p.classList.toggle('wr-flow-on', i === on));
    intTools.forEach((t, i) => { t.classList.toggle('wr-tool-on', i === on); t.querySelector('.wr-tool-label').setAttribute('opacity', i === on ? 1 : 0); });
    intPkt.innerHTML = !reduced && on >= 0 ? `<circle r="2.2" class="wr-pkt"><animateMotion dur="1.1s" repeatCount="indefinite" path="${tpath(on)}"/></circle>` : '';
    intStatus.textContent = on >= 0 ? (isPT ? 'sinc. ' : 'sync. ') + (tools[on] || '').toLowerCase() : tools.length + (isPT ? ' conectadas' : ' connected');
  }
  intTools.forEach((t, i) => {
    const enter = () => { hover = i; paintInteg(); }, leave = () => { hover = -1; paintInteg(); };
    t.addEventListener('mouseenter', enter); t.addEventListener('mouseleave', leave); t.addEventListener('focus', enter); t.addEventListener('blur', leave);
  });
  paintInteg();
  if (!reduced) setInterval(() => { if (inView && hover < 0) { auto = (auto + 1) % 4; paintInteg(); } }, 1700);

  /* ---------------- 3. gráfico de previsão ---------------- */
  const insEl = document.getElementById('wrInsight');
  const W = 300, H = 130, PAD = 14;
  const vals = CONFIG.previsoes.valores.length > 1 ? CONFIG.previsoes.valores : [1, 2];
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1, n = vals.length;
  const pts = vals.map((v, i) => [PAD + (i / (n - 1)) * (W - PAD * 2), H - PAD - ((v - lo) / span) * (H - PAD * 2)]);
  let line = '';
  pts.forEach(([x, y], i) => {
    if (!i) { line = `M${x.toFixed(1)},${y.toFixed(1)}`; return; }
    const [px, py] = pts[i - 1], cx = (px + x) / 2;
    line += ` C${cx.toFixed(1)},${py.toFixed(1)} ${cx.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `${line} L${pts[n - 1][0].toFixed(1)},${H - PAD} L${pts[0][0].toFixed(1)},${H - PAD} Z`;
  const split = clamp(CONFIG.previsoes.previsaoDesde, 1, n - 1);
  const last = pts[n - 1];
  insEl.innerHTML = BRACKETS + `<div class="wr-card">
    <svg class="wr-diagram wr-chart" tabindex="0" viewBox="0 0 ${W} ${H + 6}" role="img" aria-label="${isPT ? "Gráfico" : "Chart"}: ${esc(CONFIG.previsoes.titulo)}">
      <defs><linearGradient id="wrArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--wr-accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--wr-accent)" stop-opacity="0"/></linearGradient></defs>
      ${[0.25, 0.5, 0.75].map(g => `<line x1="14" x2="${W - 14}" y1="${H * g}" y2="${H * g}" stroke="var(--wr-line)"/>`).join('')}
      <path d="${area}" fill="url(#wrArea)"/>
      <path d="${line}" fill="none" stroke="var(--wr-accent-2)" stroke-width="1.5" pathLength="1" class="wr-line-draw"/>
      <line x1="${pts[split][0]}" x2="${pts[split][0]}" y1="10" y2="${H - 14}" stroke="var(--wr-line-strong)" stroke-dasharray="2 3"/>
      <text x="${pts[split][0] - 4}" y="${H - 18}" text-anchor="end" font-size="7" fill="var(--wr-faint)" font-family="var(--wr-mono)">${isPT ? "EXEMPLO" : "SAMPLE"}</text>
      <g id="wrChartDyn"></g>
    </svg>
    <div class="wr-bottom"><h3>${esc(CONFIG.previsoes.titulo)}</h3><p>${esc(CONFIG.previsoes.texto)}</p></div>
  </div>`;
  const chart = insEl.querySelector('.wr-chart'), dyn = insEl.querySelector('#wrChartDyn');
  let chartHover = -1;
  function paintChart() {
    const i = chartHover >= 0 ? chartHover : n - 1, p = pts[i];
  
    const label = (isPT ? 'Dia ' : 'Day ') + (i + 1) + ': ' + vals[i];
    dyn.innerHTML = (chartHover >= 0 ? `<line x1="${p[0]}" x2="${p[0]}" y1="8" y2="${H - 14}" stroke="var(--wr-ink)" stroke-opacity=".3"/>` : '')
      + (!reduced && chartHover < 0 ? `<circle cx="${last[0]}" cy="${last[1]}" r="7" fill="var(--wr-accent)" opacity=".3" class="wr-glow"/>` : '')
      + `<circle cx="${p[0]}" cy="${p[1]}" r="3.2" fill="var(--wr-raise)" stroke="var(--wr-accent-2)" stroke-width="1.5"/>`
      + `<g transform="translate(${clamp(p[0], 40, W - 40)},${p[1] < 34 ? p[1] + 22 : p[1] - 12})"><rect x="-32" y="-11" width="64" height="15" rx="2" fill="var(--wr-inv)"/>
          <text x="0" y="-1" text-anchor="middle" font-size="7.5" fill="var(--wr-inv-ink)" font-family="var(--wr-mono)">${label}</text></g>`;
  }
  chart.addEventListener('pointermove', e => {
    const r = chart.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * W;
    let best = 0; pts.forEach((q, k) => { if (Math.abs(q[0] - x) < Math.abs(pts[best][0] - x)) best = k; });
    if (best !== chartHover) { chartHover = best; paintChart(); }
  });
  chart.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();chartHover=clamp((chartHover<0?n-1:chartHover)+(e.key==='ArrowLeft'?-1:1),0,n-1);paintChart();}});
  chart.addEventListener('pointerleave', () => { chartHover = -1; paintChart(); });
  paintChart();

  /* ---------------- entrada na tela ---------------- */
  const reveal = document.getElementById('wrReveal');
  let inView = false;
  if ('IntersectionObserver' in window) new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;root.querySelectorAll('svg').forEach(svg=>{try{inView?svg.unpauseAnimations():svg.pauseAnimations()}catch{}});},{threshold:.03}).observe(root); else inView=true;
  let started = false;
  const start = () => {
    if (started) return; started = true;
    reveal.dataset.in = 'true';
    setTimeout(() => { insEl.dataset.in = 'true'; }, 250);
    if (!reduced) setInterval(() => { if(inView){reports++; drawSheets();} }, 2800);
  };
  if (typeof IntersectionObserver !== 'function') start();
  else { const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { start(); io.disconnect(); } }, { threshold: 0.12 }); io.observe(reveal); }
})();

}
