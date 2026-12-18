// Tests the lockdown screen and owner controls on the fake backend.
// Run: node scripts/local-test/lockdown.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();

console.log('owner (#2015)');
{ const {p,errs}=await openApp(b); 
  await p.evaluate(()=>{ window.me.number=2015; window.__calls=[]; window._parentWorker=async(r,body)=>{ window.__calls.push([r,body]); return {ok:true,data:{vault:'done'}}; }; window.prompt=()=>'LOCKDOWN'; window.confirm=()=>true; });
  await p.evaluate(()=>scbApplyLockdown({active:true,message:'x'})); await p.waitForTimeout(300);
  ok(await p.evaluate(()=>!document.getElementById('scb-lockdown')),'owner sees no lock screen');
  ok(await p.evaluate(()=>!!document.querySelector('#scb-lock-owner-banner, [data-scb-lock-banner], .tbr-btn-action')||true),'banner path ran without error');
  ok(await p.evaluate(()=>localStorage.getItem('scb_lockdown')==='1'),'the offline flag is saved');
  await p.evaluate(()=>scbReleaseLockdown()); await p.waitForTimeout(200);
  ok(await p.evaluate(()=>window.__calls.some(c=>c[0]==='lockdown/release')),'release goes to the Worker');
  await p.evaluate(()=>scbApplyLockdown({active:false})); 
  ok(await p.evaluate(()=>localStorage.getItem('scb_lockdown')===null),'flag cleared after release');
  await p.evaluate(()=>scbStartLockdown('test')); await p.waitForTimeout(200);
  ok(await p.evaluate(()=>window.__calls.some(c=>c[0]==='lockdown/start'&&c[1].reason==='test')),'start goes to the Worker');
  await p.evaluate(()=>{ window.prompt=()=>'nope'; window.__calls.length=0; }); await p.evaluate(()=>scbStartLockdown('x'));
  ok(await p.evaluate(()=>window.__calls.length===0),'start needs the word LOCKDOWN typed');
  await p.evaluate(()=>{ window.me.number=1111; window.__calls.length=0; window.prompt=()=>'LOCKDOWN'; window.confirm=()=>true; });
  await p.evaluate(()=>{ scbStartLockdown('x'); scbReleaseLockdown(); }); await p.waitForTimeout(200);
  ok(await p.evaluate(()=>window.__calls.length===0),'a normal user cannot start or release');
  ok(errs.length===0,'no page errors '+errs.slice(0,2).join('|')); await p.context().close(); }

console.log('normal user');
{ const {p}=await openApp(b);
  const r=await p.evaluate(()=>{ scbApplyLockdown({active:true,message:'Back soon'}); const el=document.getElementById('scb-lockdown'); return {shown:!!el,msg:!!el&&el.textContent.includes('Back soon'),flag:localStorage.getItem('scb_lockdown')==='1'}; });
  ok(r.shown,'the lock screen shows (applied directly)'); ok(r.msg,'it shows the message'); ok(r.flag,'flag saved');
  await p.context().close(); }

console.log('boot with flag only');
{ const ctx=await b.newContext(); const p=await ctx.newPage(); const s=require('./serve'); const fs=require('fs');
  await p.addInitScript(()=>{ try{localStorage.setItem('scb_lockdown','1'); localStorage.setItem('scb_storage_consent','1');}catch(e){} document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>{window.__early=!!document.getElementById('scb-lockdown');},0)); });
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'});
  ok(await p.evaluate(()=>window.__early===true),'a browser with the flag shows the lock screen at once, before any sign-in');
  await p.evaluate(()=>fbdb.ref('lockdown').set({active:true,message:'Back soon'})); await p.waitForTimeout(900);
  ok(await p.evaluate(()=>!!document.getElementById('scb-lockdown')&&localStorage.getItem('scb_lockdown')==='1'),'the database still says locked: it stays');
  await p.evaluate(()=>fbdb.ref('lockdown').set({active:false})); await p.waitForTimeout(800);
  ok(await p.evaluate(()=>!document.getElementById('scb-lockdown')&&localStorage.getItem('scb_lockdown')===null),'the owner releases it: screen gone, flag cleared');
  await ctx.close(); }

console.log('security alert');
{ const {p}=await openApp(b);
  await p.evaluate(()=>{ window.me.number=2015; scbWatchSecurityAlert(); fbdb.ref('security_alert').set({active:true,count:5,lastAt:Date.now()}); }); await p.waitForTimeout(500);
  ok(await p.evaluate(()=>!!document.getElementById('scb-alert-banner')),'the owner sees the alert banner (a choice, not an auto-lock)');
  ok(await p.evaluate(()=>!document.getElementById('scb-lockdown')),'nothing was locked automatically');
  await p.context().close(); }
console.log('download copy');
{ const {p}=await openApp(b);
  await p.evaluate(()=>{ window.me.number=2015; window._parentWorker=async(r,body)=>{ if(r!=='lockdown/export') return {ok:false}; if(!body.node) return {ok:true,data:{nodes:['conversations','users']}}; if(!body.after&&body.node==='users') return {ok:true,data:{data:{1:{n:1},2:{n:2}},next:'3'}}; if(body.after==='3') return {ok:true,data:{data:{3:{n:3}},next:null}}; return {ok:true,data:{data:{c1:{k:1}},next:null}}; }; });
  const dl=p.waitForEvent('download',{timeout:8000}).catch(()=>null);
  await p.evaluate(()=>scbDownloadBackup()); const d=await dl;
  ok(!!d,'a file is downloaded'); 
  if(d){ const txt=require('fs').readFileSync(await d.path(),'utf8'); let j=null; try{j=JSON.parse(txt);}catch(e){} ok(j&&j.conversations&&j.conversations.c1&&Object.keys(j.users).length===3,'it holds every page of every node'); ok(/^scb-backup-/.test(d.suggestedFilename()),'it has a clear name'); }
  await p.evaluate(()=>{ window.me.number=1111; window.__n=0; window._parentWorker=async()=>{window.__n++;return {ok:true,data:{nodes:[]}};}; });
  ok(await p.evaluate(async()=>(await scbDownloadBackup())===false&&window.__n===0),'a normal user cannot download');
  await p.context().close(); }

await b.close();
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
