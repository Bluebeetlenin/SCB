// Email, Google account and emailed codes are saved by the server, and the app keeps its own copy equal.
// Run: node scripts/local-test/account-save.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}, n=me.number, at=x=>fbdb.ref('users/'+n+'/'+x).get().then(s=>s.val());
  const asked=[]; let answer; window._parentWorker=async(route,body)=>{ asked.push(route); return answer(route,body); };
  const toasts=[]; window.showToast=(a,t)=>toasts.push(a+'|'+t);
  _loginGoogleCredential='cred'; me.emailVerified=false; await fbdb.ref('users/'+n+'/emailVerified').remove(); await getUsers();
  // the server links it
  answer=async()=>{ await fbdb.ref('users/'+n).update({googleSub:'s-a',googleEmail:'g@x.com'}); return {ok:true,status:200,data:{googleSub:'s-a',googleEmail:'g@x.com',confirmed:false}}; };
  await linkGoogleToCurrentAccount({sub:'forged',email:'forged@x.com',emailVerified:true});
  out.link=[me.googleSub,asked.join(),!!me.emailVerified];
  await registerOrUpdate(); out.kept=await at('googleSub');
  for(const [k,d] of [['taken',{taken:77}],['other',{other:true}],['stale',{stale:true}]]){ toasts.length=0; answer=async()=>({ok:false,status:409,data:d}); await linkGoogleToCurrentAccount({sub:'x'}); out[k]=[me.googleSub,toasts.join()]; }
  // a device that still believes an old link must not bring it back
  await fbdb.ref('users/'+n+'/googleSub').remove(); await getUsers(); me.googleSub='s-a'; await registerOrUpdate(); out.back=await at('googleSub');
  hydrateConnectedAccountsFromRecord(); out.hydrated=me.googleSub;
  // nor say that an email is confirmed when the server does not
  me.emailVerified=true; await registerOrUpdate(); out.verified=await at('emailVerified');
  me.email='stale@x.com'; await fbdb.ref('users_private/'+n+'/email').set('server@x.com'); await registerOrUpdate(); await new Promise(r=>setTimeout(r,100)); out.email=(await fbdb.ref('users_private/'+n+'/email').get()).val();
  // a new account
  const real=window.fetch; let sent; window.fetch=async(u,i)=>{ sent=JSON.parse(i.body); return new Response('{"challenge":"c"}'); };
  firebase.auth().currentUser.isAnonymous=false; firebase.auth().currentUser.getIdToken=async()=>'tok';
  await _askForCode('me@x.com'); out.sent=JSON.stringify(sent); window.fetch=real;
  return out;
});
ok(r.link[0]==='s-a'&&r.link[1]==='account/google'&&!r.link[2],'linking Google uses what the server answered, not what the page was told');
ok(r.kept==='s-a','a later save keeps the link');
ok(r.taken[0]==='s-a'&&/#77/.test(r.taken[1]),'linked to someone else: says to whom, changes nothing');
ok(/different Google account/.test(r.other[1]),'another Google account is already connected: says so');
ok(/Sign in again/.test(r.stale[1]),'signed in too long ago: asks to sign in again');
ok(r.back===null,'an old device does not bring a removed link back');
ok(r.hydrated===null,'and forgets it itself');
ok(r.verified!==true,'the app cannot mark an email as confirmed');
ok(r.email==='server@x.com','an old device does not put an old email back');
ok(r.sent==='{"email":"me@x.com","idToken":"tok"}','a signed-in person\'s code is asked for as that account');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
