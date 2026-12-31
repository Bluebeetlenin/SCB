// Security vulnerability scan, on fake data only: page headers, risky code, outside scripts,
// hostile text drawn in the app, and attacks on the published database rules in the emulator.
// WARN = a gap already known and tracked, FAIL = something new.
// After the owner publishes a newer rules file, change LIVE below.
// Run: node scripts/local-test/security-scan.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const LIVE='DATABASE_RULES_LIVE_2026-12-31.json';
const root=path.join(__dirname,'../..'); const read=f=>fs.readFileSync(path.join(root,f),'utf8');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const known=(closed,m)=>console.log(closed?'  PASS '+m:'  WARN known gap, still open: '+m);

console.log('1. headers');
const H={}; JSON.parse(read('vercel.json')).headers.forEach(r=>r.headers.forEach(h=>H[h.key]=h.value));
const csp={}; String(H['Content-Security-Policy']).split(';').forEach(d=>{const [k,...v]=d.trim().split(/\s+/); if(k)csp[k]=v;});
ok(!csp['script-src'].some(v=>v==="'unsafe-inline'"||v==="'unsafe-eval'"||v==='*'||v==='https:'||v==='data:'),'scripts: no inline, eval or any-host allowance');
// A public CDN serves anyone's code, so only the exact files the app loads are allowed.
ok(!csp['script-src'].some(v=>/^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|www\.gstatic\.com)\/?$/.test(v)),'scripts: no whole shared CDN is allowed');
{ const src=['SoCloudyBro.html','js/safety/family-meetings.js','js/core/diagnostics.js'].map(f=>fs.readFileSync(path.join(__dirname,'../..',f),'utf8')).join('\n');
  const used=[...new Set(src.match(/https:\/\/(?:cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|www\.gstatic\.com)\/[^'"\s<)]+\.js/g)||[])];
  ok(used.length>=6&&used.every(u=>csp['script-src'].some(a=>a.endsWith('/')?u.startsWith(a):u===a)),'every script the app loads from a CDN is still allowed ('+used.length+')'); }
for(const [d,v] of [['object-src',"'none'"],['base-uri',"'self'"],['frame-ancestors',"'self'"],['form-action',"'self'"],['default-src',"'self'"]]) ok((csp[d]||[]).join(' ')===v,d+' is '+v);
for(const h of ['Strict-Transport-Security','X-Content-Type-Options','X-Frame-Options','Referrer-Policy','Permissions-Policy']) ok(!!H[h],h+' is sent');

console.log('2. code');
const files=d=>fs.readdirSync(path.join(root,d),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(d+'/'+e.name):e.name.endsWith('.js')?[d+'/'+e.name]:[]);
const hits=re=>files('js').flatMap(f=>read(f).split('\n').map((l,i)=>re.test(l)&&!/^\s*(\/\/|\*)/.test(l)?f+':'+(i+1):null).filter(Boolean));
const none=(re,m)=>{const h=hits(re); ok(!h.length,m+(h.length?': '+h.slice(0,5).join(', '):''));};
none(/(^|[^.\w])eval\(|new Function\(/,'no eval or new Function');
none(/document\.write\(/,'no document.write');
none(/window\.open\([^)]*'_blank'\s*\)/,'new windows are opened with noopener');
const html=read('SoCloudyBro.html');
ok((html.match(/<a [^>]*target="_blank"[^>]*>/g)||[]).every(a=>/rel="[^"]*noopener/.test(a)),'every new-tab link has noopener');
// Google sign-in and Turnstile change their files, so they cannot be pinned.
const loose=(html.match(/<script[^>]*\ssrc="https:[^"]*"[^>]*>/g)||[]).filter(t=>!/integrity=/.test(t)&&!/accounts\.google\.com|challenges\.cloudflare\.com/.test(t));
ok(!loose.length,'every outside script is pinned with a hash'+(loose.length?': '+loose.join(' '):''));

(async()=>{
console.log('3. hostile text drawn in the app');
const bad=id=>'"\'><img src=x id="pwn-'+id+'" onerror="window.__pwned=(window.__pwned||[]).concat(\''+id+'\')">';
const now=Date.now();
const b=await chromium.launch();
for(const guard of [true,false]){
console.log(guard?' content filter on':' content filter off (escaping alone)');
const {p}=await openApp(b,{seed:{
  'users/2222':{number:2222,name:bad('name'),bio:bad('bio'),status:bad('status'),avatar:bad('avatar'),lastSeen:now},
  'conversations/grp_one':{key:'grp_one',type:'group',name:bad('group'),description:bad('desc'),participants:[1111,2222],members:[1111,2222],memberSet:{1111:true,2222:true},owner:1111,messages:{
    g1:{sender:2222,from:2222,id:'g1',text:bad('text'),time:now-3000,replyTo:{name:bad('rname'),snippet:bad('rsnip')},reactions:{[bad('react')]:[1111]}},
    g2:{sender:2222,from:2222,id:'g2',type:'file',fileName:bad('file'),fileSize:bad('size'),fileUrl:'javascript:window.__pwned=["url"]',time:now-2000},
    g3:{sender:2222,from:2222,id:'g3',type:'poll',poll:{question:bad('q'),options:[{text:bad('opt'),votes:[]}]},time:now-1000}}}
}});
if(!guard) await p.evaluate(()=>{ window.scbScanIncoming=()=>({ok:true}); });
const seen=()=>p.evaluate(()=>({tags:[...document.querySelectorAll('[id^="pwn-"]')].map(e=>e.id.slice(4)),ran:window.__pwned||[],js:document.querySelectorAll('a[href^="javascript:window"]').length}));
const found={tags:new Set(),ran:new Set(),js:0};
const look=async()=>{const r=await seen(); r.tags.forEach(x=>found.tags.add(x)); r.ran.forEach(x=>found.ran.add(x)); found.js+=r.js;};
await look();
for(const key of ['dm_1111_2222','grp_one']){
  await p.evaluate(k=>{ try{ openChat(convoByKey(k)); }catch(e){} },key); await p.waitForTimeout(700); await look();
}
const drawn=await p.evaluate(()=>document.getElementById('messages-wrap').textContent);
if(guard) ok(drawn.includes('Blocked: this message'),'the filter blocks the hostile messages');
else ok(drawn.includes('pwn-text'),'with the filter off, the hostile text is drawn as plain text');
await p.evaluate(()=>{ try{ document.getElementById('chat-header-name').click(); }catch(e){} }); await p.waitForTimeout(700); await look();
ok(!found.tags.size,'no injected element'+(found.tags.size?': '+[...found.tags]:''));
ok(!found.ran.size,'no injected script ran'+(found.ran.size?': '+[...found.ran]:''));
ok(!found.js,'no javascript: link from a message');
await p.context().close();
}
await b.close();

console.log('4. attacks on the published database rules');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9327,NS='demo-scan';
if(!fs.existsSync(JAR)) console.log('  WARN not checked: database emulator jar not found');
else{
  const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const jwt=(n,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,auth_time:Math.floor(Date.now()/1000),user_id:'u'+n,sub:'u'+n,uid:'u'+n,...(prov==='anonymous'?{}:{number:String(n)}),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
  const req=(m,u,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:u+'?ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{x.resume();x.on('end',()=>res(x.statusCode<300));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
  const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
  try{
    for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
    ok(await req('PUT','/.settings/rules.json',JSON.parse(read(LIVE)),'owner'),'the rules load');
    await req('PUT','/users.json',{1111:{number:1111,name:'A'},2222:{number:2222,name:'B'}},'owner');
    await req('PUT','/users_private/2222.json',{pwd:'x',email:'b@x.com'},'owner');
    await req('PUT','/conversations/theirs.json',{key:'theirs',memberSet:{2222:true},messages:{m1:{text:'s'}}},'owner');
    const A=jwt(1111), ANON=jwt(0,'anonymous');
    const refused=async(who,m,u,body,msg)=>ok(!await req(m,u,body,who),msg);
    // What must work, so a refusal below means the rules and not a broken setup.
    ok(await req('GET','/users/2222/name.json',undefined,A),'a member can read a name');
    ok(await req('GET','/users_private/1111.json',undefined,A),'a member can read their own private record');
    ok(await req('PUT','/users/1111/bio.json','hi',A),'a member can edit their own profile');
    for(const n of ['conversations','calls','voice','feedback','presence','syntax_meetings','reports','blacklist','users_private'])
      await refused(ANON,'GET','/'+n+'.json',undefined,'a visitor cannot read '+n);
    await refused(A,'GET','/users_private/2222.json',undefined,'nobody reads another person\'s private record');
    for(const n of ['reports','blacklist','spam_flags']) await refused(A,'GET','/'+n+'.json',undefined,'a normal user cannot read '+n);
    await refused(A,'PUT','/users/1111/adminAccess.json',{level:'owner'},'nobody makes themselves admin');
    await refused(A,'PUT','/users/2222/name.json','hacked','nobody renames another account');
    await refused(A,'DELETE','/users/2222.json',undefined,'nobody deletes another account');
    await refused(A,'PUT','/users_private/2222/pwd.json','mine','nobody sets another person\'s password');
    await refused(A,'PUT','/admin_site/html.json','<script>','a normal user cannot replace the site');
    await refused(A,'PUT','/lockdown/active.json',true,'a normal user cannot lock the site');
    await refused(A,'DELETE','/conversations/theirs.json',undefined,'a stranger cannot delete a chat');
    await refused(A,'DELETE','/conversations.json',undefined,'nobody wipes all chats');
    known(!await req('GET','/conversations/theirs.json',undefined,A),'a stranger cannot read a chat (DATABASE_RULES_PLAN.md, "Member-only chats")');
    await refused(ANON,'GET','/users.json',undefined,'a visitor cannot list accounts');
  }finally{ emu.kill(); }
}
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
