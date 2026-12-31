// Landing-page polish: sticky-nav, scroll-reveal, and all LP button/link bindings.
// Scoped entirely to #landing-page elements; harmless no-op once it's hidden.
(function(){
  const scroller=document.getElementById('landing-page');
  const nav=document.getElementById('lp-nav');
  // Web fonts load without blocking the first paint (media="print" until they arrive).
  const fonts=document.getElementById('scb-fonts');
  if(fonts){ const use=()=>{ fonts.media='all'; }; if(fonts.sheet) use(); else fonts.addEventListener('load', use); }
  // So do the stylesheets the landing page can start without. init() waits for this before showing the app.
  const late=[...document.querySelectorAll('link.scb-late')].map(l=>new Promise(done=>{
    const use=()=>{ l.media='all'; done(l); };
    if(l.sheet) use(); else { l.addEventListener('load',use,{once:true}); l.addEventListener('error',use,{once:true}); }
  }));
  window.scbStyles=Promise.all(late).then(()=>document.documentElement.classList.remove('booting'));
  // Visitors only (the script in <head> adds the class): the same state init() sets later, a few seconds sooner.
  const root=document.documentElement;
  if(root.classList.contains('guest')&&scroller){
    scroller.style.display='block';
    document.getElementById('shell').style.display='none';
    window.scbStyles.then(()=>{ const s=document.getElementById('scb-splash'); if(s) s.remove(); root.classList.remove('guest'); });
  }
  if(!scroller||!nav) return;

  // Floating glass shapes: one image per shape, so each can drift and tilt on its own (css/landing-shapes.css, made by
  // scripts/render-art). Counts must match scripts/render-art/configs.js (a test checks this).
  // Added once their stylesheet is in, or they would push the page around.
  const shapes=document.querySelector('link.scb-late[href*="landing-shapes"]');
  const shapesReady=late[[...document.querySelectorAll('link.scb-late')].indexOf(shapes)]||Promise.resolve();
  shapesReady.then(()=>[['.lp-sky','hero',11,'hm',8],['.lp-banner','banner',11],['.lp-cta','cta',11]].forEach(function(g){
    const host=scroller.querySelector(g[0]); if(!host) return;
    for(let k=1;k<g.length;k+=2){
      const layer=document.createElement('div'); layer.className='lp-art lp-art-'+g[k]; layer.setAttribute('aria-hidden','true');
      const inner=document.createElement('div'); inner.className='lp-art-in';
      for(let i=0;i<g[k+1];i++){ const s=document.createElement('i'); s.className='lp-s lp-s-'+g[k]+'-'+i; inner.appendChild(s); }
      layer.appendChild(inner); host.insertBefore(layer,host.firstChild);
    }
  }));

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
  // The page is usable before the app behind it has loaded. A press made too early is kept, and runs when init() is done.
  let ready=false, waiting=null;
  function whenReady(btn,run){
    if(ready){ run(); return; }
    if(waiting) waiting.btn.removeAttribute('aria-busy');
    waiting={btn,run}; btn.setAttribute('aria-busy','true');
  }
  window.scbLandingReady=function(){
    ready=true; scroller.classList.remove('lp-starting');
    if(!waiting) return;
    const w=waiting; waiting=null; w.btn.removeAttribute('aria-busy'); w.run();
  };
  function lpEnterApp(tab){
    document.getElementById('landing-page').style.display='none';
    document.getElementById('shell').style.display='';
    if(typeof openModal==='function') openModal('setup-modal');
    if(typeof switchAuthTab==='function') switchAuthTab(tab);
  }
  const lpAuthButtons={'lp-signin-btn':'login','lp-getstarted-btn':'signup','lp-join-btn':'signup'};
  Object.keys(lpAuthButtons).forEach(function(id){
    const el=document.getElementById(id);
    if(el) el.addEventListener('click',function(){ whenReady(el,function(){ lpEnterApp(lpAuthButtons[id]); }); });
  });
  const scrollBtn=document.getElementById('lp-scroll-btn');
  if(scrollBtn) scrollBtn.addEventListener('click',function(){
    if(typeof scrollToLpSection==='function') scrollToLpSection('lp-features');
    else document.getElementById('lp-features').scrollIntoView({behavior:'smooth'});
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
    if(el) el.addEventListener('click',function(){ whenReady(el,footerMap[id]); });
  });
})();
