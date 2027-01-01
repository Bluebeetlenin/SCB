// A full sign-up: through the Worker route, and by the old write while the live Worker lacks it.
// Run: node scripts/local-test/signup-bootstrap-client.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
const signUp=(status,server)=>p.evaluate(async ([status,server])=>{
  const real=window.fetch, writes=[];
  window.__lists=0; const realUsers=window.__realUsers||(window.__realUsers=window.getUsers);
  window.getUsers=async()=>{ window.__lists++; return realUsers(); };
  window.fetch=async(u,i)=>{ const x=String(u);
    if(x.includes('number-free')) return server?new Response(JSON.stringify({ok:true,free:JSON.parse(i.body).numbers}),{status:200}):new Response('{}',{status:404});
    if(x.includes('signup/bootstrap')) return new Response(status===200?'{"ok":true,"createdAt":123,"saved":true}':'{}',{status});
    if(x.includes('blacklist-check')) return new Response('{"blocked":false}',{status:200});
    return real(u,i); };
  const ref=fbdb.ref.bind(fbdb);
  fbdb.ref=path=>{ const r=ref(path), set=r.set&&r.set.bind(r); if(set) r.set=v=>{ writes.push(String(path)); return set(v); }; return r; };
  window._warnIfBreachedPassword=async()=>true; _turnstileToken='t';
  window._tryUpgradeToCustomAuth=async()=>true; window.registerOrUpdate=async()=>{ window.__registered=true; };
  window.sendWelcomeMessage=async()=>{}; window.launch=async()=>{}; window.__registered=false;
  const set=(id,v)=>{ document.getElementById(id).value=v; };
  set('setup-name','Test'); set('setup-email','new'+status+'@example.com'); set('setup-number',String(4000+status)); set('setup-password','longenough1'); set('setup-birthdate','1990-01-01');
  await submitSetup();
  fbdb.ref=ref; window.fetch=real;
  return {lists:window.__lists, registered:window.__registered, writes:writes.filter(w=>w.endsWith('/'+(4000+status))||w.endsWith('/'+(4000+status)+'/pwd')).length, err:document.getElementById('setup-error').textContent};
},[status,!!server]);
let r=await signUp(200); ok(r.registered&&r.writes===0,'with the route: signs up without writing the records itself '+r.err);
r=await signUp(404); ok(r.registered&&r.writes===2,'route not deployed yet: falls back to the old writes '+r.err);
r=await signUp(409); ok(!r.registered&&r.writes===0&&/taken/.test(r.err),'number taken: stops with a message');
r=await signUp(500); ok(!r.registered&&r.writes===0&&!!r.err,'server error: stops with a message');
r=await signUp(200,true); ok(r.registered&&r.lists===0,'with the new server: signs up without downloading the account list '+r.err+' '+r.lists);
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
