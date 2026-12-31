// Video calls (up to 30 people) are for direct messages and groups.
// Streams (up to 50) are for groups and servers.
// They use the meeting room (js/safety/family-meetings.js) with a private random
// code. The code travels in the chat, encrypted like a message, so it is never
// listed under syntax_meetings. A stream's chat is that chat's own messages.
const LIVE_KINDS = {
  video:  { max:30, prefix:'VC-', label:'Video call', posted:'📹 Started a video call', join:'Join video call' },
  stream: { max:50, prefix:'ST-', label:'Stream',     posted:'🔴 Started a stream',    join:'Watch stream' }
};
const LIVE_CARD_HOURS = 6;   // the room ticket lasts about this long
let _liveStarting = false;

function liveAllowedIn(c, kind){
  if(!me || !c || c.isSelf || c.isMeetingRoom) return false;
  if(kind==='stream') return c.type==='group';   // groups and servers
  if(c.isServer) return false;
  if(c.type==='group') return true;
  return !!c.number && Number(c.number)!==Number(me.number) && !isRequest(c) && !isBlockedEitherWay(c.number);
}
function _liveContact(key){ return contacts.find(c=>c&&c.key===key); }
function _liveTitle(c){ return dec(c && c.name) || (c && c.number ? '#'+c.number : 'Group'); }
function _liveRestricted(c){
  if(blockIfRestricted('noVoice','Video calls are turned off for your account.')) return true;
  if(blockIfRestricted('noCalls','Calls are turned off for your account.')) return true;
  if(c.type==='group') return blockIfRestricted('noGroups','Group chats are turned off for your account.');
  return blockIfRestricted('noDm','Direct messages are turned off for your account.');
}

function renderLiveButtons(c){
  const show=(id,kind)=>{ const ok=liveAllowedIn(c,kind), b=document.getElementById(id); if(b) b.style.display=ok?'flex':'none'; return ok; };
  show('video-call-btn','video');
  const stream=show('stream-btn','stream');
  // The narrow-screen menu offers only what the header would.
  const off=(id,hidden)=>{ const el=document.getElementById(id); if(el) el.classList.toggle('off',hidden); };
  const group=document.getElementById('quick-group-btn');
  off('menu-stream-item', !stream);
  off('menu-group-item', !group || group.style.display==='none');
}

async function _liveChatRecord(contact){
  if(!convosCache) await getConvos();
  let c=convosCache.find(x=>x&&x.key===contact.key);
  if(!c){ c={key:contact.key, participants:contact.members||[me.number,contact.number], messages:[]}; convosCache.push(c); }
  return c;
}
// Writes the card into the chat, with the label and the room code encrypted.
async function _postLiveMessage(contact, kind, code, id){
  let c=await _liveChatRecord(contact);
  const label=LIVE_KINDS[kind].posted;
  const msg={ id:Date.now().toString(36)+Math.random().toString(36).slice(2,5), from:me.number, time:Date.now(), seen:[],
    ctext:await sealForChat(c,label), live:id ? {kind,id} : {kind} };
  msg.live.room=await sealForChat(c,code);
  _decCache[msg.id]={text:label};
  c=currentChat(c);
  if(me.shadowMuted) msg.shadowMuted=true;
  if(contact.type==='group'){
    msg.channelId=activeChannelId||'general';
    if(Array.isArray(c.pendingApproval) && c.pendingApproval.includes(me.number)) msg.quarantined=true;
  }
  c.messages.push(msg); _convosDirty=true;
  trimChat(c);
  lastMsgHash='';
  if(activeConvo && activeConvo.key===contact.key) renderMessages(c.messages);
  await saveConvos();
}
async function _liveCode(msg, convoKey){
  const c=convosCache && convosCache.find(x=>x&&x.key===convoKey);
  if(msg.live.room){
    const key=c ? await getConvoAesKey(c) : null;
    return key ? aesDec(key,msg.live.room) : null;
  }
  return msg.live.code ? dec(msg.live.code) : null;
}

