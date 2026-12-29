// Game news: announcements for the games you follow, shown above SCB's own updates.
// A Steam game's id is a number; the other games the server knows have a short name.
// The followed list stays on this device.

const GAMES_KEY='scb_followed_games';
const GAMES_MAX=10;
const GAMES_SEEN_KEY='scb_game_seen';
const GAMES_CHECK_MS=30*60*1000, GAMES_ALERT_GAP=24*60*60*1000;
let _gameSearchTimer=null, _gameSearchSeq=0, _gameNewsSeq=0;

function followedGames(){
  try{ return (JSON.parse(localStorage.getItem(GAMES_KEY))||[]).filter(g=>g&&(Number.isInteger(g.id)||/^[a-z0-9-]{2,40}$/.test(g.id))).slice(0,GAMES_MAX); }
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
function renderFollowed(){
  const box=document.getElementById('game-followed');
  box.textContent='';
  followedGames().forEach(g=>{
    const b=_gameEl('button','btn btn-ghost btn-sm',g.name+' ✕');
    b.type='button'; b.setAttribute('aria-label','Unfollow '+g.name); b.translate=false;
    b.onclick=()=>setFollowed(followedGames().filter(x=>x.id!==g.id));
    box.appendChild(b);
  });
}
async function searchGames(q){
  const seq=++_gameSearchSeq, box=document.getElementById('game-results');
  if(q.length<2){ box.textContent=''; return; }
  try{
    const d=await _gameAsk('/gamesearch?q='+encodeURIComponent(q));
    if(seq!==_gameSearchSeq) return;
    box.textContent='';
    if(!(d.games||[]).length){ box.appendChild(_gameEl('div','section-empty','No games found.')); return; }
    d.games.forEach(g=>{
      const b=_gameEl('button','btn btn-sm','+ '+g.name);
      b.type='button'; b.translate=false; b.onclick=()=>followGame(g);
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
  if(/^https:\/\//.test(src)){
    // App icons are square; a wide banner crop would cut them.
    const art=_gameEl('img',/mzstatic|rbxcdn/.test(src)?'game-card-icon':'game-card-art');
    art.alt=''; art.loading='lazy'; art.src=src;
    art.onerror=()=>art.replaceWith(_gameTile(name));
    card.appendChild(art);
  } else card.appendChild(_gameTile(name));
  const game=_gameEl('div','update-card-channel',name); game.translate=false; card.appendChild(game);
  card.appendChild(_gameEl('div','update-card-title',item.title));
  // Steam leaves backslashes behind where the text had its own markup.
  if(item.text) card.appendChild(_gameEl('div','update-card-body',item.text.replace(/\\+/g,' ').trim()));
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
    const items=(d.items||[]).filter(i=>names.has(i.app)).slice(0,20);
    if(!items.length) feed.appendChild(_gameEl('div','section-empty','No news for your games yet.'));
    items.forEach(i=>feed.appendChild(gameNewsCard(i,names.get(i.app))));
  }catch(e){
    if(seq!==_gameNewsSeq) return;
    feed.textContent='';
    feed.appendChild(_gameEl('div','section-empty','Game news is not available right now.'));
  }
}

(function(){
  const input=document.getElementById('game-search');
  if(input) input.oninput=()=>{
    clearTimeout(_gameSearchTimer);
    _gameSearchTimer=setTimeout(()=>searchGames(input.value.trim()),300);
  };
  const before=showUpdates;
  showUpdates=function(){ before(); renderFollowed(); loadGameNews(); };
  setTimeout(checkGameNews,60*1000);
  setInterval(checkGameNews,GAMES_CHECK_MS);
})();
