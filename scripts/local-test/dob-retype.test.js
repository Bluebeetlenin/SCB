// Retyping an older date of birth after an under-age refusal blocks the device.
// Run: node scripts/local-test/dob-retype.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
const attempt=(dob,fresh)=>p.evaluate(async([dob,fresh])=>{
  if(fresh){ localStorage.removeItem('cc_dob_refused'); localStorage.removeItem('cc_age_blocked'); }
  window.__adds=0; const real=window.fetch;
  window.fetch=async(u,i)=>{ const x=String(u); if(x.includes('blacklist-add')){ __adds++; return new Response('{"ok":true}',{status:200}); } if(x.includes('blacklist-check')) return new Response('{"blocked":false}',{status:200}); return real(u,i); };
  window._warnIfBreachedPassword=async()=>true; _turnstileToken='t';
  const set=(id,v)=>{ document.getElementById(id).value=v; };
  set('setup-name','Test'); set('setup-email','kid@example.com'); set('setup-number','4321'); set('setup-password','longenough1'); set('setup-birthdate',dob);
  await submitSetup();
  return {adds:__adds,blocked:localStorage.getItem('cc_age_blocked'),refused:!!localStorage.getItem('cc_dob_refused'),err:document.getElementById('setup-error').textContent};
},[dob,fresh]);
const yrs=n=>{const d=new Date(); d.setFullYear(d.getFullYear()-n); return d.toISOString().slice(0,10);};
let r=await attempt(yrs(9),true);
ok(r.refused&&r.adds===0&&r.blocked!=='1','an under-age date is refused and remembered, but the device is not blocked');
r=await attempt(yrs(30),false);
ok(r.adds===1&&r.blocked==='1','retyping an older date then blocks the device');
r=await attempt(yrs(30),true);
ok(r.adds===0&&r.blocked!=='1','an older date typed first time is not blocked');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
