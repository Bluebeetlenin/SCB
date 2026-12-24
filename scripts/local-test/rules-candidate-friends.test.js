// Emulator test (fake data) for DATABASE_RULES_CANDIDATE_FRIENDS.json and the locks built on it.
// Run: node scripts/local-test/rules-candidate-friends.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9341,NS='demo-friends';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate friends rules test (emulator jar not found)'); process.exit(0); }
const load=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../DATABASE_RULES_CANDIDATE_'+n+'.json'),'utf8'));
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(m,p,b,a)=>{const r=await req(m,p,b,a);return r.status>=200&&r.status<300};
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
const A=jwt(1111), B=jwt(2222), C=jwt(3333), ANON=jwt(1111,'anonymous');
const reset=(extra)=>req('PUT','/.json',Object.assign({users:{1111:{number:1111},2222:{number:2222},3333:{number:3333}},syntax_meetings:{'ABCD-1':{name:'x'}}},extra),'owner');
const accept={'friends/2222/1111':5,'friends/1111/2222':5,'friend_requests/2222/1111':null,'friend_requests/1111/2222':null};
const asked={friend_requests:{2222:{1111:1}}};
for(const n of ['FRIENDS','SIGNUPLOCK','PWDLOCK']){
  console.log('--- '+n);
  await req('PUT','/.settings/rules.json',load(n),'owner');
  const is=async(m,p,b,who,want,label,state)=>{ await reset(state); ok((await can(m,p,b,who))===want,label); };
  await is('PUT','/friend_requests/2222/1111.json',1,A,true,'I can ask someone to be my friend');
  await is('PUT','/friend_requests/2222/3333.json',1,A,false,'but not in another person\'s name');
  await is('PUT','/friend_requests/1111/1111.json',1,A,false,'or ask myself');
  await is('PUT','/friend_requests/9999/1111.json',1,A,false,'or a number that does not exist');
  await is('PUT','/friend_requests/2222/1111.json',1,ANON,false,'an anonymous session cannot ask');
  await is('GET','/friend_requests/2222.json',undefined,B,true,'I can read the requests sent to me',asked);
  await is('GET','/friend_requests/2222.json',undefined,C,false,'a third person cannot',asked);
  await is('GET','/friend_requests/2222/1111.json',undefined,A,true,'the sender can see their own request',asked);
  await is('PATCH','/.json',accept,B,true,'the person asked can accept (both sides at once)',asked);
  await is('PATCH','/.json',accept,A,false,'the sender cannot accept their own request',asked);
  await is('PATCH','/.json',accept,C,false,'nor can a third person',asked);
  await is('PATCH','/.json',accept,B,false,'nobody becomes a friend without a request');
  await is('DELETE','/friend_requests/2222/1111.json',undefined,B,true,'the person asked can decline',asked);
  await is('DELETE','/friend_requests/2222/1111.json',undefined,A,true,'the sender can cancel',asked);
  const friends={friends:{1111:{2222:5},2222:{1111:5}}};
  await is('GET','/friends/1111.json',undefined,A,true,'I can read my friends',friends);
  await is('GET','/friends/1111.json',undefined,B,false,'even a friend cannot read my whole list',friends);
  await is('GET','/friends.json',undefined,A,false,'nobody can read every list',friends);
  await is('PATCH','/.json',{'friends/1111/2222':null,'friends/2222/1111':null},A,true,'either side can remove',friends);
  await is('DELETE','/friends/1111/2222.json',undefined,C,false,'a stranger cannot remove it',friends);
  await is('GET','/syntax_meetings.json',undefined,A,false,'the list of meeting codes cannot be read');
  await is('GET','/syntax_meetings/ABCD-1.json',undefined,A,true,'a meeting can be read by its code');
  await is('PUT','/syntax_meetings/ABCD-1/chat/m1.json',{text:'hi'},A,true,'and chatted in');
  await is('PUT','/syntax_meetings.json',null,A,false,'and nobody can wipe every meeting');
  await is('GET','/syntax_meetings/ABCD-1.json',undefined,ANON,false,'an anonymous session cannot');
  await is('GET','/friends/1111.json',undefined,A,false,'lockdown closes friends too',Object.assign({lockdown:{active:true}},friends));
}
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
