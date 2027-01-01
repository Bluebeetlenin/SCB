// When the server doesn't answer, sign-in must not call a password or code wrong, and a refused
// sign-up must not leave this device thinking it is that account. Run: node scripts/local-test/signin-outage.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
// status 0 is a request that never gets an answer.
await p.evaluate(()=>{
  window.__status=0; window.__lookups=0; const real=window.fetch;
  window.getUsers=async()=>{ throw new Error('PERMISSION_DENIED'); };
  window.fetch=async(u,i)=>{ const x=String(u);
    const answer=ok=>{ if(!__status) throw new TypeError('Failed to fetch'); return new Response(__status===200?ok:'{}',{status:__status}); };
    if(x.includes('login-lookup')){ __lookups++; return answer('{"ok":true,"number":null}'); }
    if(x.includes('hash-params')) return new Response('{"password":null,"secAnswers":[null,null]}');
    if(x.includes('mint-token')) return answer('{}');
    return real(u,i); };
});
const login=status=>p.evaluate(async status=>{
  __status=status; __lookups=0; localStorage.removeItem('cc_ratelimit_me@example.com'); loginByNumber=false;
  document.getElementById('login-email').value='me@example.com'; document.getElementById('login-password').value='longenough1';
  await submitLogin();
  return {lookups:__lookups,err:document.getElementById('login-error').textContent,counted:!!localStorage.getItem('cc_ratelimit_me@example.com')};
},status);
console.log('email sign-in');
for(const status of [0,429,502]){
  const r=await login(status);
  ok(/couldn't be checked/.test(r.err)&&!r.counted,`lookup answers ${status||'nothing'}: says it couldn't check, and doesn't count the try (${r.err})`);
}
// With accounts loaded one at a time, a visitor gets an empty list instead of a refusal.
await p.evaluate(()=>{ window.__closed=window.getUsers; window.getUsers=async()=>[]; });
for(const status of [0,502]){
  const r=await login(status);
  ok(/couldn't be checked/.test(r.err)&&!r.counted,`empty account list, lookup answers ${status||'nothing'}: the same (${r.err})`);
}
{ const r=await login(200); ok(/Incorrect number or password/.test(r.err)&&r.counted,'empty account list, unknown email: still reads as a wrong password, and counts'); }
await p.evaluate(()=>{ window.getUsers=window.__closed; });
let r=await login(200);
ok(/Incorrect number or password/.test(r.err)&&r.counted,'an unknown email still reads as a wrong password, and counts');
ok(r.lookups===1,'and is looked up once, not twice ('+r.lookups+')');
r=await p.evaluate(async()=>{ __status=0; loginByNumber=false; document.getElementById('login-email').value='me@example.com'; await loginWithPasskey(); return document.getElementById('login-error').textContent; });
ok(/couldn't be checked/.test(r),'passkey: a failed lookup is not "no account" ('+r+')');

console.log('two-factor code');
const code=(status,secret)=>p.evaluate(async([status,secret])=>{
  __status=status; localStorage.removeItem('cc_ratelimit_2fa_2222'); _loginRawPwd='longenough1'; _loginGoogleCredential=null; _askLogin2fa(2222);
  if(secret) pending2fa.user.totpSecret=secret;
  document.getElementById('login-2fa-code').value='123456'; await submit2faCode();
  return {err:document.getElementById('login-2fa-error').textContent,counted:!!localStorage.getItem('cc_ratelimit_2fa_2222')};
},[status,secret||'']);
for(const [status,say] of [[0,/couldn't be checked/],[502,/couldn't be checked/],[429,/Too many failed attempts/],[503,/offline for safety/]]){
  const c=await code(status);
  ok(say.test(c.err)&&!c.counted,`server answers ${status||'nothing'}: not called a wrong code (${c.err})`);
}
let c=await code(401); ok(/Incorrect code/.test(c.err)&&c.counted,'a refused code is still wrong, and counts');
c=await code(0,'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'); ok(c.counted,'a code this device checked itself still counts while the server is away');

console.log('sign-up the server refuses');
r=await p.evaluate(async()=>{
  const real=window.fetch;
  window.fetch=async(u,i)=>{ const x=String(u);
    if(x.includes('number-free')) return new Response(JSON.stringify({ok:true,free:JSON.parse(i.body).numbers}));
    if(x.includes('signup/bootstrap')) return new Response('{}',{status:409});
    if(x.includes('blacklist-check')) return new Response('{"blocked":false}');
    return real(u,i); };
  window._warnIfBreachedPassword=async()=>true; _turnstileToken='t';
  const set=(id,v)=>{ document.getElementById(id).value=v; };
  set('setup-name','Test'); set('setup-email','n@example.com'); set('setup-number','4321'); set('setup-password','longenough1'); set('setup-birthdate','1990-01-01');
  await submitSetup();
  return {err:document.getElementById('setup-error').textContent,me:!!me,stored:JSON.parse(localStorage.getItem('cc_me')||'null')};
});
ok(/taken/.test(r.err)&&!r.me&&!r.stored,'number taken: nobody is remembered as signed in ('+r.err+')');
await p.reload({waitUntil:'load'}); await p.waitForTimeout(2500);
ok(await p.evaluate(()=>!me&&document.getElementById('landing-page').style.display==='block'),'and a reload shows the front page');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
