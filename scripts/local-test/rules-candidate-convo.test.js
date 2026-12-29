// Emulator test (no real data) for the two chat privacy stages. A signed-in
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
const load=n=>JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_'+n+'.json'),'utf8'));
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
  await req('PUT','/users/8888.json',{number:'8888',name:'Tester',adminAccess:{v:2,can:{testing_view:true}}},'owner');
  await req('PUT','/users/9999.json',{number:'9999',name:'Mod',adminAccess:{v:2,can:{reports_view:true}}},'owner');
  await req('PUT','/conversations/mine.json',{key:'mine',memberSet:{'1111':true},messages:{m1:{text:'hi'}}},'owner');
  await req('PUT','/conversations/theirs.json',{key:'theirs',memberSet:{'2222':true},messages:{m1:{text:'secret'}}},'owner');
  await req('PUT','/conversations/unbackfilled.json',{key:'unbackfilled',members:{m1:'1111',m2:'2222'},messages:{m1:{text:'old'}}},'owner'); };
const TESTER=jwt(8888), MOD=jwt(9999);
for(const [label,name] of [['live','FRIENDS'],['stage 1 (index)','CONVOINDEX'],['stage 2 (member-only)','CONVO']]){
  console.log(label);
  ok((await req('PUT','/.settings/rules.json',load(name),'owner')).status===200,'the rules load'); await seed();
  const rd=(p,a)=>can('GET',p,undefined,a), locked=name==='CONVO', indexed=name!=='FRIENDS';
  ok(await rd('/conversations.json',A)===!locked,locked?'a normal user cannot read the whole tree':'a normal user can still read the whole tree');
  ok(await rd('/conversations/mine.json',A),'a member reads their own chat');
  ok(await rd('/conversations/theirs.json',A)===!locked,locked?'a stranger cannot read it':'a stranger can still read it');
  if(locked){
    ok(!await rd('/conversations/theirs.json',ANON),'nor can an anonymous session');
    ok(await rd('/conversations/unbackfilled.json',B),'a chat with no member set yet still reads');
    ok(await rd('/conversations/theirs.json',OWN)&&await rd('/conversations/theirs.json',ADM),'the owner and a full admin read any chat');
    ok(await rd('/conversations.json',MOD),'an admin who handles reports reads the tree');
    ok(!await rd('/conversations.json',TESTER)&&!await rd('/conversations/theirs.json',TESTER),'a tester cannot');
    ok(await rd('/conversations/nothing_here.json',A),'a chat that does not exist reads as empty, not refused');
  }
  ok(await can('PATCH','/conversations/mine.json',{updatedAt:1},A),'a member writes to their chat');
  ok(!await can('PATCH','/conversations/theirs.json',{updatedAt:1},A),'a stranger cannot write to it');
  if(!indexed) continue;
  ok(await can('PATCH','/user_convos.json',{'1111/mine':true},A),'you list your own chat');
  await req('PUT','/conversations/both.json',{key:'both',memberSet:{'1111':true,'2222':true}},'owner');
  ok(await can('PATCH','/user_convos.json',{'1111/both':true,'2222/both':true},A),'a member adds a shared chat to both lists');
  ok(!await can('PUT','/user_convos/2222/fake.json',true,A),'a stranger cannot add to your list');
  ok(await rd('/user_convos/1111.json',A)&&!await rd('/user_convos/2222.json',A),'you read only your own list');
  ok(await can('PATCH','/user_convos.json',{'2222/theirs':true},OWN),'the owner can fill any list');
  ok(await can('PUT','/invite_codes/ABC234.json',{key:'mine'},A),'a member publishes an invite code');
  ok(!await can('PUT','/invite_codes/ABC234.json',{key:'theirs'},B),'nobody can repoint it');
  ok(await rd('/invite_codes/ABC234.json',B)&&!await rd('/invite_codes.json',B),'a code can be looked up, the list cannot be read');
  ok(await can('PUT','/conversations/theirs/joinRequests/1111.json',{number:1111},A),'a join request still goes through');
}
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