async function startLive(kind){
  const c=activeConvo;
  if(!c || !liveAllowedIn(c, kind) || _liveStarting || _liveRestricted(c)) return;
  // Starting one posts in the chat, so a server's verification level applies.
  if(c.type==='group' && verifyBlocked(convosCache && convosCache.find(x=>x&&x.key===c.key))) return;
  if(meetingState){ showToast('Already in a meeting',scbErr('SCB-MEET-03','Leave the current meeting first.')); return; }
  if(!livekitConfigured()){ showToast('Not available',scbErr('SCB-LIVE-01','Video calls and streams aren\'t available right now. Reload and try again.')); return; }
  _liveStarting=true;
  try{
    await needChatKey(await _liveChatRecord(c));   // before the room opens: it couldn't be announced without one
    const code=LIVE_KINDS[kind].prefix+newMeetingId(), id=newMeetingId();
    const joined=await _enterLive(kind, code, c.key, true);
    if(!joined) return;                    // nothing is announced for a room that never opened
    // Without the mark the card can't tell when the call ends, so it goes without an id.
    const marked=await _liveAnnounce(id, code);
    await _postLiveMessage(c, kind, code, marked ? id : null);
    if(kind==='stream') showToast('You are live',canShareScreen() ? 'Tap Share screen to add your screen.' : 'This device can\'t share its screen. Flip the camera to show what\'s around you.');
  }catch(e){
    if(!toldNoKey(e)) showToast('Couldn\'t start',scbErr('SCB-LIVE-02','Your call couldn\'t be announced in the chat.',(e&&e.message)||'error'));
  }finally{ _liveStarting=false; }
}
async function joinLiveFromMessage(msg){
  const c=activeConvo;
  if(!c || !msg || !msg.live || !LIVE_KINDS[msg.live.kind] || !liveAllowedIn(c, msg.live.kind) || _liveRestricted(c)) return;
  if(meetingState){ showToast('Already in a meeting',scbErr('SCB-MEET-03','Leave the current meeting first.')); return; }
  if(_liveOver(msg)){ showToast('Ended','Everyone has left.'); return; }
  const code=await _liveCode(msg, c.key);
  if(!code || code.indexOf(LIVE_KINDS[msg.live.kind].prefix)!==0){
    showToast('Couldn\'t join',scbErr('SCB-LIVE-03','This invite couldn\'t be opened on this device.')); return;
  }
  if(await _enterLive(msg.live.kind, code, c.key, msg.from===me.number)) await _liveAnnounce(msg.live.id, code);
}
// Resolves true once this device is in the room.
async function _enterLive(kind, code, convoKey, host){
  const title=LIVE_KINDS[kind].label+' · '+_liveTitle(_liveContact(convoKey)||activeConvo);
  await joinMeeting(code, { kind, convoKey, max:LIVE_KINDS[kind].max, lkOnly:true, viewer:kind==='stream'&&!host, title });
  return !!(meetingState && meetingState.id===code);
}

function _liveOver(m){
  if(Date.now()-m.time > LIVE_CARD_HOURS*3600000) return true;
  // Cards from before ids, or no answer from the database yet: still offer to join.
  return !!(m.live.id && _liveSeen && !_liveHere[m.live.id]);
}
function _paintLiveCard(bubble){
  const m=bubble._live, old=bubble.querySelector('.live-join,.live-ended');
  if(old) old.remove();
  if(_liveOver(m)){
    const done=document.createElement('div'); done.className='live-ended'; done.textContent='Ended';
    bubble.appendChild(done); return;
  }
  const b=document.createElement('button');
  b.type='button'; b.className='btn btn-sm live-join'; b.textContent=LIVE_KINDS[m.live.kind].join;
  b.onclick=e=>{ e.stopPropagation(); joinLiveFromMessage(m); };
  bubble.appendChild(b);
}
function renderLiveBubble(bubble, m){
  const info=LIVE_KINDS[m.live.kind];
  bubble.className='bubble live-card';
  const label=document.createElement('div');
  label.textContent=info?info.posted:'Call';
  bubble.appendChild(label);
  if(!info) return;
  bubble._live=m;
  _paintLiveCard(bubble);
}

// -- WHO IS STILL IN IT --------------------------------------------------------
// Each device in a call holds calls/live_<id>/<random>, which the database removes
// by itself if the device drops. No numbers or room codes are stored there.
let _liveHere={}, _liveSeen=false, _liveMine=null;
// Called by the listener on calls/ (js/calls/voice.js).
function liveCallsChanged(all){
  _liveSeen=true; _liveHere={};
  Object.keys(all).forEach(k=>{ if(k.startsWith('live_') && all[k]) _liveHere[k.slice(5)]=true; });
  document.querySelectorAll('.bubble.live-card').forEach(b=>{ if(b._live) _paintLiveCard(b); });
  _checkLiveRing();
}
// Resolves true once others can see that this device is in the call.
async function _liveAnnounce(id, code){
  _liveRetract();
  if(!id) return false;
  const ref=fbdb.ref('calls/live_'+id+'/'+newMeetingId());
  const mine={ref};
  const hold=async()=>{ await ref.onDisconnect().remove(); await ref.set(true); };
  _liveMine=mine;
  try{ await _withFirebaseTimeout(hold(),'Call status',5000); }
  catch(e){ console.warn('call status not saved', e&&e.message); if(_liveMine===mine) _liveRetract(); return false; }
  if(!meetingState || meetingState.id!==code){ if(_liveMine===mine) _liveRetract(); return true; }   // already left
  // A dropped connection removes the mark: put it back when the line returns.
  mine.info=fbdb.ref('.info/connected');
  mine.cb=mine.info.on('value', s=>{ if(s.val()===true && _liveMine===mine) hold().catch(e=>console.warn('call status not restored', e&&e.message)); },
    err=>console.warn('call status watch unavailable', err&&err.message));
  return true;
}
function _liveRetract(){
  const m=_liveMine;
  if(!m) return;
  _liveMine=null;
  try{
    if(m.info) m.info.off('value', m.cb);
    m.ref.onDisconnect().cancel();
    m.ref.remove().catch(e=>console.warn('call status not cleared', e&&e.message));
  }catch(e){ console.warn('call status not cleared', e&&e.message); }
}

