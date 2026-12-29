// Following a game shows its news; names and titles are never read as HTML.
// Run: node scripts/local-test/game-news.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
// The picture has to load, or the app removes it.
await p.route('https://img.test/**',x=>x.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'}));
const r=await p.evaluate(async()=>{
  const wait=()=>new Promise(r=>setTimeout(r,500));
  window._gameAsk=async path=>path.startsWith('/gamesearch')?{games:[{id:570,name:'<img src=x>Dota'}]}
    :{items:[{app:570,title:'<b>Patch</b>',url:'https://store.steampowered.com/news/1',time:1718000000000,text:'\\\\Cache Fixes'}]};
  localStorage.removeItem('scb_followed_games');
  showUpdates(); await wait();
  await searchGames('dota'); document.querySelector('#game-results button').click(); await wait();
  const feed=document.getElementById('game-feed');
  const out={body:feed.querySelector('.update-card-body').textContent,dated:/2024/.test(feed.querySelector('.update-card-time').textContent),title:feed.querySelector('.update-card-title').textContent,bold:!!feed.querySelector('b'),saved:followedGames().length};
  document.querySelector('#game-followed [aria-label^=Unfollow]').click(); await wait();
  out.after=feed.textContent+followedGames().length;
  window._gameAsk=async()=>({items:[{app:'fortnite',title:'News',url:'https://www.fortnite.com/news',time:1718000000000,text:'x',image:'https://img.test/f.jpg',credit:'Super Mario Wiki'}]});
  setFollowed([{id:'fortnite',name:'Fortnite'},{id:'bad id!',name:'x'}]); await wait();
  out.other=followedGames().length+' '+(feed.querySelector('img')||{}).src+' '+[...feed.querySelectorAll('a')].map(a=>a.textContent).join(' / ');
  window._gameAsk=async()=>({items:[{app:'hytale',title:'Notes',url:'https://hytale.com/news',time:1718000000000,text:'x',image:''}]});
  setFollowed([{id:'hytale',name:'Super <b> Game (Roblox)'}]); await wait();
  out.tile=(feed.querySelector('.game-card-tile')||{}).textContent+' '+!!feed.querySelector('b');
  const told=[], keep=window.showToast; window.showToast=(t,m)=>told.push(t+': '+m);
  localStorage.removeItem('scb_game_seen'); localStorage.setItem('scb_followed_games',JSON.stringify([{id:570,name:'Dota'}]));
  const news=(t,title)=>{ window._gameAsk=async()=>({items:[{app:570,title,url:'https://x.test/1',time:t,text:''}]}); return checkGameNews(); };
  await news(1000,'Old'); await news(1000,'Old'); await news(2000,'New'); await news(3000,'Again');
  out.told=told.join(' | '); window.showToast=keep;
  window._gameAsk=async()=>({items:[{app:570,title:'Newer',url:'https://x.test/1',time:5000,text:''},{app:440,title:'Older',url:'https://x.test/2',time:4000,text:''}]});
  setFollowed([{id:570,name:'Dota'},{id:440,name:'TF2'}]); await wait();
  const chipPin=!!document.querySelector('#game-followed [aria-label="Pin TF2"]');
  feed.querySelector('[aria-label="Pin TF2"]').click(); await wait();
  out.pin=[...feed.querySelectorAll('.update-card-title')].map(e=>e.textContent).join(' ')+' | '+document.querySelector('.game-chip.pinned').textContent.includes('TF2')+' '+chipPin;
  window._gameAsk=async()=>({items:[{app:570,title:'Newer',url:'https://x.test/1',time:5000,text:''},{app:440,title:'Older',url:'https://x.test/2',time:4000,text:''}]});
  document.querySelector('#game-followed button.game-chip-name').click(); await wait();
  out.one=[...feed.querySelectorAll('.update-card-title')].map(e=>e.textContent).join(' ');
  window._gameAsk=async()=>({games:[{id:570,name:'<b>Dota</b>'}]});
  updateSettingsPanel();
  window._gameAsk=async path=>path.startsWith('/gamesearch')?{games:[{id:730,name:'CS2'}]}:{items:[]};
  setFollowed([]); await searchGames('cs'); document.querySelector('#game-results [aria-label="Pin CS2"]').click(); await wait();
  out.fromSearch=followedGames().map(g=>g.id+' '+g.pin).join();
  setFollowed([{id:570,name:'Dota'},{id:440,name:'TF2'}]); await wait();
  window._gameAsk=async()=>({games:[{id:570,name:'<b>Dota</b>'}]});
  updateSettingsPanel();
  document.querySelector('#my-games [aria-label="Add to Favourite games"]').click();
  const box=document.getElementById('game-list-search'); box.value='dota'; box.oninput(); await wait();
  document.querySelector('#game-list-results button').click(); await wait();
  const stored=async()=>(await firebase.database().ref('users/'+me.number+'/games').once('value')).val();
  out.list=document.getElementById('my-games').textContent.includes('<b>Dota</b>')+' '+((await stored()).fav||[]).length;
  openUserProfile(me.number);
  out.profile=document.getElementById('user-profile-games').textContent+' '+!!document.querySelector('#user-profile-games b');
  await registerOrUpdate();
  out.kept=((await stored()).fav||[]).length;
  closeModal('user-profile-modal');
  document.querySelector('#my-games [aria-label^=Remove]').click(); await wait();
  out.removed=((await stored()).fav||[]).length+' '+!!(await stored()).at;
  window._gameAsk=async p=>p==='/gametop'?{games:[{id:'rbx-5',name:'<i>Hit</i> (Roblox)'}]}
    :{items:[{app:'rbx-5',title:'Hit',url:'https://x.test/1',time:6000,text:'word '.repeat(80),facts:'2K playing',image:'https://img.test/a.jpg',images:['https://img.test/b.jpg','javascript:1']},
      {app:'rbx-5',about:true,title:'Hit',url:'https://x.test/1',time:5000,text:'About it',image:'',images:[]}]};
  localStorage.removeItem('scb_followed_games');
  showUpdates(); await wait();
  document.querySelector('#game-top-list button').click(); await wait();
  out.rich=[feed.querySelector('.game-card-facts').textContent,feed.querySelectorAll('.game-shot').length,feed.querySelectorAll('article').length,feed.querySelectorAll('.game-update').length,!!document.querySelector('#game-top i'),followedGames()[0].id].join(' ');
  window._gameAsk=async()=>{ throw new Error('down'); };
  setFollowed([{id:570,name:'Dota'}]); await wait();
  out.down=feed.textContent;
  return out;
});
ok(r.title==='<b>Patch</b>'&&!r.bold&&r.saved===1,'the news shows as text');
ok(r.dated,'each update shows its date');
ok(r.body==='Cache Fixes','stray backslashes are removed: '+r.body);
ok(r.after==='0','unfollowing clears it');
ok(r.other==='1 https://img.test/f.jpg CC BY-SA 4.0 / Read more','a game that is not on Steam shows its own picture and link: '+r.other);
ok(r.tile==='SBG false','a game with no picture gets its initials: '+r.tile);
ok(r.told==='Dota: New','newer news alerts once, and at most daily: '+r.told);
ok(r.pin==='Older Newer | true false','a game is pinned from its post, and then comes first: '+r.pin);
ok(r.fromSearch==='730 true','a searched game can be pinned at once: '+r.fromSearch);
ok(r.one==='Older','tapping a game shows only that one: '+r.one);
ok(r.list==='true 1','a game added to a list is saved, and its name shows as text: '+r.list);
ok(r.profile==='Favourite games<b>Dota</b> false','the profile shows the list: '+r.profile);
ok(r.kept===1,'saving the account keeps the lists: '+r.kept);
ok(r.removed==='0 true','removing is saved, and an empty record stays: '+r.removed);
ok(r.rich==='2K playing 1 1 2 false rbx-5','a top game can be followed and gets one post with its update and its description: '+r.rich);
ok(/not available/.test(r.down),'a failure is shown');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
