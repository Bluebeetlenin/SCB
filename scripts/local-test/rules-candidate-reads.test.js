// Emulator test (no real data) for DATABASE_RULES_CANDIDATE_READS.json: reports, blacklist and spam_flags readable by admins only,
// and everything the app needs from them still works (normal users file reports, sign-up writes a blacklist entry, the
// app's multi-path save of only its own record, own-profile write, own chat). Note: `data.val() == newData.val()` does NOT match whole records
// in the emulator, so the "unchanged record" clause in the users rule is dead and removing it changes nothing. Also checks the takeover attempts stay refused.
// Needs Java and the emulator jar. Run: node scripts/local-test/rules-candidate-reads.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9324,NS='demo-cand';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate rules test (emulator jar not found)'); process.exit(0); }
const root=path.join(__dirname,'../..');
const cand=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_READS.json'),'utf8'));
const pub=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_LIVE_PLUS_LOCKDOWN.json'),'utf8'));
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(m,p,b,a)=>{const r=await req(m,p,b,a);return r.status>=200&&r.status<300};
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
const A=jwt(1111), B=jwt(2222), ADM=jwt(7777), OWN=jwt(2015), ANON=jwt(0,'anonymous');
const seed=async()=>{ await req('DELETE','/.json',undefined,'owner');
  await req('PUT','/users/1111.json',{number:'1111',name:'A',pwd:'v3$a'},'owner');
  await req('PUT','/users/2222.json',{number:'2222',name:'B',pwd:'v3$b'},'owner');
  await req('PUT','/users/7777.json',{number:'7777',name:'Adm',adminAccess:{level:'moderator'}},'owner');
  await req('PUT','/users_private/1111.json',{pwd:'v3$a'},'owner');
  await req('PUT','/reports/r1.json',{id:'r1',reporter:'2222',number:'1111',time:1},'owner');
  await req('PUT','/blacklist/dev1.json',{deviceId:'dev1',reason:'x'},'owner');
  await req('PUT','/spam_flags/s1.json',{at:1,reporter:'2222',number:'1111'},'owner');
  await req('PUT','/conversations/c1.json',{key:'c1',memberSet:{'1111':true},messages:{m1:{text:'hi'}}},'owner'); };
for(const [label,rules] of [['candidate',cand],['published',pub]]){
  console.log(label+' rules');
  await req('PUT','/.settings/rules.json',rules,'owner'); await seed();
  const expectLocked=label==='candidate';
  const rd=async(p,a)=>await can('GET',p,undefined,a);
  if(expectLocked){
    ok(!await rd('/reports.json',A)&&!await rd('/blacklist.json',A)&&!await rd('/spam_flags.json',A),'a normal user cannot read reports, the blacklist or spam flags');
    ok(!await rd('/blacklist.json',ANON),'an anonymous session cannot read the blacklist');
    ok(await rd('/reports.json',ADM)&&await rd('/blacklist.json',ADM)&&await rd('/spam_flags.json',ADM),'an admin reads all three');
    ok(await rd('/reports.json',OWN)&&await rd('/blacklist.json',OWN),'the owner reads them');
  } else {
    ok(await rd('/reports.json',A)&&await rd('/blacklist.json',A),'(today) any signed-in user can read reports and the blacklist');
  }
  ok(await can('PUT','/reports/r2.json',{id:'r2',reporter:'1111',number:'2222',time:2},A),'a normal user can still file a report');
  ok(!await can('PUT','/reports/r1.json',{id:'r1',resolved:true},A),'a normal user cannot edit or delete an existing report');
  ok(await can('PUT','/blacklist/dev2.json',{deviceId:'dev2',reason:'underage_signup'},ANON)||await can('PUT','/blacklist/dev2.json',{deviceId:'dev2',reason:'underage_signup'},A),'sign-up can still write a new blacklist entry');
  ok(!await can('DELETE','/blacklist/dev1.json',undefined,A),'a normal user cannot remove a ban');
  ok(await can('PATCH','/users/1111.json',{bio:'hi'},A),'a user can still update their own profile');
  ok(await can('PATCH','/users.json',{'1111/bio':'multi-path'},A),'the app\'s save of only my changed record (multi-path update) works');
  ok(!await can('PUT','/users/2222/name.json','hacked',A),'a user cannot change another user\'s profile');
  ok(!await can('PUT','/users/6666.json',{number:'6666',adminAccess:{level:'owner'}},A),'a user cannot grant themselves admin');
  ok(!await can('PUT','/users_private/1111/pwd.json','v3$evil',B),'another user cannot overwrite a private password hash');
  ok(!await can('PUT','/users_private/1111.json',{pwd:'v3$evil'},ANON),'an anonymous session cannot replace an existing private record');
  ok(await can('GET','/conversations/c1.json',undefined,A)&&await can('PUT','/conversations/c1/messages/m2.json',{text:'yo'},A),'a chat member still reads and writes the chat');
  ok(!await can('PUT','/conversations/c1/messages/m3.json',{text:'x'},B),'a non-member cannot write the chat');
}
}catch(e){console.log('  FAIL error: '+e.message);failed++}
finally{emu.kill()}
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
