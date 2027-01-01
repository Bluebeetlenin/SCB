// A public record without email/birth date (after the strip) must still log in normally, and the
// add-email / verified-email steps must write the private record only.
// Run: node scripts/local-test/login-private-email.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={};
  await fbdb.ref('users_private/3333').set({email:'carol@example.com',birthdate:'1985-05-05'});
  const stripped={number:3333,name:'Carol'};
  await scbHydrateUserPrivate(stripped);
  out.email=stripped.email; out.birth=stripped.birthdate;
  const keep={number:3333,email:'x@example.com',birthdate:'2000-01-01'};
  await scbHydrateUserPrivate(keep); out.keep=keep.email;
  const none={number:4444}; await scbHydrateUserPrivate(none); out.none=none.email===undefined;
  const real=window._parentWorker, asked=[];
  window._parentWorker=async(route,body)=>{ asked.push([route,body]); return {ok:true,status:200,data:{}}; };
  await scbSavePrivateEmail(4444,'dan@example.com');
  out.asked=JSON.stringify(asked); out.own=(await fbdb.ref('users_private/4444/email').get()).val();
  window._parentWorker=async()=>({ok:false,status:409,data:{taken:true},error:'in use'});
  out.refused=await scbSavePrivateEmail(4444,'dan@example.com').then(()=>'saved',e=>e.taken);
  window._parentWorker=async()=>({ok:false,status:404,data:{}});
  await scbSavePrivateEmail(4444,'dan@example.com');
  window._parentWorker=real;
  out.saved=(await fbdb.ref('users_private/4444/email').get()).val();
  out.pubEmail=(await fbdb.ref('users/4444/email').get()).val();
  return out;
});
ok(r.email==='carol@example.com'&&r.birth==='1985-05-05','a record with no email reads it from the private record at login');
ok(r.keep==='x@example.com','an existing value is not replaced');
ok(r.none===true,'no private record leaves the user unchanged');
ok(r.asked==='[["account/email",{"email":"dan@example.com"}]]'&&r.own===null,'the server saves the email, the app does not write it itself');
ok(r.refused===true,'an email the server says is taken is not saved');
ok(r.saved==='dan@example.com'&&r.pubEmail===null,'an older server: add-email writes the private record only');
const src=require('fs').readFileSync(__dirname+'/../../js/auth/login.js','utf8');
ok(/_tryUpgradeToCustomAuth\(user\.number, \{password:pwd, check2fa:true\}\);\s*\n\s*const serverAsks2fa[^\n]*\n\s*if\(typeof scbHydrateUserPrivate/.test(src),'password login hydrates right after the token upgrade, before the email and 2FA checks');
ok(/if\(pending2fa\.needEmail\)\{[^}]*scbHydrateUserPrivate\(pending2fa\.user\)[\s\S]{0,120}needEmail=false/.test(src),'after a 2FA code is accepted the private email is read again before the add-email screen');
ok(!/u\.email=email;\s*await saveUsers/.test(src),'submitLoginSetEmail no longer writes the public email');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
