// Video calls and streams, for direct messages and groups only, up to 30 people.
// They use the meeting room (js/safety/family-meetings.js) with a private random
// code. The code travels in the chat, encrypted like a message, so it is never
// listed under syntax_meetings. A stream's chat is that chat's own messages.
const LIVE_MAX_PEOPLE = 30;
const LIVE_KINDS = {
  video:  { prefix:'VC-', label:'Video call', posted:'📹 Started a video call', join:'Join video call' },
  stream: { prefix:'ST-', label:'Stream',     posted:'🔴 Started a stream',    join:'Watch stream' }
};
const LIVE_CARD_HOURS = 6;   // the room ticket lasts about this long
let _liveStarting = false;

function liveAllowedIn(c){
  if(!me || !c || c.isSelf || c.isServer || c.isMeetingRoom) return false;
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
  const show=liveAllowedIn(c)?'flex':'none';
  ['video-call-btn','stream-btn'].forEach(id=>{ const b=document.getElementById(id); if(b) b.style.display=show; });
  // The narrow-screen menu offers only what the header would.
  const off=(id,hidden)=>{ const el=document.getElementById(id); if(el) el.classList.toggle('off',hidden); };
  const group=document.getElementById('quick-group-btn');
  off('menu-stream-item', show==='none');
  off('menu-group-item', !group || group.style.display==='none');
}

// Writes the card into the chat. The label is readable by anything that shows
// messages; the room code is only in the encrypted field.
async function _postLiveMessage(contact, kind, code){
  if(!convosCache) await getConvos();
  let c=convosCache.find(x=>x&&x.key===contact.key);
  if(!c){ c={key:contact.key, participants:contact.members||[me.number,contact.number], messages:[]}; convosCache.push(c); }
  const key=await getConvoAesKey(c);
  const msg={ id:Date.now().toString(36)+Math.random().toString(36).slice(2,5), from:me.number, time:Date.now(), seen:[],
    text:enc(LIVE_KINDS[kind].posted), live:{kind} };
  const sealed=key ? await aesEnc(key,code) : null;
  if(sealed) msg.live.room=sealed; else msg.live.code=enc(code);
  if(me.shadowMuted) msg.shadowMuted=true;
  if(contact.type==='group'){
    msg.channelId=activeChannelId||'general';
    if(Array.isArray(c.pendingApproval) && c.pendingApproval.includes(me.number)) msg.quarantined=true;
  }
  c.messages.push(msg); _convosDirty=true;
  if(c.messages.length>100) c.messages.splice(0,c.messages.length-100);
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
  if(!c || !liveAllowedIn(c) || _liveStarting || _liveRestricted(c)) return;
  if(meetingState){ showToast('Already in a meeting',scbErr('SCB-MEET-03','Leave the current meeting first.')); return; }
  if(!livekitConfigured()){ showToast('Not available',scbErr('SCB-LIVE-01','Video calls and streams aren\'t available right now. Reload and try again.')); return; }
  _liveStarting=true;
  try{
    const code=LIVE_KINDS[kind].prefix+newMeetingId();
    const joined=await _enterLive(kind, code, c.key, true);
    if(!joined) return;                    // nothing is announced for a room that never opened
    await _postLiveMessage(c, kind, code);
    if(kind==='stream') showToast('You are live','Tap Share screen to add your screen.');
  }catch(e){
    showToast('Couldn\'t start',scbErr('SCB-LIVE-02','Your call couldn\'t be announced in the chat.',(e&&e.message)||'error'));
  }finally{ _liveStarting=false; }
}
async function joinLiveFromMessage(msg){
  const c=activeConvo;
  if(!c || !msg || !msg.live || !LIVE_KINDS[msg.live.kind] || !liveAllowedIn(c) || _liveRestricted(c)) return;
  if(meetingState){ showToast('Already in a meeting',scbErr('SCB-MEET-03','Leave the current meeting first.')); return; }
  const code=await _liveCode(msg, c.key);
  if(!code || code.indexOf(LIVE_KINDS[msg.live.kind].prefix)!==0){
    showToast('Couldn\'t join',scbErr('SCB-LIVE-03','This invite couldn\'t be opened on this device.')); return;
  }
  await _enterLive(msg.live.kind, code, c.key, msg.from===me.number);
}
// Resolves true once this device is in the room.
async function _enterLive(kind, code, convoKey, host){
  const title=LIVE_KINDS[kind].label+' · '+_liveTitle(_liveContact(convoKey)||activeConvo);
  await joinMeeting(code, { kind, convoKey, max:LIVE_MAX_PEOPLE, lkOnly:true, viewer:kind==='stream'&&!host, title });
  return !!(meetingState && meetingState.id===code);
}

function renderLiveBubble(bubble, m){
  const info=LIVE_KINDS[m.live.kind];
  bubble.className='bubble live-card';
  const label=document.createElement('div');
  label.textContent=info?info.posted:'Call';
  bubble.appendChild(label);
  if(!info) return;
  if(Date.now()-m.time > LIVE_CARD_HOURS*3600000){
    const old=document.createElement('div'); old.className='live-ended'; old.textContent='Ended';
    bubble.appendChild(old); return;
  }
  const b=document.createElement('button');
  b.type='button'; b.className='btn btn-sm live-join'; b.textContent=info.join;
  b.onclick=e=>{ e.stopPropagation(); joinLiveFromMessage(m); };
  bubble.appendChild(b);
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
