// Step 1 of PASSWORD_HASH_PLAN.md: the app must work with no password hash on the public user list.
// A new child profile keeps its hash in the owner-only record only; change password never skips the
// current-password check when this device has no hash, and never adds a public hash.
// Run: node scripts/local-test/password-private.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b); const {p:p2}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; me.birthdate='1980-01-01'; me.accountTier='adult'; window.parentIsAgeVerified=()=>true;
  window._parentWorker=async()=>({ok:true,status:200,data:{ok:true}});
  for(const [id,v] of [['scb-child-name','Kid'],['scb-child-number','5201'],['scb-child-password','longenough1'],['scb-child-birthdate','2015-06-09']]){ const e=document.getElementById(id); if(e) e.value=v; }
  await createChildProfile(); await new Promise(r=>setTimeout(r,300));
  out.pubChild=(await fbdb.ref('users/5201').get()).val()||{};
  out.privHash=(await fbdb.ref('users_private/5201/pwd').get()).val();
  // change password, this device has no hash: the server check decides
  const setF=(c,n)=>{ document.getElementById('chpwd-current').value=c; document.getElementById('chpwd-new').value=n; document.getElementById('chpwd-confirm').value=n; };
  window._warnIfBreachedPassword=async()=>true;
  await fbdb.ref('users/'+me.number).update({name:'x'});
  me.pwd='';
  let serverAnswer='wrong'; window.checkPasswordWithServer=async()=>serverAnswer;
  setF('oldpassword1','newpassword12'); await submitChangePassword();
  out.errWrong=document.getElementById('chpwd-error').textContent;
  out.privAfterWrong=(await fbdb.ref('users_private/'+me.number+'/pwd').get()).val();
  serverAnswer='ok'; setF('oldpassword1','newpassword12'); await submitChangePassword();
  out.privAfterOk=(await fbdb.ref('users_private/'+me.number+'/pwd').get()).val();
  out.pubAfterOk=(await fbdb.ref('users/'+me.number+'/pwd').get()).val();
  // a record that still has a public hash gets it replaced, so the server (which prefers it) sees the new one
  return out;
});
const r3=await p2.evaluate(async()=>{
  const out={}; window._warnIfBreachedPassword=async()=>true;
  const setF=(c,n)=>{ document.getElementById('chpwd-current').value=c; document.getElementById('chpwd-new').value=n; document.getElementById('chpwd-confirm').value=n; };
  // the public hash is put in place just before the check, so a background save cannot remove it first
  const _hash=window.hashPasswordV3; window.hashPasswordV3=async p=>'v3$1$'+p;
  window.checkPasswordWithServer=async()=>{ await fbdb.ref('users/'+me.number+'/pwd').set('v3$1$old'); return 'ok'; };
  const _ru=fbdb.ref.bind(fbdb); out.pubWrites=[]; fbdb.ref=path=>{ const rf=_ru(path); if(rf&&rf.update&&String(path)==='users/'+me.number){ const u0=rf.update.bind(rf); rf.update=v=>{ out.pubWrites.push(v&&v.pwd); return u0(v); }; } return rf; };
  me.pwd=''; setF('oldpassword1','thirdpassword3'); await submitChangePassword();
  fbdb.ref=_ru; window.hashPasswordV3=_hash;
  out.privReplaced=(await fbdb.ref('users_private/'+me.number+'/pwd').get()).val();
  return out;
});
ok(r.pubChild.number===5201&&r.pubChild.pwd===undefined,'a new child profile has no password hash on the public record');
ok(typeof r.privHash==='string'&&r.privHash.indexOf('v3$')===0,'its hash is in the owner-only record');
ok(/incorrect/i.test(r.errWrong)&&!r.privAfterWrong,'with no local hash, a wrong current password is refused and nothing is written');
ok(typeof r.privAfterOk==='string'&&r.pubAfterOk===null,'with the server saying ok, only the private hash is written (no public hash added)');
ok(r3.pubWrites.length===1&&r3.pubWrites[0]==='v3$1$thirdpassword3'&&r3.privReplaced==='v3$1$thirdpassword3','an existing public hash is replaced by the new one, in step with the private one');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
