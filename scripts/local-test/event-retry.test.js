// A failed event leaves nothing behind, a broken one doesn't throw, search hides bad words.
// Run: node scripts/local-test/event-retry.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const c={key:'grp_e',type:'group',members:[me.number],participants:[me.number],messages:[]};
  convosCache=[c]; activeConvo={key:'grp_e',type:'group',members:[me.number]};
  window.saveConvos=async()=>{ throw new Error('offline'); };
  openEventModal();
  document.getElementById('event-title').value='Practice';
  document.getElementById('event-when').value='2099-01-01T10:00';
  await submitEvent(); await submitEvent();
  const body=document.createElement('div');
  renderEventCard({id:'x',from:me.number,evt:enc(JSON.stringify({title:'t',start:'soon'}))},body);
  const bad='fuck';
  return {left:c.messages.length,card:body.textContent,hidden:filterBadWords(bad)===searchableText({id:'s',from:2,text:enc(bad)})};
});
ok(r.left===0,'a failed save leaves no copy: '+r.left); ok(r.card==='Event unavailable','a broken event says so');
ok(r.hidden,'search shows what the chat shows');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
