/* =============================================================================
   SITE-WIDE TRANSLATION  (loads last; see I18N_PLAN.md)

   Picking a language swaps the English text anywhere on the page for the text in
   /i18n/<code>.json ({ "English": "translation" }). It works on what is in the
   page, so toasts, errors and lists are covered without touching each call site.
   Text with no translation stays English.

   Never translated: messages people send, names, bios (see SKIP), and the
   bodies of the legal documents (they stay English as the governing text).
   ========================================================================== */
const SCB_LANGS = [
  {code:'en', name:'English',            dir:'ltr', tag:'en'},
  {code:'zh', name:'中文（简体）',          dir:'ltr', tag:'zh-Hans'},
  {code:'hi', name:'हिन्दी',               dir:'ltr', tag:'hi'},
  {code:'es', name:'Español',            dir:'ltr', tag:'es'},
  {code:'ar', name:'العربية',             dir:'rtl', tag:'ar'},
  {code:'fr', name:'Français',           dir:'ltr', tag:'fr'},
  {code:'bn', name:'বাংলা',               dir:'ltr', tag:'bn'},
  {code:'pt', name:'Português',          dir:'ltr', tag:'pt'},
  {code:'id', name:'Bahasa Indonesia',   dir:'ltr', tag:'id'},
  {code:'ur', name:'اردو',                dir:'rtl', tag:'ur'},
  {code:'ru', name:'Русский',            dir:'ltr', tag:'ru'},
  {code:'de', name:'Deutsch',            dir:'ltr', tag:'de'},
  {code:'ja', name:'日本語',               dir:'ltr', tag:'ja'},
  {code:'pcm',name:'Naijá (Pidgin)',     dir:'ltr', tag:'pcm'},
  {code:'arz',name:'مصرى (عامية)',        dir:'rtl', tag:'arz'},
  {code:'mr', name:'मराठी',                dir:'ltr', tag:'mr'},
  {code:'vi', name:'Tiếng Việt',         dir:'ltr', tag:'vi'},
  {code:'te', name:'తెలుగు',               dir:'ltr', tag:'te'},
  {code:'sw', name:'Kiswahili',          dir:'ltr', tag:'sw'},
  {code:'ha', name:'Hausa',              dir:'ltr', tag:'ha'}
];
(function scbI18nSite(){
  'use strict';
  const BY = {}; SCB_LANGS.forEach(l=>{ BY[l.code]=l; });
  // The picker and getLanguage() read the older I18N table; list every language there.
  try{ SCB_LANGS.forEach(l=>{ if(!I18N[l.code]) I18N[l.code]={_name:l.name}; }); }catch(e){}

  // Parts of the page that are never translated.
  const SKIP = [
    'script','style','noscript','textarea','code','pre','svg',
    '[translate="no"]','.notranslate','[contenteditable="true"]',
    // what people write or are called
    '.msg-body','.bubble','.msg-text','.msg-quote','.reply-preview','.quote-text',
    '.convo-name','.contact-name','.chat-name','.my-name','.sb-name','.sb-preview','.sb-last','.user-name','.member-name',
    '#chat-header-name','#chat-header-status',
    // legal documents: English is the governing text
    '#privacy-modal .modal-body','#tos-modal .modal-body','#accessibility-modal .modal-body',
    '#scb-rules-modal .modal-body','#security-disclosure-modal .modal-body',
    '[id^="pp-lang-"]','.legal-doc'
  ].join(',');

  const norm = s => s.replace(/\s+/g,' ').trim();
  // Emoji, arrows and bullets that sit before or after a label.
  const SYM = '[\\p{Extended_Pictographic}\\uFE0F\\u200D\\u2190-\\u21FF\\u2300-\\u23FF\\u25A0-\\u27BF\\u2900-\\u297F\\u2B00-\\u2BFF+●★☆]';
  const DECOR_LEAD = new RegExp('^(?:'+SYM+'\\s*)+','u');
  const DECOR_TAIL = new RegExp('(?:\\s*'+SYM+')+$','u');
  const ATTRS = ['placeholder','title','aria-label','alt'];
  let lang = 'en', cat = {exact:{}, pats:[]}, ready = false;
  const cache = {};                 // code -> compiled catalogue
  const missCache = new Map();      // English text with no translation (this language)
  const textRec = new WeakMap();    // text node -> {en, out}
  const attrRec = new WeakMap();    // element -> {attr: {en, out}}

  function compile(json){
    const exact = {}, pats = [];
    Object.keys(json).forEach(k=>{
      if(k.charAt(0)==='_') return;
      const v = json[k]; if(typeof v!=='string' || !v) return;
      if(/\{\d+\}/.test(k)){
        const re = new RegExp('^'+k.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replace(/\{\d+\}/g,'(.+?)')+'$');
        // Counts take digits only, so a message that happens to end "online" is left alone.
        if(/^\{0\} (unread|online|members)$/.test(k)) pats.push({re:new RegExp(re.source.replace('(.+?)','(\\d+)')), out:v});
        else pats.push({re, out:v});
      } else exact[norm(k)] = v;
    });
    return {exact, pats};
  }
  async function load(code){
    if(code==='en') return {exact:{}, pats:[]};
    if(cache[code]) return cache[code];
    try{
      const r = await fetch('/i18n/'+code+'.json');
      if(!r.ok) throw new Error('HTTP '+r.status);
      cache[code] = compile(await r.json());
    }catch(e){
      console.warn('Language file for "'+code+'" could not be loaded; staying in English.', e);
      cache[code] = {exact:{}, pats:[]};
    }
    return cache[code];
  }
  function lookup(en){
    if(lang==='en') return null;
    const key = norm(en); if(key.length<2) return null;
    const hit = cat.exact[key]; if(hit) return hit;
    if(missCache.has(key)) return null;
    const fill = text=>{
      for(const p of cat.pats){
        const m = text.match(p.re);
        if(m) return p.out.replace(/\{(\d+)\}/g,(_,i)=>m[+i+1]!==undefined?m[+i+1]:'');
      }
      return null;
    };
    const whole = fill(key);
    if(whole!==null) return whole;
    // "🗑 Delete", "Log In ↗": translate the words, keep the emoji or arrow around them.
    const pm = key.match(DECOR_LEAD), sm = key.match(DECOR_TAIL);
    if(pm || sm){
      const lead = pm ? pm[0] : '', tail = sm ? sm[0] : '';
      const core = key.slice(lead.length, key.length - tail.length);
      if(core.length>=2){ const t = cat.exact[core] || fill(core); if(t) return lead+t+tail; }
    }
    if(missCache.size>4000) missCache.clear();
    missCache.set(key,1); return null;
  }

  function skipped(el){ return !el || !!(el.closest && el.closest(SKIP)); }

  function doText(node){
    const el = node.parentElement; if(skipped(el)) return;
    const cur = node.nodeValue; let rec = textRec.get(node);
    if(!rec || cur!==rec.out) rec = {en:cur, out:cur};   // new English written by the app
    const tr = lookup(rec.en);
    let out = rec.en;
    if(tr){ const lead=rec.en.match(/^\s*/)[0], trail=rec.en.match(/\s*$/)[0]; out = lead+tr+trail; }
    rec.out = out; textRec.set(node, rec);
    if(cur!==out) node.nodeValue = out;
  }
  function doAttr(el, a){
    if(skipped(el)) return;
    const cur = el.getAttribute(a); if(cur==null) return;
    let recs = attrRec.get(el); if(!recs){ recs={}; attrRec.set(el,recs); }
    let rec = recs[a];
    if(!rec || cur!==rec.out) rec = {en:cur, out:cur};
    const tr = lookup(rec.en);
    const out = tr || rec.en;
    rec.out = out; recs[a] = rec;
    if(cur!==out) el.setAttribute(a, out);
  }
  function walk(root){
    if(!root) return;
    if(root.nodeType===3){ doText(root); return; }
    if(root.nodeType!==1) return;
    if(root.matches && root.matches('script,style,noscript')) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n; while((n=w.nextNode())) doText(n);
    const sel = ATTRS.map(a=>'['+a+']').join(',');
    if(root.matches(sel)) ATTRS.forEach(a=>doAttr(root,a));
    root.querySelectorAll(sel).forEach(el=>ATTRS.forEach(a=>{ if(el.hasAttribute(a)) doAttr(el,a); }));
  }

  // Watch for new or changed content, batch it, and apply without re-triggering.
  let queue = new Set(), scheduled = false, obs = null;
  function flush(){
    scheduled = false; if(!ready) { queue.clear(); return; }
    const items = Array.from(queue); queue.clear();
    if(obs) obs.disconnect();
    try{
      items.forEach(it=>{
        if(it.k==='t') doText(it.n);
        else if(it.k==='a') doAttr(it.n, it.a);
        else walk(it.n);
      });
    }catch(e){ console.warn('i18n pass failed', e); }
    if(obs) obs.observe(document.body, OBS_OPTS);
  }
  const OBS_OPTS = {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:ATTRS};
  function onMutations(recs){
    recs.forEach(r=>{
      if(r.type==='childList') r.addedNodes.forEach(n=>queue.add({k:'w', n}));
      else if(r.type==='characterData') queue.add({k:'t', n:r.target});
      else if(r.type==='attributes') queue.add({k:'a', n:r.target, a:r.attributeName});
    });
    if(!scheduled){ scheduled = true; requestAnimationFrame(flush); }
  }
  function startObserver(){
    if(obs || !document.body) return;
    obs = new MutationObserver(onMutations);
    obs.observe(document.body, OBS_OPTS);
  }

  function applyDirection(){
    const meta = BY[lang] || BY.en;
    document.documentElement.setAttribute('dir', meta.dir);
    document.documentElement.setAttribute('lang', meta.tag);
  }
  async function useLanguage(code){
    if(!BY[code]) code = 'en';
    ready = false; lang = code; missCache.clear();
    cat = await load(code);
    ready = true;
    if(obs) obs.disconnect();
    applyDirection();
    if(document.body) walk(document.body);     // for English this restores any translated text
    if(lang==='en'){ obs = null; queue.clear(); }   // nothing to watch in English
    else { startObserver(); if(obs) obs.observe(document.body, OBS_OPTS); }
  }

  // Translate a string built in code. {0}, {1}... are filled from the arguments.
  window.scbTr = function(en){
    const args = Array.prototype.slice.call(arguments,1);
    const tr = (lang!=='en' && cat.exact[norm(en)]) || en;
    return tr.replace(/\{(\d+)\}/g,(_,i)=>args[+i]!==undefined?args[+i]:'');
  };
  window.scbCurrentLanguage = function(){ return lang; };

  // Hook the existing picker and language apply.
  const origSet = window.setLanguage;
  window.setLanguage = async function(code){
    if(!BY[code]) code = 'en';
    await useLanguage(code);            // load first so the whole UI switches at once
    if(typeof origSet==='function') origSet(code);
    applyDirection();                   // the older applyLanguage() writes lang= too
  };
  const origApply = window.applyLanguage;
  window.applyLanguage = function(){
    if(typeof origApply==='function') origApply();
    applyDirection();
  };

  // On load, use the saved language.
  const saved = (function(){ try{ return localStorage.getItem('cc_language')||'en'; }catch(e){ return 'en'; } })();
  const boot = ()=>{ useLanguage(BY[saved]?saved:'en'); };
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
