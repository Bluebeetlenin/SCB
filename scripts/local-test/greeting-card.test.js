// The home greeting card: time of day, date, and chips that open a chat.
// Run: node scripts/local-test/greeting-card.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const at=async h=>{ await p.clock.setFixedTime(new Date(2026,11,31,h,5));
  return p.evaluate(()=>{ renderWelcomeBanner();
    const u=document.getElementById('wchip-unread'), o=document.getElementById('wchip-online');
    return {part:document.getElementById('welcome-banner').dataset.part, hi:document.getElementById('welcome-greeting').textContent,
      date:document.getElementById('welcome-date').textContent, unread:u.textContent, canOpen:!u.disabled, online:o.textContent, onlineOff:o.disabled}; }); };
const morning=await at(9), night=await at(21);
ok(morning.part==='morning'&&/^Good morning/.test(morning.hi),'morning says so: '+morning.hi);
ok(night.part==='night'&&/^Good evening/.test(night.hi),'evening changes the card: '+night.hi);
ok(/31/.test(morning.date),'the date shows: '+morning.date);
ok(morning.canOpen===/unread/.test(morning.unread),'the unread chip can be tapped only when something is unread');
ok(!/No online/.test(night.online)&&night.onlineOff===/Nobody/.test(night.online),'the online chip reads properly: '+night.online);
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
