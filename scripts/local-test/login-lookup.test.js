// Client side of EMAIL_DOB_PLAN.md step 1: finding an account by email works from the public list as before,
// and falls back to the Worker's /login-lookup when the email is not in the list. Failure means "not found".
// Run: node scripts/local-test/login-lookup.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
const r=await p.evaluate(async()=>{
  const out={}; const real=window.fetch; let calls=0, mode='hit';
  window.fetch=async(u,i)=>{ if(String(u).includes('login-lookup')){ calls++; if(mode==='fail') throw new Error('offline'); if(mode==='429') return new Response('{}',{status:429}); return new Response(JSON.stringify({ok:true,number:mode==='hit'?2222:null}),{status:200}); } return real(u,i); };
  const users=[{number:1111,email:'Ann@Example.com'},{number:2222}];
  out.local=(await scbFindUserByEmail(users,'ann@example.com')||{}).number; out.localCalls=calls;
  out.viaWorker=(await scbFindUserByEmail(users,'bob@example.com')||{}).number; out.workerCalls=calls;
  mode='none'; out.unknown=await scbFindUserByEmail(users,'x@example.com');
  mode='fail'; out.offline=await scbFindUserByEmail(users,'bob@example.com');
  mode='429'; out.limited=await scbFindUserByEmail(users,'bob@example.com');
  out.blank=await scbFindUserByEmail(users,'   ');
  return out;
});
ok(r.local===1111&&r.localCalls===0,'an email in the list is found without calling the Worker');
ok(r.viaWorker===2222&&r.workerCalls===1,'an email missing from the list is found through the Worker');
ok(!r.unknown,'an unknown email is not found');
ok(!r.offline,'a Worker failure means not found, never an error');
ok(!r.limited,'a rate-limited answer means not found');
ok(!r.blank,'a blank email is not looked up');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
