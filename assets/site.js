/* Shared lightweight controls, Portuguese and English.
   Moving indicator adapted from WWV Biblioteca's nav-pilula-elastica:
   one element follows the link's offset and width, without spring effects. */
(() => {
  'use strict';
  const desktop = matchMedia('(min-width: 801px)');
  const menu = document.querySelector('.menu-toggle');
  const menuBody = document.querySelector('#nav-body');
  const links = [...document.querySelectorAll('.nav-links .nav-link')];
  const indicator = document.querySelector('.nav-indicator');
  const navLinks = document.querySelector('.nav-links');
  const navigation = [...links, document.querySelector('.nav-cta')];
  let hovered = null, focused = null, active = null, frame = 0;
  function setMenu(open) {
    menuBody.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? menu.dataset.closeLabel : menu.dataset.openLabel);
  }
  menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      setMenu(false); menu.focus();
    }
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.nav') && menu.getAttribute('aria-expanded') === 'true') setMenu(false);
  });
  links.forEach(a => a.addEventListener('click', () => setMenu(false)));
  desktop.addEventListener('change', () => {setMenu(false); placeIndicator();});
  function placeIndicator() {
    const link = hovered || focused || active;
    if (!desktop.matches || !link || !link.offsetWidth) {
      indicator.style.opacity = '0'; return;
    }
    indicator.style.left = link.offsetLeft + 'px';
    indicator.style.width = link.offsetWidth + 'px';
    indicator.style.opacity = '1';
  }
  links.forEach(link => {
    link.addEventListener('pointerenter', () => {hovered=link; placeIndicator();});
    link.addEventListener('focus', () => {focused=link; placeIndicator();});
    link.addEventListener('blur', () => {focused=null; placeIndicator();});
  });
  navLinks.addEventListener('pointerleave', () => {hovered=null; placeIndicator();});
  function updateActive() {
    const y = window.scrollY + Math.max(100, window.innerHeight * .25);
    let current = '';
    for (const link of navigation) {
      const target = document.getElementById(link.hash.slice(1));
      if (target && target.getBoundingClientRect().top + window.scrollY <= y) current = target.id;
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 3) current='contato';
    active=null;
    for (const link of navigation) {
      const marked = current && link.hash === '#' + current;
      link.classList.toggle('active', Boolean(marked));
      if (marked) {
        link.setAttribute('aria-current','location');
        if (links.includes(link) && !link.classList.contains('mobile-contact')) active=link;
      } else link.removeAttribute('aria-current');
    }
    if(current==='incluso') active=null;
    placeIndicator(); frame=0;
  }
  window.addEventListener('scroll', () => {
    if (!frame) frame=requestAnimationFrame(updateActive);
  }, {passive:true});
  window.addEventListener('resize', updateActive, {passive:true});
  if(document.fonts) document.fonts.ready.then(placeIndicator);
  updateActive();

  // No artificial intro delay: the thin loading indicator only exists while the page loads.
  const loadBar=document.querySelector('.load-progress');
  if(document.readyState!=='complete'){
    loadBar.hidden=false;
    window.addEventListener('load',()=>{loadBar.hidden=true;},{once:true});
    setTimeout(()=>{loadBar.hidden=true;},3500);
  }
  // Preserve intentional anchor navigation when switching locales. When the
  // visitor has only scrolled, use the currently visible section instead.
  document.querySelectorAll('a[data-language]').forEach(a=>a.addEventListener('click',()=>{
    const anchor=document.getElementById(location.hash.slice(1));
    const visible=[...document.querySelectorAll('main section[id]')].reverse().find(el=>
      el.getBoundingClientRect().top<=Math.max(100,window.innerHeight*.4));
    const section=anchor && anchor.matches('main section[id]') ? anchor : visible;
    const url=new URL(a.href);
    url.hash=section?section.id:'';
    a.href=url.href;
  }));

  // Native select remains a fallback; the enhanced listbox has its own keyboard and focus behavior.
  const pickers = [];
  document.querySelectorAll('[data-picker]').forEach(picker => {
    const select = picker.querySelector('select');
    const trigger = picker.querySelector('.picker-toggle');
    const list = picker.querySelector('.picker-options');
    const error=picker.querySelector('.picker-error');
    const label=document.querySelector('label[for="'+select.id+'"]');
    const required=select.required;
    const options=[...select.options].filter(o=>!o.disabled);
    const elements=options.map(option=>{
      const button=document.createElement('button');
      button.type='button';button.className='picker-option';button.setAttribute('role','option');
      button.dataset.value=option.value;button.tabIndex=-1;button.textContent=option.textContent;
      list.appendChild(button);return button;
    });
    function sync() {
      trigger.querySelector('span').textContent=select.options[select.selectedIndex]?.textContent || '';
      trigger.classList.toggle('placeholder',required && !select.value);
      elements.forEach(el=>el.setAttribute('aria-selected',String(el.dataset.value===select.value)));
      if(select.value || !required) {
        trigger.removeAttribute('aria-invalid');
        if(error)error.hidden=true;
      }
    }
    function close(focus=false){
      trigger.setAttribute('aria-expanded','false');list.hidden=true;
      if(focus)trigger.focus();
    }
    function open(focusFirst=true){
      pickers.forEach(p=>{if(p.picker!==picker)p.close();});
      trigger.setAttribute('aria-expanded','true');list.hidden=false;
      if(focusFirst)(elements.find(el=>el.dataset.value===select.value)||elements[0])?.focus();
    }
    function choose(value){
      select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));
      close(true);
    }
    function validate(){
      if(!required || select.value)return true;
      trigger.setAttribute('aria-invalid','true');
      if(error)error.hidden=false;
      trigger.focus();open();return false;
    }
    picker.classList.add('enhanced');
    select.required=false;select.hidden=true;trigger.hidden=false;
    if(label)label.htmlFor=trigger.id;
    pickers.push({picker,close,validate,sync});
    select.addEventListener('change',sync);
    trigger.addEventListener('click',()=>list.hidden?open():close(true));
    trigger.addEventListener('keydown',e=>{
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();open(false);
        const match=elements.find(el=>el.dataset.value===select.value);
        (match||(e.key==='ArrowDown'?elements[0]:elements.at(-1)))?.focus();
      }
    });
    list.addEventListener('click',e=>{
      const el=e.target.closest('.picker-option');
      if(el)choose(el.dataset.value);
    });
    list.addEventListener('keydown',e=>{
      const index=elements.indexOf(document.activeElement);
      let next=index;
      if(e.key==='Escape'){e.preventDefault();close(true);return;}
      if(e.key==='Tab'){close(true);return;}
      if(e.key==='ArrowDown')next=(index+1)%elements.length;
      else if(e.key==='ArrowUp')next=(index+elements.length-1)%elements.length;
      else if(e.key==='Home')next=0;
      else if(e.key==='End')next=elements.length-1;
      else if(e.key.length===1 && e.key!==' '){
        const letter=e.key.toLocaleLowerCase();
        const match=elements.findIndex((el,i)=>i!==index&&el.textContent.toLocaleLowerCase().startsWith(letter));
        if(match>=0)next=match;else return;
      }else return;
      e.preventDefault();elements[next]?.focus();
    });
    picker.addEventListener('focusout',e=>{
      if(e.relatedTarget&&!picker.contains(e.relatedTarget))close();
    });
    sync();
  });
  document.addEventListener('pointerdown',e=>pickers.forEach(p=>{
    if(!p.picker.contains(e.target))p.close();
  }),{passive:true});
  const form=document.getElementById('project-form');
  const project=document.getElementById('project');
  const plan=document.getElementById('plan');
  document.querySelectorAll('[data-project]').forEach(a=>a.addEventListener('click',()=>{
    project.value=a.dataset.project;project.dispatchEvent(new Event('change',{bubbles:true}));
  }));
  document.querySelectorAll('[data-plan]').forEach(a=>a.addEventListener('click',()=>{
    plan.value=a.dataset.plan;plan.dispatchEvent(new Event('change',{bubbles:true}));
  }));
  form.addEventListener('submit',event=>{
    event.preventDefault();
    if(!pickers.every(p=>p.validate()))return;
    const data=new FormData(form);
    const name=String(data.get('name')||'').trim();
    const details=String(data.get('details')||'').trim();
    const pt=document.documentElement.lang==='pt-BR';
    if(!name||!details){
      const input=document.getElementById(!name?'name':'details');
      input.setCustomValidity(pt?'Preencha este campo.':'Please fill in this field.');
      input.reportValidity();input.addEventListener('input',()=>input.setCustomValidity(''),{once:true});return;
    }
    const lang=form.dataset;
    let message=lang.messageStart+'\n\n'+lang.messageName+': '+name+'\n'+lang.messageType+': '+project.options[project.selectedIndex].text;
    if(plan.value!=='')message+='\n'+lang.messagePlan+': '+plan.options[plan.selectedIndex].text;
    message+='\n\n'+lang.messageDetails+': '+details;
    if(event.submitter?.value==='email'){
      const subject=pt?'Solicitação de orçamento':'Project quote request';
      location.href='mailto:olynwillz@gmail.com?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message);
    }else location.href='https://wa.me/5592981083928?text='+encodeURIComponent(message);
  });

  const copy=document.querySelector('.copy-email'),status=document.querySelector('.copy-status');
  copy.addEventListener('click',async()=>{
    try{await navigator.clipboard.writeText(copy.dataset.email);status.textContent=copy.dataset.copied;}
    catch{status.textContent=copy.dataset.failed;}
  });
  document.getElementById('year').textContent=String(new Date().getFullYear());
})();
