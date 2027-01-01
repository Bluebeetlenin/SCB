// Friends. A request is friend_requests/<to>/<from>; accepting it writes
// friends/<a>/<b> and friends/<b>/<a>. Both nodes are private to the people in
// them, so they need the matching database rules. Until those are published the
// reads are refused: the screens say so and birthdays keep using contacts.
let _friendsState = 'loading';   // 'loading' | 'on' | 'off'
let _friends = {};
let _friendRequests = {};
let _friendRefs = [];
let _friendBannerSeen = '';

function friendsState(){ return _friendsState; }
function isFriend(number){ return !!_friends[Number(number)]; }
function friendNumbers(){ return Object.keys(_friends).map(Number).filter(Boolean); }
function incomingFriendRequests(){
  return Object.keys(_friendRequests).map(Number)
    .filter(n=>n && !isFriend(n) && !isBlockedEitherWay(n) && !(lookupUser(n)||{}).deleted);
}
function _friendName(n){ const u=lookupUser(n); return (u && dec(u.name)) || ('#'+n); }
function _friendError(e){
  const msg=scbErr('SCB-FRND-01','That friend change couldn\'t be saved. Check your connection and try again.',(e&&e.message)||'error');
  showToast('Couldn\'t save',msg);
}

function stopFriends(){
  _friendRefs.forEach(r=>r.off());
  _friendRefs=[];
}
function startFriends(){
  if(!me || !fbdb || _friendRefs.length) return;
  _friendsState='loading';
  const off=err=>{ console.warn('friends is not available', err && err.message); _friendsState='off'; _friends={}; _friendRequests={}; stopFriends(); renderFriends(); checkBirthdaysToday(); };
  const mine=fbdb.ref('friends/'+me.number);
  const inbox=fbdb.ref('friend_requests/'+me.number);
  let first=true;
  _friendRefs=[mine,inbox];
  mine.on('value', snap=>{
    _friends=snap.val()||{}; _friendsState='on'; renderFriends();
    if(first){ first=false; checkBirthdaysToday(); }
  }, err=>off(err));
  inbox.on('value', snap=>{ _friendRequests=snap.val()||{}; renderFriends(); }, err=>off(err));
}

async function sendFriendRequest(number){
  const n=Number(number);
  if(!me || !n || n===Number(me.number) || _friendsState!=='on') return false;
  if(isBlockedEitherWay(n)){ showToast('Couldn\'t save','You have blocked this person, or they have blocked you.'); return false; }
  if(_friendRequests[n]) return acceptFriendRequest(n);   // they asked first
  try{
    await fbdb.ref('friend_requests/'+n+'/'+me.number).set(Date.now());
    showToast('Friend request sent',_friendName(n));
    return true;
  }catch(e){ _friendError(e); return false; }
}
async function hasAskedToBeFriends(number){
  try{ return (await fbdb.ref('friend_requests/'+Number(number)+'/'+me.number).get()).exists(); }
  catch(e){ return false; }
}
async function _friendWrite(changes){
  try{ await fbdb.ref().update(changes); return true; }
  catch(e){ _friendError(e); return false; }
}
async function acceptFriendRequest(number){
  const n=Number(number), t=Date.now();
  const ok=await _friendWrite({
    ['friends/'+me.number+'/'+n]:t, ['friends/'+n+'/'+me.number]:t,
    ['friend_requests/'+me.number+'/'+n]:null, ['friend_requests/'+n+'/'+me.number]:null
  });
  if(ok) showToast('You are now friends',_friendName(n));
  return ok;
}
function declineFriendRequest(number){ return _friendWrite({['friend_requests/'+me.number+'/'+Number(number)]:null}); }
function cancelFriendRequest(number){ return _friendWrite({['friend_requests/'+Number(number)+'/'+me.number]:null}); }
function removeFriend(number){
  const n=Number(number);
  return _friendWrite({['friends/'+me.number+'/'+n]:null, ['friends/'+n+'/'+me.number]:null});
}
// Used when an account is deleted: take this number off everyone's list.
async function forgetAllFriends(){
  if(_friendsState!=='on') return;
  const changes={};
  friendNumbers().forEach(n=>{ changes['friends/'+me.number+'/'+n]=null; changes['friends/'+n+'/'+me.number]=null; });
  Object.keys(_friendRequests).forEach(n=>{ changes['friend_requests/'+me.number+'/'+n]=null; });
  if(Object.keys(changes).length) await _friendWrite(changes);
}

