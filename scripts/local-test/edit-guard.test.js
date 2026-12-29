// Profile and message edits are checked like new messages, and an admin deleting an account also
// removes its private record.
// Run: node scripts/local-test/edit-guard.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; const wait=()=>new Promise(r=>setTimeout(r,400));
  const toasts=[]; window.showToast=(t,m)=>toasts.push(t+' '+m);
  const set=(id,v)=>{ document.getElementById(id).value=v; };
  set('edit-name','Alice'); set('edit-bio','<script>x()</script>'); set('edit-status','');
  await saveProfile(); await wait(); out.badBio=(await fbdb.ref('users/1111/bio').get()).val(); out.toast=toasts.join('|');
  set('edit-bio','I like pizza'); await saveProfile(); await wait(); out.goodBio=(await fbdb.ref('users/1111/bio').get()).val();
  openChat('dm_1111_2222'); await wait();
  editingMsgId="m2"; set("msg-input","<iframe src=x></iframe>");
  toasts.length=0; await saveEditMsg(); await wait(); out.editBlocked=toasts.join('|');
  out.msg=JSON.stringify((await fbdb.ref('conversations/dm_1111_2222/messages').get()).val());
  await fbdb.ref('users_private/2222').set({pwd:'v3$x',email:'b@x.com'});
  window.me.number=2015; window.requirePermission=()=>true; window.confirm=()=>true; window.renderAdminUsersTab=()=>{};
  await adminDeleteUser(2222,'Bob'); await wait();
  out.priv=(await fbdb.ref('users_private/2222').get()).val(); out.pub=(await fbdb.ref('users/2222').get()).val();
  return out;
});
ok((r.badBio||'').indexOf('<script')<0&&/not saved/.test(r.toast),'a profile edit with unsafe content is blocked and says so');
ok(!!r.goodBio,'a normal profile edit saves');
ok(/not saved/.test(r.editBlocked)&&r.msg.indexOf('iframe')<0,'a message edit with unsafe content is blocked');
ok(r.pub===null&&r.priv===null,'deleting an account removes its private record too');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
