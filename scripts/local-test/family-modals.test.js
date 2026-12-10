// The two Family rows must open different views of the dialog.
// Run: node scripts/local-test/family-modals.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
await p.evaluate(async()=>{
  __fake.seed({'users/1111':{number:1111,name:'Parent',birthdate:'1985-05-05'},'users/4001':{number:4001,name:'Little Sam',childOf:1111,birthdate:'2020-01-01'},'users/4002':{number:4002,name:'Teen Alex',linkedParent:1111,birthdate:'2010-01-01'}});
  await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y');
  window.me={number:1111,name:'Parent',birthdate:'1985-05-05'}; window.showToast=()=>{};
  document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display='';
});
const view=async()=>{ await p.waitForTimeout(500); return p.evaluate(()=>({title:document.getElementById('scb-child-title').textContent,add:getComputedStyle(document.getElementById('scb-child-add')).display!=='none',list:document.getElementById('scb-managed-list').innerText})); };
await p.evaluate(()=>openChildAccountsModal('child')); let v=await view();
ok(/Child Accounts/.test(v.title)&&v.add&&/Little Sam/.test(v.list)&&!/Teen Alex/.test(v.list),'child row: add form and only child profiles: '+JSON.stringify(v.list.slice(0,40)));
await p.evaluate(()=>closeModal('scb-child-modal'));
await p.evaluate(()=>openChildAccountsModal('linked')); v=await view();
ok(/Linked Accounts/.test(v.title)&&!v.add&&/Teen Alex/.test(v.list)&&!/Little Sam/.test(v.list),'linked row: no add form and only linked accounts');
await p.evaluate(()=>closeModal('scb-child-modal'));
await p.evaluate(()=>openChildAccountsModal('child')); v=await view();
ok(/Child Accounts/.test(v.title)&&v.add,'reopening the child view puts everything back');
ok(errs.length===0,'no page errors'+(errs[0]?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
