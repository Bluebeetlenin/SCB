// Values that come out of the database never become page markup: the record cleaner at load, the
// escaping at each view, and the content guard's parser check. Markers are inert elements only.
// Run: node scripts/local-test/record-clean.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const mark=n=>'"><i data-probe="'+n+'"></i>';
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
await p.evaluate(()=>{ window.showToast=()=>{}; window._parentWorker=async()=>({ok:true}); });
const run=async(fn,arg)=>{ try{ return await p.evaluate(fn,arg); }catch(e){ return {error:e.message.split('\n')[0]}; } };

console.log('content guard: a ">" inside an earlier attribute does not hide the rest of the tag');
const T=t=>run(t=>scbScanText(t).ok,t);
for(const t of [
  '<b title="a>b" onmouseover="noop()">x</b>',
  "<div data-x='1>2' onfocus=noop>x</div>",
  '<b title=">"\nonclick=noop()>x</b>',
  '<b title=">"/onclick=noop()>x</b>',
  '<a data-x=">" href="javascript:noop()">x</a>',
  '<iframe-like title=">" srcdoc="x">',
  '<b title="<a title=\'>\'>" onpointerenter=noop>x</b>',
  '"><b alt=">" onmouseover=noop()>',
]) ok(await T(t)===false,'blocked: '+JSON.stringify(t));
for(const t of ['use <b>bold</b> for bold','I <3 pizza','if a < b and b > c then fine','what does onclick mean?',
  'List<String> names = new ArrayList<>();','<b title="5 > 3">five</b>','the <title> tag goes in <head>','5" pipe, <b>ok</b> > done'])
  ok(await T(t)===true,'allowed: '+JSON.stringify(t));

console.log('blocked message placeholder');
const stub=await run((m)=>{
  const c=convosCache.find(x=>x.key==='grp_one'); activeConvo=c;
  const box=document.getElementById('messages-area')||document.getElementById('messages');
  renderMessages([{id:'bad1',from:me.number,time:Date.now(),seen:m,channelId:undefined,text:enc('<script>noop()</script>')}]);
  return {probes:document.querySelectorAll('[data-probe]').length,blocked:/Blocked: this message/.test(document.body.textContent)};
},{length:mark('seen')});
ok(stub.blocked===true,'the unsafe message is replaced');
ok(stub.probes===0,'nothing unchecked is carried into the placeholder '+(stub.error||''));

