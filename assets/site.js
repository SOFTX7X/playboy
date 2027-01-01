/* Shared interactions for the Portuguese and English pages.
   Pointer-tracked card lighting adapted from WWV Biblioteca (cards-spotlight). */
(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 801px)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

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

  // Pointer tracking uses a single animation frame instead of perpetual idle motion.
  const cards = [...document.querySelectorAll('.spotlight')];
  if (finePointer.matches && !reduce.matches) {
    let frame = 0, cx = -300, cy = -300;
    function light() {
      for (const card of cards) {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--x', cx - r.left + 'px');
        card.style.setProperty('--y', cy - r.top + 'px');
      }
      frame = 0;
    }
    document.querySelector('.services-grid').addEventListener('pointermove', event => {
      cx = event.clientX; cy = event.clientY;
      if (!frame) frame = requestAnimationFrame(light);
    }, {passive:true});
    document.querySelector('.services-grid').addEventListener('pointerleave', () => {
      cx = cy = -300;
      if (!frame) frame = requestAnimationFrame(light);
    });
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
