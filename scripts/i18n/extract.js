// Dev tool: collects every English string a person can see, so translations can be written and checked.
// Usage: node scripts/i18n/extract.js    -> writes i18n/_source.json
const {chromium}=require('playwright'); const s=require('../local-test/serve'); const fs=require('fs'), path=require('path');
const ROOT=path.join(__dirname,'..','..');
const SKIP='script,style,noscript,textarea,code,pre,svg,[translate="no"],.notranslate,#privacy-modal .modal-body,#tos-modal .modal-body,#accessibility-modal .modal-body,#scb-rules-modal .modal-body,#security-disclosure-modal .modal-body,[id^="pp-lang-"],.legal-doc';
(async()=>{
  const b=await chromium.launch(); const ctx=await b.newContext({viewport:{width:1280,height:800}}); const p=await ctx.newPage();
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); }catch(e){} });
  await s.install(p,{'firebase-app-compat':fs.readFileSync(path.join(ROOT,'scripts/local-test/fake-firebase.js'),'utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2500);
  const dom=await p.evaluate(SKIP=>{
    const norm=x=>x.replace(/\s+/g,' ').trim(); const text=new Set(), attrs=new Set(), modal=new Set();
    const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT); let n;
    while(n=w.nextNode()){ const el=n.parentElement; if(!el||el.closest(SKIP)) continue; const v=norm(n.nodeValue); if(v.length<2||!/\p{L}/u.test(v)) continue; text.add(v); if(el.closest('.overlay')) modal.add(v); }
    document.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach(el=>{ if(el.closest(SKIP)) return; ['placeholder','title','aria-label','alt'].forEach(a=>{ const v=el.getAttribute(a); if(v){ const t=norm(v); if(t.length>1&&/\p{L}/u.test(t)) attrs.add(t); } }); });
    return {text:[...text],attrs:[...attrs],modal:[...modal]};
  },SKIP);
  await b.close();
  // Strings written in code (toasts, errors, labels): literal arguments only.
  const js=new Set(); const walk=d=>fs.readdirSync(d,{withFileTypes:true}).forEach(f=>{ const q=path.join(d,f.name); if(f.isDirectory()) walk(q); else if(f.name.endsWith('.js')) scan(fs.readFileSync(q,'utf8')); });
  const lit=/(?:'((?:[^'\\\n]|\\.){3,})'|"((?:[^"\\\n]|\\.){3,})")/;
  function scan(src){
    const rx=[/showToast\(\s*('(?:[^'\\\n]|\\.)+'|"(?:[^"\\\n]|\\.)+")(?:\s*,\s*('(?:[^'\\\n]|\\.)+'|"(?:[^"\\\n]|\\.)+"))?/g,/scbErr\(\s*'[A-Z0-9-]+'\s*,\s*('(?:[^'\\\n]|\\.)+'|"(?:[^"\\\n]|\\.)+")/g,/textContent\s*=\s*('(?:[^'\\\n]|\\.)+'|"(?:[^"\\\n]|\\.)+")/g];
    rx.forEach(r=>{ let m; while(m=r.exec(src)) for(let i=1;i<m.length;i++) if(m[i]){ const v=m[i].slice(1,-1).replace(/\\'/g,"'").replace(/\\"/g,'"').replace(/\\n/g,' ').trim(); if(v.length>2&&/\p{L}/u.test(v)&&!/^[#.\[]/.test(v)&&!/^[a-z0-9_-]+$/.test(v)) js.add(v); } });
  }
  walk(path.join(ROOT,'js'));
  const all=[...new Set([...dom.text,...dom.attrs,...js])].sort((a,b)=>a.localeCompare(b));
  const out={_note:'English strings found by scripts/i18n/extract.js. Do not edit by hand.',counts:{page:dom.text.length,attributes:dom.attrs.length,modals:dom.modal.length,code:js.size,all:all.length},modal:dom.modal.sort(),page:dom.text.sort(),attributes:dom.attrs.sort(),code:[...js].sort(),all};
  fs.writeFileSync(path.join(ROOT,'i18n','_source.json'),JSON.stringify(out,null,1)); console.log(out.counts);
})();
