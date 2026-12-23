// Emulator test (fake data) for DATABASE_RULES_CANDIDATE_ROLES.json and the locks built on it: an admin's
// database powers follow their permissions.
// Run: node scripts/local-test/rules-candidate-roles.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9330,NS='demo-roles';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate roles rules test (emulator jar not found)'); process.exit(0); }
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
const admin=(...p)=>({v:2,permissions:p,can:Object.fromEntries(p.map(x=>[x,true]))});
const TESTER=jwt(1111), MOD=jwt(2222), CODER=jwt(3333), OLD=jwt(4444), PLAIN=jwt(5555), DEL=jwt(6666), OWN=jwt(2015);
const reset=()=>req('PUT','/.json',{users:{
  1111:{number:1111,adminAccess:admin('testing_view','errors_view','test_chat')},
  2222:{number:2222,adminAccess:admin('users_view','users_ban','reports_view','reports_resolve')},
  3333:{number:3333,adminAccess:admin('code_update')},
  4444:{number:4444,adminAccess:{permissions:['users_view']}},
  5555:{number:5555,name:'P'},
  6666:{number:6666,adminAccess:admin('users_delete')}},
  reports:{r1:{id:'r1',status:'open'}},blacklist:{d1:{deviceId:'d1'}},spam_flags:{f1:{at:1}},errors:{e1:{ts:1}},admin_site:{html:'x'}},'owner');
const is=async(m,p,b,who,want,label)=>{ await reset(); ok((await can(m,p,b,who))===want,label); };
for(const n of ['ROLES','SIGNUPLOCK','PWDLOCK']){
  console.log('--- '+n);
  await req('PUT','/.settings/rules.json',load(n),'owner');
  await is('PUT','/users/5555/name.json','x',TESTER,false,'a tester cannot change another account');
  await is('GET','/reports.json',undefined,TESTER,false,'or read reports');
  await is('PUT','/reports/r1.json',{id:'r1',status:'done'},TESTER,false,'or change a report');
  await is('GET','/blacklist.json',undefined,TESTER,false,'or read bans');
  await is('PUT','/admin_site/html.json','y',TESTER,false,'or push code');
  await is('PUT','/admin_site/reserved_numbers.json',[1],TESTER,false,'or change reserved numbers');
  await is('GET','/errors.json',undefined,TESTER,true,'a tester can read errors');
  await is('PUT','/admin_site/audit_log/a1.json',{at:1,action:'x',author:1111},TESTER,true,'and add to the audit log');
  await is('PUT','/users/1111/name.json','me',TESTER,true,'and still save their own account');
  await is('PUT','/users/5555/banned.json',true,MOD,true,'a moderator can ban');
  await is('PUT','/reports/r1.json',{id:'r1',status:'done'},MOD,true,'and resolve a report');
  await is('PUT','/admin_site/html.json','y',MOD,false,'but cannot push code');
  await is('PUT','/spam_flags/f1/resolved.json',true,MOD,false,'or dismiss spam without that permission');
  await is('PUT','/admin_site/html.json','y',CODER,true,'code_update can push code');
  await is('PUT','/users/5555/banned.json',true,CODER,false,'and nothing else');
  await is('PUT','/admin_site/reserved_numbers.json',[1],DEL,true,'users_delete can reserve a number');
  await is('PUT','/users/5555/banned.json',true,OLD,true,'access saved before keeps full admin');
  await is('PUT','/admin_site/html.json','y',OLD,true,'including code');
  await is('PUT','/users/1111/adminAccess/can/users_ban.json',true,TESTER,false,'a tester cannot give themselves a power');
  await is('DELETE','/users/1111/adminAccess/v.json',undefined,TESTER,false,'or remove v to become full admin');
  await is('PATCH','/users/1111.json',{'adminAccess/v':null},TESTER,false,'also not in a combined save');
  await is('PUT','/users/1111.json',{number:1111,adminAccess:{permissions:['x']}},TESTER,false,'also not by saving the whole record');
  await is('PUT','/users/1111/adminAccess/v.json',null,MOD,false,'a moderator cannot remove it for a tester');
  await is('DELETE','/users/1111/adminAccess.json',undefined,TESTER,true,'giving up all access still works');
  await is('PUT','/users/5555/adminAccess.json',admin('code_update'),MOD,false,'a moderator cannot make another admin');
  await is('PUT','/users/1111/adminAccess.json',admin('users_ban'),OWN,true,'the owner can change anyone');
  await is('PUT','/users/2222/banned.json',true,PLAIN,false,'a normal account has no admin powers');
}
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
