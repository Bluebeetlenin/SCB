// Runs the app in Firefox and WebKit (Safari's engine) as well as Chromium.
// Setup (once per container): see scripts/local-test/README.md "Other browsers".
// Run: PLAYWRIGHT_BROWSERS_PATH=/tmp/pwx/browsers node scripts/local-test/engines.js [outDir]
const pw=require('playwright'); const s=require('./serve'); const fs=require('fs'); const path=require('path');
const out=process.argv[2]||'engines-out'; fs.mkdirSync(out,{recursive:true});
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const sizes=[['phone',{viewport:{width:390,height:844},hasTouch:true,isMobile:false}],['desktop',{viewport:{width:1280,height:800}}]];
(async()=>{
for(const eng of ['chromium','firefox','webkit']){
  let b; try{ b=await pw[eng].launch(); }catch(e){ console.log('SKIP '+eng+' (not installed: '+e.message.split('\n')[0]+')'); continue; }
  for(const [sz,opts] of sizes){
    console.log(eng+' / '+sz);
    const ctx=await b.newContext(opts), p=await ctx.newPage(); const errs=[];
    p.on('pageerror',e=>errs.push(e.message));
    await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
    await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
    await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2500);
    ok(errs.length===0,'loads with no script errors'+(errs.length?': '+errs[0]:''));
    ok(await p.evaluate(()=>{ const sp=document.getElementById('splash'); return !sp||getComputedStyle(sp).display==='none'||getComputedStyle(sp).opacity==='0'||!sp.offsetParent; }),'splash is gone');
    await p.evaluate(()=>{ const l=document.getElementById('landing-page'); if(l) l.style.display='none'; document.getElementById('shell').style.display=''; openModal('setup-modal'); });
    await p.waitForTimeout(600);
    const r=await p.evaluate(()=>{ const m=document.querySelector('#setup-modal .modal').getBoundingClientRect(); return {top:m.top,bottom:innerHeight-m.bottom,l:m.left,r:innerWidth-m.right,shell:getComputedStyle(document.getElementById('shell')).visibility,side:document.documentElement.scrollWidth>innerWidth}; });
    ok(r.shell==='hidden','the app is hidden behind the sign-up card');
    ok(Math.abs(r.top-r.bottom)<3&&Math.abs(r.l-r.r)<3,'the card is centred');
    ok(!r.side,'no sideways scroll');
    await p.screenshot({path:path.join(out,eng+'-'+sz+'.png')});
    await ctx.close();
  }
  await b.close();
}
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
