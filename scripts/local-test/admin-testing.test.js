// Admin → Testing tab: opens, quick checks run, commands work, checklist saves, report copies.
// Run: node scripts/local-test/admin-testing.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), ctx=await b.newContext({viewport:{width:1280,height:800}}), p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'); me={number:ADMIN_NUMBER,name:'Owner',totpEnabled:false}; openAdminDashboard(); });
await p.waitForTimeout(500);
ok(await p.evaluate(()=>!!document.querySelector('.admin-dash-tab[data-tab=testing]')&&document.querySelector('.admin-dash-tab[data-tab=testing]').dataset.allowed==='1'),'the Testing tab shows for the owner');
await p.evaluate(()=>switchAdminTab('testing')); await p.waitForTimeout(300);
ok(await p.evaluate(()=>/Quick checks/.test(document.getElementById('admin-dashboard-body').textContent)),'the tab opens');
await p.screenshot({path:(process.argv[2]||'/tmp')+'/testing-tab.png'});

await p.evaluate(()=>{ [...document.querySelectorAll('#admin-dashboard-body button')].find(x=>/Run quick checks/.test(x.textContent)).click(); });
await p.waitForTimeout(3500);
const q=await p.evaluate(()=>({rows:document.querySelectorAll('#admin-dashboard-body .scb-test-row').length,text:document.getElementById('admin-dashboard-body').textContent}));
ok(await p.evaluate(()=>['Friends list','Stream and video call rules','Holiday looks','3D avatar builds'].every(n=>_testResults.some(r=>r.name.startsWith(n)&&r.pass))),'quick checks cover the new features'+await p.evaluate(()=>' '+JSON.stringify(_testResults.filter(r=>!r.pass))));
ok(q.rows>=14&&/Message encryption round-trip/.test(q.text),'quick checks list their results ('+q.rows+' rows)');
ok(/Backup code maker and hash/.test(q.text)&&!/❌[^\n]*Backup code/.test(q.text),'backup code check does not fail');

const run=async c=>p.evaluate(async c=>{ const o=document.createElement('pre'); await _runTestCommand(c,o); return o.textContent; },c);
ok(/whoami/.test(await run('help')),'help lists commands');
ok(/Account: #/.test(await run('whoami')),'whoami shows the account');
ok(/Unknown command/.test(await run('rm -rf')),'an unknown command is refused');
ok(/^> new-backup-codes\n([A-Z2-9]{4}-[A-Z2-9]{4}\n?){10}$/.test(await run('new-backup-codes')),'new-backup-codes previews 10 codes');
const before=await p.evaluate(()=>{ localStorage.setItem('cc_ratelimit_x','1'); return 1; });
ok(/Cleared 1/.test(await run('clear-lockout')),'clear-lockout clears only lockout counters');
ok(/Use: theme/.test(await run('theme blue')),'theme refuses a bad value');

console.log('checklist');
await p.evaluate(()=>switchAdminTab('testing')); await p.waitForTimeout(200);
await p.click('.scb-test-state'); 
let st=await p.evaluate(()=>JSON.parse(localStorage.getItem('scb_testing_'+me.number)));
ok(Object.values(st)[0]==='pass','first tap marks Pass and saves');
await p.click('.scb-test-state');
st=await p.evaluate(()=>JSON.parse(localStorage.getItem('scb_testing_'+me.number)));
ok(Object.values(st)[0]==='fail','second tap marks Fail');
await p.evaluate(()=>{ window.__clip=null; Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>{window.__clip=t;return Promise.resolve();}},configurable:true}); });
await p.evaluate(()=>[...document.querySelectorAll('#admin-dashboard-body button')].find(x=>/Copy report/.test(x.textContent)).click()); await p.waitForTimeout(200);
const rep=await p.evaluate(()=>window.__clip);
ok(rep&&/FAIL/.test(rep)&&/Two-factor and backup codes/.test(rep),'Copy report includes the checklist with the Fail');
await p.evaluate(()=>[...document.querySelectorAll('#admin-dashboard-body code')][0].nextSibling.click()); await p.waitForTimeout(200);
ok(await p.evaluate(()=>/full-check/.test(window.__clip)),'a shell command copies');

console.log('permissions');
await p.evaluate(()=>{ me={number:'5555',name:'User'}; openAdminDashboard&&0; });
ok(await p.evaluate(()=>{ switchAdminTab('testing'); return /permission/.test(document.getElementById('admin-dashboard-body').textContent); }),'a normal account is refused');
ok(errs.length===0,'no page errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?'FAILED':'ok'); process.exit(failed?1:0);
})();
