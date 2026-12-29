// Tests the per-user chat index against the fake Firebase. Run: node scripts/local-test/convo-index.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(seed, flag){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  await p.evaluate(async([seed,flag])=>{
    __fake.seed(seed);
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y');
    window.me={number:1111,name:'Alice'}; _featureFlagsCache={convo_index:flag};
    __fake.reset();
  },[seed,flag]);
  p.errs=errs; return p;
}
const chat=(k,a,bb,t)=>({key:k,type:'dm',participants:[a,bb],memberSet:{[a]:true,[bb]:true},messages:{m1:{sender:a,text:t,time:1}}});
const base={ 'conversations/dm_1111_2222':chat('dm_1111_2222',1111,2222,'hi'), 'conversations/dm_2222_3333':chat('dm_2222_3333',2222,3333,'secret') };
const keysOf=p=>p.evaluate(()=>convosCache.map(c=>c.key).sort());
const readsOf=p=>p.evaluate(()=>__fake.log.filter(x=>x.op.startsWith('read')).map(x=>x.path));

console.log('1. flag OFF: behaves as before, then fills the index');
let p=await fresh(base,false); await p.evaluate(()=>getConvos());
ok((await readsOf(p)).includes('/conversations'),'reads the whole tree');
ok((await keysOf(p)).length===2,'sees both chats (old behaviour)');
await p.waitForTimeout(100);
ok(await p.evaluate(()=>JSON.stringify(__fake.get('user_convos'))==='{"1111":{"dm_1111_2222":true}}'),'index lists only Alice\'s own chat');

console.log('2. flag ON, index present: only her own chat is read');
p=await fresh({...base,'user_convos/1111/dm_1111_2222':true},true); await p.evaluate(()=>getConvos());
let r=await readsOf(p);
ok(!r.includes('/conversations'),'never reads the whole tree');
ok(!r.some(x=>x.includes('dm_2222_3333')),'never touches the Bob-Carol chat');
ok(JSON.stringify(await keysOf(p))==='["dm_1111_2222"]','cache holds only her chat');

console.log('3. flag ON, index empty: falls back to the full read');
p=await fresh(base,true); await p.evaluate(()=>getConvos());
ok((await keysOf(p)).length===2,'loads chats via the full read (nothing lost)');

console.log('4. flag ON, stale entry the rules now deny: skipped and cleaned up');
p=await fresh({...base,'user_convos/1111/dm_1111_2222':true,'user_convos/1111/dm_2222_3333':true},true);
await p.evaluate(()=>{__fake.deny.push(/dm_2222_3333/);}); await p.evaluate(()=>getConvos());
ok(JSON.stringify(await keysOf(p))==='["dm_1111_2222"]','still loads her real chat');
await p.waitForTimeout(100);
ok(await p.evaluate(()=>!__fake.get('user_convos/1111/dm_2222_3333')),'stale entry removed from her index');

console.log('5. flag ON, a network-style failure: falls back instead of losing chats');
p=await fresh({...base,'user_convos/1111/dm_1111_2222':true},true);
await p.evaluate(()=>{ const real=_fbReadWithFallback; window.__n=0; _fbReadWithFallback=async(path,l)=>{ if(path.startsWith('conversations/')) throw new Error('boom'); return real(path,l); }; });
await p.evaluate(()=>getConvos());
ok((await keysOf(p)).length===2,'fell back to the full read');

console.log('6. saving a new group adds every member to their index');
p=await fresh({...base,'user_convos/1111/dm_1111_2222':true},true); await p.evaluate(()=>getConvos());
await p.evaluate(async()=>{ convosCache.push({key:'grp_x',type:'group',name:'G',participants:[1111,3333],members:[1111,3333],messages:[]}); await saveConvos(); });
await p.waitForTimeout(150);
ok(await p.evaluate(()=>!!__fake.get('user_convos/3333/grp_x')&&!!__fake.get('user_convos/1111/grp_x')),'both members indexed');
ok(await p.evaluate(()=>!!__fake.get('conversations/grp_x')),'the chat itself was saved');

console.log('7. live updates: a message from Bob reaches Alice through the per-chat listener');
p=await fresh({...base,'user_convos/1111/dm_1111_2222':true},true); await p.evaluate(()=>getConvos());
await p.evaluate(()=>{ window.netOnline=true; startConvoRealtime(); }); await p.waitForTimeout(300);
ok(await p.evaluate(()=>!!_scbIdxListRef),'indexed watcher is running');
await p.evaluate(()=>__fake.db.conversations.dm_1111_2222.messages&&0);
await p.evaluate(()=>fbdb.ref('conversations/dm_1111_2222/messages/m2').set({sender:2222,text:'enc:new',time:2})); await p.waitForTimeout(400);
ok(await p.evaluate(()=>{const c=convosCache.find(x=>x.key==='dm_1111_2222');return !!c&&JSON.stringify(c.messages).includes('enc:new');}),'new message appears in her cache');
ok(!(await p.evaluate(()=>__fake.log.some(x=>x.op==='listen'&&x.path==='/conversations'))),'no whole-tree listener was attached');
console.log('8. member-only rules, a new person with no chats: empty list, not an error');
const lock=p=>p.evaluate(()=>{ __fake.deny.push(/^\/?conversations\/?$/); });
p=await fresh(base,true); await lock(p);
ok(await p.evaluate(()=>getConvos().then(l=>l.length===0,()=>false)),'loads an empty chat list');
await p.evaluate(()=>{ window.netOnline=true; startConvoRealtime(); }); await p.waitForTimeout(300);
ok(await p.evaluate(()=>!!_scbIdxListRef&&!_scbConvoWatchRef),'watches their own list, not the whole tree');
await p.evaluate(async()=>{ await fbdb.ref('user_convos/1111/dm_1111_2222').set(true); }); await p.waitForTimeout(500);
ok(await p.evaluate(()=>convosCache.some(c=>c.key==='dm_1111_2222')),'a first chat then appears live');
ok(await p.evaluate(()=>!_sdkConnBad),'a refused read is not treated as a lost connection');

console.log('9. member-only rules, a network failure: an error, never an empty chat list');
p=await fresh({...base,'user_convos/1111/dm_1111_2222':true},true); await lock(p);
await p.evaluate(()=>{ const real=_fbReadWithFallback; _fbReadWithFallback=async(path,l)=>{ if(path.startsWith('conversations/')) throw new Error('boom'); return real(path,l); }; });
ok(await p.evaluate(()=>getConvos().then(()=>false,()=>true)),'getConvos fails loudly');

console.log('10. owner backfill fills every list and the invite codes');
p=await fresh({...base,'conversations/srv':{key:'srv',type:'group',isServer:true,name:'S',inviteCode:'ABC234',participants:[3333,2222]}},true);
await p.evaluate(async()=>{ window.me={number:ADMIN_NUMBER,name:'Owner',adminAccess:{level:'owner'}}; await adminBackfillMemberSets(); });
ok(await p.evaluate(()=>!!__fake.get('user_convos/3333/srv')&&!!__fake.get('user_convos/1111/dm_1111_2222')&&!!__fake.get('user_convos/3333/dm_2222_3333')),'every member listed');
ok(await p.evaluate(()=>(__fake.get('invite_codes/ABC234')||{}).key==='srv'),'invite code listed');
ok(await p.evaluate(()=>!!__fake.get('conversations/srv/memberSet/3333')),'member set added');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
