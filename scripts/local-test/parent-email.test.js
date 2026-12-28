// Tests the parent-email move. Run: node scripts/local-test/parent-email.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(num,flag,anon){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  p.errs=errs;
  await p.evaluate(async([num,flag,anon])=>{
    __fake.seed({
      'users/2001':{number:2001,name:'Kid1',birthdate:'2016-01-01',parentEmail:'parent@x.com',parentalConsentStatus:'pending'},
      'users/2002':{number:2002,name:'Kid2',birthdate:'2015-01-01',parentalConsentStatus:'pending'},
      'users/2003':{number:2003,name:'Kid3',birthdate:'2014-01-01',parentEmail:'other@x.com',parentalConsentStatus:'pending'},
      'users/1':{number:1,name:'Parent',email:'parent@x.com'},
      'users_private/2002':{parentEmail:'parent@x.com'} });
    if(!anon) await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u'+num,claims:{number:String(num)}}))+'.y');
    window.me={number:num,name:'U'+num,email:'parent@x.com'}; _featureFlagsCache={private_parent_email:flag};
    window.__toasts=[]; window.showToast=(a,b2)=>{__toasts.push(a+' | '+b2);}; window.__posts=[]; window.__reply={status:200,body:{children:[]}};
    const real=window.fetch; window.fetch=async(url,init)=>{ const u=String(url);
      if(u.includes('/parent/')||u.includes('/admin/parent-email')){ __posts.push({path:u.split(location.origin.length?'/':'/').slice(3).join('/'),body:JSON.parse(init.body)}); return new Response(JSON.stringify(__reply.body),{status:__reply.status}); }
      return real(url,init); };
    window.openModal=()=>{}; window.closeModal=()=>{};
    window._parentProof=async()=>({otpChallenge:'ch',otpCode:'123456'}); // the emailed code has its own test (session-safety)
    __fake.reset();
  },[num,flag,anon]);
  return p;
}
const rows=p=>p.evaluate(()=>document.getElementById('parental-approval-list').children.length);

console.log('moving the email on sign-in');
let p=await fresh(2001,false);
let r=await p.evaluate(async()=>{ const rec={number:2001,parentEmail:'parent@x.com'}; await movePublicParentEmail(rec); return {rec,priv:__fake.get('users_private/2001/parentEmail')}; });
ok(r.rec.parentEmail==='parent@x.com'&&r.priv===null,'flag off: nothing moves');
p=await fresh(2001,true);
r=await p.evaluate(async()=>{ const rec={number:2001,parentEmail:'parent@x.com',name:'K'}; await movePublicParentEmail(rec); return {rec,priv:__fake.get('users_private/2001/parentEmail')}; });
ok(r.priv==='parent@x.com'&&r.rec.parentEmail===undefined&&r.rec.name==='K','flag on: copied to the owner-only area and removed from the record');
r=await p.evaluate(async()=>{ __fake.seed({'users_private/2001/parentEmail':'keep@x.com'}); const rec={number:2001,parentEmail:'new@x.com'}; await movePublicParentEmail(rec); return {rec,priv:__fake.get('users_private/2001/parentEmail')}; });
ok(r.priv==='keep@x.com'&&r.rec.parentEmail===undefined,'an existing private copy is not overwritten');
r=await p.evaluate(async()=>{ __fake.deny.push(/users_private/); const rec={number:2009,parentEmail:'x@x.com'}; await movePublicParentEmail(rec); __fake.deny.length=0; return rec; });
ok(r.parentEmail==='x@x.com','if the private copy cannot be saved, the public one is kept');

console.log('a parent finds their children');
p=await fresh(1,true); await p.evaluate(()=>{ __reply={status:200,body:{children:[{number:2001,name:'Kid1',birthdate:'2016-01-01'},{number:2002,name:'Kid2',birthdate:'2015-01-01'}]}}; });
await p.evaluate(()=>checkPendingChildApprovals());
ok(await rows(p)===2,'flag on: the Worker\'s list is shown (2 children)');
r=await p.evaluate(()=>({reads:__fake.log.filter(x=>x.op.startsWith('read')&&x.path==='/users').length,post:__posts[0]}));
ok(r.reads===0,'the app does not download the account list');
ok(r.post&&r.post.path.endsWith('parent/pending')&&typeof r.post.body.idToken==='string','it asks the Worker, with the parent\'s own sign-in token');
p=await fresh(1,true); await p.evaluate(()=>{ __reply={status:500,body:{error:'x'}}; }); await p.evaluate(()=>checkPendingChildApprovals());
ok(await rows(p)===0,'if the Worker fails, nothing is shown and nothing breaks');
p=await fresh(1,false); await p.evaluate(()=>checkPendingChildApprovals());
ok(await rows(p)===1&&await p.evaluate(()=>__posts.length===0),'flag off: old behaviour (reads the list, matches in the browser; only the child with the email on the record)');

