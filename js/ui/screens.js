// E-readers, TVs and consoles: how the page looks and how you move around it.
// Written for old browsers on purpose (no arrow functions, no let), because this file also tells
// people when their browser is too old for the rest.
(function(){
  'use strict';
  var root=document.documentElement, ua=navigator.userAgent, KEY='scb_screen';

  // -- Things browsers from before 2022 lack -------------------------------------
  if(window.AbortSignal&&!AbortSignal.timeout) AbortSignal.timeout=function(ms){
    var c=new AbortController(); setTimeout(function(){ c.abort(); },ms); return c.signal;
  };
  if(!Object.fromEntries) Object.fromEntries=function(list){ var o={}; Array.from(list).forEach(function(e){ o[e[0]]=e[1]; }); return o; };
  if(window.Promise&&!Promise.allSettled) Promise.allSettled=function(list){
    return Promise.all(Array.from(list).map(function(p){
      return Promise.resolve(p).then(function(v){ return {status:'fulfilled',value:v}; },function(e){ return {status:'rejected',reason:e}; });
    }));
  };
  if(!Array.prototype.flatMap) Object.defineProperty(Array.prototype,'flatMap',{configurable:true,writable:true,value:function(f,t){ return Array.prototype.concat.apply([],this.map(f,t)); }});
  if(!String.prototype.matchAll) Object.defineProperty(String.prototype,'matchAll',{configurable:true,writable:true,value:function(re){
    var r=new RegExp(re.source,re.flags), out=[], m; while((m=r.exec(this))){ out.push(m); if(!m[0]) r.lastIndex++; } return out;
  }});

  // -- Which screen is this ------------------------------------------------------
  var CONSOLE=/PlayStation|Xbox|Nintendo/i.test(ua);
  function guess(){
    if(CONSOLE||/SMART-?TV|SmartTV|Tizen.+\bTV\b|Web0S|NetCast|HbbTV|BRAVIA|GoogleTV|Google TV|Android ?TV|AppleTV|CrKey|Roku|VIDAA|Hisense|\bAFT[A-Z0-9]+\b/i.test(ua)) return 'tv';
    if(/Kindle|Kobo|PocketBook|\bNOOK\b|BOOX|Tolino|armv7l like Android/i.test(ua)&&!/Silk|KF[A-Z]{2,}/.test(ua)) return 'eink';
    // Newer browsers say that the screen has no colour or redraws slowly.
    try{ if(matchMedia('(update: slow)').matches||matchMedia('(monochrome)').matches) return 'eink'; }catch(e){}
    return 'normal';
  }
  function choice(){ try{ var v=localStorage.getItem(KEY); return v==='eink'||v==='tv'||v==='normal'?v:'auto'; }catch(e){ return 'auto'; } }
  var mode='normal', moving=false, oldView=null;
  function apply(){
    mode=choice(); if(mode==='auto') mode=guess();
    root.classList.toggle('scb-eink',mode==='eink');
    root.classList.toggle('scb-tv',mode==='tv');
    // A TV seen from the sofa: draw as if the screen were 1280 wide, where the browser allows it.
    var v=document.querySelector('meta[name=viewport]');
    if(v){ if(oldView===null) oldView=v.content; v.content=mode==='tv'&&screen.width>1400?'width=1280':oldView; }
    setTimeout(function(){ root.classList.toggle('scb-tv-wide',mode==='tv'&&innerWidth>1400); },60);
    if(mode==='tv') root.classList.add('scb-moving');
    moving=root.classList.contains('scb-moving')&&mode==='tv';
    if(!moving) root.classList.remove('scb-moving');
  }
  window.scbScreenChoice=choice;
  window.scbSetScreen=function(v){ try{ if(v==='auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY,v); }catch(e){} apply(); };
  apply();

  // -- Spacing between items -----------------------------------------------------
  // Browsers from before 2020 ignore "gap" in a flex row, so buttons touch. Give the items a margin
  // instead. The rules go in front of every stylesheet, so a margin the app sets itself still wins.
  function flexGapWorks(){
    var box=document.createElement('div'); box.style.cssText='display:flex;flex-direction:column;row-gap:1px;position:absolute';
    box.appendChild(document.createElement('i')); box.appendChild(document.createElement('i'));
    document.body.appendChild(box); var ok=box.scrollHeight===1; box.remove(); return ok;
  }
  var gapSheet=null, gapDone=[];
  function gapRules(rules,media){
    for(var i=0;i<rules.length;i++){
      var r=rules[i];
      if(r.type===4){ gapRules(r.cssRules,media.concat(r.media.mediaText)); continue; }
      if(r.type!==1||!/flex/.test(r.style.display)) continue;
      var gap=(r.style.getPropertyValue('column-gap')||r.style.getPropertyValue('gap')).trim();
      if(!gap||gap==='normal'||/^0(px)?$/.test(gap)||/::/.test(r.selectorText)) continue;
      var down=/column/.test(r.style.flexDirection), wrap=/^wrap/.test(r.style.flexWrap);
      var sel=r.selectorText.split(/,(?![^(]*\))/).map(function(x){ return x.trim()+(wrap?'>*':'>*+*'); }).join(',');
      var css=sel+(wrap?'{margin-inline-end:'+gap+';margin-bottom:'+gap+'}':down?'{margin-top:'+gap+'}':'{margin-inline-start:'+gap+'}');
      media.forEach(function(m){ css='@media '+m+'{'+css+'}'; });
      try{ gapSheet.insertRule(css,gapSheet.cssRules.length); }catch(e){}
    }
  }
  function fillGaps(){
    if(!gapSheet){ var st=document.createElement('style'); document.head.insertBefore(st,document.head.firstChild); gapSheet=st.sheet; }
    for(var i=0;i<document.styleSheets.length;i++){
      var sh=document.styleSheets[i]; if(sh===gapSheet||gapDone.indexOf(sh)>=0) continue;
      try{ gapRules(sh.cssRules,[]); gapDone.push(sh); }catch(e){}
    }
  }
  window.addEventListener('load',function(){
    if(flexGapWorks()) return;
    fillGaps(); setTimeout(fillGaps,3000); // some stylesheets arrive after the page
  });

  // -- Too old for the app -------------------------------------------------------
  window.addEventListener('load',function(){
    if(typeof window.launch==='function'&&typeof window.registerOrUpdate==='function'&&window.crypto&&crypto.subtle) return;
    if(typeof window.launch==='function'&&!window.isSecureContext) return;
    root.classList.remove('booting','guest');
    var box=document.createElement('div'); box.id='scb-old-browser'; box.setAttribute('role','alert');
    var h=document.createElement('h1'); h.textContent='This browser is too old for SoCloudyBro';
    var p=document.createElement('p'); p.textContent='Update this device, or open SoCloudyBro on a phone or computer. If you use a good browser, reload the page.';
    box.appendChild(h); box.appendChild(p); document.body.appendChild(box);
  });

  // -- Moving with arrow keys, a remote or a controller --------------------------
  var CAN='a[href],button,input,select,textarea,[tabindex],[data-act],[role=button],[onclick],summary,video[controls],.msg-row[data-msg-id]';
  function topLayer(){
    var best=null, z=-1, all=document.querySelectorAll('.overlay.visible,#scb-old-browser,#ctx-menu,#gif-picker.visible,[role=dialog].visible,[role=menu]:not([hidden])');
    for(var i=0;i<all.length;i++){
      var r=all[i].getBoundingClientRect(); if(!r.width||!r.height) continue;
      var n=parseInt(getComputedStyle(all[i]).zIndex,10)||0; if(n>=z){ z=n; best=all[i]; }
    }
    return best||document.body;
  }
  function scroller(el){
    for(var e=el;e&&e!==document.body&&e.nodeType===1;e=e.parentElement){
      if(e.scrollHeight>e.clientHeight+4&&/auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
    }
    return null;
  }
  // On screen and not covered, or only scrolled out of sight inside its list.
  function reachable(el,r){
    if(r.width<4||r.height<4||el.disabled||el.type==='hidden') return false;
    var s=getComputedStyle(el); if(s.visibility==='hidden'||s.display==='none'||s.pointerEvents==='none'||+s.opacity===0&&el.type!=='checkbox'&&el.type!=='radio') return false;
    var x=r.left+r.width/2, y=r.top+r.height/2, box=scroller(el.parentElement);
    if(box){ var b=box.getBoundingClientRect(); if(y<b.top||y>b.bottom||y<0||y>innerHeight) return x>=b.left&&x<=b.right&&b.height>4; }
    if(x<0||y<0||x>innerWidth||y>innerHeight) return !box&&x>=0&&x<=innerWidth&&document.scrollingElement.scrollHeight>innerHeight+4;
    var hit=document.elementFromPoint(x,y);
    return !!hit&&(hit===el||el.contains(hit)||hit.contains(el)&&hit.parentElement===el.parentElement||!!(hit.closest&&hit.closest('label')&&hit.closest('label').contains(el)));
  }
  function spots(){
    var from=topLayer(), out=[], all=from.getElementsByTagName('*');
    for(var i=0;i<all.length;i++){
      var el=all[i];
      if(!(el.matches(CAN)||el.onclick)||el.getAttribute('tabindex')==='-1'&&!el.onclick&&!el.dataset.act&&!el.dataset.scbSpot) continue;
      if(el===from||el.classList.contains('modal')||el.classList.contains('overlay')) continue;
      var r=el.getBoundingClientRect();
      // A switch hides its real checkbox: use the switch's own box.
      if((el.type==='checkbox'||el.type==='radio')&&el.parentElement&&el.parentElement.tagName==='LABEL') r=el.parentElement.getBoundingClientRect();
      if(r.width&&r.height&&reachable(el,r)) out.push({el:el,r:r});
    }
    return out;
  }
  function here(){ var a=document.activeElement; return a&&a!==document.body&&a!==root&&topLayer().contains(a)&&a.getBoundingClientRect().width?a:null; }
  function go(el){
    if(el.tabIndex<0&&!el.hasAttribute('tabindex')){ el.setAttribute('tabindex','-1'); el.dataset.scbSpot='1'; }
    el.focus({preventScroll:true});
    try{ el.scrollIntoView({block:'nearest',inline:'nearest'}); }catch(e){ el.scrollIntoView(false); }
  }
  function first(list){
    var best=null, score=1e9;
    for(var i=0;i<list.length;i++){ var r=list[i].r, s=Math.max(0,r.top)*2+Math.max(0,r.left)+(r.top<0?1e5:0)+(/close/i.test(list[i].el.className)?500:0); if(s<score){ score=s; best=list[i].el; } }
    return best;
  }
  function move(dir){
    var list=spots(), now=here(); if(!list.length) return false;
    if(!now){ go(first(list)); return true; }
    var label=now.parentElement&&now.parentElement.tagName==='LABEL'&&/checkbox|radio/.test(now.type), a=(label?now.parentElement:now).getBoundingClientRect(), best=null, low=1e9;
    var side=dir==='left'||dir==='right', fwd=dir==='right'||dir==='down';
    for(var i=0;i<list.length;i++){
      var el=list[i].el, b=list[i].r; if(el===now) continue;
      var a0=side?a.left:a.top, a1=side?a.right:a.bottom, b0=side?b.left:b.top, b1=side?b.right:b.bottom;
      var mid=(b0+b1)/2-(a0+a1)/2; if(fwd?mid<=2:mid>=-2) continue;
      var inside=now.contains(el)||el.contains(now);
      var gap=Math.max(0,fwd?b0-a1:a0-b1);
      if(!inside&&gap===0&&(fwd?b0<a0+2:b1>a1-2)) continue;       // beside it, not in this direction
      var c0=side?a.top:a.left, c1=side?a.bottom:a.right, d0=side?b.top:b.left, d1=side?b.bottom:b.right;
      var off=Math.max(0,d0-c1,c0-d1), skew=Math.abs((d0+d1)/2-(c0+c1)/2);
      if(side&&off>0&&off>gap) continue;                          // left and right stay on the same line
      var s=gap+off*3+skew*0.2+(inside?40:0);
      if(s<low){ low=s; best=el; }
    }
    if(best){ go(best); return true; }
    var sc=scroller(now)||document.scrollingElement; if(sc&&!side) sc.scrollTop+=fwd?120:-120;
    return !side;
  }
  function typing(el){ return !!el&&(el.tagName==='TEXTAREA'||el.isContentEditable||el.tagName==='INPUT'&&!/checkbox|radio|button|submit|range|color|file/.test(el.type)); }
  // Inside a text box the arrows move the cursor until it reaches the end.
  function keepsArrow(el,dir){
    if(!typing(el)) return false;
    var v=el.value===undefined?el.textContent:el.value, at; if(!v) return false;
    try{ at=el.selectionStart; }catch(e){}
    if(at===null||at===undefined) return dir==='left'||dir==='right';
    if(dir==='left') return at>0; if(dir==='right') return el.selectionEnd<v.length;
    return el.tagName==='TEXTAREA'&&(dir==='up'?v.lastIndexOf('\n',at-1)>=0&&at>0:v.indexOf('\n',at)>=0);
  }
  // Lists and sliders change with left and right, so that up and down can leave them.
  function turn(el,dir){
    if(dir!=='left'&&dir!=='right') return false;
    var d=dir==='right'?1:-1;
    if(el.tagName==='SELECT'){ var i=el.selectedIndex+d; if(i<0||i>=el.options.length) return false; el.selectedIndex=i; }
    else if(el.tagName==='INPUT'&&el.type==='range'){ var was=el.value; if(d>0) el.stepUp(); else el.stepDown(); if(el.value===was) return false; }
    else return false;
    el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
    return true;
  }
  function press(el){
    if(!el){ move('down'); return; }
    if(typing(el)){ el.focus(); el.click(); return; }
    if(el.tagName==='SELECT'){ try{ el.showPicker(); }catch(e){} return; }
    // A remote has no right button, so choosing a message opens what right-click would.
    if(el.matches('.msg-row')) menu(el); else el.click();
  }
  function menu(el){
    if(!el) return;
    var b=el.querySelector('.bubble')||el, r=b.getBoundingClientRect();
    b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+Math.min(40,r.width/2),clientY:r.top+r.height/2}));
  }
  function back(){
    var a=document.activeElement, layer=topLayer();
    if(typing(a)&&layer===document.body){ a.blur(); return true; }
    if(layer.id==='ctx-menu'){ window.hideCtxMenu(); return true; }
    if(layer.id==='gif-picker'){ layer.classList.remove('visible'); return true; }
    if(layer!==document.body){
      if(typing(a)) a.blur();
      (document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true,cancelable:true}));
      return true;
    }
    var ids=['chat-back-btn','home-back-btn'];
    for(var i=0;i<ids.length;i++){ var b=document.getElementById(ids[i]); if(b&&b.getBoundingClientRect().width){ b.click(); return true; } }
    return false;
  }
  var DIRS={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}, CODES={37:'left',38:'up',39:'right',40:'down'};
  window.addEventListener('keydown',function(e){
    if(!moving||e.defaultPrevented||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey) return;
    var dir=DIRS[e.key]||(!e.key||e.key==='Unidentified'?CODES[e.keyCode]:null), a=document.activeElement;
    if(dir){
      if(keepsArrow(a,dir)) return;
      e.preventDefault(); if(here()&&turn(a,dir)) return;
      move(dir); return;
    }
    // Back: LG sends 461, Samsung 10009, others GoBack.
    if(e.key==='GoBack'||e.key==='BrowserBack'||e.keyCode===461||e.keyCode===10009){ if(back()) e.preventDefault(); return; }
    if(e.key==='Enter'&&a&&a!==document.body&&!typing(a)&&!/^(BUTTON|A|INPUT|SUMMARY)$/.test(a.tagName)){ e.preventDefault(); press(a); }
  });
  // A mouse or finger puts the highlight away until the next arrow.
  window.addEventListener('keydown',function(e){ if(moving&&(DIRS[e.key]||CODES[e.keyCode])) root.classList.add('scb-moving'); },true);
  window.addEventListener('pointerdown',function(){ root.classList.remove('scb-moving'); },true);

  // -- Controllers ---------------------------------------------------------------
  // A console's own browser already turns its controller into a pointer. Reading it here too would press
  // everything twice, so there this only runs if the browser agrees to hand the controller over.
  var mayRead=!CONSOLE;
  try{ if('gamepadInputEmulation' in navigator){ navigator.gamepadInputEmulation='gamepad'; mayRead=navigator.gamepadInputEmulation==='gamepad'; } }catch(e){}
  var held={}, running=false;
  function pulse(name,on,now,act,repeat){
    var h=held[name];
    if(!on){ delete held[name]; return; }
    if(h===undefined){ held[name]=now+420; act(); }
    else if(repeat&&now>=h){ held[name]=now+130; act(); }
  }
  function step(dir){ var a=here(); if(a&&turn(a,dir)) return; move(dir); }
  function read(){
    var pads=navigator.getGamepads?navigator.getGamepads():[], any=false, now=performance.now();
    for(var i=0;i<pads.length;i++){
      var p=pads[i]; if(!p||!p.connected||p.mapping!=='standard') continue; any=true;
      var b=p.buttons, x=p.axes[0]||0, y=p.axes[1]||0, on=function(n){ return !!(b[n]&&b[n].pressed); };
      var tilt=Math.abs(x)>0.55||Math.abs(y)>0.55, flat=Math.abs(x)>Math.abs(y);
      var ways={up:on(12)||tilt&&!flat&&y<0,down:on(13)||tilt&&!flat&&y>0,left:on(14)||tilt&&flat&&x<0,right:on(15)||tilt&&flat&&x>0};
      var used=ways.up||ways.down||ways.left||ways.right||on(0)||on(1);
      if(used){ moving=true; root.classList.add('scb-moving'); }
      ['up','down','left','right'].forEach(function(d){ pulse(i+d,ways[d],now,function(){ step(d); },true); });
      pulse(i+'a',on(0),now,function(){ press(here()); });
      pulse(i+'b',on(1),now,back);
      pulse(i+'x',on(2),now,function(){ menu(here()); });
      var ry=p.axes[3]||0; if(Math.abs(ry)>0.2){ var s=scroller(here())||document.scrollingElement; if(s) s.scrollTop+=ry*18; }
    }
    if(any&&!document.hidden) requestAnimationFrame(read); else { running=false; held={}; }
  }
  function start(){ if(!running&&mayRead&&!document.hidden&&navigator.getGamepads){ running=true; requestAnimationFrame(read); } }
  window.addEventListener('gamepadconnected',start);
  document.addEventListener('visibilitychange',function(){ if(!document.hidden) start(); });
})();
