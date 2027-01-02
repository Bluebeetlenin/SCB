// End to end: the real app code talking to the real Worker code, with one shared fake database.
// Run: node scripts/local-test/integration.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs'), os=require('os'), path=require('path');
const {generateKeyPairSync, createSign}=require('crypto'); const {pathToFileURL}=require('url');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const PROJECT='socloudybro-b8606', WORKER_HOST='socloudybro-firebase-rules.steveemil7.workers.dev';
const sa=generateKeyPairSync('rsa',{modulusLength:2048}), idk=generateKeyPairSync('rsa',{modulusLength:2048});
const SA=JSON.stringify({client_email:'t@t.iam.gserviceaccount.com',private_key:sa.privateKey.export({type:'pkcs8',format:'pem'})});
const jwk={...idk.publicKey.export({format:'jwk'}),kid:'k1',alg:'RS256',use:'sig'};
const b64u=b=>Buffer.from(b).toString('base64url');
function idToken(uid,claims){ const now=Math.floor(Date.now()/1000);
  const body={iss:'https://securetoken.google.com/'+PROJECT,aud:PROJECT,iat:now-5,exp:now+3000,sub:uid,firebase:{sign_in_provider:'custom'},...claims};
  const h=b64u(JSON.stringify({alg:'RS256',kid:'k1',typ:'JWT'})), p=b64u(JSON.stringify(body));
  return h+'.'+p+'.'+createSign('RSA-SHA256').update(h+'.'+p).sign(idk.privateKey).toString('base64url'); }
(async()=>{
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'scb-int-')); fs.writeFileSync(path.join(dir,'worker.mjs'),fs.readFileSync(path.join(__dirname,'../../worker/worker.js'),'utf8'));
const worker=(await import(pathToFileURL(path.join(dir,'worker.mjs')).href)).default;
const b=await chromium.launch();
async function scenario(env){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.exposeFunction('__idTokenMinter',async(uid,claims)=>idToken(uid,claims));
  const etags=new Map();
  // The Worker's own outbound calls: Google token exchange, signing keys, and the database (the page's fake).
  globalThis.fetch=async(url,init={})=>{ const u=new URL(url); const json=(x,st=200,h={})=>new Response(JSON.stringify(x),{status:st,headers:h});
    if(u.hostname==='identitytoolkit.googleapis.com') return json({});
    if(u.hostname==='oauth2.googleapis.com') return json({access_token:'tok'});
    if(u.hostname==='api.emailjs.com'){ await p.evaluate(c=>{ window.__mailed=c; },JSON.parse(init.body).template_params.code); return json({}); }
    if(u.hostname==='www.googleapis.com'&&u.pathname.includes('securetoken')) return json({keys:[jwk]});
    if(u.hostname.endsWith('firebasedatabase.app')){
      const pth=decodeURIComponent(u.pathname).replace(/\.json$/,'').split('/').filter(Boolean).join('/'); const m=init.method||'GET';
      if(m==='GET'){ const v=await p.evaluate(x=>__fake.get(x),pth); return json(v,200,{ETag:'e'+(etags.get(pth)||0)}); }
      if(m==='PUT'){ await p.evaluate(([x,v])=>__fake.seed({[x]:v}),[pth,JSON.parse(init.body)]); etags.set(pth,(etags.get(pth)||0)+1); return json(JSON.parse(init.body)); }
      if(m==='PATCH'){ const v=JSON.parse(init.body), pre=pth?pth+'/':''; await p.evaluate(x=>__fake.seed(x),Object.fromEntries(Object.entries(v).map(([a,b2])=>[pre+a,b2]))); return json(v); }
      if(m==='DELETE'){ await p.evaluate(x=>__fake.seed({[x]:null}),pth); return json(null); }
    }
    throw new Error('unexpected Worker fetch '+url); };
  const ENV={SERVICE_ACCOUNT_JSON:SA,FIREBASE_PROJECT_ID:PROJECT,EMAILJS_SERVICE_ID:'s',EMAILJS_TEMPLATE_ID:'t',EMAILJS_PUBLIC_KEY:'u',EMAILJS_PRIVATE_KEY:'k',...env};
  await p.exposeFunction('__workerFetch',async(url,method,headers,body)=>{
    const res=await worker.fetch(new Request(url,{method,headers:{...headers,'CF-Connecting-IP':'203.0.113.9'},body:method==='GET'?undefined:body}),ENV);
    return {status:res.status,body:await res.text()}; });
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ const real=window.fetch;
    window.fetch=async(url,init={})=>{ const u=String(url);
      if(u.includes('steveemil7.workers.dev')){ const r=await __workerFetch(u,(init.method||'GET'),init.headers||{},init.body||null); return new Response(r.body,{status:r.status}); }
      return real(url,init); };
    window.__t=[]; window.showToast=(a,b2)=>__t.push(a+' | '+b2); window.openModal=()=>{}; window.closeModal=()=>{}; });
  p.errs=errs; return p;
}
const SECRET='JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

