// Admin → Testing: live health, break-it switches, "Log in as".
// Run: node scripts/local-test/testing-extras.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), ctx=await b.newContext({viewport:{width:1280,height:800}}), p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u2015',claims:{number:'2015'}}))+'.y'); me={number:ADMIN_NUMBER,name:'Owner'}; });
const ev=(f,a)=>p.evaluate(f,a);

console.log('health');
await p.route('**/health',r=>r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({ok:true,version:'v-test',backupCodes:true,enforce2fa:false,blacklistV2:true,serviceAccount:true,project:true})}));
await p.evaluate(()=>__fake.seed({'/admin_site/html':'<html></html>'}));
let h=await ev(async()=>(await _fetchHealth()).map(r=>r.name+'|'+r.pass+'|'+!!r.warn+'|'+r.detail));
ok(h.some(x=>/^This page is the newest build\|true/.test(x)),'this page matches what the site serves');
ok(h.some(x=>/Worker version\|true\|false\|v-test/.test(x)),'Worker version shows');
ok(h.some(x=>/2FA enforced\|true\|true\|ENFORCE_2FA is off/.test(x)),'ENFORCE_2FA off is flagged as a warning');
ok(h.some(x=>/ban matching v2\|true\|false\|BLACKLIST_V2 is on/.test(x)),'BLACKLIST_V2 on is shown');
await p.unroute('**/health'); await p.route('**/health',r=>r.fulfill({status:404,body:'Not Found',headers:{'access-control-allow-origin':'*'}}));
h=await ev(async()=>(await _fetchHealth()).map(r=>r.name+'|'+r.pass+'|'+!!r.warn+'|'+r.detail));
ok(h.some(x=>/Worker version\|true\|true\|.*older build/.test(x)),'an older Worker with no /health is called out');

console.log('break it');
ok(await ev(()=>{ try{ setBreak('offline',true); return 'no'; }catch(e){ return e.message; } })==='Turn on Experimental mode first.','switches need Experimental mode');
await ev(()=>setExperimentalMode(true));
await ev(()=>setBreak('offline',true));
ok(await ev(async()=>{ try{ await fetch('/SoCloudyBro.html'); return false; }catch(e){ return /simulated offline/.test(e.message); } }),'offline: requests fail');
ok(await ev(()=>!!document.getElementById('scb-break-strip')&&/offline/.test(document.getElementById('scb-break-strip').textContent)),'a red strip says what is simulated');
await ev(()=>setBreak('offline',false));
ok(await ev(async()=>(await fetch('/SoCloudyBro.html')).ok)&&await ev(()=>!document.getElementById('scb-break-strip')),'turned off: requests work and the strip goes');
await ev(()=>setBreak('workerDown',true));
ok(await ev(async()=>{ try{ await fetch(MINT_TOKEN_ENDPOINT,{method:'POST'}); return false; }catch(e){ return /Worker outage/.test(e.message); } }),'Worker outage: only Worker calls fail');
ok(await ev(async()=>(await fetch('/SoCloudyBro.html')).ok),'…the page itself still loads');
await ev(()=>setBreak('workerDown',false));
await ev(()=>setBreak('slow',true));
const ms=await ev(async()=>{ const t=Date.now(); await fetch('/SoCloudyBro.html'); return Date.now()-t; });
ok(ms>=3800,'slow: a request takes 4s+ ('+ms+'ms)'); await ev(()=>setBreak('slow',false));
await ev(()=>setBreak('dbDenied',true));
const den=await ev(async()=>{ const r=[]; for(const f of [()=>fbdb.ref('x/y').set(1),()=>fbdb.ref('x').child('z').update({a:1}),()=>fbdb.ref().update({'q':1})]){ try{ await f(); r.push('wrote'); }catch(e){ r.push(e.code); } } return r; });
ok(den.every(x=>x==='PERMISSION_DENIED'),'database denied: set, child update and root update are all refused ('+den+')');
ok(await ev(async()=>{ const v=await fbdb.ref('admin_site/html').get(); return v.exists(); }),'…reads still work');
await ev(()=>setBreak('dbDenied',false));
ok(await ev(async()=>{ try{ await fbdb.ref('x/y').set(2); return true; }catch(e){ return false; } }),'turned off: writes work again');

console.log('log in as');
await ev(()=>{ localStorage.setItem('scb_test_pw',JSON.stringify({9000:'pw-9000'})); window.__clip=null; Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__clip=t;return Promise.resolve();}},configurable:true}); window.open=()=>null; });
await ev(()=>testLoginAs(9000)); await p.waitForTimeout(200);
ok(await ev(()=>window.__clip)==='9000\npw-9000','Log in as copies the number and password');
await ev(()=>testLoginAs(9001)); await p.waitForTimeout(200);
ok(await ev(()=>window.__clip)==='9000\npw-9000','an account made elsewhere copies nothing (no password saved)');
ok(errs.length===0,'no page errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?'FAILED':'ok'); process.exit(failed?1:0);
})();
