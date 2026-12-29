// Emulator test (no real data) for DATABASE_RULES_CANDIDATE_ADMIN.json: an
// account with adminAccess (even the lowest level) can still do every
// legitimate admin write (ban/unban, clear 2FA, release a number) but can no
// longer touch adminAccess or pwd on anyone else's record — closing the
// self-escalation / owner-pwd-takeover hole found Dec 21 2026. Checks the
// published candidate's other behaviour (from rules-candidate-reads.test.js)
// is untouched. Needs Java and the emulator jar.
// Run: node scripts/local-test/rules-candidate-admin.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9326,NS='demo-admin';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate admin rules test (emulator jar not found)'); process.exit(0); }
const root=path.join(__dirname,'../..');
const cand=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_ADMIN.json'),'utf8'));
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
const MOD=jwt(7777), OWN=jwt(2015), A=jwt(1111);
const seed=async()=>{ await req('DELETE','/.json',undefined,'owner');
  await req('PUT','/users/1111.json',{number:'1111',name:'A',pwd:'v3$a',banned:false},'owner');
  await req('PUT','/users/2015.json',{number:'2015',name:'Owner',pwd:'v3$ownerhash'},'owner');
  await req('PUT','/users/7777.json',{number:'7777',name:'Mod',adminAccess:{level:'moderator'}},'owner'); };
for(const [label,rules] of [['candidate',cand],['published',pub]]){
  console.log(label+' rules');
  await req('PUT','/.settings/rules.json',rules,'owner'); await seed();
  const expectScoped=label==='candidate';
  if(expectScoped){
    ok(!await can('PUT','/users/7777/adminAccess.json',{level:'owner'},MOD),'a moderator cannot self-escalate to owner level');
    ok(!await can('PUT','/users/2015/pwd.json','v3$attacker',MOD),'a moderator cannot overwrite the owner\'s password hash');
    ok(!await can('PATCH','/users/7777.json',{adminAccess:{level:'owner'},name:'Mod'},MOD),'a multi-field write that changes adminAccess is refused even if other fields are legitimate');
    ok(!await can('PATCH','/users/1111.json',{pwd:'v3$hijacked',banned:true},MOD),'a multi-field write that changes someone else\'s pwd is refused even if other fields are legitimate');
  } else {
    ok(await can('PUT','/users/7777/adminAccess.json',{level:'owner'},MOD),'(today) a moderator CAN self-escalate to owner level');
    ok(await can('PUT','/users/2015/pwd.json','v3$attacker',MOD),'(today) a moderator CAN overwrite the owner\'s password hash');
  }
  // Legitimate admin writes must still work either way, candidate or published.
  ok(await can('PUT','/users/1111/banned.json',true,MOD),'an admin can still ban a user');
  ok(await can('PUT','/users/1111/banned.json',false,MOD),'an admin can still unban a user');
  ok(await can('PATCH','/users/1111.json',{totpEnabled:false,totpSecret:''},MOD),'an admin can still clear a user\'s 2FA (multi-field, no adminAccess/pwd touched)');
  ok(await can('PUT','/users/7777/adminAccess.json',{level:'owner'},OWN),'the owner can still grant admin access to anyone');
  ok(await can('PUT','/users/2015/pwd.json','v3$ownerself',OWN),'the owner can still change their own password hash');
}
console.log('a delegated admin with the real adminAccess shape (object with a list)');
await req('PUT','/.settings/rules.json',cand,'owner');
const access={permissions:['ban'],roleTag:'mod',expiresAt:9999999999999};
const reset=async()=>{ await seed(); await req('PUT','/users/7777.json',{number:7777,name:'Mod',adminAccess:access},'owner'); };
const writes=async(m,p,b,want,label)=>{ await reset(); ok((await can(m,p,b,MOD))===want,label); };
await writes('PUT','/users/7777/lastSeen.json',1,true,'can update their own lastSeen');
await writes('PATCH','/.json',{'users/7777':{number:7777,name:'New',adminAccess:access}},true,'can save their own whole record');
await writes('PATCH','/.json',{'users/7777':{number:7777,name:'Deleted',deleted:true}},true,'can delete their own account (giving up admin access)');
await writes('PUT','/users/1111/banned.json',true,true,'can still ban a user');
await writes('PUT','/users/7777/adminAccess/permissions.json',['ban','all'],false,'cannot add a permission');
await writes('PUT','/users/7777/adminAccess/permissions/0.json','all',false,'cannot change a permission');
await writes('PUT','/users/7777/adminAccess/roleTag.json','Owner',false,'cannot change the role tag');
await writes('PUT','/users/7777/adminAccess/expiresAt.json',99999999999999,false,'cannot extend the expiry');
await writes('DELETE','/users/7777/adminAccess/expiresAt.json',undefined,false,'cannot remove the expiry');
await writes('PATCH','/users/7777.json',{adminAccess:{permissions:['ban','all'],roleTag:'mod',expiresAt:9999999999999}},false,'cannot replace it with a bigger one');
await writes('PUT','/users/7777/adminAccess.json',true,false,'cannot replace it with a plain value');
await writes('PUT','/users/1111/adminAccess.json',access,false,'cannot make someone else an admin');
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
