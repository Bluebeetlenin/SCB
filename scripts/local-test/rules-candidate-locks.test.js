// Emulator test (fake data) for DATABASE_RULES_CANDIDATE_SIGNUPLOCK.json and _PWDLOCK.json.
// Run: node scripts/local-test/rules-candidate-locks.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9328,NS='demo-locks';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate lock rules test (emulator jar not found)'); process.exit(0); }
const load=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../DATABASE_RULES_CANDIDATE_'+n+'.json'),'utf8'));
const noemail=load('NOEMAIL'), signup=load('SIGNUPLOCK'), pwdlock=load('PWDLOCK');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(m,p,b,a)=>{const r=await req(m,p,b,a);return r.status>=200&&r.status<300};
// Only the intended rules differ, so everything the earlier rule tests prove still holds.
const flat=(o,p='',out={})=>{ for(const [k,v] of Object.entries(o)){ if(v&&typeof v==='object') flat(v,p+'/'+k,out); else out[p+'/'+k]=v; } return out; };
const changed=(a,b)=>{ const x=flat(a),y=flat(b); return [...new Set([...Object.keys(x),...Object.keys(y)])].filter(k=>x[k]!==y[k]).sort().join(' '); };
ok(changed(noemail,signup)==='/rules/users/$uid/.write /rules/users_private/$uid/.write','sign-up lock changes only the two account write rules');
ok(changed(signup,pwdlock)==='/rules/users/$uid/pwd/.validate','password lock adds only the pwd check');
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
const PARENT=jwt(1111), OTHER=jwt(2222), OWN=jwt(2015), ANON=jwt('', 'anonymous'), now=Date.now();
const reset=async()=>{ await req('DELETE','/.json',undefined,'owner');
  await req('PUT','/users.json',{1111:{number:1111,name:'Parent'},2222:{number:2222,name:'Old',pwd:'v3$old'},
    4444:{number:4444,createdAt:now},5555:{number:5555,createdAt:now,childOf:1111}},'owner'); };
const is=async(m,p,b,who,want,label)=>ok((await can(m,p,b,who))===want,label);
const child={number:3333,name:'Kid',childOf:1111,createdAt:now,email:'',birthdate:''};
for(const [name,rules] of [['sign-up lock',signup],['password lock',pwdlock]]){
  console.log('--- '+name);
  await req('PUT','/.settings/rules.json',rules,'owner'); await reset();
  await is('PUT','/users/6666.json',{number:6666,createdAt:now},ANON,false,'a visitor with no account cannot claim a free number');
  await is('PUT','/users/6666.json',{number:6666,childOf:1111,createdAt:now},ANON,false,'not even by calling it a child profile');
  await is('PUT','/users_private/4444/pwd.json','v3$x',ANON,false,'nor set the first password of a new account');
  await is('PUT','/users/6666.json',{number:6666,createdAt:now},PARENT,false,'a signed-in person cannot claim an unrelated free number');
  await is('PUT','/users/6666.json',{number:6666,childOf:2222,createdAt:now},PARENT,false,'or make a child for someone else');
  await is('PUT','/users_private/4444/pwd.json','v3$x',PARENT,false,'or set the password of an account that is not their child');
  await is('PUT','/users_private/3333/pwd.json','v3$x',PARENT,false,'a child password before the child record is refused');
  await is('PATCH','/.json',{'users/3333':child},PARENT,true,'a parent can make a child record');
  await is('PUT','/users_private/3333/pwd.json','v3$x',PARENT,true,'then save its password');
  await is('PUT','/users_private/3333/pwd.json','v3$y',PARENT,false,'but not change it afterwards');
  await is('PUT','/users_private/5555/pwd.json','v3$x',OTHER,false,'and nobody else can set it');
  await is('PUT','/users/7777.json',{number:7777,name:'Me'},jwt(7777),true,'a new account can still write its own record');
  await is('PUT','/users_private/7777/pwd.json','v3$x',jwt(7777),true,'and its own password');
  await is('PATCH','/.json',{'users/9000':{number:9000,testAccount:true},'users_private/9000':{pwd:'v3$t'}},OWN,true,'the owner can still make test accounts');
  await is('PATCH','/users/1111.json',{name:'P2'},PARENT,true,'a normal save works');
  await is('GET','/conversations.json',undefined,ANON,false,'visitors still cannot read chats');
}
await req('PUT','/.settings/rules.json',pwdlock,'owner');
const w=async(m,p,b,who,want,label)=>{ await reset(); await is(m,p,b,who,want,label); };
console.log('--- password lock only');
await w('PUT','/users/1111/pwd.json','v3$new',PARENT,false,'a hash cannot be added to the shared record');
await w('PATCH','/users/2222.json',{name:'B',pwd:'v3$new'},OTHER,false,'or changed, even inside a whole save');
await w('PUT','/users/2222/pwd.json','v3$new',OWN,false,'not even by the owner');
await w('PATCH','/users/2222.json',{name:'B',pwd:'v3$old'},OTHER,true,'an old record still saves unchanged');
await w('PATCH','/users/2222.json',{name:'Deleted',pwd:''},OTHER,true,'account deletion (blank) works');
await w('DELETE','/users/2222/pwd.json',undefined,OTHER,true,'the hash can be removed');
await w('PUT','/users_private/2222/pwd.json','v3$new',OTHER,true,'the owner-only copy can still be changed');
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