console.log('LOGIN WITH 2FA, secret moved to the owner-only area (private_secrets on, 2FA enforced)');
let p=await scenario({ENFORCE_2FA:'1'});
await p.evaluate(async secret=>{
  const hash=await hashPasswordV3('hunter2pass');
  __fake.seed({'users/1111':{number:1111,name:'Alice',email:'a@x.com',totpEnabled:true,createdAt:Date.now()},'users_private/1111':{pwd:hash,totpSecret:secret}});
  await firebase.auth().signInAnonymously(); _featureFlagsCache={private_secrets:true};
  window.__fin=0; window.finishLogin=async()=>{ window.__fin++; };
},SECRET);
const code=()=>p.evaluate(async secret=>totpCodeAt(secret,Math.floor(Date.now()/1000/30)),SECRET);
const attempt=async(codeValue)=>p.evaluate(async codeValue=>{
  __fin=0; document.getElementById('login-2fa-code').value=codeValue; document.getElementById('login-2fa-error').textContent='';
  window._loginRawPwd='hunter2pass'; window._loginGoogleCredential=null; _lastMintTwoFa=null;
  pending2fa={user:{number:1111,name:'Alice',email:'a@x.com',totpEnabled:true},pwdToStore:'v3$x'};
  try{ await submit2faCode(); }catch(e){ return {threw:e.message}; }
  const cu=firebase.auth().currentUser;
  return {fin:__fin,err:document.getElementById('login-2fa-error').textContent,anon:cu?cu.isAnonymous:null,number:cu&&cu.number,twoFa:_lastMintTwoFa};
},codeValue);
let r=await attempt('000000');
ok(r.fin===0&&r.err&&r.anon===true,'a wrong code is refused and nobody is signed in');
const good=await code(); r=await attempt(good);
ok(r.fin===1&&!r.err,'the right code signs in (real app + real Worker): '+JSON.stringify(r));
ok(r.anon===false&&r.number==='1111'&&r.twoFa==='verified','the device now holds a real account session and the Worker said it checked the code');
ok(await p.evaluate(()=>typeof __fake.get('users_private/1111/totpLastStep')==='number'),'the Worker recorded the code as used');
await p.evaluate(async()=>{ await firebase.auth().signOut(); await firebase.auth().signInAnonymously(); });
r=await attempt(good);
ok(r.fin===0&&r.err&&r.anon===true,'the same code a second time is refused (one use)');

console.log('LOGIN WITH 2FA when the Worker is NOT enforcing (the app must refuse, not let anyone in)');
p=await scenario({}); 
await p.evaluate(async secret=>{ const hash=await hashPasswordV3('hunter2pass'); __fake.seed({'users/1111':{number:1111,email:'a@x.com',totpEnabled:true,createdAt:Date.now()},'users_private/1111':{pwd:hash,totpSecret:secret}}); await firebase.auth().signInAnonymously(); _featureFlagsCache={private_secrets:true}; window.__fin=0; window.finishLogin=async()=>{ window.__fin++; }; },SECRET);
r=await attempt('000000');
ok(r.fin===0&&r.err&&r.anon===true,'enforcement off, app asks for the check: a wrong code is refused');
r=await attempt(await code());
ok(r.fin===1&&r.twoFa==='verified','enforcement off, app asks for the check: the server still checks the right code '+JSON.stringify(r));
// A server from before check2fa ignores the flag.
await p.evaluate(async()=>{ await firebase.auth().signOut(); await firebase.auth().signInAnonymously(); const f=window.fetch; window.fetch=(u,i)=>{ if(String(u).includes('mint-token')){ const b=JSON.parse(i.body); delete b.check2fa; i={...i,body:JSON.stringify(b)}; } return f(u,i); }; });
r=await attempt(await code());
ok(r.fin===0&&r.err&&r.anon===true,'old server, enforcement off + secret hidden: refused (fails closed) '+JSON.stringify(r));

