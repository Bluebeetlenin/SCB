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
  const out={body:feed.querySelector('.update-card-body').textContent,title:feed.querySelector('.update-card-title').textContent,bold:!!feed.querySelector('b'),saved:followedGames().length};
  document.querySelector('#game-followed button').click(); await wait();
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
  window._gameAsk=async()=>{ throw new Error('down'); };
  setFollowed([{id:570,name:'Dota'}]); await wait();
  out.down=feed.textContent;
  return out;
});
ok(r.title==='<b>Patch</b>'&&!r.bold&&r.saved===1,'the news shows as text');
ok(r.body==='Cache Fixes','stray backslashes are removed: '+r.body);
ok(r.after==='0','unfollowing clears it');
ok(r.other==='1 https://img.test/f.jpg CC BY-SA 4.0 / Read more','a game that is not on Steam shows its own picture and link: '+r.other);
ok(r.tile==='SBG false','a game with no picture gets its initials: '+r.tile);
ok(r.told==='Dota: New','newer news alerts once, and at most daily: '+r.told);
ok(/not available/.test(r.down),'a failure is shown');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
