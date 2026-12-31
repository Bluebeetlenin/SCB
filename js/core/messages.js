// Messages stored one by one, under chat_messages/<chat>/<message id>.
// The chat's own details (name, members, keys) stay in conversations/<chat>.
// Off until the 'msg_tree' flag is on. Everything else in the app keeps working
// with the ordinary list c.messages: only loading and saving go through here.
//
// Each chat starts with its newest messages. From then on this device listens
// from the oldest one it has loaded, so everything newer is always complete and
// a message that was never loaded is never taken for a deleted one.
const CHAT_MSGS_BIN='chat_messages', MT_PAGE=50;
let _mtMode=null;          // decided once per visit, so loading and saving always agree
const _mtChats=new Map();  // chat key -> { ranges:Map, base:Map, wrote, pins:Map }
const _mtRefused=new Set();// messages the server turned down, so they don't hold up the rest
let _mtDirty=new Set(), _mtTimer=null, _mtWatching=false, _mtClock=0;

// -- WHICH STORE ---------------------------------------------------------------
// If the flags can't be read, go by what this device last saw: guessing "off"
// after the move would show old messages and save new ones in the wrong place.
async function mtDecide(){
  if(_mtMode!==null) return;
  if(!_featureFlagsLoaded) await loadFeatureFlags();
  if(_mtMode!==null) return;
  if(_featureFlagsLoaded){ _mtMode=isFeatureEnabled('msg_tree',false); saveLocal('cc_msg_tree',_mtMode?'1':'0'); }
  else _mtMode=localStorage.getItem('cc_msg_tree')==='1';
}
// msgTree on a chat means its old copies are gone, whatever the flag says.
function mtUses(c){ return !!c&&!!c.key&&(_mtMode===true||c.msgTree===true); }
function mtMine(c){ return !!me&&_convoRoster(c).includes(String(Number(me.number))); }
function _mtState(key){
  let s=_mtChats.get(key);
  if(!s){ s={ranges:new Map(),base:new Map(),keys:new Map(),wrote:null,pins:new Map()}; _mtChats.set(key,s); }
  return s;
}
function mtReset(){
  mtStopWatching();
  _mtChats.clear(); _mtRefused.clear(); _mtDirty.clear(); clearTimeout(_mtTimer);
  _mtMode=null;
}
// A phone with a fast clock must not send messages from the future.
function mtNow(){ return Date.now()+_mtClock; }

