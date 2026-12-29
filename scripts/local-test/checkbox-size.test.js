// Every checkbox and radio must be big enough to see and tap (a "width:auto" once squeezed them to 2px).
// Run: node scripts/local-test/checkbox-size.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1280,height:800}}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(1800);
await p.evaluate(async()=>{
  __fake.seed({'users/1111':{number:1111,name:'Parent',birthdate:'1985-05-05'},'users/4001':{number:4001,name:'Sam',childOf:1111,birthdate:'2020-01-01'}});
  await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y');
  window.me={number:1111,name:'Parent',birthdate:'1985-05-05'}; document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display='';
});
await p.evaluate(()=>openChildAccountsModal('child')); await p.waitForTimeout(700);
const small=await p.evaluate(()=>{
  document.querySelectorAll('.overlay').forEach(o=>o.classList.add('visible'));
  const out=[]; document.querySelectorAll('input[type=checkbox],input[type=radio]').forEach(i=>{ const r=i.getBoundingClientRect(); if(r.width>0&&r.height>0&&(r.width<14||r.height<14)) out.push((i.id||i.name||i.className||i.parentElement.className)+' '+Math.round(r.width)+'x'+Math.round(r.height)); });
  return {out,total:document.querySelectorAll('input[type=checkbox],input[type=radio]').length};
});
ok(small.total>5,'found '+small.total+' checkboxes/radios to measure');
ok(small.out.length===0,'none are squeezed below 14px'+(small.out.length?': '+small.out.join(', '):''));
const managed=await p.evaluate(()=>{ const c=document.querySelector('#scb-managed-list input[type=checkbox]'); if(!c) return null; const r=c.getBoundingClientRect(); return [Math.round(r.width),Math.round(r.height)]; });
ok(managed&&managed[0]>=14&&managed[1]>=14,'the restriction checkboxes in the child dialog are visible: '+JSON.stringify(managed));
ok(errs.length===0,'no page errors'+(errs[0]?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
