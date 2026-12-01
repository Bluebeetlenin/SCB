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
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
