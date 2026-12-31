// The unread count on the tab icon and in the title.
// Run: node scripts/local-test/unread-badge.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b,{init:p=>p.addInitScript(()=>{
  window._hide=false; window._badges=[];
  Object.defineProperty(document,'hidden',{get:()=>window._hide,configurable:true});
  navigator.setAppBadge=n=>{ window._badges.push(n); return Promise.resolve(); };
})});
const r=await p.evaluate(async()=>{
  const settle=()=>new Promise(r=>setTimeout(r,600));
  const icon=()=>{ const h=document.querySelector('link[rel="icon"]').getAttribute('href'); return h.startsWith('data:')?(/>([\d+]+)<\/text>/.exec(decodeURIComponent(h))||[])[1]:h; };
  const look=async()=>{ renderSidebar(); await settle(); return icon()+' '+document.title; };
  window.getConvos=async()=>convosCache; // the app reloads chats on its own; keep the ones edited here
  const dm=convoByKey('dm_1111_2222'), grp=convoByKey('grp_one'), stranger=convoByKey('dm_1111_4444');
  [dm,grp].forEach(c=>c.messages.forEach(m=>_markLocallySeen(m.id)));
  let n=0; const add=(c,from,extra)=>{ const m={id:'u'+(++n),from,sender:from,text:'hello',time:Date.now(),...extra}; c.messages.push(m); return m; };
  const out={};
  activeConvo=null;
  out.none=await look(); _badges.length=0;
  add(stranger,4444); out.request=await look();
  add(dm,2222); out.one=await look();
  const img=new Image(); out.draws=await new Promise(r=>{ img.onload=()=>r(true); img.onerror=()=>r(false); img.src=document.querySelector('link[rel="icon"]').href; });
  currentTab='requests'; add(dm,2222); out.tab=await look(); currentTab='chats'; _markLocallySeen('u'+n); await look();
  mutedChats.dm_1111_2222='muted'; out.muted=await look(); delete mutedChats.dm_1111_2222;
  mutedChats.grp_one='mentions'; add(grp,3333); add(grp,3333,{mentions:[1111]}); out.mention=await look(); delete mutedChats.grp_one;
  for(let i=0;i<9;i++) add(grp,3333); out.many=await look();
  grp.messages.forEach(m=>_markLocallySeen(m.id));
  out.badges=_badges.slice();
  // The open chat, with the tab in the background and then in front again.
  openChat(contacts.find(c=>c.key==='dm_1111_2222')); await settle(); out.open=await look();
  _hide=true; const late=add(convoByKey('dm_1111_2222'),2222), once=add(convoByKey('dm_1111_2222'),2222,{selfDestruct:true});
  lastMsgHash=''; renderMessages(convoByKey('dm_1111_2222').messages); await new Promise(r=>setTimeout(r,3500));
  out.away=await look(); out.seenAway=!!(late.seen&&late.seen.includes(1111))||_isLocallySeen(late.id);
  out.kept=convoByKey('dm_1111_2222').messages.some(m=>m.id===once.id);
  _hide=false; lastMsgHash=''; renderMessages(convoByKey('dm_1111_2222').messages); out.back=await look();
  out.seenBack=_isLocallySeen(late.id); await new Promise(r=>setTimeout(r,3500));
  out.gone=!convoByKey('dm_1111_2222').messages.some(m=>m.id===once.id);
  return out;
});
const plain='/favicon.svg SoCloudyBro';
ok(r.none===plain,'nothing unread: plain icon and title: '+r.none);
ok(r.request===plain,'a message request does not count: '+r.request);
ok(r.one==='1 (1) SoCloudyBro','one unread message shows 1: '+r.one);
ok(r.tab==='2 (2) SoCloudyBro','it also updates while the Requests tab is open: '+r.tab);
ok(r.draws,'the icon with the dot is a valid picture');
ok(r.muted===plain,'a muted chat does not count: '+r.muted);
ok(r.mention==='2 (2) SoCloudyBro','a mentions-only chat counts the mention only: '+r.mention);
ok(r.many==='9+ (12) SoCloudyBro','more than nine shows 9+: '+r.many);
ok(r.badges.join()==='1,2,1,0,2,12','the app icon gets the same counts: '+r.badges);
ok(r.open===plain,'the chat on screen does not count: '+r.open);
ok(r.away==='2 (2) SoCloudyBro'&&!r.seenAway,'in the background it counts and stays unseen: '+r.away);
ok(r.kept&&r.gone,'a self-destruct message waits until you come back, then goes');
ok(r.back===plain&&r.seenBack,'coming back marks it as seen: '+r.back);
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
