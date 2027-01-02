// The sign-up form: one account per double tap, ages by the person's own calendar, terms on the
// form itself, passwords trimmed wherever they are set, and no blank icons in What's New.
// Run: node scripts/local-test/signup-form.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs'); const path=require('path');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const errs=[];
const open=async(opts)=>{
  const p=await (await b.newContext(opts)).newPage(); p.on('pageerror',e=>errs.push(e.message)); p.on('dialog',d=>d.dismiss());
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); }catch(e){} });
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000); return p;
};
const p=await open();
await p.evaluate(()=>{
  window.__log=[]; const real=window.fetch; let made=false;
  const wait=ms=>new Promise(r=>setTimeout(r,ms)), json=(o,st)=>new Response(JSON.stringify(o),{status:st||200});
  window.fetch=async(u,i)=>{ const x=String(u);
    if(x.includes('blacklist-check')){ await wait(400); return json({blocked:false}); }
    if(x.includes('number-free')) return json({free:made?[]:[4321]});
    if(x.includes('signup/bootstrap')){ __log.push('bootstrap'); await wait(200); if(made) return json({},409); made=true; return json({ok:true,createdAt:1,saved:true}); }
    return real(u,i); };
  window.checkPasswordBreach=async()=>{ await wait(400); return 0; };
  window._tryUpgradeToCustomAuth=async()=>{ await wait(800); return true; };
  window.registerOrUpdate=async()=>{ __log.push('register '+(me&&me.number)); };
  window.sendWelcomeMessage=async()=>{}; window.launch=async()=>{ __log.push('launch'); };
  openModal('setup-modal'); switchAuthTab('signup'); window.resetTurnstile=()=>{}; _turnstileToken='t';
  const set=(id,v)=>{ document.getElementById(id).value=v; };
  set('setup-name','Test'); set('setup-email','new@example.com'); set('setup-number','4321'); set('setup-password','longenough1'); set('setup-birthdate','1990-01-01');
});
const btn=p.locator('#signup-view > button.btn-full');
await btn.dblclick();
ok(await btn.isDisabled(),'the button waits as soon as it is tapped');
await p.waitForTimeout(3500);
const r=await p.evaluate(()=>({log:__log.join(),err:document.getElementById('setup-error').textContent}));
ok(r.log==='bootstrap,register 4321,launch'&&!r.err,'a double tap makes one account and opens it ('+r.log+' '+r.err+')');

const links=await p.locator('#signup-view a').allInnerTexts();
ok(['Privacy Policy','Terms of Service'].every(t=>links.includes(t)),'the sign-up form links to the privacy policy and terms');

// Same limit as live-check.js, on a phone, for both tabs.
const phone=await open({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
for(const tab of ['signup','login']){
  const a=await phone.evaluate(t=>{ document.getElementById('landing-page').style.display='none'; openModal('setup-modal'); switchAuthTab(t);
    const m=document.querySelector('#setup-modal .modal'), ls=[...document.querySelectorAll('#'+t+'-view > .scb-u-171 a')].map(e=>e.getBoundingClientRect());
    return {n:ls.length,small:ls.filter(q=>q.height<28||q.width<28).map(q=>Math.round(q.width)+'x'+Math.round(q.height)),wide:m.scrollWidth>m.clientWidth+1}; },tab);
  ok(a.n===3&&!a.small.length&&!a.wide,tab+': the Terms links are big enough to tap '+JSON.stringify(a));
  if(process.env.SHOT) await phone.locator('#'+tab+'-view > .scb-u-171').screenshot({path:process.env.SHOT+'-'+tab+'.png'});
}

for(const tz of ['America/Los_Angeles','Europe/London','Pacific/Auckland']){
  const q=await open({timezoneId:tz});
  const a=await q.evaluate(()=>{ const on=days=>{ const d=new Date(); d.setDate(d.getDate()+days); const two=n=>String(n).padStart(2,'0'); return calcAge((d.getFullYear()-13)+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())); }; return [on(0),on(1)]; });
  ok(a[0]===13&&a[1]===12,tz+': 13 on the birthday, 12 the day before ('+a+')');
}

const src=f=>fs.readFileSync(path.join(__dirname,'../../js',f),'utf8');
for(const [file,re] of [['auth/login.js',/'recover-newpass-input'\)\.value\.trim\(\)/],['auth/login.js',/'chpwd-new'\)\.value\.trim\(\)/],['auth/recovery.js',/pwd=i\.new\.value\.trim\(\)/],['safety/family-meetings.js',/'scb-child-password'\)\.value\.trim\(\)/]])
  ok(re.test(src(file)),file+' saves a new password without outside spaces, as log-in reads it');

const blank=await p.evaluate(()=>CHANGELOG.flatMap(v=>v.items).filter(i=>!CHANGELOG_ICONS[i.icon]).map(i=>i.icon));
ok(!blank.length,'every What\'s New line has an icon'+(blank.length?': '+[...new Set(blank)]:''));
ok(!errs.length,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
