// The game updates, note to self, birthdays and Currently home widgets.
// Run: node scripts/local-test/more-widgets.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
await p.route('https://img.test/**',x=>x.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#c33"/></svg>'}));
const r=await p.evaluate(async()=>{
  const wait=()=>new Promise(r=>setTimeout(r,700));
  const body=id=>(document.getElementById('dash-body-'+id)||{}).textContent;
  const out={};
  out.days=[daysUntilBirthday('12-30',new Date(2026,11,30,23)),daysUntilBirthday('01-01',new Date(2026,11,30)),daysUntilBirthday('02-29',new Date(2026,2,1))].join(' ');
  localStorage.setItem('scb_followed_games',JSON.stringify([{id:570,name:'Dota'}]));
  window._gameAsk=async()=>({items:[{app:570,title:'<b>Patch</b>',url:'https://x.test/1',time:1718000000000,text:''}]});
  const friend=knownContacts().find(c=>c.type!=='group'&&!c.isSelf&&lookupUser(c.number)).number;
  const u=lookupUser(friend), t=new Date(Date.now()+86400000);
  u.bday=String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');
  u.lastSeen=Date.now(); u.games={playing:[{id:730,name:'<i>CS</i>'}]};
  window.friendsState=()=>'on'; window.isFriend=n=>n===friend; window.friendNumbers=()=>[friend];
  showMainEmpty(); await wait();
  out.news=body('gamenews'); out.bday=body('birthdays'); out.playing=body('currently'); out.note=body('note');
  out.markup=!!document.querySelector('#dashboard-grid .dash-line b, #dashboard-grid .dash-line i');
  await firebase.database().ref(USERS_BIN+'/'+friend+'/musicNowPlaying').set({platform:'spotify',track:'Song',artist:'Band',albumArt:'https://img.test/cover.jpg',since:Date.now()});
  Object.keys(_dashAsks).forEach(k=>delete _dashAsks[k]); renderDashboard(); await wait();
  out.music=body('currently');
  const line=document.querySelector('#dash-body-currently .dash-song');
  out.song=line?[...line.children].map(e=>e.className||e.tagName).join(' '):'';
  await firebase.database().ref(USERS_BIN+'/'+friend+'/musicNowPlaying').set({platform:'spotify',track:'Old',since:Date.now()-60*60*1000});
  u.lastSeen=0;
  Object.keys(_dashAsks).forEach(k=>delete _dashAsks[k]); renderDashboard(); await wait();
  out.gone=body('currently');
  out.icons=[...document.querySelectorAll('#dashboard-grid .dash-widget-title')].every(e=>e.dataset.ico);
  [...document.querySelectorAll('#dash-body-note button')][0].click(); await wait();
  out.opened=isSelfKey(activeConvo&&activeConvo.key);
  return out;
});
ok(r.days==='0 2 730','birthdays count the days, and 29 February waits for a leap year: '+r.days);
ok(/Dota.*<b>Patch<\/b>/.test(r.news),'game updates list the latest news as text: '+r.news);
ok(/Tomorrow/.test(r.bday),'a friend\'s birthday tomorrow is listed: '+r.bday);
ok(/Playing <i>CS<\/i>/.test(r.playing)&&!r.markup,'an online friend\'s game shows as text: '+r.playing);
ok(/Song · Band/.test(r.music),'Spotify comes first: '+r.music);
ok(r.song==='dash-cover SPAN dash-app','the cover is left of the song and the Spotify logo right of it: '+r.song);
ok(/Nothing right now/.test(r.gone),'old music and an offline friend are not shown: '+r.gone);
ok(/No notes yet|Write a note/.test(r.note)&&r.opened,'the note widget opens Note to self');
ok(r.icons,'every widget heading has an icon');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
