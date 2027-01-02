// Checks what the app sends to the Worker's /mint-token. Run: node scripts/local-test/two-factor-client.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage();
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
const SECRET='JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
await p.evaluate(()=>{
  window.__mints=[]; window.__reply={status:403,body:{error:'Two-factor code required',need2fa:true}};
  const real=window.fetch;
  window.fetch=async(url,init)=>{
    if(String(url).includes('hash-params')) return new Response('{}',{status:200});
    if(String(url).includes('mint-token')){ __mints.push(JSON.parse(init.body)); return new Response(JSON.stringify(__reply.body),{status:__reply.status}); }
    return real(url,init);
  };
});
console.log('the sign-in request');
let r=await p.evaluate(async()=>{ const up=await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); return {up,body:__mints[0]}; });
ok(r.up===false,'a "code required" reply is not treated as signed in');
ok(r.body&&r.body.totpCode===undefined&&r.body.trustedDeviceToken===undefined,'no code and no device token are sent when there are none');
r=await p.evaluate(async()=>{ localStorage.setItem('cc_trusted_device_1111','dev-tok'); __mints.length=0; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); return __mints[0]; });
ok(r.trustedDeviceToken==='dev-tok','sends this device\'s trusted-device token');
r=await p.evaluate(async()=>{ localStorage.removeItem('cc_trusted_device_1111'); __mints.length=0; _scbMintTotp='654321'; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); _scbMintTotp=null; return __mints[0]; });
ok(r.totpCode==='654321','sends the code while one is set');
r=await p.evaluate(async()=>{ __mints.length=0; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); return __mints[0]; });
ok(r.totpCode===undefined,'does not keep sending the code afterwards');

console.log('typing the code on the 2FA screen');
r=await p.evaluate(async(secret)=>{
  __mints.length=0;
  const step=Math.floor(Date.now()/1000/30); const code=await totpCodeAt(secret,step);
  document.getElementById('login-2fa-code').value=code;
  pending2fa={user:{number:1111,name:'A',email:'a@x.com',totpEnabled:true,totpSecret:secret},pwdToStore:'v3$x$y$z'};
  window._loginRawPwd='a'.repeat(64);
  try{ await submit2faCode(); }catch(e){}
  return {code,mints:__mints.map(m=>m.totpCode),stillSet:_scbMintTotp};
},SECRET);
ok(r.mints.includes(r.code),'the code typed on the screen reaches the Worker');
ok(r.stillSet===null,'the code is cleared afterwards');

console.log('when 2FA is asked for');
r=await p.evaluate(()=>{ const f=(o,flag)=>{ _featureFlagsCache={private_secrets:flag}; return _totpRequired(o); };
  return {withSecret:f({totpEnabled:true,totpSecret:'S'},false), moved_flagOff:f({totpEnabled:true},false), moved_flagOn:f({totpEnabled:true},true), off:f({totpEnabled:false,totpSecret:'S'},true)}; });
ok(r.withSecret===true,'on, secret visible: asked (as before)');
ok(r.moved_flagOff===false,'secret hidden, flag off: not asked (as before)');
ok(r.moved_flagOn===true,'secret hidden, flag on: asked, the Worker checks it');
ok(r.off===false,'2FA off: not asked');

console.log('moving the secret to the owner-only node');
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'); });
r=await p.evaluate(async()=>{ _featureFlagsCache={private_secrets:false}; const rec={number:1111,totpEnabled:true,totpSecret:'SEC'}; await movePublicTotpSecret(rec); return {rec,priv:__fake.get('users_private/1111/totpSecret')}; });
ok(r.rec.totpSecret==='SEC'&&r.priv===null,'flag off: nothing moves');
r=await p.evaluate(async()=>{ _featureFlagsCache={private_secrets:true}; const rec={number:1111,totpEnabled:true,totpSecret:'SEC'}; await movePublicTotpSecret(rec); return {rec,priv:__fake.get('users_private/1111/totpSecret')}; });
ok(r.priv==='SEC'&&r.rec.totpSecret===undefined&&r.rec.totpEnabled===true,'flag on: copied to users_private, removed from the record, 2FA stays on');
r=await p.evaluate(async()=>{ __fake.seed({'users_private/1111/totpSecret':'KEEP'}); const rec={number:1111,totpEnabled:true,totpSecret:'OTHER'}; await movePublicTotpSecret(rec); return {rec,priv:__fake.get('users_private/1111/totpSecret')}; });
ok(r.priv==='KEEP'&&r.rec.totpSecret===undefined,'an existing private copy is not overwritten');
r=await p.evaluate(async()=>{ __fake.deny.push(/users_private/); const rec={number:1111,totpEnabled:true,totpSecret:'SEC2'}; await movePublicTotpSecret(rec); __fake.deny.length=0; return rec; });
ok(r.totpSecret==='SEC2','if the private copy can\'t be saved, the public one is kept (nothing lost)');