// -- SCREENS --------------------------------------------------------------------
function _friendButton(label, cls, act){
  const b=document.createElement('button');
  b.type='button'; b.className='btn btn-sm '+cls; b.textContent=label; b.onclick=act;
  return b;
}
function _friendRow(n, buttons){
  const row=document.createElement('div'); row.className='friend-row'; row.dataset.number=n;
  const av=document.createElement('div'); av.className='avatar';
  const u=lookupUser(n);
  renderAvatar(av,{name:_friendName(n),avatar:(u&&u.avatar)||''},36);
  const name=document.createElement('button');
  name.type='button'; name.className='friend-name'; name.setAttribute('translate','no'); name.dir='auto';
  name.textContent=_friendName(n)+' · #'+n;
  name.onclick=()=>{ closeModal('friends-modal'); openUserProfile(n); };
  const actions=document.createElement('div');
  actions.className='friend-actions';
  actions.append(...buttons);
  row.append(av,name,actions);
  return row;
}
function _friendHeading(text){ const h=document.createElement('div'); h.className='friend-head'; h.textContent=text; return h; }
function renderFriendsList(){
  const box=document.getElementById('friends-list');
  if(!box) return;
  box.innerHTML='';
  const form=document.getElementById('friends-add');
  if(form) form.hidden=_friendsState!=='on';
  if(_friendsState!=='on'){
    const note=document.createElement('div'); note.className='section-empty';
    note.textContent=_friendsState==='loading' ? 'Loading…' : 'Friends isn\'t switched on yet. Please try again later.';
    box.appendChild(note); return;
  }
  const asks=incomingFriendRequests();
  if(asks.length){
    box.appendChild(_friendHeading('Friend requests'));
    asks.forEach(n=>box.appendChild(_friendRow(n,[
      _friendButton('Accept','',()=>acceptFriendRequest(n)),
      _friendButton('Decline','btn-ghost',()=>declineFriendRequest(n))])));
  }
  box.appendChild(_friendHeading('Your friends'));
  const list=friendNumbers().sort((a,b)=>_friendName(a).localeCompare(_friendName(b)));
  if(!list.length){
    const empty=document.createElement('div'); empty.className='section-empty';
    empty.textContent='No friends yet. Add someone by their number.';
    box.appendChild(empty); return;
  }
  list.forEach(n=>box.appendChild(_friendRow(n,[_friendButton('Remove','btn-ghost',()=>{
    if(confirm('Remove '+_friendName(n)+' from your friends?')) removeFriend(n);
  })])));
}
function openFriends(){
  if(!me) return;
  const err=document.getElementById('friends-error'); if(err) err.textContent='';
  renderFriendsList();
  openModal('friends-modal');
}
async function submitAddFriend(){
  const input=document.getElementById('friends-number'), err=document.getElementById('friends-error');
  const n=parseInt(input.value,10);
  err.textContent='';
  if(!n || n<1000){ err.textContent=scbErr('SCB-FRND-02','Enter a valid number.'); return; }
  if(n===Number(me.number)){ err.textContent=scbErr('SCB-FRND-03','That\'s your own number.'); return; }
  if(isFriend(n)){ err.textContent=scbErr('SCB-FRND-04','You are already friends.'); return; }
  const u=(await getUsers(n)).find(x=>x.number===n);
  if(!u || u.deleted){ err.textContent=scbErr('SCB-FRND-05',`#${n} is not registered.`); return; }
  if(await sendFriendRequest(n)) input.value='';
}
async function renderProfileFriendButton(number){
  const btn=document.getElementById('user-profile-friend-btn');
  if(!btn) return;
  const n=Number(number);
  btn.style.display='none';
  if(_friendsState!=='on' || !me || n===Number(me.number) || isBlockedEitherWay(n)) return;
  const show=(label,act)=>{ btn.style.display='block'; btn.textContent=label; btn.onclick=async()=>{ btn.disabled=true; await act(); btn.disabled=false; renderProfileFriendButton(n); }; };
  if(isFriend(n)) show('✓ Friends · Remove',()=>confirm('Remove '+_friendName(n)+' from your friends?')?removeFriend(n):null);
  else if(_friendRequests[n]) show('Accept friend request',()=>acceptFriendRequest(n));
  else if(await hasAskedToBeFriends(n)) show('Request sent · Cancel',()=>cancelFriendRequest(n));
  else show('➕ Add friend',()=>sendFriendRequest(n));
}
function _renderFriendBanner(){
  const asks=incomingFriendRequests(), key=asks.join(',');
  if(!asks.length){ _removeBannerRow('friend-request-banner'); return; }
  if(key===_friendBannerSeen) return;
  const bar=_bannerRow('friend-request-banner');
  bar.style.background='#4C46C4';
  bar.innerHTML='';
  const text=document.createElement('span'); text.className='tbr-text';
  text.textContent=asks.length===1 ? _friendName(asks[0])+' wants to be friends' : asks.length+' friend requests';
  const view=_friendButton('View','tbr-btn tbr-btn-action',()=>{ _removeBannerRow('friend-request-banner'); _friendBannerSeen=key; openFriends(); });
  const x=document.createElement('button'); x.className='tbr-dismiss'; x.textContent='✕';
  x.onclick=()=>{ _friendBannerSeen=key; _removeBannerRow('friend-request-banner'); };
  bar.append(text,view,x);
  _updateBannerStackHeight();
}
function renderFriends(){
  _renderFriendBanner();
  const modal=document.getElementById('friends-modal');
  if(modal && modal.classList.contains('visible')) renderFriendsList();
  const profile=document.getElementById('user-profile-modal');
  if(profile && profile.classList.contains('visible')) renderProfileFriendButton(_userProfileTarget);
}

(function initFriends(){
  const add=document.getElementById('friends-add-btn');
  if(add) add.onclick=submitAddFriend;
  const num=document.getElementById('friends-number');
  if(num) num.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); submitAddFriend(); } };
  const open=document.getElementById('friends-open-btn');
  if(open) open.onclick=openFriends;
  const close=document.getElementById('friends-close');
  if(close) close.onclick=()=>closeModal('friends-modal');
  const baseProfile=openUserProfile;
  openUserProfile=function(number){ baseProfile(number); if(_userProfileTarget===number) renderProfileFriendButton(number); };
})();
