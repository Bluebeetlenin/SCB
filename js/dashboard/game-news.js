// Game news: announcements for the games you follow, shown above SCB's own updates.
// A Steam game's id is a number; the other games the server knows have a short name.
// The followed list and its pins stay on this device. The lists on your profile
// (favourite, want to play, playing) are saved with your account.

const GAMES_KEY='scb_followed_games';
const GAMES_MAX=10;
const GAMES_SEEN_KEY='scb_game_seen';
const GAMES_CHECK_MS=30*60*1000, GAMES_ALERT_GAP=24*60*60*1000;
let _gameSearchTimer=null, _gameSearchSeq=0, _gameNewsSeq=0, _gameOnly=null;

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
    const d=await _gameNewsFor(games);
    _gameNewer(d.items||[],followedGames()).forEach(n=>{
      if(document.hidden) sendNotif(n.name,n.title);
      else if(!shouldSuppressNotifications()) showToast(n.name,n.title);
    });
  }catch(e){ console.warn('game news check',e.message); }
}
function followGame(game,pin){
  // Following is the moment to ask: alerts in the background need the browser's permission.
  if('Notification' in window&&Notification.permission==='default') Notification.requestPermission();
  const list=followedGames();
  let saved=list.find(g=>g.id===game.id);
  if(!saved){
    if(list.length>=GAMES_MAX){ showToast('Game news','You can follow up to 10 games. Remove one first.'); return; }
    list.push(saved={id:game.id,name:game.name});
  }
  if(pin===true) saved.pin=true;
  document.getElementById('game-search').value='';
  document.getElementById('game-results').textContent='';
  _gameOnly=game.id;
  setFollowed(list);
}
// Full posts are long, so the server is asked about three games at a time.
async function _gameNewsFor(games){
  const asks=[];
  for(let i=0;i<games.length;i+=3) asks.push(_gameAsk('/gamenews?apps='+games.slice(i,i+3).map(g=>g.id).join(',')));
  const done=await Promise.allSettled(asks), good=done.filter(r=>r.status==='fulfilled');
  if(!good.length) throw done[0].reason;
  return {items:good.flatMap(r=>r.value.items||[])};
}
function togglePin(id){
  setFollowed(followedGames().map(g=>g.id===id?{...g,pin:!g.pin}:g));
}
// Each game's picture in a small rounded box. Its initials show until one arrives,
// and stay when the game has none. Steam's address follows from the number; the server
// knows the rest.
const GAME_ICONS_KEY='scb_game_icons';
let _gameIcons=null, _gameIconQueue=null;
const _gameIconAsked=new Set();
function _gameIconCache(){
  if(!_gameIcons){ try{ _gameIcons=JSON.parse(localStorage.getItem(GAME_ICONS_KEY))||{}; }catch(e){ _gameIcons={}; } }
  return _gameIcons;
}
function _gamePaint(box,url){
  if(!_https(url)) return;
  const img=_gameEl('img','');
  img.alt=''; img.loading='lazy'; img.onerror=()=>img.remove(); img.src=url;
  box.textContent=''; box.appendChild(img);
}
async function _gameIconFetch(){
  const queue=_gameIconQueue, ids=[...queue.keys()];
  _gameIconQueue=null;
  for(let i=0;i<ids.length;i+=30){
    const part=ids.slice(i,i+30);
    try{
      const got=(await _gameAsk('/gameicons?ids='+part.join(','))).icons||{};
      const cache=_gameIconCache();
      part.forEach(id=>{
        if(!got[id]) return;
        if(cache[id]!==got[id]) queue.get(id).forEach(box=>_gamePaint(box,got[id]));
        cache[id]=got[id];
      });
      // Only the newest few hundred are worth keeping.
      _gameIcons=Object.fromEntries(Object.entries(cache).slice(-300));
      saveLocal(GAME_ICONS_KEY,JSON.stringify(_gameIcons));
    }catch(e){
      part.forEach(id=>_gameIconAsked.delete(id));
      console.warn('game icons',e.message);
    }
  }
}
function gameLogo(game){
  const box=_gameEl('span','game-logo');
  box.setAttribute('aria-hidden','true');
  box.dataset.initials=game.name.replace(/\(.*\)/,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase();
  if(Number.isInteger(game.id)){ _gamePaint(box,'https://cdn.akamai.steamstatic.com/steam/apps/'+game.id+'/header.jpg'); return box; }
  const known=_gameIconCache()[game.id];
  if(known) _gamePaint(box,known);
  // Ask once a visit, so a changed picture is picked up the next time.
  const waiting=_gameIconQueue&&_gameIconQueue.get(game.id);
  if(waiting) waiting.push(box);
  else if(!_gameIconAsked.has(game.id)){
    _gameIconAsked.add(game.id);
    if(!_gameIconQueue){ _gameIconQueue=new Map(); setTimeout(_gameIconFetch,0); }
    _gameIconQueue.set(game.id,[box]);
  }
  return box;
}
function _gameChip(game,buttons,on,open){
  const name=game.name;
  const chip=_gameEl('span','game-chip'+(on?' pinned':'')), label=_gameEl(open?'button':'span','game-chip-name',name);
  label.translate=false; chip.append(gameLogo(game),label);
  if(open){ label.type='button'; label.title='Show only this game'; label.onclick=open; }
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
  const games=followedGames();
  if(!games.some(g=>g.id===_gameOnly)) _gameOnly=null;
  const only=id=>{ _gameOnly=id; renderFollowed(); loadGameNews(); };
  if(games.length>1){
    const all=_gameEl('button','btn btn-sm '+(_gameOnly===null?'':'btn-ghost'),'All games');
    all.type='button'; all.setAttribute('aria-pressed',_gameOnly===null); all.onclick=()=>only(null);
    box.appendChild(all);
  }
  games.forEach(g=>{
    const chip=_gameChip(g,[
      ['Unfollow','','✕',()=>setFollowed(followedGames().filter(x=>x.id!==g.id))],
    ],g.pin,()=>only(g.id));
    if(_gameOnly===g.id) chip.classList.add('on');
    box.appendChild(chip);
  });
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
      const card=_gameEl('div','game-result');
      const b=_gameEl('button','game-result-name',g.name);
      b.type='button'; b.translate=false; b.onclick=()=>pick(g);
      b.prepend(gameLogo(g));
      card.appendChild(b);
      // Picking a game for a profile list has nothing to pin.
      if(pick===followGame){
        const pin=_gameEl('button','game-result-pin','Pin');
        pin.type='button'; pin.dataset.ico='pin';
        pin.setAttribute('aria-label','Pin '+g.name);
        pin.onclick=()=>followGame(g,true);
        card.appendChild(pin);
      }
      box.appendChild(card);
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
const _https=u=>/^https:\/\//.test(u||'');
const _gameDate=t=>new Date(t).toLocaleDateString([],{day:'numeric',month:'long',year:'numeric'});
function _gameLink(url,text,cls){
  const a=_gameEl('a',cls,text);
  a.href=url; a.target='_blank'; a.rel='noopener noreferrer';
  return a;
}
// Every picture opens full size. One that fails to load is left out.
function _gameShots(urls,name){
  const row=_gameEl('div','game-shots');
  urls.forEach(u=>{
    const a=_gameLink(u,'',''), img=_gameEl('img','game-shot');
    img.alt=name; img.loading='lazy'; img.src=u; img.onerror=()=>a.remove();
    a.appendChild(img); row.appendChild(a);
  });
  return row;
}
// One announcement inside a game's post: heading, date, pictures, the whole text.
function _gameUpdate(item,name,shown){
  const part=_gameEl('section','game-update');
  if(!item.about){
    part.appendChild(_gameEl('div','update-card-title',item.title));
    part.appendChild(_gameEl('div','update-card-time',_gameDate(item.time)));
  }
  const pictures=[...new Set([item.image,...(item.images||[])])].filter(u=>_https(u)&&!shown.has(u));
  pictures.forEach(u=>shown.add(u));
  if(pictures.length) part.appendChild(_gameShots(pictures,name));
  // Steam leaves backslashes behind where the text had its own markup.
  if(item.text) part.appendChild(_gameEl('div','update-card-body',item.text.replace(/\\+/g,' ').trim()));
  if(item.credit){
    // Licensed text: name the source and link the licence.
    const by=_gameEl('div','update-card-time',item.credit+' · '); by.translate=false;
    by.appendChild(_gameLink('https://creativecommons.org/licenses/by-sa/4.0/','CC BY-SA 4.0',''));
    part.appendChild(by);
  }
  if(!item.about&&_https(item.url)) part.appendChild(_gameLink(item.url,Number.isInteger(item.app)?'Read on Steam':'Read more','game-card-link'));
  return part;
}
// One post for one game: what it is, then its updates, newest first.
function gamePost(items,name,id){
  const card=_gameEl('article','update-card');
  const about=items.find(i=>i.about), updates=items.filter(i=>!i.about).sort((a,b)=>b.time-a.time);
  // IGDB's details sit under the news and only lead a post that has none.
  const lead=(about&&!about.info?about:updates[0])||about, steam=Number.isInteger(lead.app);
  const src=steam ? 'https://cdn.akamai.steamstatic.com/steam/apps/'+lead.app+'/header.jpg' : (lead.image||(updates[0]&&updates[0].image)||(about&&about.image));
  const shown=new Set([src]);
  if(_https(src)){
    // App icons are square; a wide banner crop would cut them.
    const art=_gameEl('img',/mzstatic/.test(src)?'game-card-icon':'game-card-art');
    art.alt=''; art.loading='lazy'; art.src=src;
    art.onerror=()=>art.replaceWith(_gameTile(name));
    card.appendChild(art);
  } else card.appendChild(_gameTile(name));
  const game=_gameEl('h3','update-card-channel',name); game.translate=false; card.appendChild(game);
  game.prepend(gameLogo({id:id===undefined?lead.app:id,name}));
  const facts=(about&&!about.info&&about.facts)||(updates[0]&&updates[0].facts)||(about&&about.facts);
  if(facts) card.appendChild(_gameEl('div','game-card-facts',facts));
  updates.forEach(i=>card.appendChild(_gameUpdate(i,name,shown)));
  if(about){
    card.appendChild(_gameEl('h4','game-about-head','About this game'));
    card.appendChild(_gameUpdate(about,name,shown));
    const date=about.info?about.released:about.time;
    if(date){
      const when=_gameEl('div','update-card-time');
      when.append(_gameEl('span','',about.info?'Release date':'Last updated'),' '+_gameDate(date));
      card.appendChild(when);
    }
    if(_https(about.url)) card.appendChild(_gameLink(about.url,about.info?'Game details from IGDB':'Open the game','game-card-link'));
  }
  return card;
}
async function loadGameNews(){
  const seq=++_gameNewsSeq, feed=document.getElementById('game-feed'), games=followedGames();
  feed.textContent='';
  if(!games.length) return;
  feed.appendChild(_gameEl('div','section-empty','Loading…'));
  try{
    const d=await _gameNewsFor(games);
    if(seq!==_gameNewsSeq) return;
    feed.textContent='';
    _gameNewer(d.items||[],games);
    const names=new Map(games.map(g=>[g.id,g.name]));
    const posts=games.map(g=>({g,items:(d.items||[]).filter(i=>i.app===g.id)}))
      .filter(x=>x.items.length&&(_gameOnly===null||x.g.id===_gameOnly))
      .sort((a,b)=>!!b.g.pin-!!a.g.pin||Math.max(...b.items.map(i=>i.time))-Math.max(...a.items.map(i=>i.time)));
    if(!posts.length) feed.appendChild(_gameEl('div','section-empty',_gameOnly===null?'No news for your games yet.':'No news for this game yet.'));
    posts.forEach(({g,items})=>{
      const card=gamePost(items,names.get(g.id),g.id);
      const heading=card.querySelector('.update-card-channel');
      if(g.pin){ card.classList.add('pinned'); heading.dataset.ico='pin'; }
      // Pinning happens here only, on the post being read.
      const pin=_gameEl('button','btn btn-ghost btn-sm game-pin',g.pin?'Unpin':'Pin');
      pin.type='button'; pin.dataset.ico='pin';
      pin.setAttribute('aria-label',(g.pin?'Unpin ':'Pin ')+g.name);
      pin.onclick=()=>togglePin(g.id);
      card.prepend(pin);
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
    list.forEach(g=>chips.appendChild(_gameChip(g,[['Remove','','✕',()=>setGameList(key,gameList(me.games,key).filter(x=>x.id!==g.id))]])));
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
    const names=_gameEl('div','game-list-names');
    list.forEach(g=>{
      const item=_gameEl('span','game-list-name'), label=_gameEl('span','',g.name);
      item.append(gameLogo(g),label); names.appendChild(item);
    });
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
  showUpdates=function(){ before(); renderFollowed(); loadGameNews(); };
  setTimeout(checkGameNews,60*1000);
  setInterval(checkGameNews,GAMES_CHECK_MS);
})();
