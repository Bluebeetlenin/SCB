// Game news: announcements for the games you follow, shown above SCB's own updates.
// A Steam game's id is a number; the other games the server knows have a short name.
// The followed list and its pins stay on this device. The lists on your profile
// (favourite, want to play, playing) are saved with your account.

const GAMES_KEY='scb_followed_games';
const GAMES_MAX=10;
const GAMES_SEEN_KEY='scb_game_seen';
const GAMES_CHECK_MS=30*60*1000, GAMES_ALERT_GAP=24*60*60*1000;
let _gameSearchTimer=null, _gameSearchSeq=0, _gameNewsSeq=0;

const GAME_LISTS=[['fav','Favourite games'],['want','Want to play'],['playing','Playing now']];
const _isGame=g=>!!g&&(Number.isInteger(g.id)||/^[a-z0-9-]{2,40}$/.test(g.id))&&typeof g.name==='string';
// Pinned games come first.
function followedGames(){
  try{ return (JSON.parse(localStorage.getItem(GAMES_KEY))||[]).filter(_isGame).slice(0,GAMES_MAX).sort((a,b)=>!!b.pin-!!a.pin); }
  catch(e){ return []; }
}
async function _gameAsk(path){
  const base=MINT_TOKEN_ENDPOINT.replace(/\/mint-token$/,'');
  const r=await fetch(base+path,{signal:AbortSignal.timeout(12000)});
  if(!r.ok) throw new Error('game news '+r.status);
  return r.json();
}
function _gameEl(tag,cls,text){
  const el=document.createElement(tag);
  if(cls) el.className=cls;
  if(text!=null) el.textContent=text;
  return el;
}
function setFollowed(list){
  saveLocal(GAMES_KEY,JSON.stringify(list));
  renderFollowed();
  loadGameNews();
}
// What was last seen per followed game, so only newer news raises an alert.
// Returns the items worth telling about: at most one a day for each game (Roblox games change often).
function _gameNewer(items,games){
  let old={};
  try{ old=JSON.parse(localStorage.getItem(GAMES_SEEN_KEY))||{}; }catch(e){}
  const seen={}, fresh=[];
  games.forEach(g=>{
    const top=items.filter(i=>i.app===g.id).sort((a,b)=>b.time-a.time)[0], was=old[g.id];
    if(!top){ if(was) seen[g.id]=was; return; }
    seen[g.id]={t:Math.max(top.time,was?was.t:0),at:was?was.at:0};
    if(was&&top.time>was.t&&Date.now()-was.at>=GAMES_ALERT_GAP){ seen[g.id].at=Date.now(); fresh.push({name:g.name,title:top.title}); }
  });
  saveLocal(GAMES_SEEN_KEY,JSON.stringify(seen));
  return fresh;
}
async function checkGameNews(){
  const games=followedGames();
  if(!games.length||!navigator.onLine) return;
  try{
    const d=await _gameAsk('/gamenews?apps='+games.map(g=>g.id).join(','));
    _gameNewer(d.items||[],followedGames()).forEach(n=>{
      if(document.hidden) sendNotif(n.name,n.title);
      else if(!shouldSuppressNotifications()) showToast(n.name,n.title);
    });
  }catch(e){ console.warn('game news check',e.message); }
}
function followGame(game){
  // Following is the moment to ask: alerts in the background need the browser's permission.
  if('Notification' in window&&Notification.permission==='default') Notification.requestPermission();
  const list=followedGames();
  if(!list.some(g=>g.id===game.id)){
    if(list.length>=GAMES_MAX){ showToast('Game news','You can follow up to 10 games. Remove one first.'); return; }
    list.push({id:game.id,name:game.name});
  }
  document.getElementById('game-search').value='';
  document.getElementById('game-results').textContent='';
  setFollowed(list);
}
function togglePin(id){
  setFollowed(followedGames().map(g=>g.id===id?{...g,pin:!g.pin}:g));
}
function _gameChip(name,buttons,on){
  const chip=_gameEl('span','game-chip'+(on?' pinned':'')), label=_gameEl('span','game-chip-name',name);
  label.translate=false; chip.appendChild(label);
  buttons.forEach(([what,ico,text,run])=>{
    const b=_gameEl('button','game-chip-btn',text);
    b.type='button'; if(ico) b.dataset.ico=ico;
    b.title=what; b.setAttribute('aria-label',what+' '+name); b.onclick=run;
    chip.appendChild(b);
  });
  return chip;
}
function renderFollowed(){
  const box=document.getElementById('game-followed');
  box.textContent='';
  followedGames().forEach(g=>box.appendChild(_gameChip(g.name,[
    [g.pin?'Unpin':'Pin','pin','',()=>togglePin(g.id)],
    ['Unfollow','','✕',()=>setFollowed(followedGames().filter(x=>x.id!==g.id))],
  ],g.pin)));
}
async function searchGames(q,box=document.getElementById('game-results'),pick=followGame){
  const seq=++_gameSearchSeq;
  if(q.length<2){ box.textContent=''; return; }
  try{
    const d=await _gameAsk('/gamesearch?q='+encodeURIComponent(q));
    if(seq!==_gameSearchSeq) return;
    box.textContent='';
    if(!(d.games||[]).length){ box.appendChild(_gameEl('div','section-empty','No games found.')); return; }
    d.games.forEach(g=>{
      const b=_gameEl('button','btn btn-sm','+ '+g.name);
      b.type='button'; b.translate=false; b.onclick=()=>pick(g);
      box.appendChild(b);
    });
  }catch(e){
    if(seq!==_gameSearchSeq) return;
    box.textContent='';
    box.appendChild(_gameEl('div','section-empty','Game search is not available right now.'));
  }
}
// A game with no picture of its own gets a tile with its initials, coloured by its name.
function _gameTile(name){
  const initials=name.replace(/\(.*\)/,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0,3).map(w=>w[0]).join('').toUpperCase();
  const tile=_gameEl('div','game-card-tile',initials);
  tile.translate=false; tile.setAttribute('aria-hidden','true');
  let hue=0;
  for(const c of name) hue=(hue*31+c.charCodeAt(0))%360;
  tile.style.setProperty('--hue',hue);
  return tile;
}
function gameNewsCard(item,name){
  const card=_gameEl('div','update-card');
  const steam=Number.isInteger(item.app);
  const src=steam ? 'https://cdn.akamai.steamstatic.com/steam/apps/'+item.app+'/header.jpg' : item.image;
  let art=null;
  if(/^https:\/\//.test(src)){
    // App icons are square; a wide banner crop would cut them.
    art=_gameEl('img',/mzstatic/.test(src)?'game-card-icon':'game-card-art');
    art.alt=''; art.loading='lazy'; art.src=src;
    art.onerror=()=>art.replaceWith(_gameTile(name));
    card.appendChild(art);
  } else card.appendChild(_gameTile(name));
  const game=_gameEl('div','update-card-channel',name); game.translate=false; card.appendChild(game);
  card.appendChild(_gameEl('div','update-card-title',item.title));
  if(item.facts) card.appendChild(_gameEl('div','game-card-facts',item.facts));
  // Steam leaves backslashes behind where the text had its own markup.
  if(item.text){
    const body=_gameEl('div','update-card-body',item.text.replace(/\\+/g,' ').trim());
    card.appendChild(body);
    if(item.text.length>220){
      const more=_gameEl('button','game-card-more','Show more');
      more.type='button';
      more.onclick=()=>{ more.textContent=body.classList.toggle('open')?'Show less':'Show more'; };
      card.appendChild(more);
    }
  }
  const shots=(item.images||[]).filter(u=>/^https:\/\//.test(u)).slice(0,3);
  if(shots.length){
    const row=_gameEl('div','game-shots');
    shots.forEach(u=>{
      const a=_gameEl('a',''), img=_gameEl('img','game-shot');
      a.href=u; a.target='_blank'; a.rel='noopener noreferrer';
      img.alt=name; img.loading='lazy'; img.src=u; img.onerror=()=>a.remove();
      a.appendChild(img); row.appendChild(a);
    });
    card.appendChild(row);
  }
  card.appendChild(_gameEl('div','update-card-time',new Date(item.time).toLocaleString([],{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})));
  if(item.credit){
    // Licensed text: name the source and link the licence.
    const by=_gameEl('div','update-card-time',item.credit+' · '); by.translate=false;
    const lic=_gameEl('a','','CC BY-SA 4.0');
    lic.href='https://creativecommons.org/licenses/by-sa/4.0/'; lic.target='_blank'; lic.rel='noopener noreferrer';
    by.appendChild(lic); card.appendChild(by);
  }
  if(/^https:\/\//.test(item.url)){
    const a=_gameEl('a','game-card-link',steam?'Read on Steam':'Read more');
    a.href=item.url; a.target='_blank'; a.rel='noopener noreferrer';
    card.appendChild(a);
  }
  return card;
}
// The thirty most played Roblox experiences; the server refreshes the list every month.
async function loadTopGames(){
  const box=document.getElementById('game-top-list');
  if(box.childElementCount) return;
  try{
    const d=await _gameAsk('/gametop');
    box.textContent='';
    (d.games||[]).filter(_isGame).slice(0,30).forEach(g=>{
      const li=_gameEl('li'), b=_gameEl('button','btn btn-ghost btn-sm',g.name.replace(' (Roblox)',''));
      b.type='button'; b.translate=false; b.title='Follow'; b.onclick=()=>followGame(g);
      li.appendChild(b); box.appendChild(li);
    });
  }catch(e){ console.warn('top games',e.message); }
  document.getElementById('game-top').hidden=!box.childElementCount;
}
async function loadGameNews(){
  const seq=++_gameNewsSeq, feed=document.getElementById('game-feed'), games=followedGames();
  feed.textContent='';
  if(!games.length) return;
  feed.appendChild(_gameEl('div','section-empty','Loading…'));
  try{
    const d=await _gameAsk('/gamenews?apps='+games.map(g=>g.id).join(','));
    if(seq!==_gameNewsSeq) return;
    feed.textContent='';
    _gameNewer(d.items||[],games);
    const names=new Map(games.map(g=>[g.id,g.name]));
    const pinned=new Set(games.filter(g=>g.pin).map(g=>g.id));
    const items=(d.items||[]).filter(i=>names.has(i.app)).sort((a,b)=>pinned.has(b.app)-pinned.has(a.app)||b.time-a.time).slice(0,20);
    if(!items.length) feed.appendChild(_gameEl('div','section-empty','No news for your games yet.'));
    items.forEach(i=>{
      const card=gameNewsCard(i,names.get(i.app));
      if(pinned.has(i.app)){ card.classList.add('pinned'); card.querySelector('.update-card-channel').dataset.ico='pin'; }
      feed.appendChild(card);
    });
  }catch(e){
    if(seq!==_gameNewsSeq) return;
    feed.textContent='';
    feed.appendChild(_gameEl('div','section-empty','Game news is not available right now.'));
  }
}

// ── Game lists on a profile ──
function gameList(games,key){
  const list=games&&Array.isArray(games[key])?games[key]:[];
  return list.filter(_isGame).slice(0,GAMES_MAX).map(g=>({id:g.id,name:g.name.slice(0,80)}));
}
async function setGameList(key,list){
  const before=me.games;
  // The time keeps the record in the database when every list is empty, so another
  // device cannot bring old entries back.
  const games={at:Date.now()};
  GAME_LISTS.forEach(([k])=>games[k]=k===key?list:gameList(before,k));
  me.games=games;
  const u=lookupUser(me.number); if(u) u.games=games;
  saveStorage(); renderMyGames();
  try{ await firebase.database().ref('users/'+me.number+'/games').set(games); }
  catch(e){
    me.games=before; if(u) u.games=before; saveStorage(); renderMyGames();
    showToast('My games','Could not save. Try again.');
  }
}
function addToGameList(key,title){
  const input=document.getElementById('game-list-search'), box=document.getElementById('game-list-results');
  document.getElementById('game-list-title').textContent=title;
  input.value=''; box.textContent='';
  input.oninput=()=>{
    clearTimeout(_gameSearchTimer);
    _gameSearchTimer=setTimeout(()=>searchGames(input.value.trim(),box,game=>{
      const list=gameList(me.games,key);
      if(!list.some(g=>g.id===game.id)){
        if(list.length>=GAMES_MAX){ showToast('My games','A list holds up to 10 games. Remove one first.'); return; }
        list.push({id:game.id,name:game.name});
      }
      closeModal('game-list-modal');
      setGameList(key,list);
    }),300);
  };
  openModal('game-list-modal');
}
function renderMyGames(){
  const box=document.getElementById('my-games');
  if(!box||!me) return;
  box.textContent='';
  GAME_LISTS.forEach(([key,title])=>{
    const row=_gameEl('div','game-list'), head=_gameEl('div','game-list-head'), chips=_gameEl('div','game-chips');
    head.appendChild(_gameEl('span','game-list-title',title));
    const add=_gameEl('button','btn btn-ghost btn-sm','+ Add');
    add.type='button'; add.setAttribute('aria-label','Add to '+title); add.onclick=()=>addToGameList(key,title);
    head.appendChild(add); row.appendChild(head);
    const list=gameList(me.games,key);
    list.forEach(g=>chips.appendChild(_gameChip(g.name,[['Remove','','✕',()=>setGameList(key,gameList(me.games,key).filter(x=>x.id!==g.id))]])));
    if(!list.length) chips.appendChild(_gameEl('span','game-list-empty','No games yet.'));
    row.appendChild(chips); box.appendChild(row);
  });
}
function renderProfileGames(number){
  const box=document.getElementById('user-profile-games'), u=lookupUser(number);
  box.textContent='';
  GAME_LISTS.forEach(([key,title])=>{
    const list=gameList(u&&u.games,key);
    if(!list.length) return;
    box.appendChild(_gameEl('div','game-list-title',title));
    const names=_gameEl('div','game-list-names',list.map(g=>g.name).join(', '));
    names.translate=false; box.appendChild(names);
  });
}

(function(){
  const input=document.getElementById('game-search');
  if(input) input.oninput=()=>{
    clearTimeout(_gameSearchTimer);
    _gameSearchTimer=setTimeout(()=>searchGames(input.value.trim()),300);
  };
  const close=document.getElementById('game-list-close');
  if(close) close.onclick=()=>closeModal('game-list-modal');
  const before=showUpdates;
  showUpdates=function(){ before(); renderFollowed(); loadTopGames(); loadGameNews(); };
  setTimeout(checkGameNews,60*1000);
  setInterval(checkGameNews,GAMES_CHECK_MS);
})();
