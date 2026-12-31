// Leaving, bans, reply quotes, group meeting codes, recovery answers, parent approval and
// password changes: what the app itself has to get right.
// Run: node scripts/local-test/session-safety.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={};
  const newKey=()=>crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);

  // A reply quote travels under the chat's own key.
  const chatKey=await newKey(); const realKey=window.getConvoAesKey; window.getConvoAesKey=async()=>chatKey;
  await openChat(contacts.find(x=>x&&x.key==='dm_1111_2222')); await new Promise(r=>setTimeout(r,600));
  replyingTo={id:'m1',from:2222,name:'Bob Builder',snippet:'secret pizza plan'};
  document.getElementById('msg-input').value='sure'; await sendMsg(); await new Promise(r=>setTimeout(r,400));
  const chats=await getConvos(); const chat=chats.find(x=>x&&x.key==='dm_1111_2222');
  const all=Object.values((chat&&chat.messages)||{}); const sent=all.find(m=>m&&m.replyTo)||{};
  out.quoteStored=JSON.stringify(sent.replyTo||{});
  out.quoteOldKeyOpens=String(dec((sent.replyTo||{}).snippet||'')||'').includes('pizza');
  delete _decCache[sent.id]; await decryptConvoMessages(chat);
  out.quoteShown=msgQuote(sent).snippet;
  // A message whose text is already held, as after sending it, still opens its quote.
  _decCache[sent.id]={text:'held'}; await decryptConvoMessages(chat);
  out.quoteHeld=msgQuote(sent).snippet;
  // A quote saved as "yourself" still names its author to whoever reads it.
  lookupUser=(k=>n=>n==='4321'?{name:enc('Zed')}:k(n))(lookupUser);
  out.quoteName=msgQuote({id:'q1',replyTo:{id:'q0',from:'4321',name:enc('yourself'),snippet:enc('hi')}}).name;
  window.getConvoAesKey=realKey;

  // A group's meeting code comes from its key, not from its ID.
  const k1=await newKey(), k2=await newKey(); const realGroup=window.getGroupAesKey;
  const conv={key:'grp_1766900000000',type:'group'};
  window.getGroupAesKey=async()=>k1; out.code1=await groupMeetingCode(conv); out.code1b=await groupMeetingCode(conv);
  window.getGroupAesKey=async()=>k2; out.code2=await groupMeetingCode(conv);
  window.getGroupAesKey=realGroup;

  // Recovery answers leave the shared record.
  const rec={number:1111,secQuestions:[{q:'Pet?',hash:'v3$a'},{q:'Town?',hash:'v3$b'}]};
  await movePublicSecQuestions(rec);
  out.publicQ=JSON.stringify(rec.secQuestions);
  out.privateQ=JSON.stringify((await fbdb.ref('users_private/1111/secQuestions').get()).val());

  // A Google account on two accounts is not guessed.
  const realFetch=window.fetch;
  window.fetch=async()=>new Response('{"error":"many"}',{status:409});
  out.google=await _googleAccountNumber('cred');

  // A parent's decision goes to the server with the emailed code.
  me.email='parent@x.com'; const sentBodies=[];
  window.fetch=async()=>new Response('{"ok":true,"challenge":"ch"}',{status:200});
  window.prompt=()=>' 123 456 ';
  window._parentWorker=async(path,body)=>{ sentBodies.push({path,body}); return {ok:true,data:{}}; };
  await approveChildAccount(5201);
  out.decide=sentBodies[0]||null;
  window.prompt=()=>null; sentBodies.length=0; await approveChildAccount(5201); out.cancelled=sentBodies.length;
  window.fetch=realFetch;

  // A new password re-locks the message-key backup.
  localStorage.setItem('cc_e2e_priv_1111',JSON.stringify({kty:'EC'}));
  const locked=[]; window._syncE2EKeyToCloud=async(pwd)=>{ locked.push(pwd); };
  window._warnIfBreachedPassword=async()=>true; me.pwd=''; window.checkPasswordWithServer=async()=>'ok';
  for(const [id,v] of [['chpwd-current','oldpassword1'],['chpwd-new','brandnewpass22'],['chpwd-confirm','brandnewpass22']]) document.getElementById(id).value=v;
  await submitChangePassword(); out.relocked=locked.join(',');

  // A banned account is signed out.
  const gone=[]; const realOut=window.forceLocalLogout; window.forceLocalLogout=(why)=>gone.push(why);
  await fbdb.ref('users/1111/banned').set(true);
  await heartbeat(); out.banned=gone.join('|');
  await fbdb.ref('users/1111/banned').remove(); window.forceLocalLogout=realOut;
  return out;
});
ok(!/pizza|Bob/.test(r.quoteStored)&&/"cq"/.test(r.quoteStored)&&!/"snippet"/.test(r.quoteStored),'a reply quote is stored under the chat key only');
ok(!r.quoteOldKeyOpens,'the app-wide key cannot open it');
ok(r.quoteShown==='secret pizza plan','and it still shows in the chat');
ok(String(r.quoteHeld).includes('pizza'),'a quote opens even when the message text is already held: '+r.quoteHeld);
ok(r.quoteName==='Zed','a quoted reply shows the sender\'s name: '+r.quoteName);
ok(/^GRP-[A-Z2-9]{12}$/.test(r.code1)&&r.code1===r.code1b,'members get the same group meeting code');
ok(r.code2!==r.code1&&!r.code1.includes('900000'),'it changes with the key and says nothing about the group ID');
ok(!/hash/.test(r.publicQ)&&/v3\$a/.test(r.privateQ),'recovery answers are kept only in the owner-only record');
ok(r.google==='many','a Google account on two accounts is reported, not picked');
ok(r.decide&&r.decide.path==='parent/decide'&&r.decide.body.otpCode==='123456'&&r.decide.body.otpChallenge==='ch','a parent approves with the emailed code');
ok(r.cancelled===0,'no code, no decision');
ok(r.relocked==='brandnewpass22','changing the password locks the key backup with the new one');
ok(/suspended/.test(r.banned),'a banned account is signed out');

