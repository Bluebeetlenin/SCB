// The site can be installed, and a chat keeps its newest 500 messages.
// Run: node scripts/local-test/install-history.test.js
const fs=require('fs'),path=require('path'); const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const root=path.join(__dirname,'..','..');
const m=JSON.parse(fs.readFileSync(path.join(root,'manifest.webmanifest'),'utf8'));
ok(m.start_url==='/'&&m.display==='standalone','the manifest opens the app in its own window');
for(const i of m.icons){ const b=fs.readFileSync(path.join(root,i.src)); ok(b.readUInt32BE(16)+'x'+b.readUInt32BE(20)===i.sizes,i.src+' is '+i.sizes); }
const stray=[]; (function walk(d){ for(const f of fs.readdirSync(d,{withFileTypes:true})){ const p=path.join(d,f.name); if(f.isDirectory()) walk(p); else if(/\.js$/.test(f.name)&&/messages\.splice\(0,/.test(fs.readFileSync(p,'utf8').replace(/function trimChat.*/,''))) stray.push(f.name); } })(path.join(root,'js'));
ok(!stray.length,'nothing but trimChat cuts old messages: '+stray);
(async()=>{
const b=await chromium.launch(); const now=Date.now(), old={};
for(let i=0;i<499;i++) old['h'+String(i).padStart(3,'0')]={id:'h'+i,from:2222,sender:2222,text:'old '+i,time:now-1e6+i};
const {p,errs}=await openApp(b,{seed:{'conversations/dm_1111_2222':{key:'dm_1111_2222',type:'dm',participants:[1111,2222],memberSet:{1111:true,2222:true},messages:old}}});
const cdp=await p.context().newCDPSession(p); const got=await cdp.send('Page.getAppManifest');
ok(/manifest\.webmanifest$/.test(got.url)&&!got.errors.length,'Chrome reads the manifest without errors: '+JSON.stringify(got.errors));
const r=await p.evaluate(async()=>{
  const c=convoByKey('dm_1111_2222');
  openChat(contacts.find(x=>x.key===c.key)); await new Promise(r=>setTimeout(r,900));
  const send=async t=>{ document.getElementById('msg-input').value=t; await sendMsg(); };
  await send('one'); const full=convoByKey(c.key).messages.length; await send('two');
  const list=convoByKey(c.key).messages; return {full,after:list.length,first:list[0].id};
});
ok(r.full===500,'message 500 removes nothing: '+r.full);
ok(r.after===500&&r.first==='h1','message 501 removes only the oldest: '+r.after+' '+r.first);
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