console.log('records are cleaned as they load');
const cleaned=await run(async(M)=>{
  const bad=n=>M.replace('NAME',n);
  const words='keep "this" <b>as typed</b> & this';
  __fake.seed({
    'users/2222':{number:2222,name:'Bob "B" <Builder>',avatar:'https://x.test/a.png'+bad('uav'),lastSeen:Date.now()},
    'users/3333':{number:bad('unum'),name:'Carol',avatar:'data:image/png;base64,AAAA'},
    'conversations/grp_bad':{key:'grp_bad',type:'group',isServer:true,name:'Say "hi" <all>',owner:1111,
      participants:[1111,2222,bad('member')],members:[1111,2222],memberSet:{1111:true,2222:true},admins:[1111],
      avatar:'data:image/png;base64,AA'+bad('gav'),
      channels:[{id:bad('chid'),name:'general',type:bad('chtype'),emoji:bad('chemoji')},{id:'voice',name:'voice',type:'voice',emoji:'🎧'}],
      roles:[{id:'r1',name:'Mods',icon:bad('ricon'),color:bad('rcolor'),priority:1}],memberRoles:{2222:'r1'},
      pendingApproval:[2222,bad('pending')],
      messages:{a1:{id:'a1',from:2222,time:Date.now(),text:words,seen:{length:bad('seen')}},
        a2:{id:'a2'+bad('mid'),from:bad('from'),time:Date.now(),seen:[1111],ctext:{iv:'x>"',data:'<y'},text:''},
        a3:{id:'a3',from:2222,time:Date.now(),game:{type:'trivia',id:'g_1',phase:'ended',players:[1111,bad('gp')],scores:{1111:bad('score'),2222:3},questionOrder:[0,1],roundIdx:bad('ridx'),round:bad('round'),roles:{1111:bad('role'),2222:'seer'}}},
        a4:{id:'a4',from:2222,time:Date.now(),file:{name:'a "b".txt',url:'javascript:noop()',type:'text/plain',size:3}}}},
    'conversations/dm_bad':{key:bad('key'),type:'dm',participants:[1111,2222],messages:{}},
  });
  usersCache=null; convosCache=null;
  const users=await getUsers(), convos=await getConvos();
  const u=n=>users.find(x=>x.number===n)||{};
  const g=convos.find(c=>c.key==='grp_bad');
  const m=id=>g.messages.find(x=>x&&String(x.id).startsWith(id));
  const dirty=[];
  // Text people typed is left alone; everything else must be free of the marker.
  (function walk(v,path){
    if(typeof v==='string'){ if(/[<>"]/.test(v)&&!/\.(name|text|ctext\.\w+)$/.test(path)) dirty.push(path); }
    else if(v&&typeof v==='object') Object.entries(v).forEach(([k,x])=>{ if(/[<>"]/.test(k)) dirty.push(path+'.'+k); walk(x,path+'.'+k); });
  })({g,u2:u(2222),u3:u(3333)},'');
  return {dirty,bad3:users.filter(x=>String(x.number).includes('probe')).length,three:u(3333).number,
    text:m('a1').text===words, seen:Array.isArray(m('a1').seen), name:u(2222).name, gname:g.name,
    cipher:JSON.stringify(m('a2').ctext), emoji:g.channels.find(c=>c.id==='voice').emoji, av3:u(3333).avatar,
    badKey:convos.some(c=>String(c.key).includes('probe')), score:m('a3').game.scores[2222], url:m('a4').file.url, fname:m('a4').file.name,
    undef:(()=>{ let n=0; (function w(v){ if(v&&typeof v==='object') Object.values(v).forEach(x=>{ if(x===undefined) n++; w(x); }); })(g); return n; })()};
},mark('NAME'));
if(cleaned.error) ok(false,'records load: '+cleaned.error);
else{
  ok(cleaned.dirty.length===0,'no markup left in ids, icons, avatars or numbers '+cleaned.dirty.join(' '));
  ok(cleaned.three===3333,'an account number comes from its database key');
  ok(cleaned.seen,'the seen list is a list');
  ok(!cleaned.badKey,'a chat with an impossible key is left out');
  ok(cleaned.url==='','a script link on a file is removed');
  ok(cleaned.text&&cleaned.name==='Bob "B" <Builder>'&&cleaned.gname==='Say "hi" <all>'&&cleaned.fname==='a "b".txt','names and message text are unchanged');
  ok(cleaned.cipher===JSON.stringify({iv:'x>"',data:'<y'}),'encrypted fields are unchanged');
  ok(cleaned.emoji==='🎧'&&cleaned.av3==='data:image/png;base64,AAAA'&&cleaned.score===3,'good values survive');
  ok(cleaned.undef===0,'no field is set to undefined (a save would fail)');
}

console.log('views escape values even if one gets past the cleaner');
const view=async(name,fn)=>{
  const r=await run(async([src,M])=>{
    document.querySelectorAll('[data-probe]').forEach(e=>e.remove());
    const bad=n=>M.replace('NAME',n);
    const out=await (0,eval)('('+src+')')(bad);
    return {probes:[...document.querySelectorAll('[data-probe]')].map(e=>e.getAttribute('data-probe')),ran:!!out};
  },[fn.toString(),mark('NAME')]);
  ok(!r.error&&r.ran&&r.probes.length===0,name+(r.error?': '+r.error:r.probes&&r.probes.length?': markup from '+[...new Set(r.probes)].join(', '):r.ran?'':': did not render'));
};
const host=`(()=>{ let h=document.getElementById('probe-host'); if(!h){ h=document.createElement('div'); h.id='probe-host'; document.body.appendChild(h); } h.innerHTML=''; return h; })()`;
await p.evaluate(h=>{ window.__host=()=>(0,eval)(h); },host);

await view('channel bar',async bad=>{
  const c=convosCache.find(x=>x.key==='grp_bad'); c.channels=[{id:bad('chid'),name:'one',type:bad('chtype'),emoji:bad('chemoji')},{id:'t2',name:'two',type:'text'}];
  activeConvo=c; renderChannelBar(c); return document.getElementById('channel-bar').children.length;
});
await view('group panel: avatar, roles, members, waiting list',async bad=>{
  const c=convosCache.find(x=>x.key==='grp_bad');
  Object.assign(c,{channels:[{id:'general',name:'general',type:'text'}],avatar:'data:image/png;base64,AA'+bad('gav'),
    participants:[1111,bad('member')],members:[1111,bad('member')],admins:[1111],pendingApproval:[bad('member')],
    roles:[{id:'r1',name:bad('rname'),icon:bad('ricon'),priority:1}],memberRoles:{[bad('member')]:'r1'}});
  activeConvo=c; openGroupPanel(); return document.getElementById('gp-members-list').children.length;
});
await view('trivia scores',async bad=>{
  const h=__host(); renderTrivia({type:'trivia',phase:'ended',players:[1111],scores:{1111:bad('score')},questionOrder:[0]},'m1',h); return h.children.length;
});
await view('werewolf roles and round',async bad=>{
  const h=__host(); renderWerewolf({type:'werewolf',phase:'ended',players:[1111],roles:{1111:bad('role')},alive:{},log:[],winner:'village'},'m2',h);
  const h2=document.createElement('div'); h.appendChild(h2);
  renderWerewolf({type:'werewolf',phase:'day',round:bad('round'),hostId:1111,players:[1111],roles:{1111:'villager'},alive:{1111:true},log:[],night:{wolfTargets:{}},day:{votes:{}}},'m3',h2); return h.children.length;
});
await view('typing race ids',async bad=>{
  const h=__host(); renderTypingRace({type:'typingrace',phase:'racing',hostId:1111,players:[1111],sentence:'a b',startAt:Date.now(),finishTimes:{}},bad('msgid'),h); return h.children.length;
});
await view('"seen by" line',async bad=>{
  const c=convosCache.find(x=>x.key==='dm_1111_2222'); activeConvo=c; lastMsgHash='';
  renderMessages([{id:'s1',from:1111,time:Date.now(),text:enc('hello'),seen:{length:bad('seen')}}]); return /hello/.test(document.body.textContent);
});
await view('admin users list',async bad=>{
  me.number=2015; const h=document.getElementById('admin-dashboard-body');
  const real=window.getUsers; window.getUsers=async()=>[{number:bad('unum'),name:enc('X'),avatar:''}];
  try{ await renderAdminUsersTab(); }finally{ window.getUsers=real; me.number=1111; } return h.innerHTML.length>50;
});
await view('admin feedback list',async bad=>{
  me.number=2015; __fake.seed({'feedback/f1':{time:Date.now(),type:bad('ftype'),status:bad('fstatus'),from:bad('ffrom'),rating:3,message:'hi'}});
  try{ await renderAdminFeedbackTab(); }finally{ me.number=1111; } return document.querySelectorAll('[data-status]').length;
});
await view('admin reports list',async bad=>{
  me.number=2015; const real=window.getReports;
  window.getReports=async()=>[{id:'r1',time:Date.now(),reportedNumber:bad('rep'),reporterNumber:bad('reporter'),reportedName:'A',reason:'x',status:'open',evidence:[{from:bad('evfrom'),text:'t',time:Date.now()}]}];
  try{ await renderAdminReportsTab(); }finally{ window.getReports=real; me.number=1111; } return document.getElementById('admin-dashboard-body').children.length;
});

ok(errs.length===0,'no page errors '+errs.slice(0,3).join(' | '));
console.log(failed?failed+' FAILED':'all passed'); await b.close(); process.exit(failed?1:0);
})();
