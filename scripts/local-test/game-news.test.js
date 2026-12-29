// Following a game shows its news; names and titles are never read as HTML.
// Run: node scripts/local-test/game-news.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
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
  window._gameAsk=async()=>{ throw new Error('down'); };
  setFollowed([{id:570,name:'Dota'}]); await wait();
  out.down=feed.textContent;
  return out;
});
ok(r.title==='<b>Patch</b>'&&!r.bold&&r.saved===1,'the news shows as text');
ok(r.body==='Cache Fixes','stray backslashes are removed: '+r.body);
ok(r.after==='0','unfollowing clears it');
ok(/not available/.test(r.down),'a failure is shown');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
