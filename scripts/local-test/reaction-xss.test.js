// Security audit finding (Dec 21 2026): renderReactions() in js/chat/extras.js built a reaction
// chip with innerHTML using the raw reaction emoji key, unescaped - the one unescaped innerHTML
// spot found in the whole codebase. Any chat member can write a reactions/$convoId/$msgId/$emoji
// key (confirmed allowed by the published rules), so a hostile "emoji" string renders as real HTML
// in every other member's chat. Fixed by wrapping it in esc(), like every other user-supplied field.
// Run: node scripts/local-test/reaction-xss.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const HOSTILE='"><img src=x id="rxss-pwn" onerror="window.__rxssFired=1">';
const b=await chromium.launch();
const {p,errs}=await openApp(b,{seed:{
  'conversations/dm_1111_2222/messages/m1/reactions': {[HOSTILE]:[2222]}
}});
await p.evaluate(()=>{ try{ openChat(contacts.find(x=>x&&x.key==='dm_1111_2222')); }catch(e){} });
await p.waitForTimeout(600);
const r=await p.evaluate(()=>({
  injected:!!document.getElementById('rxss-pwn'),
  fired:!!window.__rxssFired,
  chipText:(document.querySelector('.reaction-chip')||{}).textContent||'',
  chipHtml:(document.querySelector('.reaction-chip')||{}).innerHTML||''
}));
ok(!r.injected,'hostile reaction emoji does not inject a real element');
ok(!r.fired,'hostile reaction emoji does not run script');
ok(r.chipHtml.includes('&lt;img')||r.chipHtml.includes('&amp;lt;img'),'the chip shows the emoji as escaped text, not markup');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs.slice(0,3).join(' | '):''));
await b.close();
console.log(failed?('\n'+failed+' FAILED'):'\nall passed');
process.exit(failed?1:0);
})();
