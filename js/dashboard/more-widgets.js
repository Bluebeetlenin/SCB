// Four home widgets: game updates, note to self, birthdays, and what friends are doing now.
const _dashAsks={};
// The dashboard redraws on every focus, so anything fetched is remembered for a while.
function _dashCached(key,ms,ask){
  const hit=_dashAsks[key];
  if(hit&&Date.now()-hit.at<ms) return hit.value;
  const value=ask();
  _dashAsks[key]={at:Date.now(),value};
  value.catch(()=>{ delete _dashAsks[key]; });
  return value;
}
// data: which lines are someone's own words, never to be translated.
function _dashLine(body,pic,name,sub,run,data){
  const row=document.createElement(run?'button':'div');
  row.className='dash-list-item dash-line';
  if(run){ row.type='button'; row.onclick=run; }
  const words=document.createElement('span'), top=document.createElement('strong'), low=document.createElement('small');
  words.className='dash-words'; top.textContent=name; low.textContent=sub;
  [top,low].forEach((el,i)=>{ if(data&&data[i]){ el.dir='auto'; el.translate=false; } });
  words.append(top,low);
  if(pic) row.appendChild(pic);
  row.appendChild(words); body.appendChild(row);
  return row;
}
function _dashFace(name,avatar){
  const box=document.createElement('span');
  box.className='dash-avatar'; box.translate=false;
  box.textContent=(name||'?').charAt(0).toUpperCase();
  if(avatar&&/^(https:|data:image\/)/.test(avatar)){
    const img=document.createElement('img');
    img.alt=''; img.src=avatar; img.onerror=()=>img.remove();
    box.textContent=''; box.appendChild(img);
  }
  return box;
}
function _dashNone(body,text){ body.innerHTML=_dashEmpty(esc(text)); }
function _dashName(u,n){ return (u&&dec(u.name))||('#'+n); }

async function renderGameNewsWidget(body){
  const games=typeof followedGames==='function'?followedGames():[];
  if(!games.length){
    body.textContent='';
    _dashLine(body,null,'Follow a game','Its news shows up here',()=>showUpdates());
    return;
  }
  let d;
  try{ d=await _dashCached('news '+games.map(g=>g.id).join(),10*60*1000,()=>_gameNewsFor(games)); }
  catch(e){ _dashNone(body,'Game news is not available right now.'); return; }
  const latest=games.map(g=>({g,item:(d.items||[]).filter(i=>i.app===g.id&&!i.about).sort((a,b)=>b.time-a.time)[0]}))
    .filter(x=>x.item).sort((a,b)=>b.item.time-a.item.time).slice(0,4);
  if(!latest.length){ _dashNone(body,'No news for your games yet.'); return; }
  body.textContent='';
  latest.forEach(({g,item})=>_dashLine(body,gameLogo(g),g.name,item.title+' · '+_gameDate(item.time),()=>showUpdates(),[true,true]));
}

function renderNoteWidget(body){
  body.textContent='';
  const key=dmKey(me.number,me.number), conv=(convosCache||[]).find(x=>x&&x.key===key);
  const last=((conv&&conv.messages)||[]).filter(m=>!m.deleted).slice(-1)[0];
  const note=document.createElement('p');
  note.className='dash-note'+(last?'':' dash-widget-empty'); note.dir='auto';
  if(last){
    note.translate=false;
    note.textContent=msgHasGif(last)?'GIF':msgHasPoll(last)?'Poll':msgFileData(last)?'Attachment':msgText(last);
  } else note.textContent='No notes yet.';
  const write=document.createElement('button');
  write.type='button'; write.className='btn btn-ghost btn-sm'; write.dataset.ico='edit'; write.textContent='Write a note';
  write.onclick=openNoteToSelf;
  body.append(note,write);
}

