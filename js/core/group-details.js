// A group's name, picture, description, rules and blocked words, and what its channels, roles
// and badges are called: encrypted with the group key at conversations/<chat>/sealed/<field>.
// Off until the 'seal_groups' flag is on. In memory they stay plain, so change c.name or
// c.channels and call saveConvos() as usual: only loading and saving go through here.
//
// Ids, order and who has which role stay readable, because the database checks them.
// Only an admin's device encrypts a group: the database lets nobody else change these.
const GD_WHOLE=['name','info','avatar','welcomeRules','autoModWords'];
const GD_LISTS={channels:['name','emoji'],roles:['name','icon','desc'],badges:['name','icon','desc']};
const GD_FIELDS=[...GD_WHOLE,...Object.keys(GD_LISTS)], GD_BYTES=256;
const GD_NO_NAME='Encrypted group', GD_NO_LABEL='Encrypted';
const _gdOpened=new Map(); // ciphertext -> { c, f, v, key }. What can't be opened is left out and tried again.
let _gdTrying=false;
function gdSeals(){ return isFeatureEnabled('seal_groups',false); }
// True when no readable copy of this group's name may be stored anywhere.
function gdPrivate(c){ return _isGroupChat(c)&&(gdSeals()||!!(currentChat(c).sealed||{}).name); }
const _gdSealed=c=>c&&c.sealed&&typeof c.sealed==='object'?c.sealed:{};
function _gdValue(c,f){ const o=_gdOpened.get(_mtTag(_gdSealed(c)[f])); return o&&o.c===c.key&&o.f===f?o:null; }
function _gdClosed(c){ return GD_FIELDS.filter(f=>_mtTag(_gdSealed(c)[f])&&!_gdValue(c,f)); }
// This device can't read the group's name (yet).
function gdLocked(c){ return !!_mtTag(_gdSealed(c).name)&&!_gdValue(c,'name'); }

// -- READING -------------------------------------------------------------------
function _gdGood(f,v){
  if(GD_LISTS[f]) return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(x=>x&&typeof x==='object'&&Object.values(x).every(s=>typeof s==='string'));
  return f==='autoModWords'?Array.isArray(v)&&v.every(s=>typeof s==='string'):typeof v==='string';
}
async function _gdOpen(c,fields){
  // A copy: opening a key may tidy the record, and this one isn't in use yet.
  const own={...c,wrappedKeys:{...c.wrappedKeys}}, key=await getGroupAesKey(own);
  let past=null;
  for(const f of fields){
    const x=c.sealed[f];
    let used=key, out=key?await aesDec(key,x):null;
    if(out==null&&c.pastKeys){
      past=past||await getGroupPastKeys(c);
      for(const k of past){ out=await aesDec(k,x); if(out!=null){ used=k; break; } }
    }
    try{
      const o=JSON.parse(out);
      // The chat and field are inside, so a value can't be copied to another place.
      if(o&&o.c===c.key&&o.f===f&&_gdGood(f,o.v)) _gdOpened.set(_mtTag(x),{c:o.c,f,v:o.v,key:used});
    }catch(e){}
  }
}
function gdCold(chats){ return (chats||[]).some(c=>c&&c.sealed&&mtMine(c)&&_gdClosed(c).length); }
// Opens what isn't open yet, so that gdFill() has it at hand.
async function gdWarm(chats){
  if(!gdCold(chats)) return;
  await Promise.all(chats.filter(c=>c&&c.sealed&&mtMine(c)).map(c=>{
    const fields=_gdClosed(c);
    return fields.length?_gdOpen(c,fields).catch(e=>console.warn('group details failed to open',e&&e.message)):null;
  }));
}
// Puts the opened details into the plain fields the app uses.
function gdFill(c,fields=GD_FIELDS){
  if(!c||!c.sealed) return;
  for(const f of fields){
    if(!_mtTag(_gdSealed(c)[f])) continue;
    const o=_gdValue(c,f);
    if(!GD_LISTS[f]){
      if(o) c[f]=Array.isArray(o.v)?o.v.slice():o.v;
      else if(f==='name') c.name=GD_NO_NAME;
      continue;
    }
    Object.values(c[f]||{}).forEach(it=>{
      if(!it||typeof it!=='object') return;
      const text=o&&Object.prototype.hasOwnProperty.call(o.v,it.id)?o.v[it.id]:null;
      if(text) GD_LISTS[f].forEach(k=>{ if(typeof text[k]==='string') it[k]=text[k]; });
      else if(!it.name) it.name=GD_NO_LABEL;
    });
  }
}
// A key has arrived: show the groups that couldn't be read before.
async function gdRetry(){
  if(_gdTrying||!gdCold(convosCache)) return;
  _gdTrying=true;
  try{
    const before=new Map(convosCache.filter(c=>c&&c.sealed).map(c=>[c.key,_gdClosed(c)]));
    await gdWarm(convosCache);
    let n=0;
    for(const c of convosCache.concat(_convosCacheSnapshot||[])){
      const now=c&&before.get(c.key);
      if(!now) continue;
      const open=now.filter(f=>_gdValue(c,f));
      if(open.length){ gdFill(c,open); n++; }
    }
    if(!n||!me) return;
    syncContactsFromConvos(); renderSidebar();
    const c=activeConvo&&before.has(activeConvo.key)?currentChat(activeConvo):null, head=document.getElementById('chat-header-name');
    if(c&&!gdLocked(c)){ if(head) head.textContent=c.name; renderChannelBar(c); }
  }catch(e){ console.warn('group details failed to refresh',e&&e.message); }
  finally{ _gdTrying=false; }
}

