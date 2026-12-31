// Only one of home, a chat, settings and updates is on screen, also when a chat is opened while the app is still starting.
// Run: node scripts/local-test/one-panel.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const shown=p=>p.evaluate(()=>['main-empty','chat-panel','settings-panel','updates-panel'].filter(id=>document.getElementById(id).offsetHeight>0).join());
(async()=>{
const b=await chromium.launch();
for(const [name,o] of [['desktop',{}],['phone',{viewport:{width:390,height:844},touch:true}]]){
  const {p,ctx,errs}=await openApp(b,o);
  // Start again with a slow network, and open a chat before it answers.
  const start=open=>p.evaluate(async open=>{
    hideAll(); activeConvo=null; launched=false;
    const real=window.registerOrUpdate; let go; const gate=new Promise(r=>go=r);
    window.registerOrUpdate=async(...a)=>{ await gate; return real(...a); };
    const done=launch(); await new Promise(r=>setTimeout(r,300));
    if(open==='chat') await openChat(contacts.find(c=>Number(c.number)===2222)); if(open==='settings') showSettings();
    go(); await done; window.registerOrUpdate=real;
  },open);
  await start('chat'); await p.waitForTimeout(300);
  ok(await shown(p)==='chat-panel',name+': a chat opened during start-up stays, alone: '+await shown(p));
  await start('settings'); await p.waitForTimeout(300);
  ok(await shown(p)==='settings-panel',name+': so do the settings: '+await shown(p));
  await start(''); await p.waitForTimeout(300);
  ok(await shown(p)==='main-empty',name+': with nothing opened, home shows: '+await shown(p));
  await p.evaluate(async()=>{ await openChat(contacts.find(c=>Number(c.number)===2222)); showMainEmpty(); });
  ok(await shown(p)==='main-empty',name+': going home closes the chat: '+await shown(p));
  if(name==='desktop'){
    const t=await p.evaluate(()=>[msgPreview({id:'g',game:{type:'typingrace'}}),msgPreview({id:'h',game:{type:'gone'}}),msgPreview({id:'e'}),msgPreview({id:'t',text:enc('hello')})].join('|'));
    ok(t==='Typing Race|Game|Message|hello','a chat\'s last line is never blank: '+t);
  }
  ok(!errs.length,name+': no page errors '+errs.join(' | ')); await ctx.close();
}
await b.close(); process.exit(failed?1:0);
})();