// Days from today to the next "MM-DD". 29 February waits for a leap year.
function daysUntilBirthday(md,now){
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  for(let y=now.getFullYear();y<now.getFullYear()+9;y++){
    const d=new Date(y,+md.slice(0,2)-1,+md.slice(3,5));
    if(d.getDate()===+md.slice(3,5)&&d>=today) return Math.round((d-today)/86400000);
  }
  return null;
}
// Same people as the birthday banner: friends, or contacts when friends is not available.
function renderBirthdaysWidget(body){
  const state=typeof friendsState==='function'?friendsState():'off';
  if(state==='loading'){ _dashNone(body,'Loading…'); return; }
  const now=new Date();
  const list=(usersCache||[]).filter(u=>u&&u.number!==me.number&&!u.deleted&&!isBlockedEitherWay(u.number)
      &&(state==='on'?isFriend(u.number):(contacts||[]).some(c=>Number(c.number)===Number(u.number))))
    .map(u=>({u,md:u.bday||scbBirthMonthDay(u.birthdate)})).filter(x=>x.md)
    .map(x=>({u:x.u,md:x.md,days:daysUntilBirthday(x.md,now)})).filter(x=>x.days!==null)
    .sort((a,b)=>a.days-b.days).slice(0,4);
  if(!list.length){ _dashNone(body,'No birthdays to show yet.'); return; }
  body.textContent='';
  list.forEach(({u,md,days})=>{
    const name=_dashName(u,u.number);
    const when=days===0?'Today':days===1?'Tomorrow':new Date(2028,+md.slice(0,2)-1,+md.slice(3,5)).toLocaleDateString([],{day:'numeric',month:'long'});
    _dashLine(body,_dashFace(name,u.avatar),name,when,()=>dashOpenChatByNumber(u.number),[true]);
  });
}

const SPOTIFY_MARK='<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="12" fill="#1ed760"/><g fill="none" stroke="#000" stroke-linecap="round"><path d="M5.5 9c4.500-1.300 9.500-.900 13 1.200" stroke-width="2.200"/><path d="M6.3 12.400c3.800-1 7.900-.600 10.900 1.100" stroke-width="1.800"/><path d="M7 15.500c3-.700 6.200-.400 8.600 1" stroke-width="1.500"/></g></svg>';
// The song's cover on the left of its name, the app it plays in on the right.
function _dashSong(line,text,art){
  line.textContent=''; line.className='dash-song';
  if(/^https:\/\//.test(art||'')){
    const cover=document.createElement('img');
    cover.alt=''; cover.className='dash-cover'; cover.src=art; cover.onerror=()=>cover.remove();
    line.appendChild(cover);
  }
  const song=document.createElement('span'), mark=document.createElement('span');
  song.textContent=text;
  mark.className='dash-app'; mark.title='Spotify'; mark.setAttribute('role','img'); mark.setAttribute('aria-label','Spotify');
  mark.innerHTML=SPOTIFY_MARK;
  line.append(song,mark);
}

// What one friend is doing, or null. Music and linked games are live; "Playing now"
// is their own list, so it only counts while they are online.
async function friendActivity(number){
  const u=lookupUser(number);
  if(!u||u.deleted||isBlockedEitherWay(number)) return null;
  const online=isOnline(u.lastSeen);
  try{
    const np=(await fbdb.ref(USERS_BIN+'/'+number+'/'+MUSIC_NP_PATH).get()).val();
    if(np&&np.track&&Date.now()-np.since<=MUSIC_NP_MAX_AGE_MS) return {u,number,kind:0,art:np.albumArt,text:String(np.track)+(np.artist?' · '+np.artist:'')};
  }catch(e){ console.warn('friend music',e.message); }
  const live=await lookupNowPlaying(number);
  if(live) return {u,number,kind:1,text:'Playing '+live.label};
  const set=online&&typeof gameList==='function'?gameList(u.games,'playing')[0]:null;
  return set?{u,number,kind:2,game:set,text:'Playing '+set.name}:null;
}
async function renderCurrentlyWidget(body){
  if((typeof friendsState==='function'?friendsState():'off')!=='on'){ _dashNone(body,'Your friends show up here once the friends list loads.'); return; }
  const numbers=friendNumbers().slice(0,30);
  const all=await _dashCached('now '+numbers.join(),60*1000,()=>Promise.all(numbers.map(friendActivity)));
  const doing=all.filter(Boolean).sort((a,b)=>a.kind-b.kind).slice(0,5);
  if(!doing.length){ _dashNone(body,'Nothing right now. Friends show up when they play music on Spotify or a game.'); return; }
  body.textContent='';
  doing.forEach(x=>{
    const name=_dashName(x.u,x.number);
    const row=_dashLine(body,_dashFace(name,x.u.avatar),name,x.text,()=>dashOpenChatByNumber(x.number),[true,true]);
    if(x.game) row.appendChild(gameLogo(x.game));
    if(x.kind===0) _dashSong(row.querySelector('small'),x.text,x.art);
  });
}

// Birthdays and friends' activity arrive with the friends list.
(function(){
  if(typeof renderFriends!=='function') return;
  const before=renderFriends;
  renderFriends=function(){
    before.apply(this,arguments);
    [['birthdays',renderBirthdaysWidget],['currently',renderCurrentlyWidget]].forEach(([id,draw])=>{
      const body=document.getElementById('dash-body-'+id);
      if(body&&me) draw(body);
    });
  };
})();
