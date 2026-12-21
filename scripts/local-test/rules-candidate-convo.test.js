// Emulator test (no real data) for DATABASE_RULES_CANDIDATE_CONVO.json: a signed-in
// session can read only the chats it's a member of, not the whole conversations tree —
// closing the whole-tree read flagged Dec 21 2026 in CLAUDE.md. Checks a chat without
// memberSet yet (un-backfilled) still reads for everyone, matching the write rule's own
// fallback, and that the admin-reads candidate's other behaviour (from
// rules-candidate-reads.test.js) is untouched. Needs Java and the emulator jar.
// Run: node scripts/local-test/rules-candidate-convo.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9325,NS='demo-convo';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate convo rules test (emulator jar not found)'); process.exit(0); }
const root=path.join(__dirname,'../..');
const cand=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_CONVO.json'),'utf8'));
const pub=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_READS.json'),'utf8'));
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
  await req('PUT','/users/1111.json',{number:'1111',name:'A'},'owner');
  await req('PUT','/users/2222.json',{number:'2222',name:'B'},'owner');
  await req('PUT','/users/7777.json',{number:'7777',name:'Adm',adminAccess:{level:'moderator'}},'owner');
  await req('PUT','/conversations/mine.json',{key:'mine',memberSet:{'1111':true},messages:{m1:{text:'hi'}}},'owner');
  await req('PUT','/conversations/theirs.json',{key:'theirs',memberSet:{'2222':true},messages:{m1:{text:'secret'}}},'owner');
  await req('PUT','/conversations/unbackfilled.json',{key:'unbackfilled',members:{m1:'1111',m2:'2222'},messages:{m1:{text:'old'}}},'owner'); };
for(const [label,rules] of [['candidate',cand],['published',pub]]){
  console.log(label+' rules');
  await req('PUT','/.settings/rules.json',rules,'owner'); await seed();
  const expectScoped=label==='candidate';
  const rd=async(p,a)=>await can('GET',p,undefined,a);
  if(expectScoped){
    ok(!await rd('/conversations.json',A),'a normal user cannot read the whole conversations tree');
    ok(!await rd('/conversations.json',ANON),'an anonymous session cannot read the whole conversations tree either');
    ok(await rd('/conversations/mine.json',A),'a member can still read their own chat directly');
    ok(!await rd('/conversations/theirs.json',A),'a non-member cannot read someone else\'s chat');
    ok(await rd('/conversations/theirs.json',B),'the other member can read it');
    ok(await rd('/conversations/unbackfilled.json',A)&&await rd('/conversations/unbackfilled.json',B),'a chat with no memberSet yet still reads for everyone, matching the write rule\'s own fallback');
    ok(await rd('/conversations/theirs.json',ADM)&&await rd('/conversations/theirs.json',OWN),'an admin and the owner can read any chat');
  } else {
    ok(await rd('/conversations.json',A),'(today) any signed-in user can read the whole conversations tree');
  }
  ok(await can('PATCH','/conversations/mine.json',{updatedAt:1},A),'a member can still write to their own chat');
  ok(!await can('PATCH','/conversations/theirs.json',{updatedAt:1},A),'a non-member still cannot write to someone else\'s chat');
}
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
