// Logged-in check of the REAL deployed site with a TEST account. Writes only what a normal sign-in writes
// (session, last seen). It sends no messages and changes no settings.
//   SCB_NUMBER=2701 SCB_PW='...' node scripts/local-test/live-login-check.js [outDir] [--url=https://...]
// The password is read from the environment only. It is never printed, never saved, and no screenshot
// is taken while it is on screen. Use test accounts only. Exit 1 on any failure.
const {chromium,devices}=require('playwright'); const fs=require('fs'); const path=require('path');
const args=process.argv.slice(2);
const urlArg=args.find(a=>a.startsWith('--url='));
const BASE=(urlArg?urlArg.slice(6):'https://socloudybro.vercel.app').replace(/\/$/,'');
const out=args.find(a=>!a.startsWith('--'))||fs.mkdtempSync(path.join(require('os').tmpdir(),'scb-livelogin-'));
fs.mkdirSync(out,{recursive:true});
const NUM=process.env.SCB_NUMBER, PW=process.env.SCB_PW;
if(!NUM||!PW){ console.error('Set SCB_NUMBER and SCB_PW in the environment.'); process.exit(2); }
let failed=0, warned=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;}; const warn=m=>{console.log('  WARN '+m); warned++;};

(async()=>{
console.log('Live login check · '+BASE+' · account #'+NUM+'\n');
const b=await chromium.launch();
for(const [name,opts] of [['iPhone 14',devices['iPhone 14']],['Laptop 1366x768',{viewport:{width:1366,height:768}}]]){
  console.log(name);
  const ctx=await b.newContext({...opts}); const p=await ctx.newPage();
  const errs=[],csp=[];
  p.on('pageerror',e=>errs.push(String(e.message).slice(0,140)));
  p.on('console',m=>{ const t=m.text(); if(/violates/i.test(t)&&!/report[- ]only/i.test(t)&&!/apis\.google\.com\/js\/api\.js/.test(t)) csp.push(t.slice(0,160)); });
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
  if(state!=='in'){ // facts only, no page text: which login step is showing
    const d=await p.evaluate(()=>({views:[...document.querySelectorAll('[id$="-view"]')].filter(e=>e.offsetParent!==null||getComputedStyle(e).display!=='none').map(e=>e.id).slice(0,8), btn:(document.getElementById('login-btn')||{}).textContent, auth:(typeof firebase!=='undefined'&&firebase.auth().currentUser)?{anon:firebase.auth().currentUser.isAnonymous}:null}));
    console.log('  info visible steps: '+JSON.stringify(d)); }
  if(state!=='in'){ await ctx.close(); continue; }
  await p.waitForTimeout(3000);
  const r=await p.evaluate(async()=>{
    const res={};
    res.number=me.number; res.tier=(typeof myTier==='function')?myTier():null;
    try{ res.connected=await new Promise(ok=>{ const t=setTimeout(()=>ok(null),8000); firebase.database().ref('.info/connected').once('value',s=>{clearTimeout(t);ok(s.val())}); }); }catch(e){ res.connected=null; }
    res.sidebar=!!document.getElementById('sidebar')&&document.querySelectorAll('.sb-item').length;
    res.sideways=document.documentElement.scrollWidth>innerWidth+1;
    res.splashGone=!document.getElementById('scb-splash')||getComputedStyle(document.getElementById('scb-splash')).display==='none'||getComputedStyle(document.getElementById('scb-splash')).opacity==='0';
    return res; });
  ok(r.connected===true,'database connection is live (.info/connected = '+r.connected+')');
  ok(r.splashGone,'splash is gone');
  ok(!r.sideways,'no sideways scroll');
  // The published rules: friends answers, and meetings can't be listed all at once.
  // The first answer depends on the connection, so wait for it. More than 15 seconds is a failure.
  const waited=await p.evaluate(async()=>{ const t=Date.now(); while(typeof friendsState==='function'&&friendsState()==='loading'&&Date.now()-t<15000) await new Promise(r=>setTimeout(r,100)); return Date.now()-t; });
  if(waited>1000) warn('friends took '+((3000+waited)/1000).toFixed(1)+' s after sign-in');
  const rules=await p.evaluate(async()=>{
    let meetings='readable';
    try{ await firebase.database().ref('syntax_meetings').once('value'); }catch(e){ meetings='refused'; }
    return {friends:typeof friendsState==='function'?friendsState():'not in this version', meetings};
  });
  ok(rules.friends==='on','friends is switched on (state: '+rules.friends+')');
  ok(rules.meetings==='refused','meetings cannot be listed all at once ('+rules.meetings+')');
  console.log('  info signed in as #'+r.number+', tier '+r.tier+', '+r.sidebar+' chats in the list');
  await p.screenshot({path:path.join(out,name.replace(/\W+/g,'_')+'-1-home.png')});
  // Open a chat if there is one (read-only), then Settings and the Family dialogs.
  if(r.sidebar>0){ await p.evaluate(()=>{ const i=document.querySelector('.sb-item'); i&&i.click(); }); await p.waitForTimeout(1500);
    ok(await p.evaluate(()=>!!document.querySelector('#chat-header-name')&&document.querySelector('#chat-header-name').textContent.trim().length>0),'a chat opens'); await p.screenshot({path:path.join(out,name.replace(/\W+/g,'_')+'-2-chat.png')}); }
  await p.evaluate(()=>{ try{ if(typeof closeModal==='function') document.querySelectorAll('.overlay.visible').forEach(o=>closeModal(o.id)); }catch(e){} });
  await p.waitForTimeout(600); await p.evaluate(()=>{ document.querySelectorAll('.overlay.visible').forEach(o=>closeModal(o.id)); showSettings(); }); await p.waitForTimeout(1200);
  // The account's own "set up a security question" prompt can pop up late. It is the app's normal prompt, not a fault: note it, dismiss it (without answering), then check Settings.
  { const late=await p.evaluate(()=>{ const o=document.getElementById('secq-setup-modal'); if(o&&o.classList.contains('visible')){ closeModal('secq-setup-modal'); return true; } return false; }); if(late){ console.log('  info the security-question prompt appeared; dismissed without answering'); await p.waitForTimeout(500); } }
  { const st=await p.evaluate(()=>({panel:!!document.querySelector('#settings-panel.visible'),overlays:[...document.querySelectorAll('.overlay.visible')].map(o=>o.id)})); ok(st.panel&&st.overlays.length===0,'Settings opens as one panel with no dialog on top'+(st.overlays.length?' (open: '+st.overlays.join(', ')+')':'')); }
  await p.screenshot({path:path.join(out,name.replace(/\W+/g,'_')+'-3-settings.png')});
  const fam=await p.evaluate(()=>{ const a=document.getElementById('scb-child-accounts-row'), l=document.getElementById('scb-linked-accounts-row'), d=document.getElementById('scb-dob-row'); const vis=e=>!!e&&getComputedStyle(e).display!=='none'; return {child:vis(a),linked:vis(l),dob:vis(d)}; });
  console.log('  info family rows shown: '+JSON.stringify(fam));
  const small=await p.evaluate(()=>{ const o=document.querySelector('#settings-panel'); if(!o) return []; return [...o.querySelectorAll('input[type=checkbox],input[type=radio]')].filter(i=>{const q=i.getBoundingClientRect();return q.width>0&&(q.width<14||q.height<14)}).length; });
  ok(small===0,'no squeezed checkboxes in Settings');
  // The two Family dialogs (read-only: they only list accounts you manage).
  if(fam.child&&fam.linked){
    const dlg=async mode=>{ await p.evaluate(m=>{ document.querySelectorAll('.overlay.visible').forEach(o=>closeModal(o.id)); openChildAccountsModal(m); },mode); await p.waitForTimeout(1500);
      return p.evaluate(()=>({title:document.getElementById('scb-child-title').textContent,add:getComputedStyle(document.getElementById('scb-child-add')).display!=='none',n:document.querySelectorAll('.overlay.visible').length,boxes:[...document.querySelectorAll('#scb-managed-list input[type=checkbox]')].map(i=>Math.round(i.getBoundingClientRect().width))})); };
    const c=await dlg('child'), l=await dlg('linked');
    ok(/Child/.test(c.title)&&c.add&&c.n===1&&/Linked/.test(l.title)&&!l.add&&l.n===1,'Child and Linked rows open different dialogs ('+c.title+' / '+l.title+')');
    ok([...c.boxes,...l.boxes].every(w=>w>=14),'restriction checkboxes are visible ('+(c.boxes.length+l.boxes.length)+' checked)');
    await p.screenshot({path:path.join(out,name.replace(/\W+/g,'_')+'-4-linked.png')});
  }
  ok(errs.length===0,'no script errors'+(errs[0]?': '+errs[0]:''));
  ok(csp.length===0,'no CSP violations'+(csp[0]?': '+csp[0]:''));
  await ctx.close();
}
await b.close();
console.log('\nScreenshots in '+out);
console.log((failed?`\n${failed} FAILED`:'\nall passed')+(warned?`, ${warned} warning${warned===1?'':'s'}`:''));
process.exit(failed?1:0);
})().catch(e=>{ console.error(String(e.message||e).replace(new RegExp(PW.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'),'***')); process.exit(1); });
