// Sign Out Everywhere asks first, goes through the server, and only then signs this device out.
// Run: node scripts/local-test/sign-out-everywhere.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={sent:[],left:0,toasts:[]};
  const realWorker=window._parentWorker, realOut=window.logOut, realToast=window.showToast;
  window.logOut=asked=>{ if(asked===true) out.left++; };
  window.showToast=(t,m)=>out.toasts.push(m);
  window._parentWorker=async route=>{ out.sent.push(route); return {ok:false,error:'Could not sign out your other devices. Please try again.'}; };
  window.confirm=()=>false; await signOutEverywhere(); out.cancelled=out.sent.length;
  window.confirm=()=>true; await signOutEverywhere(); out.leftAfterFail=out.left;
  window._parentWorker=async route=>{ out.sent.push(route); return {ok:true}; };
  document.querySelector('[data-act="signOutEverywhere"]').click(); await new Promise(r=>setTimeout(r,200));
  window._parentWorker=realWorker; window.logOut=realOut; window.showToast=realToast;
  return out;
});
ok(r.cancelled===0,'saying no sends nothing');
ok(r.leftAfterFail===0&&/Could not sign out/.test(r.toasts.join()),'a failure is shown and this device stays signed in');
ok(r.sent.join()==='sessions/revoke,sessions/revoke'&&r.left===1,'the button revokes, then signs this device out');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