console.log('password re-check and the repeat sign-in');
r=await p.evaluate(async()=>{ __reply={status:200,body:{ok:true,checkOnly:true}}; __mints.length=0; const res=await checkPasswordWithServer(1111,'a'.repeat(64)); return {res,body:__mints[0]}; });
ok(r.res==='ok'&&r.body.checkOnly===true,'the password re-check asks for "check only" and a yes is "ok"');
r=await p.evaluate(async()=>{ __reply={status:401,body:{error:'Invalid credentials'}}; return await checkPasswordWithServer(1111,'a'.repeat(64)); });
ok(r==='wrong','a refusal is still "wrong"');
const finish=(spent)=>p.evaluate(async spent=>{
  __reply={status:200,body:{token:'x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y',twoFa:'verified'}};
  await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y');
  __mints.length=0; _loginRawPwd='a'.repeat(64); _loginGoogleCredential=null; _scbCodeSpentFor=spent?'1111':null;
  try{ await finishLogin({number:1111,name:'A',email:'a@x.com'},'v3$x$y$z'); }catch(e){}
  return {mints:__mints.length,cleared:_scbCodeSpentFor};
},spent);
let f1=await finish(true), f0=await finish(false);
ok(f1.mints===0&&f1.cleared===null,'after a code was already used, finishLogin does not ask the Worker again');
ok(f0.mints>=1,'without that, finishLogin signs in as before');

console.log('2FA screen when the secret is not on the device (fails closed)');
const screen=(reply,secretOnDevice)=>p.evaluate(async([reply,secretOnDevice])=>{
  _featureFlagsCache={private_secrets:true}; __mints.length=0; window.__fin=0; _clearLoginRateLimit&&_clearLoginRateLimit('2fa_1111');
  window.finishLogin=async()=>{ window.__fin++; };
  __reply=reply; _loginRawPwd='a'.repeat(64); _loginGoogleCredential=null;
  document.getElementById('login-2fa-code').value='123456'; document.getElementById('login-2fa-error').textContent='';
  const user={number:1111,name:'A',totpEnabled:true}; if(secretOnDevice) user.totpSecret='JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';
  pending2fa={user,pwdToStore:'v3$x$y$z'};
  await submit2faCode();
  return {finished:__fin, error:document.getElementById('login-2fa-error').textContent, sent:__mints.map(m=>m.totpCode), cleared:_scbMintTotp};
},[reply,secretOnDevice]);
const tok='x.'+Buffer.from(JSON.stringify({uid:'u1111',claims:{number:'1111'}})).toString('base64')+'.y';
r=await screen({status:200,body:{token:tok,twoFa:'verified'}},false);
ok(r.finished===1&&!r.error&&r.sent.includes('123456'),'Worker says it checked the code: sign-in completes');
r=await screen({status:200,body:{token:tok,twoFa:'trusted'}},false);
ok(r.finished===1,'trusted device: completes');
r=await screen({status:200,body:{token:tok,twoFa:'off'}},false);
ok(r.finished===0&&r.error,'Worker is not enforcing (twoFa "off"): refused, nobody signed in');
r=await screen({status:200,body:{token:tok}},false);
ok(r.finished===0&&r.error,'an older Worker that says nothing: refused');
r=await screen({status:401,body:{error:'Incorrect code',need2fa:true}},false);
ok(r.finished===0&&r.error&&/ncorrect/i.test(r.error),'wrong code: refused with "incorrect"');
r=await screen({status:200,body:{token:tok,twoFa:'verified'}},false);
ok(r.cleared===null,'the code is not kept afterwards');
console.log('the code came by email');
const shown=()=>p.evaluate(()=>({mail:!document.getElementById('login-2fa-mailed').hidden,note:!document.getElementById('login-2fa-note').hidden,to:document.getElementById('login-2fa-address').textContent,typed:document.getElementById('login-2fa-code').value,tries:(JSON.parse(localStorage.getItem(_loginRateLimitKey('2fa_1111'))||'{}')).count||0}));
await p.evaluate(async()=>{ __reply={status:403,body:{need2fa:true,mailed:'m***@x.com'}}; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); showAuthView('login-2fa-view'); });
r=await shown(); ok(r.mail&&!r.note&&r.to==='m***@x.com','the code screen says where the code was sent');
r=await screen({status:401,body:{need2fa:true,mailed:'m***@x.com'}},false); let v=await shown();
ok(/ncorrect/i.test(r.error)&&v.mail&&v.tries===1,'a wrong one is refused and counted, and the address stays');
r=await screen({status:403,body:{need2fa:true,mailed:'m***@x.com'}},false); v=await shown();
ok(!r.error&&!r.finished&&v.mail&&v.typed===''&&v.tries===0,'a code typed before one was sent is not called wrong');
await p.evaluate(async()=>{ __reply={status:403,body:{need2fa:true}}; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); showAuthView('login-2fa-view'); });
v=await shown(); ok(!v.mail&&v.note&&!v.to,'the next account with a working authenticator gets the ordinary text');
await p.evaluate(()=>{ _recoverState={}; _lastMintMailed='m***@x.com'; _sayCodeSource(); }); r=await p.evaluate(()=>document.getElementById('recover-account-sub').textContent);
ok(/emailed you a code/.test(r),'recovery with security questions says it too');

console.log('this device\'s own count of tries');
r=await p.evaluate(async tok=>{ __reply={status:200,body:{token:tok,signInMark:'mark-1',redo2fa:true}}; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)});
  clearLocalSessionPreservingE2EKeys(); __mints.length=0; await _tryUpgradeToCustomAuth(1111,{password:'a'.repeat(64)}); await checkPasswordWithServer(1111,'a'.repeat(64)); await _tryUpgradeToCustomAuth(2222,{password:'a'.repeat(64)});
  return {marks:__mints.map(m=>m.signInMark),said:_redo2faSaid}; },tok);
ok(r.marks[0]==='mark-1'&&r.marks[1]==='mark-1','the mark survives signing out and goes with the next sign-in and password check');
ok(r.marks[2]===undefined,'it is never sent for another account');
ok(r.said===true,'the app will ask to set two-factor up again');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
