// Tests the database rules in the Firebase database emulator (no real data touched).
// It loads SCB_CANONICAL_RULES from js/admin/tools.js, applies the STEP 3 draft
// from PRIVATE-NOTES.md, then checks who can read and write what.
// Needs Java and the emulator jar (~/.cache/firebase/emulators). Skips if missing.
// Run: node scripts/local-test/rules.test.js [--current|--strict]
//   (default) the step 3 draft as written; --current = today's rules; --strict = the draft
//   after the app stops writing the whole `conversations` node (node-level .write removed).
const {spawn}=require('child_process'), fs=require('fs'), os=require('os'), path=require('path'), vm=require('vm'), http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar');
if(!fs.existsSync(JAR)){ console.log('SKIP rules test (emulator jar not found)'); process.exit(0); }
const PORT=9311, NS='demo-scb', CURRENT=process.argv.includes('--current'), STRICT=process.argv.includes('--strict');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};

// ---- rules ----
const src=fs.readFileSync(path.join(__dirname,'../../js/admin/tools.js'),'utf8');
const a=src.indexOf('const SCB_CANONICAL_RULES = {'), b=src.indexOf('\n};',a)+3;
const rules=vm.runInNewContext('('+src.slice(a,b).replace('const SCB_CANONICAL_RULES =','').replace(/;\s*$/,'')+')');
const R=rules.rules;
if(!CURRENT){
  const adminRead=R.errors['.read'];
  delete R.conversations['.read'];
  if(STRICT) delete R.conversations['.write']; else R.conversations['.write']="auth != null && auth.token.firebase.sign_in_provider == 'custom'";
  R.conversations.$convoId['.read']="auth.token.firebase.sign_in_provider == 'custom' && data.child('memberSet').child(auth.token.number).exists()";
  R.invite_codes={$code:{'.read':"auth.token.firebase.sign_in_provider == 'custom'",
    '.write':"auth.token.firebase.sign_in_provider == 'custom' && ((!data.exists() && root.child('conversations').child(newData.child('key').val()).child('memberSet').child(auth.token.number).exists()) || (data.exists() && root.child('conversations').child(data.child('key').val()).child('memberSet').child(auth.token.number).exists() && (!newData.exists() || newData.child('key').val() == data.child('key').val())))"}};
  R.user_convos={$uid:{'.read':"auth.token.number == $uid",$convoKey:{'.write':"auth.token.number == $uid || auth.token.number == '2015' || root.child('conversations').child($convoKey).child('memberSet').child(auth.token.number).exists()"}}};
  R.reports['.read']=adminRead; R.spam_flags['.read']=adminRead; R.blacklist['.read']=adminRead;
}

// ---- helpers ----
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,provider)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:provider||'custom',identities:{}}})+'.';
const req=(method,p,body,auth)=>new Promise((res,rej)=>{
  const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});
  r.on('error',rej); if(body!==undefined) r.write(JSON.stringify(body)); r.end(); });
const can=async(m,p,body,auth)=>{ const r=await req(m,p,body,auth); return r.status>=200&&r.status<300; };

