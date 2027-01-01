/* Animações leves: entrada ao rolar, cantoneiras nos botões e barra com sombra. Não altera textos. */
(function(){
  var d=document,root=d.documentElement;
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('anim-ok');

  /* cantoneiras nos botões */
  d.querySelectorAll('.btn,.nav-cta').forEach(function(b){
    if(b.querySelector('.cc'))return;
    ['tl','tr','bl','br'].forEach(function(p){
      var s=d.createElement('span');s.className='cc '+p;s.setAttribute('aria-hidden','true');b.appendChild(s);
    });
  });

  /* barra do cabeçalho ganha sombra ao rolar */
  var h=d.querySelector('.header');
  if(h){
    var on=function(){h.classList.toggle('scrolled',window.scrollY>12)};
    on();addEventListener('scroll',on,{passive:true});
  }

  /* entrada ao rolar */
  var sel='.section-heading,.services-grid .service,.about-text,.about-action,.steps,.plan,.plan-note,.included-group,.included-note,.contact-copy,.contact-form,.principles>div,.footer-inner';
  var els=[].slice.call(d.querySelectorAll(sel));
  if(reduce||!('IntersectionObserver' in window)){root.classList.remove('js-anim');return;}
  els.forEach(function(el){
    el.classList.add('rv');
    var sibs=el.parentElement?[].slice.call(el.parentElement.children).filter(function(c){return c.classList.contains('rv')||els.indexOf(c)>-1}):[];
    var i=Math.max(0,sibs.indexOf(el));
    el.style.setProperty('--d',Math.min(i,4)*90+'ms');
  });
  var io=new IntersectionObserver(function(es){
    es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});
  },{threshold:.12,rootMargin:'0px 0px -6% 0px'});
  els.forEach(function(el){io.observe(el)});
})();