// -- SAVING --------------------------------------------------------------------
// What a field says now, or null for nothing.
function _gdText(c,f){
  const v=c[f];
  if(!GD_LISTS[f]) return typeof v==='string'?v||null:Array.isArray(v)&&v.length?v.slice():null;
  const out={};
  _scbList(v).forEach(it=>{ if(it&&it.id!==undefined) out[it.id]=Object.fromEntries(GD_LISTS[f].filter(k=>typeof it[k]==='string'&&it[k]).map(k=>[k,it[k]])); });
  return Object.keys(out).length?out:null;
}
// Whether someone changed a field since it was read.
function _gdChanged(c,f,text){
  const o=_gdValue(c,f);
  if(o&&GD_LISTS[f]&&text) text=Object.fromEntries(Object.entries(text).filter(([id,t])=>o.v[id]||t.name!==GD_NO_LABEL));
  if(o) return !_sameValue(o.v,text);
  if(GD_LISTS[f]) return Object.values(text||{}).some(t=>t.name!==GD_NO_LABEL);
  return f==='name'?text!==GD_NO_NAME&&text!==null:text!==null;
}
// The record without the readable copies of whatever is encrypted.
function gdStrip(c){
  if(!c||!c.sealed) return c;
  const out={...c};
  for(const f of GD_FIELDS){
    if(!_mtTag(c.sealed[f])) continue;
    if(!GD_LISTS[f]) delete out[f];
    else if(out[f]) out[f]=_scbList(out[f]).map(it=>Object.fromEntries(Object.entries(it||{}).filter(([k])=>!GD_LISTS[f].includes(k))));
  }
  return out;
}
async function _gdSeal(c,f,v,key){
  const x=await aesEnc(key,_mtPad(JSON.stringify({c:c.key,f,v}),GD_BYTES));
  // Read it back first: the readable copy goes in the same write.
  const back=x?await aesDec(key,x):null;
  if(back==null||!_sameValue(JSON.parse(back).v,v)) throw noKeyError('This device couldn\'t encrypt that. Reload the page and try again.');
  _gdOpened.set(_mtTag(x),{c:c.key,f,v,key});
  return x;
}
// The encrypted details to save with a group: the ones it has, with changes encrypted again.
// Throws a `noKey` error rather than letting a new name out readable.
async function gdSealedFor(c,before){
  if(!_isGroupChat(c)||(!c.sealed&&!gdSeals())) return c.sealed;
  if(!(c.admins||[]).map(Number).includes(Number(me.number))) return c.sealed;
  const sealed={..._gdSealed(c)};
  let key;
  for(const f of GD_FIELDS){
    const x=_mtTag(sealed[f])?sealed[f]:null, text=_gdText(c,f);
    const changed=x?_gdChanged(c,f,text):text!==null&&!_sameValue(text,before?_gdText(before,f):null);
    if(!changed&&text===null) continue;
    if(key===undefined) key=await getGroupAesKey(c);
    if(!changed&&x&&(!key||!_gdValue(c,f)||_gdValue(c,f).key===key)) continue; // already under today's key
    if(changed&&text===null){ delete sealed[f]; continue; }
    if(!key){
      if(!changed) continue; // it was readable already; done once there is a key
      throw noKeyError('This device doesn\'t have this group\'s key yet. It arrives when another member opens the group.');
    }
    sealed[f]=await _gdSeal(c,f,JSON.parse(JSON.stringify(text)),key);
  }
  return Object.keys(sealed).length?sealed:undefined;
}
// A change that couldn't be encrypted: back to what is saved.
function gdUndo(c,before){
  const now=currentChat(c);
  if(!before) return;
  GD_FIELDS.forEach(f=>{ if(before[f]===undefined) delete now[f]; else now[f]=JSON.parse(JSON.stringify(before[f])); });
}
// An admin opened the group: encrypt what is still readable, or under a key it no longer uses.
async function gdTidy(key){
  const c=(convosCache||[]).find(x=>x&&x.key===key);
  if(!_isGroupChat(c)||!gdSeals()||!netOnline||!(c.admins||[]).map(Number).includes(Number(me.number))) return;
  const now=await getGroupAesKey(c);
  if(!now) return;
  const todo=GD_FIELDS.some(f=>{ const o=_gdValue(c,f); return _mtTag(_gdSealed(c)[f])?!!o&&o.key!==now:_gdText(c,f)!==null; });
  if(todo){ _convosDirty=true; await saveConvos(); }
}
function gdReset(){ _gdOpened.clear(); }
