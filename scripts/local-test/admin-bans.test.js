// Tests the owner's age-ban controls (choose a length, lift, default length).
// Run: node scripts/local-test/admin-bans.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(num){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.errs=errs;
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  await p.evaluate(async num=>{
    __fake.seed({['users/'+num]:{number:num,name:'Me'},'blacklist/dev_aaaaaa01':{deviceId:'dev_aaaaaa01',reason:'underage_signup',blockedAt:Date.now()-86400000},'blacklist/dev_bbbbbb02':{deviceId:'dev_bbbbbb02',reason:'underage_signup',blockedAt:Date.now(),permanent:true}});
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u'+num,claims:{number:String(num)}}))+'.y');
    window.me={number:num,name:'Me'}; window.showToast=(a,c)=>{window.__toast=a+' | '+c}; window.confirm=()=>true;
    document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display='';
  },num);
  return p;
}
const bl=(p,id)=>p.evaluate(id=>__fake.get('blacklist/'+id),id);

let p=await fresh(2015);
await p.evaluate(()=>{ document.getElementById('admin-dashboard-body')||document.body.insertAdjacentHTML('beforeend','<div id="admin-dashboard-body"></div>'); renderAdminOwnerToolsTab(); });
await p.waitForTimeout(600);
ok(await p.evaluate(()=>document.querySelectorAll('select[data-ban-len]').length===2),'lists both bans');
ok(await p.evaluate(()=>/Permanent/.test(document.getElementById('admin-bans-section').innerText)),'shows that one is permanent');
await p.evaluate(()=>{ document.querySelector('select[data-ban-len="dev_aaaaaa01"]').value='30'; document.querySelector('[data-act="adminBanSet"][data-id="dev_aaaaaa01"]').click(); });
await p.waitForTimeout(500);
let e=await bl(p,'dev_aaaaaa01'); const D=86400000;
ok(e&&e.expiresAt>Date.now()+29*D&&e.expiresAt<Date.now()+31*D&&!e.permanent,'30 days sets an end date about 30 days away');
await p.evaluate(()=>{ document.querySelector('select[data-ban-len="dev_aaaaaa01"]').value='0'; document.querySelector('[data-act="adminBanSet"][data-id="dev_aaaaaa01"]').click(); });
await p.waitForTimeout(500); e=await bl(p,'dev_aaaaaa01');
ok(e.permanent===true&&e.expiresAt===undefined,'Permanent replaces the end date');
await p.evaluate(()=>{ document.querySelector('[data-act="adminBanLift"][data-id="dev_bbbbbb02"]').click(); }); await p.waitForTimeout(500);
ok((await bl(p,'dev_bbbbbb02'))==null&&(await bl(p,'dev_aaaaaa01'))!=null,'Lift removes only that ban');
await p.evaluate(()=>{ document.getElementById('admin-ban-default').value='90'; document.querySelector('[data-act="adminBanDefault"]').click(); }); await p.waitForTimeout(400);
ok(await p.evaluate(()=>__fake.get('admin_site/ban_settings/defaultDays'))===90,'the default length for new bans is saved');
await p.evaluate(()=>{ document.getElementById('admin-ban-default').value=''; document.querySelector('[data-act="adminBanDefault"]').click(); }); await p.waitForTimeout(400);
ok(await p.evaluate(()=>__fake.get('admin_site/ban_settings/defaultDays'))==null,'"Server default" clears it');
ok(p.errs.length===0,'no page errors'+(p.errs[0]?': '+p.errs[0]:''));

console.log('not the owner');
p=await fresh(3333);
await p.evaluate(()=>{ document.body.insertAdjacentHTML('beforeend','<div id="admin-bans-section"></div>'); return renderAdminBansSection(); });
ok(await p.evaluate(()=>document.getElementById('admin-bans-section').innerText==='') ,'nothing is shown');
await p.evaluate(()=>adminBanSet('dev_aaaaaa01')); await p.evaluate(()=>adminBanLift('dev_aaaaaa01'));
ok((await bl(p,'dev_aaaaaa01'))&&!(await bl(p,'dev_aaaaaa01')).permanent,'the functions refuse too: nothing changed');
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
