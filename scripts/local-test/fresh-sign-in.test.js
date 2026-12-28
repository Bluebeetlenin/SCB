// Sign-in settings are only changed soon after signing in.
// Run: node scripts/local-test/fresh-sign-in.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const real=firebase.auth, toasts=[]; let age=60*60000;
  window.showToast=t=>toasts.push(t);
  firebase.auth=()=>({currentUser:{isAnonymous:false,getIdTokenResult:async()=>({authTime:new Date(Date.now()-age).toUTCString()})}});
  const out={old:await scbFreshSignIn()};
  document.getElementById('totp-secret-display').value=''; await openTotpSetup(); out.blocked=!document.getElementById('totp-secret-display').value;
  age=60000; out.recent=await scbFreshSignIn(); await openTotpSetup(); out.opened=!!document.getElementById('totp-secret-display').value;
  firebase.auth=real; out.toasts=toasts.join();
  return out;
});
ok(r.old===false&&r.blocked&&/Sign in again/.test(r.toasts),'an old session is told to sign in again');
ok(r.recent===true&&r.opened,'a recent one carries on');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
