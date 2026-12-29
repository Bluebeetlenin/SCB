// Tests the invite-code index. Run: node scripts/local-test/invite-index.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(num,seed,flag){
  const p=await b.newPage();
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(async([num,seed,flag])=>{
    __fake.seed(seed);
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u'+num,claims:{number:String(num)}}))+'.y');
    window.me={number:num,name:'User'+num}; _featureFlagsCache={convo_index:flag};
    if(flag) window.convosCache=[]; 
    __fake.reset();
  },[num,seed,flag]);
  return p;
}
const server=(extra={})=>({key:'srv1',type:'group',isServer:true,name:'Club',inviteCode:'ABC234',inviteIssuedAt:Date.now(),inviteUsed:0,admins:[2222],participants:[2222],members:[2222],memberSet:{2222:true},messages:{},...extra});
const seed={ 'conversations/srv1':server(), 'conversations/other':{key:'other',type:'group',isServer:true,name:'Secret',inviteCode:'ZZZ999',admins:[3333],participants:[3333],members:[3333],memberSet:{3333:true}}, 'invite_codes/ABC234':{key:'srv1',name:'Club',issuedAt:Date.now(),expiry:0,maxUses:0,used:0} };
const join=(p,code)=>p.evaluate(async code=>{ document.getElementById('join-server-code').value=code; document.getElementById('join-server-error').textContent=''; await submitJoinServer(); return {err:document.getElementById('join-server-error').textContent, reads:__fake.log.filter(x=>x.op.startsWith('read')).map(x=>x.path), writes:__fake.log.filter(x=>x.op!=='listen'&&!x.op.startsWith('read')).map(x=>x.op+' '+x.path)}; },code);

console.log('joining by code, flag ON');
let p=await fresh(1111,seed,true); let r=await join(p,'ABC234');
ok(!r.err,'a valid code is accepted');
ok(r.reads.includes('/invite_codes/ABC234'),'looks the code up in the invite index');
ok(!r.reads.includes('/conversations')&&!r.reads.some(x=>x.startsWith('/conversations/')),'does not read any chat');
ok(r.writes.some(w=>w==='write /conversations/srv1/joinRequests/1111'),'adds only its own request: '+r.writes.join(' | '));
ok(await p.evaluate(()=>__fake.get('conversations/srv1/joinRequests/1111').number===1111),'the request has the right number');
ok(await p.evaluate(()=>!__fake.get('conversations/other')||!__fake.get('conversations/other/joinRequests')),'other servers are untouched');
r=await join(p,'ZZZ999'); ok(/No server found/.test(r.err),'a code that is not in the index is "not found" (the Secret server stays private)');
r=await join(p,'NOPE99'); ok(/No server found/.test(r.err),'an unknown code is "not found"');

console.log('expiry, limits, membership, flag ON');
let p2=await fresh(1111,{...seed,'invite_codes/ABC234':{key:'srv1',name:'Club',issuedAt:Date.now()-5000,expiry:1000,maxUses:0,used:0}},true);
r=await join(p2,'ABC234'); ok(/expired/i.test(r.err),'an expired code is refused');
p2=await fresh(1111,{...seed,'invite_codes/ABC234':{key:'srv1',name:'Club',issuedAt:Date.now(),expiry:0,maxUses:2,used:2}},true);
r=await join(p2,'ABC234'); ok(/maximum/i.test(r.err),'a used-up code is refused');
p2=await fresh(2222,seed,true);
await p2.evaluate(()=>{ convosCache=[{key:'srv1',isServer:true,participants:[2222],members:[2222]}]; });
r=await join(p2,'ABC234'); ok(/already a member/i.test(r.err),'an existing member is told so');

console.log('joining by code, flag OFF (unchanged)');
let p3=await fresh(1111,seed,false); await p3.evaluate(()=>getConvos()); await p3.evaluate(()=>__fake.reset());
r=await join(p3,'ABC234');
ok(!r.err,'still works with the old lookup');
ok(r.writes.some(w=>w==='write /conversations/srv1/joinRequests'),'still writes the whole request list: '+r.writes.join(' | '));
ok(!r.reads.includes('/invite_codes/ABC234'),'does not use the invite index');

console.log('admins keep the index up to date');
let a=await fresh(2222,{'conversations/srv1':server()},false); await a.evaluate(()=>getConvos()); await a.waitForTimeout(150);
ok(await a.evaluate(()=>{const e=__fake.get('invite_codes/ABC234');return !!e&&e.key==='srv1'&&e.name==='Club';}),'on load, an admin\'s server code is listed');
ok(await a.evaluate(()=>!__fake.get('invite_codes/ZZZ999')),'only codes this user administers');
let m=await fresh(1111,{'conversations/srv1':server({admins:[2222],participants:[2222,1111],members:[2222,1111],memberSet:{2222:true,1111:true}})},false); await m.evaluate(()=>getConvos()); await m.waitForTimeout(150);
ok(await m.evaluate(()=>!__fake.get('invite_codes/ABC234')),'an ordinary member does not list it');
await a.evaluate(()=>{ const c=convosCache[0]; const old=c.inviteCode; c.inviteCode='NEW567'; _syncInviteIndex(c,old); }); await a.waitForTimeout(100);
ok(await a.evaluate(()=>!!__fake.get('invite_codes/NEW567')&&!__fake.get('invite_codes/ABC234')),'regenerating adds the new code and removes the old one');

console.log('new codes are unique');
let u=await fresh(2222,{'invite_codes/AAAAAA':{key:'x'}},true);
const code=await u.evaluate(async()=>{ const seq=['AAAAAA','AAAAAA','BBBBBB']; const real=generateInviteCode; window.generateInviteCode=()=>seq.shift()||'CCCCCC'; const c=await generateUniqueInviteCode(); window.generateInviteCode=real; return c; });
ok(code==='BBBBBB','skips a code that is already in the index');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