// -- RINGING -------------------------------------------------------------------
// Video calls ring; streams only send the usual message alert.
const LIVE_RING_MS=30000;
const LIVE_FRESH_MS=2*60*1000;   // allows for a phone whose clock is a little off
const _liveRung=new Set();
let _liveRing=null;
function _liveCanRing(c, m){
  if(!m || !m.live || m.live.kind!=='video' || !m.live.id || m.from===me.number || _liveRung.has(m.live.id)) return false;
  if(Math.abs(Date.now()-m.time)>LIVE_FRESH_MS || m.quarantined || m.shadowMuted) return false;
  if(!liveAllowedIn(c) || isBlockedEitherWay(m.from) || mutedChats[c.key]) return false;
  return !['noVoice','noCalls', c.type==='group'?'noGroups':'noDm'].some(isRestricted);
}
function _checkLiveRing(){
  if(!me || !convosCache) return;
  if(_liveRing){ if(_liveSeen && !_liveHere[_liveRing.msg.live.id]) _stopLiveRing(true); return; }
  if(meetingState || voiceChannelActive || _incomingCallRef) return;
  for(const c of contacts){
    const convo=c && convosCache.find(x=>x&&x.key===c.key);
    const m=((convo&&convo.messages)||[]).slice(-10).find(x=>_liveCanRing(c,x) && (!_liveSeen || _liveHere[x.live.id]));
    if(m){ _startLiveRing(c, m); return; }
  }
}
function _liveCaller(c, m){
  return lockedChats[c.key] ? 'Locked chat' : (dec((lookupUser(m.from)||{}).name)||('#'+m.from));
}
function _startLiveRing(c, m){
  _liveRung.add(m.live.id);
  const who=_liveCaller(c, m);
  document.getElementById('live-ring-name').textContent=who;
  document.getElementById('live-ring-group').textContent=c.type==='group' && !lockedChats[c.key] ? _liveTitle(c) : '';
  _liveRing={contact:c, msg:m, timer:setTimeout(()=>_stopLiveRing(true), LIVE_RING_MS)};
  openModal('live-ring-modal');
  startCallRingtone();
  sendNotif('📞 Incoming video call', who, c.key);
}
function _stopLiveRing(missed){
  const r=_liveRing;
  if(!r) return;
  _liveRing=null;
  clearTimeout(r.timer);
  stopCallRingtone();
  closeModal('live-ring-modal');
  if(missed && r.contact.type!=='group'){ logMissedCall(r.msg.from, _liveCaller(r.contact, r.msg)); renderDashboardWidget('missedcalls'); }
}
async function _answerLiveRing(){
  const r=_liveRing;
  if(!r) return;
  _stopLiveRing(false);
  await openChat(r.contact);
  // A locked chat asks for its PIN first; the card is waiting once it opens.
  if(activeConvo && activeConvo.key===r.contact.key) await joinLiveFromMessage(r.msg);
}

// -- ROOM CHAT -----------------------------------------------------------------
function liveRoomChatKey(){ return meetingState && meetingState.kind!=='meeting' ? meetingState.convoKey : null; }
function renderLiveChat(){
  const key=liveRoomChatKey();
  const log=document.getElementById('scb-meeting-chat-log');
  if(!key || !log) return;
  const c=convosCache && convosCache.find(x=>x&&x.key===key);
  const list=((c&&c.messages)||[]).filter(m=>m && m.type!=='system' && m.type!=='call' && !m.threadOf && !m.quarantined
    && !m.selfDestruct && (!m.shadowMuted || m.from===me.number)
    && (!key.startsWith('grp_') || (m.channelId||'general')===(activeChannelId||'general'))).slice(-50);
  const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<80;
  log.innerHTML='';
  list.forEach(m=>{
    const row=document.createElement('div'); row.className='scb-meet-chat-row';
    const who=document.createElement('b');
    who.textContent=(m.from===me.number?'You':(dec((lookupUser(m.from)||{}).name)||('#'+m.from)))+': ';
    const text=document.createElement('span');
    text.textContent=msgHasGif(m)?'[GIF]':msgFileData(m)?'[File]':filterBadWords(msgText(m));
    row.append(who,text); log.appendChild(row);
    if(typeof scbAnimateEmoji==='function') scbAnimateEmoji(text);
  });
  if(atEnd) log.scrollTop=log.scrollHeight;
}
// Goes through the ordinary send, so every check a chat message gets applies.
async function sendLiveChat(){
  const key=liveRoomChatKey();
  const box=document.getElementById('scb-meeting-chat-input');
  const text=(box.value||'').trim();
  if(!key || !text) return;
  const contact=_liveContact(key);
  if(!contact) return;
  if(!activeConvo || activeConvo.key!==key) await openChat(contact);
  const input=document.getElementById('msg-input'), draft=input.value;
  input.value=text;
  box.value='';
  await sendMsg();
  if(input.value===text) box.value=text;        // refused: keep what was typed
  input.value=draft;
  renderLiveChat();
}