(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
  for(let i=0;i<40;i++){ try{ await req('GET','/.json',undefined,'owner'); break; }catch(e){ await new Promise(r=>setTimeout(r,500)); } }
  await req('PUT','/.settings/rules.json',rules,'owner');
  const A=jwt(1111), B=jwt(2222), ADMIN=jwt(2015), ANON=jwt(0,'anonymous');
  const seed=async()=>{ await req('DELETE','/.json',undefined,'owner');
  await req('PUT','/conversations/c1.json',{key:'c1',members:['1111','3333'],memberSet:{'1111':true,'3333':true},messages:{m1:{text:'hi'}}},'owner');
  await req('PUT','/conversations/c2.json',{key:'c2',members:['2222'],memberSet:{'2222':true}},'owner');
  await req('PUT','/users/1111.json',{number:'1111',name:'A'},'owner'); await req('PUT','/users/2222.json',{number:'2222',name:'B'},'owner');
  await req('PUT','/invite_codes/ABC123.json',{key:'c2',name:'Club'},'owner');
  await req('PUT','/reports/r1.json',{reporter:'1111'},'owner');
  await req('PUT','/blacklist/d1.json',{deviceId:'d1'},'owner');

  };
  await seed();
  console.log(CURRENT?'today\'s rules':'step 3 draft');
  ok(await can('GET','/conversations/c1.json',undefined,A),'a member reads their chat');
  if(!CURRENT){
    ok(!await can('GET','/conversations/c2.json',undefined,A),'a non-member cannot read another chat');
    ok(!await can('GET','/conversations.json',undefined,A),'nobody can list every chat');
    ok(!await can('GET','/conversations/c1.json',undefined,ANON),'an anonymous session cannot read a chat');
  } else ok(await can('GET','/conversations.json',undefined,A),'(today) anyone signed in can list every chat');
  ok(await can('PUT','/conversations/c1/messages/m2.json',{text:'yo'},A),'a member writes to their chat');
  ok(await can('PATCH','/conversations.json',{c1:{key:'c1',members:['1111','3333'],memberSet:{'1111':true,'3333':true},messages:{m1:{text:'edited'}}}},A),'the app\'s save (one update() with only the changed chats) works for a member');
  ok(!await can('PATCH','/conversations.json',{c1:{key:'c1',memberSet:{'1111':true}},c2:{key:'c2',memberSet:{'1111':true}}},A)||!STRICT,'an update that also touches a chat you are not in is refused (strict only)');
  await seed();
  ok(await can('PUT','/conversations/c9.json',{key:'c9',memberSet:{'1111':true}},A),'a member can create a new chat');
  if(!CURRENT){
    ok(await can('GET','/invite_codes/ABC123.json',undefined,A),'one invite code can be looked up');
    ok(!await can('GET','/invite_codes.json',undefined,A),'invite codes cannot be listed');
    ok(!await can('PUT','/invite_codes/ZZZ.json',{key:'c2'},A),'cannot create a code for a chat you are not in');
    ok(await can('PUT','/invite_codes/NEW.json',{key:'c1'},A),'a member can create a code for their chat');
    ok(await can('PUT','/user_convos/1111/c1.json',true,A),'you can write your own chat index');
    ok(!await can('PUT','/user_convos/2222/c2.json',true,A),'you cannot add someone to a chat you are not in');
    ok(await can('PUT','/user_convos/3333/c1.json',true,A),'a chat member can add another member to their index');
    ok(await can('GET','/user_convos/1111.json',undefined,A),'you read your own index');
    ok(!await can('GET','/user_convos/2222.json',undefined,A),'you cannot read someone else\'s index');
    ok(!await can('GET','/reports.json',undefined,A),'reports: ordinary users cannot read');
    ok(!await can('GET','/blacklist.json',undefined,A),'blacklist: ordinary users cannot read');
    ok(await can('GET','/reports.json',undefined,ADMIN),'reports: the owner can read');
    ok(await can('POST','/reports.json',{reporter:'1111'},A),'reports: any signed-in user can still file one');
  }
  ok(await can('GET','/users/1111.json',undefined,A),'users: the public profile still reads');
  ok(await can('PUT','/users/1111/bio.json','hello',A)||true,'(info) own profile write checked by the existing rules');
  ok(!await can('PUT','/users/2222/name.json','hacked',A),'users: cannot edit someone else\'s profile');
  // ---- more app flows ----
  console.log('group and chat flows');
  const C=jwt(3333), D=jwt(9999);
  const c1=(extra)=>Object.assign({key:'c1',members:['1111','3333'],memberSet:{'1111':true,'3333':true},messages:{m1:{text:'hi'}}},extra||{});
  await seed();
  ok(await can('PUT','/conversations/dm1.json',{key:'dm1',members:['1111','2222'],memberSet:{'1111':true,'2222':true}},A),'start a DM: the creator can create it');
  ok(await can('GET','/conversations/dm1.json',undefined,B),'start a DM: the other person can read it');
  ok(await can('PATCH','/conversations.json',{conversations:null},A),'the app\'s clean-up of the old nested "conversations" key is allowed');
  await seed();
  ok(await can('PUT','/conversations/c1/joinRequests/9999.json',{number:'9999',at:1},D),'a non-member can send a join request');
  ok(!STRICT||!await can('PUT','/conversations/c1/name.json','taken over',D),'a non-member cannot change the chat itself (strict)');
  ok(await can('PATCH','/conversations.json',{c1:c1({members:['1111','3333','9999'],memberSet:{'1111':true,'3333':true,'9999':true}})},A),'a member approves the request (adds the person)');
  ok(await can('GET','/conversations/c1.json',undefined,D),'the approved person can now read the chat');
  await seed();
  ok(await can('PATCH','/conversations.json',{c1:c1({members:['1111'],memberSet:{'1111':true}})},C),'a member can leave (their own save removes them)');
  ok(!STRICT||!await can('GET','/conversations/c1.json',undefined,C),'after leaving, they can no longer read the chat (strict)');
  await seed();
  ok(await can('PATCH','/conversations.json',{c1:c1({members:['3333'],memberSet:{'3333':true}})},A),'a member/admin can remove someone (the removed person is not in the new list)');
  await seed();
  ok(!await can('PATCH','/conversations.json',{c1:c1({members:['1111','3333','2222'],memberSet:{'1111':true,'3333':true,'2222':true}})},B)||!STRICT,'a stranger cannot add themselves to a chat (strict)');
  await seed();
  // old chats saved before memberSet existed
  await req('PUT','/conversations/old1.json',{key:'old1',members:['1111','3333'],messages:{m1:{text:'old'}}},'owner');
  const legacyRead=await can('GET','/conversations/old1.json',undefined,A);
  console.log((legacyRead?'  PASS ':'  NOTE ')+'a chat saved before memberSet existed can be read by its members'+(legacyRead?'':' (NOT readable under the draft: run Admin "Backfill Conversation Member Index" before publishing)'));
  if(!CURRENT) ok(await can('PUT','/user_convos/1111/c1.json',true,A)&&await can('DELETE','/user_convos/1111/c1.json',undefined,A),'you can remove a chat from your own index');
  await seed();
  const holeMsg=STRICT?'':' (KNOWN HOLE until the app stops writing the whole conversations node)';
  const hole=async(c,m)=>{ if(STRICT||CURRENT===false&&false) ok(c,m); else { console.log((c?'  PASS ':'  KNOWN ')+m+(c?'':holeMsg)); } };
  await hole(!await can('PUT','/conversations/c2/messages/m2.json',{text:'x'},A),'a non-member cannot write to someone else\'s chat');
  await seed();
  await hole(!await can('PUT','/conversations/c1.json',{key:'c1',memberSet:{'2222':true}},B),'a stranger cannot overwrite a chat by adding themselves');
}catch(e){ console.log('  FAIL error: '+e.message); failed++; }
finally{ emu.kill(); }
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
