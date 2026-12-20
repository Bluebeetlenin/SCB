// Live PII probe. Signs in as a TEST account (never a real one) and reads the public `users` list the way any
// signed-in session can. Fails if other accounts' email or birth date are readable there. Prints COUNTS only, never a value.
//   SCB_NUMBER=9003 SCB_PW='...' node scripts/local-test/live-pii-check.js [--url=https://...] [--strict-pwd]
// The password is read from the environment only. It is never printed, never saved, and no screenshot
// is taken while it is on screen. --strict-pwd fails if any other account still has a readable password hash (use it after the pwd strip). Use test accounts only. Exit 1 on any failure.
const {chromium,devices}=require('playwright'); const fs=require('fs'); const path=require('path');
const args=process.argv.slice(2);
const urlArg=args.find(a=>a.startsWith('--url='));
const BASE=(urlArg?urlArg.slice(6):'https://socloudybro.vercel.app').replace(/\/$/,'');
const out=args.find(a=>!a.startsWith('--'))||fs.mkdtempSync(path.join(require('os').tmpdir(),'scb-livelogin-'));
fs.mkdirSync(out,{recursive:true});
const STRICT_PWD=args.includes('--strict-pwd');
const NUM=process.env.SCB_NUMBER, PW=process.env.SCB_PW;
if(!NUM||!PW){ console.error('Set SCB_NUMBER and SCB_PW in the environment.'); process.exit(2); }
let failed=0, warned=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;}; const warn=m=>{console.log('  WARN '+m); warned++;};

(async()=>{
console.log('Live PII check · '+BASE+' · account #'+NUM+'\n');
const b=await chromium.launch();
for(const [name,opts] of [['iPhone 14',devices['iPhone 14']],['Laptop 1366x768',{viewport:{width:1366,height:768}}]]){
  console.log(name);
  const ctx=await b.newContext({...opts}); const p=await ctx.newPage();
  const errs=[],csp=[];
  p.on('pageerror',e=>errs.push(String(e.message).slice(0,140)));
  p.on('console',m=>{ const t=m.text(); if(/violates/i.test(t)&&!/\[Report Only\]/i.test(t)&&!/apis\.google\.com\/js\/api\.js/.test(t)) csp.push(t.slice(0,160)); });
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
  await p.goto(BASE+'/SoCloudyBro.html',{waitUntil:'load',timeout:45000});
  await p.waitForTimeout(3500);
  await p.evaluate(()=>{ document.getElementById('landing-page').style.display='none'; openModal('setup-modal'); if(typeof switchAuthTab==='function') switchAuthTab('login'); if(typeof loginByNumber!=='undefined'&&!loginByNumber) toggleLoginMode(); });
  await p.fill('#login-email',String(NUM)); await p.fill('#login-password',PW);
  await p.click('#login-btn');
  // Wait for the app, an error, or a two-factor step.
  let state='timeout';
  for(let i=0;i<40;i++){
    await p.waitForTimeout(1000);
    state=await p.evaluate(()=>{ const sh=document.getElementById('shell'); const setup=document.getElementById('setup-modal'); const err=(document.getElementById('login-error')||{}).textContent||'';
      if(typeof me!=='undefined'&&me&&me.number&&sh&&getComputedStyle(sh).visibility!=='hidden'&&!(setup&&setup.classList.contains('visible'))) return 'in';
      if(/code|authenticator|verification/i.test((document.querySelector('#setup-modal.visible')||{}).innerText||'')&&/6-digit|authenticator/i.test((document.querySelector('#setup-modal.visible')||{}).innerText||'')) return 'needs2fa';
      if(err.trim()) return 'error:'+err.trim().slice(0,100);
      return 'waiting'; });
    if(state!=='waiting') break;
  }
  if(state==='needs2fa'){ warn('this account has two-factor sign-in on, so the check stopped at the code screen'); await ctx.close(); continue; }
  ok(state==='in','signs in'+(state!=='in'?' ('+state+')':''));
  if(state!=='in'){ await ctx.close(); continue; }
  await p.waitForTimeout(3000);
  await p.waitForTimeout(2500);
  const r=await p.evaluate(async()=>{
    const snap=await firebase.database().ref('users').get(); const v=snap.val()||{}; const list=Array.isArray(v)?v:Object.values(v);
    let others=0,withEmail=0,withBirth=0,withBday=0,withPwd=0;
    for(const u of list){ if(!u||u.number==null||u.number===me.number) continue; others++; if(u.email) withEmail++; if(u.birthdate) withBirth++; if(u.bday) withBday++; if(u.pwd) withPwd++; }
    return {others,withEmail,withBirth,withBday,withPwd};
  });
  console.log('  info other accounts seen: '+r.others+', with public email: '+r.withEmail+', with public birth date: '+r.withBirth+', with month-day: '+r.withBday+', with a readable password hash: '+r.withPwd);
  ok(r.others>0,'the user list was readable (so the counts mean something)');
  ok(r.withEmail===0,'no other account has a readable email');
  ok(r.withBirth===0,'no other account has a readable birth date');
  if(STRICT_PWD) ok(r.withPwd===0,'no other account has a readable password hash');
  else if(r.withPwd>0) warn(r.withPwd+' other account(s) still have a readable password hash (run with --strict-pwd after "migrate pwd strip")');
  ok(errs.length===0,'no script errors'+(errs[0]?': '+errs[0]:''));
  await ctx.close();
}
await b.close();
console.log((failed?`\n${failed} FAILED`:'\nall passed')+(warned?`, ${warned} warning${warned===1?'':'s'}`:''));
process.exit(failed?1:0);
})().catch(e=>{ console.error(String(e.message||e).replace(new RegExp(PW.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'),'***')); process.exit(1); });
