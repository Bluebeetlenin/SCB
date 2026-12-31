// Tests the one-time date of birth row and the owner's "Release number" button.
// Run: node scripts/local-test/dob-release.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(num,seed){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.errs=errs;
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  await p.evaluate(async([num,seed])=>{
    __fake.seed(seed);
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u'+num,claims:{number:String(num)}}))+'.y');
    window.me=Object.assign({},seed['users/'+num]); window.showToast=(a,b)=>{window.__toast=a+' | '+b};
    document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display='';
  },[num,seed]);
  return p;
}
const vis=(p,id)=>p.evaluate(id=>{const e=document.getElementById(id);return !!e&&getComputedStyle(e).display!=='none'},id);

console.log('date of birth row');
let seed={'users/1111':{number:1111,name:'Alice'}};
let p=await fresh(1111,seed); await p.evaluate(()=>updateFeatureSettingsUI());
ok(await vis(p,'scb-dob-row'),'shown when the account has no date of birth');
ok(!(await vis(p,'scb-family-none-row')),'"Nothing to manage" is hidden then');
await p.evaluate(()=>{document.getElementById('scb-dob-input').value='2030-01-01'; return saveMyBirthdate();});
ok(await p.evaluate(()=>!me.birthdate),'a future date is refused');
await p.evaluate(()=>{document.getElementById('scb-dob-input').value=new Date().getFullYear()-5+'-01-01'; return saveMyBirthdate();});
ok(await p.evaluate(()=>!me.birthdate),'an age under the minimum is refused');
await p.evaluate(()=>{document.getElementById('scb-dob-input').value='1995-05-05'; return saveMyBirthdate();});
let r=await p.evaluate(()=>({me:me.birthdate,tier:me.accountTier,srv:__fake.get('users/1111'),priv:__fake.get('users_private/1111')}));
ok(r.me==='1995-05-05'&&r.tier==='adult','saved and tier becomes adult '+JSON.stringify([r.me,r.tier,r.srv&&r.srv.accountTier]));
ok(r.priv&&r.priv.birthdate==='1995-05-05'&&r.srv&&!r.srv.birthdate,'written to the private record, not the shared list');
ok(!(await vis(p,'scb-dob-row'))&&await vis(p,'scb-child-accounts-row'),'row disappears and child accounts row appears');
await p.evaluate(()=>{document.getElementById('scb-dob-input').value='2000-01-01'; return saveMyBirthdate();});
ok(await p.evaluate(()=>me.birthdate)==='1995-05-05','cannot be changed once saved');
r=await p.evaluate(()=>{ const y=new Date().getFullYear(), at=(b,t)=>{me.birthdate=b;me.accountTier=t;return myTier()+(isMinorAccount()?' minor':'');};
  return [at((y-19)+'-01-01','minor'),at((y-12)+'-01-01','adult'),at('','minor'),at('','adult')]; });
ok(r.join()==='adult,minor minor,minor minor,adult','the age group follows the birth date, and the saved one is used only without a date '+JSON.stringify(r));

console.log('linking a parent');
r=await p.evaluate(async()=>{
  const y=new Date().getFullYear(), sent=[], out={}; me.birthdate=(y-14)+'-01-01';
  __fake.seed({'users/1111':{number:1111,name:'Alice'},'users/2222':{number:2222,name:'Grown',accountTier:'minor'}});
  let reply={ok:true,status:200,data:{ok:true}};
  window.checkPasswordWithServer=async()=>'ok'; window._prepareProof=async(n,q)=>({proof:{password:'made-from-'+q.password}});
  window._parentWorker=async(route,body)=>{ sent.push([route,body]); return reply; };
  const go=async()=>{ usersCache=[]; me.linkedParent=null; document.getElementById('scb-link-parent-number').value='2222'; document.getElementById('scb-link-parent-password').value='pw'; document.getElementById('scb-link-pin').value='4821'; await submitLinkParent(); return me.linkedParent; };
  const err=()=>[...document.querySelectorAll('#scb-link-parent-modal [id*="err"]')].map(e=>e.textContent).join(' ');
  out.linked=await go(); out.sent=sent[0];
  for(const [k,v] of [['adult',{ok:false,status:403,data:{notAdult:true}}],['wrong',{ok:false,status:403,data:{wrongPassword:true}}],['many',{ok:false,status:429,data:{}}]]){ reply=v; out[k]=[await go(),err()]; }
  return out; });
ok(r.linked===2222&&r.sent[0]==='parent/link'&&r.sent[1].password==='made-from-pw','the parent\'s password goes to the server to be checked '+JSON.stringify(r.sent));
ok(!r.adult[0]&&/18 or older/.test(r.adult[1])&&!r.wrong[0]&&/password is incorrect/.test(r.wrong[1])&&!r.many[0]&&/Too many/.test(r.many[1]),'each refusal says why '+JSON.stringify([r.adult,r.wrong,r.many]));
ok(p.errs.length===0,'no page errors '+p.errs.join(';'));

console.log('release number');
seed={'users/2015':{number:2015,name:'Owner'},'users/1111':{number:1111,name:'Deleted User',deleted:true},'users/3333':{number:3333,name:'Live'},'admin_site/reserved_numbers':[1111,4444]};
p=await fresh(2015,seed); await p.evaluate(()=>{window.confirm=()=>true; window.renderAdminUsersTab=()=>{}; usersCache=[{number:1111},{number:3333}];});
await p.evaluate(()=>adminReleaseNumber(3333));
r=await p.evaluate(()=>({u:__fake.get('users/3333'),t:window.__toast}));
ok(r.u&&/live account/.test(r.t),'a live account is refused');
await p.evaluate(()=>adminReleaseNumber(2015));
ok(await p.evaluate(()=>!!__fake.get('users/2015')),'the owner number is protected');
await p.evaluate(()=>adminReleaseNumber(1111));
r=await p.evaluate(()=>({u:__fake.get('users/1111'),res:__fake.get('admin_site/reserved_numbers')}));
ok(!r.u,'the deleted stub row is removed');
ok(JSON.stringify(r.res)==='[4444]','only that number leaves the reserved list');
await p.close();
p=await fresh(3333,{'users/3333':{number:3333,name:'Live'},'users/1111':{number:1111,deleted:true}});
await p.evaluate(()=>adminReleaseNumber(1111));
ok(await p.evaluate(()=>!!__fake.get('users/1111')),'a non-owner cannot release');
await b.close(); console.log(failed?failed+' FAILED':'all passed'); process.exit(failed?1:0);
})();