// Someone else changed the group meanwhile: the database refuses the stale copy.
const st=await p.evaluate(async()=>{
  const mine={key:'grp_77',type:'group',name:'Club',participants:[1111,2222],admins:[2222],messages:[{id:'a',from:2222,text:'one',time:1}]};
  __fake.seed({[CONVOS_BIN+'/grp_77']:mine}); await getConvos();
  __fake.seed({[CONVOS_BIN+'/grp_77/admins']:[2222,3333],[CONVOS_BIN+'/grp_77/messages']:[{id:'a',from:2222,text:'one',time:1},{id:'b',from:3333,text:'two',time:2}]});
  const realRef=fbdb.ref.bind(fbdb); let refused=0;
  fbdb.ref=path=>{ const r=realRef(path); if(path===CONVOS_BIN){ const up=r.update; r.update=o=>{
    const stale=Object.entries(o).some(([k,v])=>{ const cur=v&&__fake.get(CONVOS_BIN+'/'+k); return cur&&cur.admins&&JSON.stringify(cur.admins)!==JSON.stringify(v.admins); });
    if(stale){ refused++; return Promise.reject(Object.assign(new Error('permission_denied'),{code:'PERMISSION_DENIED'})); }
    return up(o); }; } return r; };
  convosCache.find(c=>c.key==='grp_77').messages.push({id:'c',from:1111,text:'three',time:3});
  let error=''; try{ await saveConvos(); }catch(e){ error=e.message; }
  fbdb.ref=realRef;
  const now=__fake.get(CONVOS_BIN+'/grp_77');
  return {error,refused,admins:now.admins,ids:Object.values(now.messages).map(m=>m.id).join('')};
});
ok(!st.refused&&!st.error,'an out-of-date chat is merged before writing, so nothing stale is sent: '+st.error);
ok(st.ids==='abc','the new message is added and the others stay: '+st.ids);
ok(String(st.admins)==='2222,3333','the change someone else made is kept: '+st.admins);

// A record cannot pose as another chat, nor an old-format list replace them all.
const by=await p.evaluate(()=>{
  const list=scbRawChats({grp_1:{key:'grp_1',name:'Real'},grp_evil:{key:'grp_1',name:'Posing'},conversations:[{key:'dm_1_2',name:'Planted'}]});
  return list.map(c=>c.key+':'+c.name).join();
});
ok(by==='grp_1:Real,grp_evil:Posing','a chat is known by where it is stored: '+by);
ok(await p.evaluate(()=>scbRawChats({conversations:[{key:'dm_1_2'}]}).length===1),'the old single-list format still loads on its own');

// Logging out ends the database sign-in before the page reloads.
await p.evaluate(()=>{ const orig=firebase.auth; firebase.auth=()=>{ const a=orig(); a.signOut=async()=>{ sessionStorage.setItem('t_signed_out','1'); }; return a; }; window.confirm=()=>true; });
await Promise.all([p.waitForNavigation({timeout:15000}).catch(()=>null), p.evaluate(()=>logOut())]);
await p.waitForTimeout(800);
ok(await p.evaluate(()=>sessionStorage.getItem('t_signed_out')==='1'),'logging out signs out of the database too');

ok(!errs.filter(e=>!/launch:/.test(e)).length,'no errors: '+errs.slice(0,3).join(' | '));
await b.close(); console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
