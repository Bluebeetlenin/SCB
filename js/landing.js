// Landing-page polish: sticky-nav, scroll-reveal, and all LP button/link bindings.
// Scoped entirely to #landing-page elements; harmless no-op once it's hidden.
(function(){
  const scroller=document.getElementById('landing-page');
  const nav=document.getElementById('lp-nav');
  // Web fonts load without blocking the first paint (media="print" until they arrive).
  const fonts=document.getElementById('scb-fonts');
  if(fonts){ const use=()=>{ fonts.media='all'; }; if(fonts.sheet) use(); else fonts.addEventListener('load', use); }
  if(!scroller||!nav) return;

  // Floating glass shapes: one image per shape, so each can drift and tilt on its own (css/landing-shapes.css, made by
  // scripts/render-art). Counts must match scripts/render-art/configs.js (a test checks this).
  [['.lp-sky','hero',11,'hm',8],['.lp-banner','banner',11],['.lp-cta','cta',11]].forEach(function(g){
    const host=scroller.querySelector(g[0]); if(!host) return;
    for(let k=1;k<g.length;k+=2){
      const layer=document.createElement('div'); layer.className='lp-art lp-art-'+g[k]; layer.setAttribute('aria-hidden','true');
      const inner=document.createElement('div'); inner.className='lp-art-in';
      for(let i=0;i<g[k+1];i++){ const s=document.createElement('i'); s.className='lp-s lp-s-'+g[k]+'-'+i; inner.appendChild(s); }
      layer.appendChild(inner); host.insertBefore(layer,host.firstChild);
    }
  });

  // Sticky nav shadow on scroll
  scroller.addEventListener('scroll',()=>{
    nav.classList.toggle('lp-nav-scrolled',scroller.scrollTop>4);
  },{passive:true});

  // Scroll-reveal sections
  const revealEls=scroller.querySelectorAll('.lp-reveal');
  if('IntersectionObserver' in window && revealEls.length){
    const io=new IntersectionObserver((entries)=>{
      entries.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('lp-in'); io.unobserve(e.target); } });
    },{root:scroller,threshold:0.15,rootMargin:'0px 0px -40px 0px'});
    revealEls.forEach(el=>io.observe(el));
  }else{
    revealEls.forEach(el=>el.classList.add('lp-in'));
  }

  // CTA / nav buttons — wired here so onclick= is not needed (CSP hash covers this block)
  function lpEnterApp(tab){
    document.getElementById('landing-page').style.display='none';
    document.getElementById('shell').style.display='';
    if(typeof openModal==='function') openModal('setup-modal');
    if(typeof switchAuthTab==='function') switchAuthTab(tab);
  }
  const lpAuthButtons={'lp-signin-btn':'login','lp-getstarted-btn':'signup','lp-join-btn':'signup'};
  Object.keys(lpAuthButtons).forEach(function(id){
    const el=document.getElementById(id);
    if(el) el.addEventListener('click',function(){ lpEnterApp(lpAuthButtons[id]); });
  });
  const scrollBtn=document.getElementById('lp-scroll-btn');
  if(scrollBtn) scrollBtn.addEventListener('click',function(){
    if(typeof scrollToLpSection==='function') scrollToLpSection('lp-features');
  });

  // Footer links
  const footerMap={
    'lp-footer-privacy': function(){ if(typeof showPrivacyPolicy==='function') showPrivacyPolicy(); },
    'lp-footer-tos':     function(){ if(typeof showTermsOfService==='function') showTermsOfService(); },
    'lp-footer-a11y':    function(){ if(typeof openModal==='function') openModal('accessibility-modal'); },
    'lp-footer-contact': function(){ if(typeof openContactUs==='function') openContactUs(); }
  };
  Object.keys(footerMap).forEach(function(id){
    const el=document.getElementById(id);
    if(el) el.addEventListener('click',footerMap[id]);
  });
})();