console.log('PARENT APPROVAL, parent email only in the owner-only area (private_parent_email on)');
p=await scenario({});
await p.evaluate(async()=>{
  const hash=await hashPasswordV3('parentpass1');
  __fake.seed({'users/1':{number:1,name:'Parent',email:'parent@x.com',createdAt:Date.now()},'users_private/1':{pwd:hash,birthdate:'1985-03-03'},
    'users/2001':{number:2001,name:'Kid One',birthdate:'2016-03-03',parentalConsentStatus:'pending'},'users_private/2001':{parentEmail:'parent@x.com'},
    'users/2002':{number:2002,name:'Kid Two',birthdate:'2015-03-03',parentalConsentStatus:'pending'},'users_private/2002':{parentEmail:'someone@else.com'}});
  _featureFlagsCache={private_parent_email:true}; await firebase.auth().signInAnonymously();
  window.me={number:1,name:'Parent',email:'parent@x.com'};
  window.prompt=()=>window.__mailed;   // the parent types the code from their email
  window.__up=await _tryUpgradeToCustomAuth(1,{password:'parentpass1'});
  document.getElementById('parental-approval-list')||document.body.appendChild(Object.assign(document.createElement('div'),{id:'parental-approval-list'}));
});
ok(await p.evaluate(()=>window.__up===true&&firebase.auth().currentUser&&!firebase.auth().currentUser.isAnonymous),'the parent signs in through the real Worker');
await p.evaluate(()=>checkPendingChildApprovals());
r=await p.evaluate(()=>({rows:document.getElementById('parental-approval-list').children.length,text:document.getElementById('parental-approval-list').innerText}));
ok(r.rows===1&&/Kid One/.test(r.text)&&!/Kid Two/.test(r.text),'the parent sees their own child waiting, and not someone else\'s: '+r.text.replace(/\s+/g,' ').slice(0,60));
await p.evaluate(()=>approveChildAccount(2001));
r=await p.evaluate(()=>({st:__fake.get('users/2001/parentalConsentStatus'),pn:__fake.get('users/2001/parentNumber'),other:__fake.get('users/2002/parentalConsentStatus'),t:__t.join(' / ')}));
ok(r.st==='approved'&&r.pn===1,'Approve works end to end: the child is approved and the parent recorded');
ok(r.other==='pending','the other child is untouched');
await p.evaluate(()=>approveChildAccount(2002)); r=await p.evaluate(()=>({st:__fake.get('users/2002/parentalConsentStatus'),t:__t.join(' / ')}));
ok(r.st==='pending'&&/Approval failed/.test(r.t),'trying to approve someone else\'s child is refused');
console.log('BACK IN WITHOUT A CODE');
p=await scenario({ENFORCE_2FA:'1'});
await p.evaluate(async secret=>{
  await firebase.auth().signInAnonymously(); _featureFlagsCache={private_secrets:true};
  __fake.seed({'users/1111':{number:1111,name:'Alice',email:'a@x.com',totpEnabled:true,createdAt:Date.now()},'users_private/1111':{pwd:await hashPasswordV3('hunter2pass'),totpSecret:secret},
    'account_proofs/1111':{email:'a@x.com',emailAt:Date.now()-40*86400000}});
  // A message key, saved with the old password.
  const kp=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey','deriveBits']), priv=await crypto.subtle.exportKey('jwk',kp.privateKey);
  window.__d=priv.d; __fake.seed({'users/1111/pubkey':JSON.stringify(await crypto.subtle.exportKey('jwk',kp.publicKey))});
  await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'); window.me={number:1111}; await _syncE2EKeyToCloud('hunter2pass',1111,priv); window.me=null;
  await firebase.auth().signOut(); await firebase.auth().signInAnonymously();
  window.__fin=null; window.finishLogin=async u=>{ __fin={n:u.number,raw:_loginRawPwd}; }; window._warnIfBreachedPassword=async()=>true;
},SECRET);
await attemptSafe(await code()); // a sign-in with a code makes this a known device
async function attemptSafe(c){ await p.evaluate(async c=>{ document.getElementById('login-2fa-code').value=c; window._loginRawPwd='hunter2pass'; pending2fa={user:{number:1111,totpEnabled:true},pwdToStore:'v3$x'}; await submit2faCode(); await firebase.auth().signOut(); await firebase.auth().signInAnonymously(); },c); }
ok(await p.evaluate(()=>/^[0-9a-f]{64}$/.test(localStorage.getItem('scb_device_mark_1111')||'')),'a sign-in with a code marks the device');
// onclick finishes when the button's work does, however slow the computer is.
const step=(l,fill={})=>p.evaluate(async([l,fill])=>{ const m=document.getElementById('recover-2fa-modal'); for(const [k,v] of Object.entries(fill)) document.getElementById('recover-2fa-'+k).value=v; await [...m.querySelectorAll('button')].find(b2=>b2.textContent===l).onclick(); return document.getElementById('recover-2fa-modal').innerText||document.getElementById('recover-2fa-modal').textContent; },[l,fill]);
const mailed=()=>p.evaluate(()=>window.__mailed);
await p.evaluate(()=>{ __fin=null; window._loginRawPwd='hunter2pass'; pending2fa={user:{number:1111}}; openCantUseCode(); });
let t=await step('Ask to get back in'); ok(/It takes 7 days\./.test(t),'a confirmed email and a known device: 7 days');
await step('Email me a code'); t=await step('Start the request',{code:await mailed()}); ok(/Your request is open/.test(t)&&await p.evaluate(()=>!!__fake.get('recovery/1111/id')),'the request is made with the emailed code');
await p.evaluate(()=>{ __fake.seed({'recovery/1111/readyAt':Date.now()-1}); openCantUseCode(); });
t=await step('See my request'); ok(/get back in now/.test(t),'when the wait is over it says so');
await step('Continue'); t=await step('Continue',{code:await mailed()}); const fresh=await p.evaluate(()=>document.getElementById('recover-2fa-secret').value); ok(/^[A-Z2-7]{32}$/.test(fresh),'the second emailed code gives a new setup key');
const now2=x=>p.evaluate(async x=>totpCodeAt(x,Math.floor(Date.now()/1000/30)),x);
await step('Finish',{totp:await now2(fresh),new:'brand-new-pass',again:'brand-new-pass'}); await p.waitForFunction(()=>window.__fin,null,{timeout:20000}).catch(()=>{});
ok(await p.evaluate(()=>__fin&&__fin.n===1111&&__fin.raw==='brand-new-pass'&&firebase.auth().currentUser.number==='1111'&&!__fake.get('recovery/1111')),'the new password and authenticator are set and the person is signed in');
ok(await p.evaluate(async()=>{ const same=()=>JSON.parse(localStorage.getItem('cc_e2e_priv_1111')||'{}').d===__d; if(!same()) return false; localStorage.removeItem('cc_e2e_priv_1111'); if(await _restoreE2EKeyFromCloud('hunter2pass',1111)) return false; return await _restoreE2EKeyFromCloud('brand-new-pass',1111)&&same(); }),'the old message key survives: it now opens with the new password, and no longer with the old one');
const enter=(pwd,c)=>p.evaluate(async([pwd,c])=>{ await firebase.auth().signOut(); await firebase.auth().signInAnonymously(); _scbMintTotp=c; try{ return [await _tryUpgradeToCustomAuth(1111,{password:pwd,check2fa:true}),_lastMintStatus]; }finally{ _scbMintTotp=null; } },[pwd,c]);
ok(!(await enter('hunter2pass',await now2(fresh)))[0]&&!(await enter('brand-new-pass',await now2(SECRET)))[0],'the old password and the old authenticator are refused');
ok(await p.evaluate(()=>_shownBackupCodes.length===10)&&await p.evaluate(async()=>{ await firebase.auth().signOut(); await firebase.auth().signInAnonymously(); _scbMintBackup=_shownBackupCodes[0]; try{ return await _tryUpgradeToCustomAuth(1111,{password:'brand-new-pass'}); }finally{ _scbMintBackup=null; } }),'a new backup code works');
ok(p.errs.length===0,'no page errors'+(p.errs.length?': '+p.errs[0]:'')); await p.close();

console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
