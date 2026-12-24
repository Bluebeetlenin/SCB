// Sends ONE labelled message on the REAL site from the test account to a second TEST account, then
// reloads and reads it back. It writes live data, so it runs only by hand (live-send-check.yml).
//   SCB_NUMBER=... SCB_PW='...' node scripts/local-test/live-send-check.js [--url=https://...]
// Both accounts must be named DeveloperAgent..., so it can never message a real person.
const {chromium}=require('playwright');
const BASE=((process.argv.find(a=>a.startsWith('--url='))||'').slice(6)||'https://socloudybro.vercel.app').replace(/\/$/,'');
const NUM=process.env.SCB_NUMBER, PW=process.env.SCB_PW;
const FROM=process.env.SCB_FROM||'DeveloperAgent', TO=process.env.SCB_TO||'DeveloperAgentB';
if(!NUM||!PW){ console.error('Set SCB_NUMBER and SCB_PW in the environment.'); process.exit(2); }
if(!/^DeveloperAgent/.test(FROM)||!/^DeveloperAgent/.test(TO)||FROM===TO){ console.error('Only two different DeveloperAgent test accounts may be used.'); process.exit(2); }
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c) failed++; return c;};
(async()=>{
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1366,height:768}});
const errs=[]; p.on('pageerror',e=>errs.push(String(e.message).slice(0,140)));
p.on('console',m=>{ if(/unhandled rejection|SCB-SYS-06/i.test(m.text())) errs.push(m.text().slice(0,200)); });
const done=async()=>{ await b.close(); console.log(failed?failed+' FAILED':'all passed'); process.exit(failed?1:0); };
await p.addInitScript(()=>{ try{ ['scb_storage_consent','scb_cookie_consent','cc_tutorial_done'].forEach(k=>localStorage.setItem(k,'1')); }catch(e){} });
await p.goto(BASE+'/SoCloudyBro.html',{waitUntil:'load',timeout:45000}); await p.waitForTimeout(3500);
await p.evaluate(()=>{ document.getElementById('landing-page').style.display='none'; openModal('setup-modal'); switchAuthTab('login'); if(!loginByNumber) toggleLoginMode(); });
await p.fill('#login-email',String(NUM)); await p.fill('#login-password',PW); await p.click('#login-btn');
const signedIn=()=>p.waitForFunction(()=>typeof me!=='undefined'&&me&&me.number&&typeof launched!=='undefined'&&launched,null,{timeout:45000}).then(()=>true,()=>false);
if(!ok(await signedIn(),'signs in')) return done();
await p.waitForTimeout(5000);
const who=await p.evaluate(async([FROM,TO])=>{
  const users=await getUsers(); const mine=users.find(u=>u.number===me.number)||me;
  const found=users.filter(u=>!u.deleted&&!u.banned&&dec(u.name||'')===TO);
  return {from:dec(mine.name||'')===FROM, matches:found.length, to:found.length===1?found[0].number:0};
},[FROM,TO]);
if(!ok(who.from,'the signed-in account is '+FROM)) return done();
if(!ok(who.matches===1,'exactly one account is named '+TO+' (found '+who.matches+')')) return done();
const text='Test message from '+FROM+' · '+new Date().toISOString().slice(0,19)+'Z';
const openTo=()=>p.evaluate(async n=>{
  document.querySelectorAll('.overlay.visible').forEach(o=>closeModal(o.id));
  const have=contacts.find(c=>c.number===n&&c.type!=='group');
  // An unaccepted message request has no message box; adding the number accepts it.
  if(have&&!isRequest(have)){ await openChat(have); return; }
  openModal('add-modal'); document.getElementById('add-num').value=String(n); await submitAdd();
},who.to);
// Note who closes the chat panel (function names only).
await p.evaluate(()=>{ window.__closed=[]; const real=hideAll; hideAll=function(){ window.__closed.push((new Error().stack||'').split('\n').slice(2,6).map(l=>l.trim().split(' ')[1]||'?').join('<')); return real.apply(this,arguments); }; });
await openTo(); await p.waitForTimeout(2500);
if(!ok(await p.evaluate(n=>!!activeConvo&&activeConvo.number===n,who.to),'the chat with '+TO+' opens')) return done();
const shown=()=>p.waitForSelector('#msg-input',{state:'visible',timeout:15000}).then(()=>true,()=>false);
// A late home-screen redraw can close the chat once: open it again before giving up.
if(!await shown()) await openTo();
if(!ok(await shown(),'the message box is on screen')){
  // ids and styles only, never page text
  console.log('  FAIL hidden by: '+await p.evaluate(()=>{ const o=[]; for(let e=document.getElementById('msg-input');e;e=e.parentElement){ const s=getComputedStyle(e); if(s.display==='none'||s.visibility==='hidden') o.push((e.id||e.tagName)+' '+s.display+'/'+s.visibility); } return (o.join(', ')||'nothing')+' | body: '+document.body.className+' | open: '+[...document.querySelectorAll('.overlay.visible,#settings-panel.visible,#chat-panel.visible')].map(e=>e.id).join(','); }));
  console.log('  FAIL closed by: '+await p.evaluate(()=>(window.__closed||[]).join(' ; ')||'nothing'));
  // Open it again, awaited, so a failure inside openChat is reported (function names and message only).
  console.log('  FAIL opening says: '+await p.evaluate(async n=>{
    const c=contacts.find(x=>x.number===n&&x.type!=='group'); if(!c) return 'no contact';
    try{ await openChat(c); }catch(e){ return String(e&&e.stack||e).split('\n').slice(0,6).join(' | ').slice(0,500); }
    return 'no error | request '+isRequest(c)+' | locked '+!!lockedChats[c.key]+' | tabs '+openTabs.length+' | panel '+document.getElementById('chat-panel').className;
  },who.to));
  console.log('  FAIL script errors: '+(errs.join(' ; ')||'none'));
}
// Send even if the screen would not open, through the app's own send; the screen failure still fails the run.
if(!ok(await p.evaluate(n=>!!activeConvo&&activeConvo.number===n,who.to),'the current chat is '+TO)) return done();
await p.evaluate(async t=>{ document.getElementById('msg-input').value=t; await sendMsg(); },text);
await p.waitForTimeout(8000);
// Read it back after a reload, so what is checked is what the database holds, not the screen.
await p.reload({waitUntil:'load'});
if(!ok(await signedIn(),'still signed in after a reload')) return done();
await p.waitForTimeout(5000);
const seen=await p.evaluate(async([n,t])=>{ const all=await getConvos(); const k='dm_'+[me.number,n].sort((a,b)=>a-b).join('_'); const c=all.find(x=>x&&x.key===k); if(!c) return false; const aes=await getConvoAesKey(c);
  for(const m of c.messages||[]){ if(!m||m.from!==me.number) continue;
    const got=m.ctext?(aes?await aesDec(aes,m.ctext):null):dec(m.text||'');
    if(got===t) return true; }
  return false; },[who.to,text]);
ok(seen,'the message is stored and reads back: "'+text+'"');
ok(!errs.length,'no script errors'+(errs[0]?': '+errs[0]:''));
await done();
})().catch(e=>{ console.error(String(e.message||e).split(PW).join('***')); process.exit(1); });
