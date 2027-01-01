// No email on file + 2FA on: the 2FA code is asked first, the add-email screen only after it.
// Run: node scripts/local-test/twofa-before-email.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), ctx=await b.newContext({viewport:{width:1280,height:800}}), p=await ctx.newPage();
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
const r=await p.evaluate(async()=>{
  const out={}; let finished=0;
  window.finishLogin=async()=>{finished++;};
  window.isThisDeviceTrusted=async()=>false;
  window.verifyTotpCode=async(sec,c)=>c==='123456';
  window.saveUsers=async()=>{}; window.getUsers=async()=>[{number:'1111'}];
  const user={number:'1111',totpEnabled:true,totpSecret:'X'};
  // what the password step does with a user that has no email
  pending2fa={user,pwdToStore:'p',needEmail:true}; _loginRawPwd='pw';
  document.getElementById('login-2fa-code').value='000000';
  await submit2faCode(); out.afterWrong={email:!!_pendingEmailSetup,finished};
  document.getElementById('login-2fa-code').value='123456';
  await submit2faCode(); out.afterRight={email:!!_pendingEmailSetup,finished,view:document.getElementById('login-set-email-view').classList.contains('active')||getComputedStyle(document.getElementById('login-set-email-view')).display!=='none'};
  document.getElementById('login-set-email-input').value='a@b.co';
  window._parentWorker=async()=>({ok:true,status:200,data:{}});
  await submitLoginSetEmail(); out.afterEmail={finished};
  return out;
});
ok(!r.afterWrong.email&&r.afterWrong.finished===0,'a wrong code never reaches the add-email screen');
ok(r.afterRight.email&&r.afterRight.finished===0&&r.afterRight.view,'a right code shows the add-email screen, not a finished login');
ok(r.afterEmail.finished===1,'after the email is saved the login finishes once, with no second code prompt');
await b.close(); console.log(failed?'FAILED':'ok'); process.exit(failed?1:0);
})();
