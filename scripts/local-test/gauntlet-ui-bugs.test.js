// Bugs the /gauntlet walk found (Dec 24 2026): a scheduled message lost when the app was closed,
// a square profile picture, clipped group buttons, an unreadable name on narrow phones, and
// English left over on translated screens.
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c) failed++;};
(async()=>{
const b=await chromium.launch();
const tidy=p=>p.evaluate(()=>{document.querySelectorAll('.overlay.visible').forEach(o=>closeModal(o.id)); document.querySelectorAll('#toast-container .toast').forEach(t=>t.remove());});
{
  const {p,errs}=await openApp(b,{viewport:{width:390,height:844}}); await tidy(p);
  const missed=(extra)=>p.evaluate(extra=>{
    const key=contacts.find(c=>c.number===2222).key;
    localStorage.setItem('cc_scheduled_msgs',JSON.stringify([Object.assign({id:7,from:me.number,convo:key,text:'happy birthday',sendAt:Date.now()-60000},extra)]));
    _showMissedScheduled();
    const row=document.getElementById('sched-missed-banner');
    return {shown:!!row, words:row?row.textContent:'', saved:localStorage.getItem('cc_scheduled_msgs')};
  },extra||{});
  let r=await missed();
  ok(r.shown&&/not sent/.test(r.words)&&/happy birthday/.test(r.words),'a missed scheduled message is shown to its owner');
  ok(/happy birthday/.test(r.saved),'it is not sent or dropped by itself');
  ok(await p.evaluate(()=>{const t=document.querySelector('#sched-missed-banner .tbr-text'); return t.scrollWidth<=t.clientWidth+1;}),'the whole notice is readable on a phone');
  await p.click('#sched-missed-banner .tbr-btn-ghost');
  r=await p.evaluate(()=>({row:!!document.getElementById('sched-missed-banner'),saved:localStorage.getItem('cc_scheduled_msgs')}));
  ok(!r.row&&r.saved===null,'Discard removes it');
  await missed();
  await p.evaluate(async()=>{ await openChat(contacts.find(c=>c.number===2222)); });
  await p.waitForTimeout(500);
  await p.evaluate(()=>{ document.getElementById('msg-input').value='half typed'; });
  await p.click('#sched-missed-banner .tbr-btn-action'); await p.waitForTimeout(1500);
  r=await p.evaluate(()=>({sent:[...document.querySelectorAll('#messages-wrap, #messages')].some(e=>e.textContent.includes('happy birthday'))||document.body.innerText.includes('happy birthday'),
    typed:document.getElementById('msg-input').value, saved:localStorage.getItem('cc_scheduled_msgs')}));
  ok(r.sent&&r.saved===null,'Send now sends it once');
  ok(r.typed==='half typed','what was being typed is kept');
  r=await missed({from:3333});
  ok(!r.shown,'another account on the same device never sees it');
  r=await p.evaluate(async()=>{ const mine=me; me=null; await _deliverScheduledMsg(7); me=mine; return localStorage.getItem('cc_scheduled_msgs'); });
  ok(/happy birthday/.test(r),'a timer firing while signed out keeps the message');

  await tidy(p); await p.evaluate(()=>openUserProfile(2222)); await p.waitForTimeout(600);
  r=await p.evaluate(()=>{const s=getComputedStyle(document.getElementById('user-profile-avatar')); return [s.borderRadius,s.display,s.alignItems,s.width];});
  ok(r[0]==='50%'&&r[1]==='flex'&&r[2]==='center'&&r[3]==='84px','the profile picture is round with a centred letter ('+r.join(' ')+')');

  for(const lang of ['de','ru']){
    await tidy(p); await p.evaluate(l=>setLanguage(l),lang); await p.waitForTimeout(1200); await tidy(p);
    await p.evaluate(()=>{openChat(convoByKey('grp_one')); openGroupPanel();}); await p.waitForTimeout(900);
    r=await p.evaluate(()=>[...document.querySelectorAll('#group-panel-overlay .modal-footer .btn')].filter(x=>x.offsetParent).map(x=>({over:x.scrollWidth>x.clientWidth+1,text:x.textContent.trim(),edit:x.id==='gp-edit-btn',display:getComputedStyle(x).display})));
    ok(r.length>=3&&r.every(x=>!x.over),lang+': no group button label is cut off');
    ok(r.filter(x=>x.edit).every(x=>x.display!=='inline-flex'),lang+': the Edit button centres its label');
  }
  await tidy(p); await p.evaluate(()=>{ setLanguage('de'); showDashboard(); }).catch(()=>{}); await p.waitForTimeout(400);
  await p.evaluate(()=>{ const x=document.createElement('div'); x.id='probe'; x.innerHTML='<span>✉️ 2 unread</span><span>● 1 online</span><span>pizza online</span><span>Business Mode</span>'; document.body.appendChild(x); });
  await p.waitForTimeout(600);
  r=await p.evaluate(()=>[...document.querySelectorAll('#probe span')].map(s=>s.textContent));
  ok(/ungelesen/.test(r[0])&&/1 online/.test(r[1])&&!/unread/.test(r[0]),'counts beside an emoji are translated');
  ok(r[2]==='pizza online','text that only ends like a count is left alone');
  ok(r[3]!=='Business Mode','settings text is translated');
  r=await p.evaluate(()=>{ const s=[...document.querySelectorAll('#dashboard-grid .dash-list-item [dir="auto"]')]; return {n:s.length, all:s.every(e=>e.getAttribute('translate')==='no')}; });
  ok(r.n>0&&r.all,'names and previews on the home cards are never translated and keep their own direction');
  ok(!errs.length,'no page errors '+errs.slice(0,2).join(' | '));
  await p.context().close();
}
{
  const {p}=await openApp(b,{viewport:{width:320,height:568}}); await tidy(p);
  await p.evaluate(()=>openChat(contacts.find(c=>c.number===2222))); await p.waitForTimeout(500);
  const w=await p.evaluate(()=>document.getElementById('chat-header-name').clientWidth);
  ok(w>=80,'the name is readable on a 320px phone ('+w+'px)');
  await p.context().close();
}
await b.close(); console.log(failed?failed+' FAILED':'all passed'); process.exit(failed?1:0);
})().catch(e=>{console.error(e);process.exit(1);});
