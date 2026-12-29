// Tests the lockdown rules in the Firebase database emulator (no real data): while sealed, nobody but the owner can read or
// write anything; the status is public; only the owner can change it; unsealing restores normal access.
// Needs Java and the emulator jar. Run: node scripts/local-test/rules-lockdown.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9323,NS='demo-lock';
if(!fs.existsSync(JAR)){ console.log('SKIP lockdown rules test (emulator jar not found)'); process.exit(0); }
const {buildRules}=require('./rules-lib');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(m,p,b,a)=>{const r=await req(m,p,b,a);return r.status>=200&&r.status<300};
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
for(const mode of ['live','hardened','strict']){
  console.log(mode+' rules');
  await req('PUT','/.settings/rules.json',buildRules(mode),'owner');
  const A=jwt(1111), ANON=jwt(0,'anonymous'), OWN=jwt(2015);
  const seed=async(locked)=>{ await req('DELETE','/.json',undefined,'owner');
    await req('PUT','/users/1111.json',{number:'1111',name:'A'},'owner');
    await req('PUT','/conversations/c1.json',{key:'c1',members:['1111'],memberSet:{'1111':true},messages:{m1:{text:'hi'}}},'owner');
    await req('PUT','/admin_site/html.json','<html>','owner'); await req('PUT','/admin_site/version.json',2,'owner');
    await req('PUT','/lockdown.json',{active:!!locked,at:1,id:'ld_1'},'owner'); await req('PUT','/lockdown_private.json',{id:'ld_1',by:'2015'},'owner'); await req('PUT','/security_alert.json',{count:5,active:true},'owner'); };
  await seed(false);
  ok(await can('GET','/users/1111.json',undefined,A)&&await can('GET','/conversations/c1.json',undefined,A)&&await can('PUT','/conversations/c1/messages/m2.json',{text:'yo'},A),'before sealing: normal access still works');
  ok(await can('GET','/lockdown.json',undefined,ANON),'the status is readable by anyone, even an anonymous visitor');
  ok(!await can('GET','/lockdown_private.json',undefined,A)&&!await can('GET','/security_alert.json',undefined,A)&&!await can('GET','/security_incidents.json',undefined,A),'details, alert and incidents are not readable by ordinary accounts');
  ok(await can('GET','/security_alert.json',undefined,OWN),'the owner reads the alert');
  ok(!await can('PUT','/lockdown.json',{active:true},A)&&!await can('PUT','/lockdown.json',{active:true},ANON)&&!await can('PUT','/lockdown/active.json',false,A),'nobody but the owner can change the lockdown status');
  ok(!await can('PUT','/security_alert.json',{active:true},A)&&!await can('PUT','/security_incidents/x.json',{at:1},A),'nobody can write the alert or incidents from a browser');
  await seed(true);
  ok(await can('GET','/lockdown.json',undefined,ANON)&&await can('GET','/lockdown.json',undefined,A),'sealed: everyone can still see that the site is offline');
  ok(!await can('GET','/users/1111.json',undefined,A)&&!await can('GET','/users.json',undefined,ANON),'sealed: nobody can read profiles');
  ok(!await can('GET','/conversations/c1.json',undefined,A)&&!await can('GET','/conversations.json',undefined,A),'sealed: nobody can read chats, even a member');
  ok(!await can('PUT','/conversations/c1/messages/m3.json',{text:'x'},A)&&!await can('PUT','/users/1111/bio.json','x',A),'sealed: nobody can write');
  ok(!await can('GET','/admin_site/html.json',undefined,ANON)&&!await can('GET','/admin_site/version.json',undefined,A),'sealed: even the update banner data is closed');
  ok(await can('GET','/users/1111.json',undefined,OWN)&&(mode!=='hardened'||await can('GET','/conversations.json',undefined,OWN))&&await can('PUT','/admin_site/note.json','x',OWN),'sealed: the owner still reads and writes everything');
  ok(await can('GET','/lockdown_private.json',undefined,OWN),'sealed: the owner reads the lockdown details');
  ok(!await can('PUT','/lockdown/active.json',false,A)&&!await can('PUT','/lockdown/active.json',false,ANON),'sealed: nobody else can unseal it');
  ok(await can('PUT','/lockdown/active.json',false,OWN),'sealed: the owner unseals it');
  ok(await can('GET','/users/1111.json',undefined,A)&&await can('GET','/conversations/c1.json',undefined,A),'unsealed: access is back for everyone');
}
}catch(e){console.log('  FAIL error: '+e.message);failed++}
finally{emu.kill()}
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