console.log('approving and denying');
p=await fresh(1,true); await p.evaluate(()=>{ __reply={status:200,body:{ok:true,children:[]}}; });
await p.evaluate(()=>approveChildAccount(2001));
r=await p.evaluate(()=>({p:__posts.find(x=>x.path.endsWith('parent/decide')),t:__toasts.join(' / '),wrote:__fake.log.some(x=>x.op==='write'&&x.path.startsWith('/users/2001'))}));
ok(r.p&&r.p.body.childNumber===2001&&r.p.body.decision==='approved','approve goes to the Worker');
ok(!r.wrote&&/Approved/.test(r.t),'the browser writes nothing to the child\'s record itself');
await p.evaluate(()=>{ window.confirm=()=>true; __posts.length=0; }); await p.evaluate(()=>denyChildAccount(2001));
ok(await p.evaluate(()=>__posts.some(x=>x.path.endsWith('parent/decide')&&x.body.decision==='denied')),'deny goes to the Worker');
await p.evaluate(()=>{ __reply={status:403,body:{error:'Not the registered parent'}}; __toasts.length=0; }); await p.evaluate(()=>approveChildAccount(2003));
ok(await p.evaluate(()=>__toasts.some(x=>/Approval failed/.test(x))),'a refusal is shown as a failure');
p=await fresh(1,true,true); await p.evaluate(()=>approveChildAccount(2001));
ok(await p.evaluate(()=>__posts.length===0&&__toasts.some(x=>/Approval failed/.test(x))),'a signed-out/anonymous session is stopped before asking the Worker');
p=await fresh(1,false); await p.evaluate(()=>{ __reply={status:200,body:{ok:true,children:[]}}; window.confirm=()=>true; __fake.log.length=0; });
await p.evaluate(()=>approveChildAccount(2001));
ok(await p.evaluate(()=>__posts.some(x=>x.path.endsWith('parent/decide')&&x.body.otpCode==='123456')&&!__fake.log.some(x=>x.op==='write'&&x.path.startsWith('/users/2001'))),'flag off: approval goes to the Worker too, with the proof, and the browser writes nothing');

console.log('the child\'s own waiting screen');
p=await fresh(2002,true); await p.evaluate(()=>{ me.parentalConsentStatus='pending'; me.parentEmail=''; });
await p.evaluate(()=>{ showParentalPendingScreen(); }); await p.waitForTimeout(200);
ok(await p.evaluate(()=>document.getElementById('parental-pending-email').textContent==='parent@x.com'),'shows the parent email read from their own owner-only copy');

console.log('owner tool');
p=await fresh(2015,false); await p.evaluate(()=>{ window.confirm=()=>true; }); await p.evaluate(()=>adminMoveParentEmails());
ok(await p.evaluate(()=>!!__fake.get('users/2001/parentEmail')&&__toasts.some(x=>/flag on first|Turn the flag/i.test(x))),'refuses while the flag is off');
p=await fresh(2015,true); await p.evaluate(()=>{ window.confirm=(m)=>{window.__m=m;return true;}; }); await p.evaluate(()=>adminMoveParentEmails());
r=await p.evaluate(()=>({m:__m,a:__fake.get('users/2001/parentEmail'),pa:__fake.get('users_private/2001/parentEmail'),b:__fake.get('users/2003/parentEmail'),pb:__fake.get('users_private/2003/parentEmail'),k:__fake.get('users/2001/name'),k2:__fake.get('users_private/2002/parentEmail')}));
ok(/2 accounts/.test(r.m),'the confirmation says how many: '+r.m);
ok(r.a===null&&r.pa==='parent@x.com'&&r.b===null&&r.pb==='other@x.com','both emails moved to the owner-only area and removed from the records');
ok(r.k==='Kid1'&&r.k2==='parent@x.com','the rest of each record, and emails already private, are untouched');
p=await fresh(1,true); await p.evaluate(()=>{ window.confirm=()=>true; }); await p.evaluate(()=>adminMoveParentEmails());
ok(await p.evaluate(()=>!!__fake.get('users/2001/parentEmail')),'an ordinary user cannot run it');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
