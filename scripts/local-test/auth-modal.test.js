// The sign up / log in card is centred and nothing of the app shows behind it.
// Run: node scripts/local-test/auth-modal.test.js
const {chromium,devices}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
for(const [name,opts] of [['phone',devices['iPhone 14']],['small phone',devices['iPhone SE']],['desktop',{viewport:{width:1280,height:800}}]]){
  const ctx=await b.newContext(opts); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2200);
  await p.evaluate(()=>{ document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display=''; openModal('setup-modal'); });
  await p.waitForTimeout(500);
  const r=await p.evaluate(()=>{ const m=document.querySelector('#setup-modal .modal').getBoundingClientRect(); return {gapTop:m.top,gapBottom:innerHeight-m.bottom,gapL:m.left,gapR:innerWidth-m.right,shell:getComputedStyle(document.getElementById('shell')).visibility,sideways:document.documentElement.scrollWidth>innerWidth,radiusBottom:getComputedStyle(document.querySelector('#setup-modal .modal')).borderBottomLeftRadius}; });
  ok(r.shell==='hidden',name+': the chat list is hidden behind it');
  ok(Math.abs(r.gapTop-r.gapBottom)<2&&Math.abs(r.gapL-r.gapR)<2,name+': centred, gaps '+[r.gapTop,r.gapBottom,r.gapL,r.gapR].map(Math.round).join('/'));
  ok(r.gapBottom>=8&&parseFloat(r.radiusBottom)>0,name+': not a bottom sheet (space below, rounded corners)');
  ok(!r.sideways&&errs.length===0,name+': no sideways scroll or errors');
  await p.evaluate(()=>closeModal('setup-modal')); await p.waitForTimeout(300);
  ok(await p.evaluate(()=>getComputedStyle(document.getElementById('shell')).visibility!=='hidden'),name+': the app shows again when it closes');
  await ctx.close();
}
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