// -- ROOM CONTROLS ---------------------------------------------------------------
function liveRoomOpened(){
  const room=document.getElementById('scb-meeting-room');
  const kind=meetingState.kind;
  _stopLiveRing(false);   // already in a room
  room.classList.toggle('live', kind!=='meeting');
  room.classList.toggle('kind-stream', kind==='stream');
  room.classList.toggle('viewer', !!meetingState.viewer);
  room.classList.remove('chat-hidden','cam-fit');
  if(kind==='meeting') return;
  document.getElementById('scb-meeting-id-label').textContent='';
  document.getElementById('scb-meeting-name-label').textContent=meetingState.title||'';
  renderLiveChat();
}
function liveRoomClosed(){
  _liveRetract();
  const room=document.getElementById('scb-meeting-room');
  if(room) room.classList.remove('live','kind-stream','viewer','chat-hidden','cam-fit');
}
function _liveSize(name, value){
  const room=document.getElementById('scb-meeting-room');
  room.style.setProperty(name, value+(name==='--live-chat'?'px':'%'));
  try{ localStorage.setItem('scb_live'+name, value); }catch(e){}
}

(function initLiveRooms(){
  const on=(id,fn)=>{ const el=document.getElementById(id); if(el) el.onclick=fn; };
  on('video-call-btn',()=>startLive('video'));
  on('live-ring-join',_answerLiveRing);
  on('live-ring-ignore',()=>_stopLiveRing(false));
  const baseCheck=checkIncomingMessages;
  checkIncomingMessages=function(){ const r=baseCheck(); _checkLiveRing(); return r; };
  on('stream-btn',()=>startLive('stream'));
  on('menu-stream-item',()=>{ hideHeaderMenu(); startLive('stream'); });
  on('menu-group-item',()=>{ hideHeaderMenu(); quickGroupWithContact(); });
  on('menu-lock-item',()=>{ hideHeaderMenu(); lockChatToggle(); });
  const baseOpen=openChat;
  openChat=async function(c){ const r=await baseOpen(c); renderLiveButtons(activeConvo); return r; };
  const baseRender=renderMessages;
  renderMessages=function(msgs){ const r=baseRender(msgs); if(liveRoomChatKey()) renderLiveChat(); return r; };
  // The room is built by enhancements.js, which has already run.
  const room=document.getElementById('scb-meeting-room');
  if(!room) return;
  [['live-cam-size','--live-cam'],['live-chat-size','--live-chat']].forEach(([id,name])=>{
    const el=document.getElementById(id);
    if(!el) return;
    let saved=null; try{ saved=localStorage.getItem('scb_live'+name); }catch(e){}
    if(saved) el.value=saved;
    _liveSize(name, el.value);
    el.oninput=()=>_liveSize(name, el.value);
  });
  on('live-chat-toggle',()=>room.classList.toggle('chat-hidden'));
  on('live-fit-toggle',()=>room.classList.toggle('cam-fit'));
  const send=document.getElementById('scb-meeting-chat-send'), box=document.getElementById('scb-meeting-chat-input');
  if(send) send.onclick=()=>{ if(liveRoomChatKey()) sendLiveChat(); else sendMeetingChat(); };
  if(box) box.onkeydown=e=>{ if(e.key!=='Enter') return; e.preventDefault(); if(liveRoomChatKey()) sendLiveChat(); else sendMeetingChat(); };
  // Back from minimised: the chat may have moved on while the room was hidden.
  new MutationObserver(()=>{ if(room.classList.contains('visible')) renderLiveChat(); })
    .observe(room,{attributes:true,attributeFilter:['class']});
  // A stream's camera window can be moved round the corners.
  document.getElementById('scb-meeting-grid').addEventListener('click',e=>{
    const tile=e.target.closest('.scb-meet-tile:not(.screen)');
    if(!tile || !room.classList.contains('kind-stream') || e.target.closest('button')) return;
    room.dataset.corner=String((Number(room.dataset.corner||0)+1)%4);
  });
})();