// -- SHAPE ---------------------------------------------------------------------
// Stored: who has seen, reacted, voted is kept per person, so two people never
// write over each other. In memory these stay the lists the app has always used.
const _mtEsc=s=>String(s).replace(/[%.#$\/\[\]\u0000-\u001f\u007f]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase().padStart(2,'0'));
const _mtUnesc=s=>String(s).replace(/%([0-9A-F]{2})/g,(all,h)=>String.fromCharCode(parseInt(h,16)));
const _mtWho=o=>o&&typeof o==='object'?Object.keys(o).filter(k=>o[k]):[];
const _mtSet=list=>{ const o={}; _scbList(list).forEach(n=>{ if(n!==null&&n!==undefined) o[n]=true; }); return o; };
// The database drops empty lists and objects, so leave them out before comparing.
function _mtPrune(v){
  if(!v||typeof v!=='object') return v===undefined?null:v;
  for(const k of Object.keys(v)){ const x=_mtPrune(v[k]); if(x===null){ if(Array.isArray(v)) v[k]=null; else delete v[k]; } else v[k]=x; }
  return (Array.isArray(v)?v.some(x=>x!==null):Object.keys(v).length)?v:null;
}
// A read mark that lands just after a delete leaves a record with nothing else in it.
function _mtReal(stored){ return !!stored&&typeof stored==='object'&&typeof stored.time==='number'; }
function _mtList(raw){ return Object.entries(raw||{}).filter(([,m])=>_mtReal(m)).map(([id,m])=>mtDecode(id,m)); }
function _mtOrder(m){ return (m.channelId||'general')+'|'+m.time; }
function mtEncode(m){
  const o=JSON.parse(JSON.stringify(m));
  delete o.pending;
  o.time=Number(o.time)||0;
  o.seen=_mtSet(o.seen);
  const reactions={};
  Object.entries(o.reactions||{}).forEach(([emoji,who])=>{ reactions[_mtEsc(emoji)]=_mtSet(who); });
  o.reactions=reactions;
  const poll=o.cpoll||o.poll, votes={};
  if(poll&&typeof poll==='object') _scbList(poll.options).forEach((opt,i)=>{ if(opt&&typeof opt==='object'){ votes['o'+i]=_mtSet(opt.votes); delete opt.votes; } });
  o.votes=votes;
  o.o=_mtOrder(o);
  return _mtPrune(o)||{};
}
function mtDecode(id,stored){
  const m=JSON.parse(JSON.stringify(stored));
  m.id=_mtUnesc(id);
  m.seen=_mtWho(m.seen);
  if(m.reactions&&typeof m.reactions==='object'){
    const out={};
    Object.entries(m.reactions).forEach(([emoji,who])=>{ out[_mtUnesc(emoji)]=_mtWho(who); });
    m.reactions=out;
  }
  const poll=m.cpoll||m.poll;
  if(poll&&typeof poll==='object'){
    poll.options=_scbRecords(poll.options);
    poll.options.forEach((opt,i)=>{ opt.votes=_scbPeople(_mtWho((m.votes||{})['o'+i])); });
  }
  delete m.votes; delete m.o;
  _scbCleanMessage(m);
  if(!m.seen) m.seen=[];
  return m;
}

// -- LOADING -------------------------------------------------------------------
// A group with several channels loads each one separately, so a busy channel
// can't crowd out a quiet one. Anything else is one range.
function _mtRangeIds(c){
  const ids=c.type==='group'?_scbList(c.channels).map(x=>x&&x.id).filter(Boolean):[];
  if(ids.length<2) return ['*'];
  return ids.includes('general')?ids:ids.concat('general');
}
function _mtRangeFor(c,channelId){
  const s=_mtState(c.key);
  return s.ranges.get('*')||s.ranges.get(channelId||'general')||null;
}
// from and to are times. A channel's order field is "<channel>|<time>".
function _mtBounds(rid,from,to){
  if(rid==='*') return {by:'time',from:from||undefined,to};
  return {by:'o',from:rid+'|'+(from||''),to:rid+'|'+(to===undefined?'~':to)};
}
function _mtRead(key,q){ return _fbReadWithFallback(CHAT_MSGS_BIN+'/'+key,'Loading messages',q); }
const _mtTimes=raw=>Object.values(raw||{}).map(m=>Number(m&&m.time)||0);
async function _mtLoadRange(key,rid,r){
  if(r.live) return; // the listener keeps it current
  if(r.start===undefined){
    const raw=await _mtRead(key,{..._mtBounds(rid),last:MT_PAGE})||{};
    const times=_mtTimes(raw);
    r.raw=raw; r.start=times.length<MT_PAGE?0:times.reduce((a,b)=>Math.min(a,b));
  } else r.raw=await _mtRead(key,_mtBounds(rid,r.start))||{};
}
async function _mtLoadChat(c){
  const s=_mtState(c.key), want=_mtRangeIds(c);
  await Promise.all(want.map(async rid=>{
    let r=s.ranges.get(rid);
    if(!r){ r={start:undefined,raw:null}; s.ranges.set(rid,r); }
    try{ await _mtLoadRange(c.key,rid,r); }
    catch(e){ if(!_isDenied(e)) throw e; r.raw={}; r.start=0; } // not in this chat any more
  }));
  for(const [rid,r] of [...s.ranges]) if(!want.includes(rid)){ _mtUnlisten(r); s.ranges.delete(rid); }
  // Whether you ever wrote in a direct chat decides if it is a message request.
  if(c.type!=='group'&&s.wrote===null&&[...s.ranges.values()].some(r=>r.start)){
    try{
      const own=await _mtRead(c.key,{by:'from',from:me.number,to:me.number,last:20});
      s.wrote=Object.values(own||{}).some(m=>m&&m.type!=='call'&&m.type!=='system');
    }catch(e){ console.warn('could not check own messages',e&&e.message); }
  }
}
function mtWroteHere(key){ const s=_mtChats.get(key); return !!(s&&s.wrote); }
// The list for one chat, and what the server holds for it, taken together.
// Messages written here that haven't been saved yet are carried over.
function mtBuild(key,current){
  const s=_mtState(key), base=new Map(), list=[];
  for(const r of s.ranges.values()) for(const [id,stored] of Object.entries(r.raw||{})){
    if(!_mtReal(stored)) continue;
    const m=mtDecode(id,stored);
    if(_mtEsc(m.id)!==id) s.keys.set(m.id,id); // an odd id is cleaned up for the page
    if(base.has(m.id)) continue;
    base.set(m.id,JSON.stringify(mtEncode(m))); list.push(m);
  }
  (current||[]).forEach(m=>{ if(m&&m.id&&!base.has(m.id)&&!s.base.has(m.id)) list.push(m); });
  list.sort((a,b)=>(a.time||0)-(b.time||0)||(a.id<b.id?-1:a.id>b.id?1:0));
  s.base=base;
  return list;
}
// Puts the messages into freshly loaded chats, just before they replace convosCache.
async function mtFill(chats){
  await mtDecide();
  const mine=chats.filter(c=>mtUses(c)&&mtMine(c));
  await Promise.all(mine.map(_mtLoadChat));
  if(_saveConvosPending) await _saveConvosPending.catch(()=>{});
  _mtAttach(chats);
}
function _mtAttach(chats){
  const old=new Map((convosCache||[]).filter(c=>c&&c.key).map(c=>[c.key,c.messages]));
  chats.forEach(c=>{
    if(!mtUses(c)) return;
    if(!mtMine(c)){ c.messages=[]; return; }
    const s=_mtState(c.key);
    c.messages=mtBuild(c.key,old.get(c.key));
    // A chat or channel that has just appeared: fetch it, then show it.
    if(!s.fetching&&_mtRangeIds(c).some(id=>!(s.ranges.get(id)||{}).raw)){
      s.fetching=_mtLoadChat(c).then(()=>{ _mtChanged(c.key); },e=>console.warn('messages failed to load',e&&e.message)).finally(()=>{ s.fetching=null; if(_mtWatching&&convosCache) mtWatch(convosCache); });
    }
  });
  if(_mtWatching) mtWatch(chats);
}

// -- LIVE ----------------------------------------------------------------------
function _mtQuery(path,q){
  let ref=fbdb.ref(path).orderByChild(q.by);
  if(q.from!==undefined) ref=ref.startAt(q.from);
  if(q.to!==undefined) ref=ref.endAt(q.to);
  if(q.last) ref=ref.limitToLast(q.last);
  return ref;
}
function _mtListen(key,rid,r){
  const q=_mtQuery(CHAT_MSGS_BIN+'/'+key,_mtBounds(rid,r.start));
  const mine={q};
  r.sub=mine; // first: a cached answer can arrive straight away
  mine.cb=q.on('value',snap=>{
    if(r.sub!==mine) return;
    r.raw=snap.val()||{}; r.live=true;
    _mtChanged(key);
  },err=>{ if(r.sub===mine){ r.sub=null; r.live=false; } console.warn('message watch error',key,err&&err.message); });
}
function _mtUnlisten(r){
  if(r.sub){ try{ r.sub.q.off('value',r.sub.cb); }catch(e){} }
  r.sub=null; r.live=false;
}
function mtWatch(chats){
  if(!_mtWatching&&fbdb){
    try{ fbdb.ref('.info/serverTimeOffset').on('value',s=>{ _mtClock=Number(s.val())||0; },err=>console.warn('clock check failed',err&&err.message)); }catch(e){}
  }
  _mtWatching=true;
  const keep=new Set();
  (chats||[]).forEach(c=>{
    if(!mtUses(c)||!mtMine(c)) return;
    keep.add(c.key);
    for(const [rid,r] of _mtState(c.key).ranges) if(!r.sub&&r.start!==undefined) _mtListen(c.key,rid,r);
  });
  for(const [key,s] of _mtChats) if(!keep.has(key)){ s.ranges.forEach(_mtUnlisten); _mtChats.delete(key); }
}
function mtStopWatching(){
  _mtWatching=false;
  _mtChats.forEach(s=>s.ranges.forEach(_mtUnlisten));
  try{ if(fbdb) fbdb.ref('.info/serverTimeOffset').off(); }catch(e){}
}
function _mtChanged(key){
  if(key) _mtDirty.add(key);
  clearTimeout(_mtTimer);
  _mtTimer=setTimeout(_mtApply,80);
}
function _mtApply(){
  // Same caution as the chat watcher: never replace what isn't saved yet.
  // Saving calls back here when it is done.
  if(!_mtDirty.size||!convosCache||_saveConvosPending) return;
  if(!netOnline||outboxCount()>0) return;
  const keys=_mtDirty; _mtDirty=new Set();
  let changed=false;
  for(const key of keys){
    const c=convosCache.find(x=>x&&x.key===key);
    if(!c||!mtUses(c)) continue;
    const was=_mtState(key).base;
    const list=mtBuild(key,c.messages), base=_mtState(key).base;
    if(was.size===base.size&&[...base].every(([id,v])=>was.get(id)===v)) continue;
    c.messages=list; changed=true;
  }
  if(!changed) return;
  try{
    syncContactsFromConvos(); renderSidebar();
    const c=activeConvo&&keys.has(activeConvo.key)&&convosCache.find(x=>x&&x.key===activeConvo.key);
    if(c){ renderMessages(c.messages); openArrivedKey(c); }
  }catch(e){ console.warn('message refresh failed',e); }
}

// -- SAVING --------------------------------------------------------------------
// Fields that belong to one person each: only your own entry is ever written.
function _mtOwnChanges(id,was,now,out){
  const n=String(me.number);
  const one=(path,a,b)=>{ if((a===undefined?null:a)!==(b===undefined?null:b)) out.push({id,path:id+'/'+path,value:b===undefined?null:b,quiet:true}); };
  one('seen/'+n,(was.seen||{})[n],(now.seen||{})[n]);
  one('rsvp/u'+n,(was.rsvp||{})['u'+n],(now.rsvp||{})['u'+n]);
  ['reactions','votes'].forEach(f=>{
    for(const k of new Set([...Object.keys(was[f]||{}),...Object.keys(now[f]||{})])) one(f+'/'+k+'/'+n,((was[f]||{})[k]||{})[n],((now[f]||{})[k]||{})[n]);
  });
}
const _MT_FIXED=new Set(['id','from','time','o','type','channelId','seen','rsvp','reactions','votes']);
function _mtChanges(c,messages){
  const s=_mtState(c.key), out=[], here=new Set(), keyOf=id=>s.keys.get(id)||_mtEsc(id);
  const expired=m=>(c.disappearAfter>0&&m.time&&m.time<=Date.now()-c.disappearAfter)||(m.zrExpireAt&&m.zrExpireAt<=Date.now());
  for(const m of messages){
    if(!m||!m.id||_mtRefused.has(m.id)) continue;
    here.add(m.id);
    const id=keyOf(m.id), base=s.base.get(m.id);
    if(base===undefined){
      if(m.time>mtNow()) m.time=mtNow();
      const now=mtEncode(m);
      if(now.from===undefined) m.from=now.from=me.number; // "Sam joined" lines have no author of their own
      // Anything other people add comes from them, not with the message.
      ['seen','rsvp','reactions','votes'].forEach(f=>delete now[f]);
      out.push({id,msg:m.id,path:id,value:now,create:true,after:JSON.stringify(now),time:m.time});
      continue;
    }
    const now=mtEncode(m), after=JSON.stringify(now);
    if(after===base) continue;
    const was=JSON.parse(base), from=out.length;
    _mtOwnChanges(id,was,now,out);
    for(const f of new Set([...Object.keys(was),...Object.keys(now)])){
      if(_MT_FIXED.has(f)||_sameValue(was[f],now[f])) continue;
      const op={id,path:id+'/'+f,value:now[f]===undefined?null:now[f]};
      if(f==='game'){ op.was=was[f]; op.merge=true; } // two players can move at the same moment
      out.push(op);
    }
    for(let i=from;i<out.length;i++){ out[i].msg=m.id; out[i].after=after; }
  }
  for(const [id,base] of s.base){
    if(here.has(id)) continue;
    const m=JSON.parse(base);
    out.push({id:keyOf(id),msg:id,path:keyOf(id),value:null,remove:true,quiet:!!(expired(m)||m.selfDestruct)});
  }
  return out;
}
async function _mtWrite(key,ops){
  const ref=fbdb.ref(CHAT_MSGS_BIN+'/'+key), refused=[];
  const plain=ops.filter(o=>!o.merge);
  if(plain.length){
    try{ await ref.update(Object.fromEntries(plain.map(o=>[o.path,o.value]))); }
    catch(e){
      if(!_isDenied(e)) throw e;
      // One refused change turns the whole write down, so send them singly.
      for(const o of plain){
        try{ await ref.update({[o.path]:o.value}); }
        catch(e2){ if(!_isDenied(e2)) throw e2; o.error=e2; refused.push(o); }
      }
    }
  }
  for(const o of ops.filter(x=>x.merge)){
    try{ await fbdb.ref(CHAT_MSGS_BIN+'/'+key+'/'+o.path).transaction(server=>{ const v=_merge3(o.was,o.value===null?undefined:o.value,server===null?undefined:server); return v===undefined?null:v; }); }
    catch(e){ if(!_isDenied(e)) throw e; o.error=e; refused.push(o); }
  }
  return refused;
}
// Saves one chat's messages. `messages` is what should be stored now.
async function mtSaveChat(c,messages){
  const s=_mtState(c.key), ops=_mtChanges(c,messages);
  if(!ops.length) return;
  const refused=await _mtWrite(c.key,ops), bad=new Set(refused);
  for(const o of ops){
    if(bad.has(o)) continue;
    if(o.remove) s.base.delete(o.msg);
    else if(!refused.some(r=>r.msg===o.msg)) s.base.set(o.msg,o.after);
  }
  if(s.wrote===false&&ops.some(o=>o.create&&!bad.has(o)&&o.value.type!=='call'&&o.value.type!=='system')) s.wrote=true;
  if(!refused.length) return;
  refused.forEach(o=>{ if(o.create) _mtRefused.add(o.msg); });
  // Show what the server really has instead of a change it didn't take.
  if(refused.some(o=>!o.create)){
    for(const [rid,r] of s.ranges){ if(!r.live) try{ await _mtLoadRange(c.key,rid,r); }catch(e){} }
    const live=convosCache&&convosCache.find(x=>x&&x.key===c.key);
    if(live) live.messages=mtBuild(c.key,live.messages);
  }
  const loud=refused.find(o=>!o.quiet);
  if(loud) throw loud.error;
}
function mtRefused(id){ return _mtRefused.has(id); }

// -- OLDER MESSAGES ------------------------------------------------------------
function mtHasOlder(c,channelId){ const r=mtUses(c)&&_mtRangeFor(c,channelId); return !!(r&&r.start); }
// Adds one more page above what is loaded. Returns how many messages came.
async function mtLoadOlder(c,channelId,count=MT_PAGE){
  const s=_mtState(c.key), rid=s.ranges.has('*')?'*':(channelId||'general'), r=s.ranges.get(rid);
  if(!r||!r.start) return 0;
  if(r.older) return r.older;
  r.older=(async()=>{
    const older=await _mtRead(c.key,{..._mtBounds(rid,undefined,r.start-1),last:count})||{};
    const times=_mtTimes(older);
    r.start=times.length<count?0:times.reduce((a,b)=>Math.min(a,b));
    r.raw={...older,...r.raw};
    if(r.sub){ const old=r.sub; _mtListen(c.key,rid,r); r.live=true; try{ old.q.off('value',old.cb); }catch(e){} }
    if(_saveConvosPending) await _saveConvosPending.catch(()=>{});
    const live=convosCache&&convosCache.find(x=>x&&x.key===c.key);
    if(live) live.messages=mtBuild(c.key,live.messages);
    return times.length;
  })();
  try{ return await r.older; } finally{ r.older=null; }
}
// Loads back far enough to include a message sent at `time`.
async function mtLoadBackTo(c,channelId,time){
  for(let count=200;mtHasOlder(c,channelId)&&_mtRangeFor(c,channelId).start>time;count*=2) await mtLoadOlder(c,channelId,count);
}
// Every message of a chat, for search and export. Read once, not listened to.
async function mtAllMessages(c){
  if(!mtUses(c)) return c.messages||[];
  const s=_mtState(c.key);
  if([...s.ranges.values()].every(r=>r.start===0)) return c.messages||[];
  if(s.all&&Date.now()-s.allAt<60000) return _mtWithNewest(s.all,c.messages);
  const raw=await _mtRead(c.key,{by:'time'})||{};
  s.all=_mtList(raw); s.allAt=Date.now();
  return _mtWithNewest(s.all,c.messages);
}
function _mtWithNewest(all,loaded){
  const byId=new Map(all.map(m=>[m.id,m]));
  (loaded||[]).forEach(m=>{ if(m) byId.set(m.id,m); });
  return [...byId.values()].sort((a,b)=>(a.time||0)-(b.time||0));
}
// One message by id: undefined while it loads (then `done` runs), null if it is gone.
function mtOne(c,id,done){
  const pins=_mtState(c.key).pins;
  if(pins.has(id)) return pins.get(id);
  pins.set(id,undefined);
  _fbReadWithFallback(CHAT_MSGS_BIN+'/'+c.key+'/'+_mtEsc(id),'Loading message').then(async v=>{
    const m=_mtReal(v)?mtDecode(_mtEsc(id),v):null;
    if(m) await decryptConvoMessages({...c,messages:[m]}).catch(()=>{});
    pins.set(id,m); if(done) done();
  }).catch(e=>{ pins.delete(id); console.warn('could not load message',e&&e.message); });
  return undefined;
}
// All chats with their messages, for the admin screens that count them.
async function mtAdminChats(){
  await mtDecide();
  const chats=scbRawChats(await getBin(CONVOS_BIN)).filter(scbKeyOk).map(c=>{ _normalizeConvo(c); return c; });
  if(!chats.some(mtUses)) return chats;
  const all=await getBin(CHAT_MSGS_BIN);
  chats.forEach(c=>{ if(mtUses(c)) c.messages=_mtList(all[c.key]); });
  return chats;
}

// -- SCROLLING UP --------------------------------------------------------------
async function _mtScrollBack(wrap){
  const chat=activeConvo, channelId=activeChannelId;
  const c=chat&&convosCache&&convosCache.find(x=>x&&x.key===chat.key);
  if(!c||wrap._mtBusy||!mtHasOlder(c,channelId)) return;
  wrap._mtBusy=true;
  try{
    await mtLoadOlder(c,channelId);
    const now=convosCache.find(x=>x&&x.key===chat.key);
    if(now) await decryptConvoMessages(now);
    if(!now||!activeConvo||activeConvo.key!==chat.key||activeChannelId!==channelId) return;
    lastMsgHash=''; renderMessages(now.messages); // keeps the reader's place
  }catch(e){ console.warn('older messages failed to load',e&&e.message); }
  finally{ wrap._mtBusy=false; }
  mtAfterRender(wrap);
}
// Called after every redraw. A chat too short to scroll fetches more by itself.
function mtAfterRender(wrap){
  if(!wrap._mtWired){
    wrap._mtWired=true;
    wrap.addEventListener('scroll',()=>{ if(wrap.scrollTop<250) _mtScrollBack(wrap); },{passive:true});
  }
  if(wrap.clientHeight&&wrap.scrollHeight<=wrap.clientHeight+50) _mtScrollBack(wrap);
}
// Makes sure a message is on screen before something scrolls to it.
async function mtShow(m){
  const c=activeConvo&&convosCache&&convosCache.find(x=>x&&x.key===activeConvo.key);
  if(!c||!m||!mtUses(c)||c.messages.some(x=>x.id===m.id)) return;
  await mtLoadBackTo(c,m.channelId,m.time);
  const now=convosCache.find(x=>x&&x.key===c.key);
  if(!now||!activeConvo||activeConvo.key!==c.key) return;
  await decryptConvoMessages(now);
  lastMsgHash=''; renderMessages(now.messages);
}
