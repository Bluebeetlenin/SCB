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
  _mtChats.clear(); _mtOpened.clear(); _mtRefused.clear(); _mtDirty.clear(); clearTimeout(_mtTimer);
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
  _mtUnseal(m);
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

// -- ENCRYPTED MARKS -----------------------------------------------------------
// With the 'seal_extras' flag on, reactions (xr), votes (xv), event replies (xe)
// and games (xg) are stored encrypted, one value per person. In memory they are
// the same plain fields as before. Readable and encrypted ones are both
// understood whatever the flag says; if a person has both, the encrypted one counts.
//
// Decrypting takes a moment, so opened values are kept by their ciphertext and
// filled in the next time the list is built.
const _mtOpened=new Map(); // ciphertext -> { id, k, w, v }, or null if it can't be opened
const _MT_MARKS={xr:'r',xv:'v',xe:'e'}, MT_MARK_BYTES=256, MT_GAME_BYTES=1024;
function mtSeals(){ return _mtMode===true&&isFeatureEnabled('seal_extras',false); }
const _mtTag=x=>x&&typeof x==='object'&&typeof x.ct==='string'?x.iv+'|'+x.ct:'';
// The length would give away which emoji or option it is, so fill up to a fixed size.
function _mtPad(text,size){ const n=new TextEncoder().encode(text).length; return text+' '.repeat((size-n%size)%size); }
// The message and person are inside, so a value can't be copied to another place.
async function _mtSealValue(c,id,k,w,v){
  const body={id,k,w,v};
  const x=await sealForChat(c,_mtPad(JSON.stringify(body),k==='g'?MT_GAME_BYTES:MT_MARK_BYTES));
  _mtOpened.set(_mtTag(x),body);
  return x;
}
function _mtSealedParts(m){
  const out=[];
  if(!m||typeof m!=='object') return out;
  for(const f of Object.keys(_MT_MARKS)) if(m[f]&&typeof m[f]==='object') for(const [who,x] of Object.entries(m[f])) out.push({f,k:_MT_MARKS[f],w:who,x});
  if(m.xg&&typeof m.xg==='object') out.push({f:'xg',k:'g',w:String(m.xg.v),x:m.xg});
  return out.filter(p=>_mtTag(p.x));
}
// Opens what isn't open yet. Returns how many values became readable.
async function _mtOpenRaw(c,raw){
  const todo=new Map();
  for(const m of Object.values(raw||{})) for(const p of _mtSealedParts(m)){ const t=_mtTag(p.x); if(!_mtOpened.has(t)) todo.set(t,p.x); }
  if(!todo.size||!c) return 0;
  const key=await getConvoAesKey(c);
  if(!key&&!c.pastKeys) return 0; // tried again once there is a key
  const open=_chatOpener(c,key);
  let n=0;
  await Promise.all([...todo].map(async([t,x])=>{
    let v=null;
    try{ v=JSON.parse(await open(x)); }catch(e){}
    if(v&&typeof v==='object') n++; else v=null;
    _mtOpened.set(t,v);
  }));
  return n;
}
// Opens everything loaded for a chat, then shows it.
async function mtOpenMarks(c){
  if(!mtUses(c)) return;
  const s=_mtChats.get(c.key);
  if(!s) return;
  let n=0;
  for(const r of [...s.ranges.values()]) n+=await _mtOpenRaw(c,r.raw);
  if(n) _mtChanged(c.key);
}
function _mtRetryMarks(){ for(const [t,v] of _mtOpened) if(v===null) _mtOpened.delete(t); }
const _mtText=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max;
function _mtDropMark(m,k,who){
  if(k==='e'){ if(m.rsvp) delete m.rsvp['u'+who]; return; }
  Object.values((k==='r'?m.reactions:m.votes)||{}).forEach(o=>{ if(o&&typeof o==='object') delete o[who]; });
}
function _mtUnseal(m){
  for(const {f,k,w,x} of _mtSealedParts(m)){
    const o=_mtOpened.get(_mtTag(x));
    if(!o||o.id!==m.id||o.k!==k||String(o.w)!==w) continue;
    if(f==='xg'){ m.game=o.v; continue; }
    _mtDropMark(m,k,w);
    if(k==='e'){ if(_mtText(o.v,20)) m.rsvp=Object.assign({},m.rsvp,{['u'+w]:o.v}); continue; }
    const field=k==='r'?'reactions':'votes', all=m[field]=m[field]&&typeof m[field]==='object'?m[field]:{};
    (Array.isArray(o.v)?o.v:[]).slice(0,40).forEach(v=>{
      if(k==='r'?!_mtText(v,64):!Number.isInteger(v)||v<0) return;
      const at=k==='r'?_mtEsc(v):'o'+v;
      all[at]=Object.assign({},all[at],{[w]:true});
    });
  }
  delete m.xr; delete m.xv; delete m.xe; delete m.xg;
}
// One person's marks on an encoded message, the way they are encrypted.
function _mtMarks(enc,k,who){
  if(k==='e'){ const v=(enc.rsvp||{})['u'+who]; return v===undefined?null:v; }
  const all=(k==='r'?enc.reactions:enc.votes)||{}, on=Object.keys(all).filter(x=>all[x]&&all[x][who]).sort();
  return on.length?on.map(x=>k==='r'?_mtUnesc(x):Number(x.slice(1))):null;
}
// Where a readable copy of those marks is still stored.
function _mtReadable(id,stored,k,who){
  if(k==='e') return (stored.rsvp||{})['u'+who]!==undefined?[id+'/rsvp/u'+who]:[];
  const f=k==='r'?'reactions':'votes';
  return Object.keys(stored[f]||{}).filter(x=>(stored[f][x]||{})[who]).map(x=>id+'/'+f+'/'+x+'/'+who);
}
function _mtStored(s,id){ for(const r of s.ranges.values()) if(r.raw&&r.raw[id]) return r.raw[id]; return {}; }
// Your own older marks, still readable on the server: replace them with encrypted ones.
async function _mtSealOld(c){
  const s=_mtState(c.key);
  if(s.sealedOld||!mtSeals()||!netOnline) return;
  s.sealedOld=true;
  if(_saveConvosPending) await _saveConvosPending.catch(()=>{});
  const n=String(me.number), ops=[];
  for(const r of s.ranges.values()) for(const [id,stored] of Object.entries(r.raw||{})){
    if(!_mtReal(stored)) continue;
    for(const [f,k] of Object.entries(_MT_MARKS)){
      const old=_mtReadable(id,stored,k,n);
      if(!old.length) continue;
      if(!(stored[f]||{})[n]) ops.push({id,msg:_mtUnesc(id),path:id+'/'+f+'/'+n,seal:k,value:_mtMarks(stored,k,n),quiet:true});
      old.forEach(path=>ops.push({id,msg:_mtUnesc(id),path,value:null,quiet:true}));
    }
  }
  if(!ops.length) return;
  // If the encrypted copy can't be made or saved, the readable one stays.
  const noKey=await _mtSealOps(c,ops), skip=new Set(noKey.map(o=>o.id));
  const go=ops.filter(o=>!skip.has(o.id));
  for(let i=0;i<go.length;i+=200) await fbdb.ref(CHAT_MSGS_BIN+'/'+c.key).update(Object.fromEntries(go.slice(i,i+200).map(o=>[o.path,o.value])));
}
// Encrypts what is about to be saved. Returns the changes that had no key.
async function _mtSealOps(c,ops){
  const failed=[];
  for(const o of ops){
    try{
      if(o.seal&&o.value!==null) o.value=await _mtSealValue(c,o.msg,o.seal,String(me.number),o.value);
      else if(o.create&&mtSeals()){
        const v=o.value;
        if(v.game){ const x=await _mtSealValue(c,o.msg,'g','1',v.game); o.value={...v,xg:{v:1,...x}}; delete o.value.game; }
        else if(v.type==='system'&&v.text){ o.quiet=true; o.value={...v,ctext:await sealForChat(c,v.text)}; delete o.value.text; }
      }
    }catch(e){
      if(!e.noKey) throw e;
      if(o.value&&o.value.type!=='system') o.quiet=false;
      o.error=e; failed.push(o);
    }
  }
  return failed;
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
  r.refused=false;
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
    // Refused: not in this chat any more, or not signed in for a moment. What was loaded
    // stays, the chat counts as not loaded, and the next refresh asks again.
    catch(e){ if(!_isDenied(e)) throw e; r.refused=true; }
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
// True while a chat's messages couldn't be loaded, so an empty list doesn't mean there are none.
function mtMissing(c){
  if(!mtUses(c)||!mtMine(c)) return false;
  const s=_mtChats.get(c.key);
  return !!s&&!!s.failed;
}
// One chat's messages. A failure stays with that chat: it must never take the whole chat list down.
async function _mtLoadOwn(c){
  const s=_mtState(c.key), had=s.failed;
  try{
    await _mtLoadChat(c);
    s.failed=[...s.ranges.values()].some(r=>r.refused);
  }catch(e){ s.failed=true; console.warn('messages failed to load',c.key,e&&e.message); }
  if(had!==s.failed&&(had||s.failed)) _mtShowState(c.key);
}
// Shows the chat again when it goes from not loaded to loaded, or back.
function _mtShowState(key){
  setTimeout(()=>{
    const c=activeConvo&&activeConvo.key===key&&(convosCache||[]).find(x=>x&&x.key===key);
    try{ renderSidebar(); if(c){ lastMsgHash=''; renderMessages(c.messages); } }catch(e){ console.warn('redraw failed',e); }
  },120);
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
  await Promise.all(mine.map(_mtLoadOwn));
  if(_saveConvosPending) await _saveConvosPending.catch(()=>{});
  _mtAttach(chats);
  mine.forEach(c=>mtOpenMarks(c).catch(e=>console.warn('marks failed to open',e&&e.message)));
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
      s.fetching=_mtLoadOwn(c).then(()=>{ _mtChanged(c.key); }).finally(()=>{ s.fetching=null; if(_mtWatching&&convosCache) mtWatch(convosCache); });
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
    const c=(convosCache||[]).find(x=>x&&x.key===key), show=()=>_mtChanged(key);
    // Open new values first, so a mark doesn't vanish for a moment while it changes.
    _mtOpenRaw(c,r.raw).then(show,show);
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
function _mtOwnChanges(id,was,now,stored,out){
  const n=String(me.number), plain={r:true,v:true,e:true};
  const one=(path,a,b)=>{ if((a===undefined?null:a)!==(b===undefined?null:b)) out.push({id,path:id+'/'+path,value:b===undefined?null:b,quiet:true}); };
  one('seen/'+n,(was.seen||{})[n],(now.seen||{})[n]);
  for(const [f,k] of Object.entries(_MT_MARKS)){
    // Once yours are encrypted they stay so, or the older encrypted value would win.
    if(!mtSeals()&&!(stored[f]||{})[n]) continue;
    plain[k]=false;
    const mine=_mtMarks(now,k,n);
    if(_sameValue(_mtMarks(was,k,n),mine)) continue;
    if(mine!==null||(stored[f]||{})[n]) out.push({id,path:id+'/'+f+'/'+n,seal:k,value:mine,quiet:true});
    _mtReadable(id,stored,k,n).forEach(path=>out.push({id,path,value:null,quiet:true}));
  }
  if(plain.e) one('rsvp/u'+n,(was.rsvp||{})['u'+n],(now.rsvp||{})['u'+n]);
  ['reactions','votes'].forEach(f=>{
    if(!plain[f[0]]) return;
    for(const k of new Set([...Object.keys(was[f]||{}),...Object.keys(now[f]||{})])) one(f+'/'+k+'/'+n,((was[f]||{})[k]||{})[n],((now[f]||{})[k]||{})[n]);
  });
}
// Drawing a game fills in its empty squares: [null,5] and {1:5} are the same board.
function _mtBare(v){
  if(!v||typeof v!=='object') return v;
  const o={};
  Object.keys(v).sort().forEach(k=>{ const x=_mtBare(v[k]); if(x!==null&&x!==undefined&&!(typeof x==='object'&&!Object.keys(x).length)) o[k]=x; });
  return o;
}
// A board is merged square by square. As a list it would be merged like a set of names.
function _mtMergeGame(was,mine,server){
  const g=x=>x?(x.board?{...x,board:_mtBare(x.board)}:x):undefined;
  return _merge3(g(was),g(mine),g(server));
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
    const stored=_mtStored(s,id);
    _mtOwnChanges(id,was,now,stored,out);
    for(const f of new Set([...Object.keys(was),...Object.keys(now)])){
      if(_MT_FIXED.has(f)||_sameValue(was[f],now[f])) continue;
      if(f==='game'&&_sameValue(_mtBare(was[f]),_mtBare(now[f]))) continue; // only looked at, not played
      const op={id,path:id+'/'+f,value:now[f]===undefined?null:now[f]};
      if(f==='game'){ op.was=was[f]; op.merge=true; op.sealGame=mtSeals()||!!stored.xg; } // two players can move at the same moment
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
async function _mtWrite(c,ops){
  const key=c.key, ref=fbdb.ref(CHAT_MSGS_BIN+'/'+key), refused=await _mtSealOps(c,ops), noKey=new Set(refused);
  const plain=ops.filter(o=>!o.merge&&!noKey.has(o));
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
    try{ if(o.sealGame) await _mtWriteGame(c,o); else await fbdb.ref(CHAT_MSGS_BIN+'/'+key+'/'+o.path).transaction(server=>{ const v=_mtMergeGame(o.was,o.value,server); return v===undefined?null:v; }); }
    catch(e){ if(!_isDenied(e)&&!e.noKey) throw e; o.error=e; refused.push(o); }
  }
  return refused;
}
// An encrypted game can't be merged by the server, so every version is numbered
// and only the next number is accepted. Beaten to it: apply the move to the newer board.
async function _mtWriteGame(c,o){
  const ref=fbdb.ref(CHAT_MSGS_BIN+'/'+c.key+'/'+o.id);
  let last=null;
  for(let tries=0;tries<5;tries++){
    if(tries) await new Promise(r=>setTimeout(r,100*tries));
    const node=(await ref.get()).val();
    if(!_mtReal(node)) return; // deleted meanwhile
    await _mtOpenRaw(c,{[o.id]:node});
    const now=mtDecode(o.id,node), v=((node.xg||{}).v||0)+1;
    if(node.xg&&!now.game) throw noKeyError('This device can\'t open this game yet.');
    const x=await _mtSealValue(c,o.msg,'g',String(v),_mtMergeGame(o.was,o.value,now.game));
    const change={xg:{v,...x}};
    if(node.game!==undefined) change.game=null;
    try{ await ref.update(change); return; }
    catch(e){
      if(!_isDenied(e)) throw e;
      last=e;
    }
  }
  throw last;
}
// Saves one chat's messages. `messages` is what should be stored now.
async function mtSaveChat(c,messages){
  const s=_mtState(c.key), ops=_mtChanges(c,messages);
  if(!ops.length) return;
  const refused=await _mtWrite(c,ops), bad=new Set(refused);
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
    await _mtOpenRaw(c,older);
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
  await _mtOpenRaw(c,raw);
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
    await _mtOpenRaw(c,{[_mtEsc(id)]:v});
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
  const c=activeConvo&&mtSeals()&&(convosCache||[]).find(x=>x&&x.key===activeConvo.key);
  if(c&&mtUses(c)&&!_mtState(c.key).sealedOld) mtOpenMarks(c).then(()=>_mtSealOld(c)).catch(e=>console.warn('older marks were not encrypted',e&&e.message));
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
