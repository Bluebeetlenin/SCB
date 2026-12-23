// Emulator test (fake data) for DATABASE_RULES_CANDIDATE_PARENT.json and the locks built on it: a parent
// can change a child's restrictions and nothing else.
// Run: node scripts/local-test/rules-candidate-parent.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9329,NS='demo-parent';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate parent rules test (emulator jar not found)'); process.exit(0); }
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
const PARENT=jwt(1111), OTHER=jwt(2222), CHILD=jwt(3333), OWN=jwt(2015), ANON=jwt('', 'anonymous');
const reset=()=>req('PUT','/users.json',{1111:{number:1111},2222:{number:2222},
  3333:{number:3333,childOf:1111,name:'Kid',restrictions:{noDm:true,noCalls:true}},
  4444:{number:4444,linkedParent:1111,name:'Teen'}},'owner');
const is=async(m,p,b,who,want,label)=>{ await reset(); ok((await can(m,p,b,who))===want,label); };
for(const n of ['PARENT','SIGNUPLOCK','PWDLOCK']){
  console.log('--- '+n);
  await req('PUT','/.settings/rules.json',load(n),'owner');
  await is('PUT','/users/3333/restrictions/noDm.json',false,PARENT,true,'a parent can turn a child restriction off');
  await is('PUT','/users/3333/restrictions/noGroups.json',true,PARENT,true,'and on');
  await is('PUT','/users/4444/restrictions/noCalls.json',true,PARENT,true,'the same for a linked account');
  await is('PUT','/users/3333/restrictions/noDm.json',false,OTHER,false,'another person cannot');
  await is('PUT','/users/3333/restrictions/noDm.json',false,ANON,false,'a visitor cannot');
  await is('PUT','/users/2222/restrictions/noDm.json',true,PARENT,false,'a parent cannot restrict an unrelated account');
  await is('PUT','/users/3333/name.json','x',PARENT,false,'a parent cannot change anything else');
  await is('PATCH','/users/3333.json',{name:'x',restrictions:{noDm:false}},PARENT,false,'nor slip it in with a restriction');
  await is('PUT','/users/3333/restrictions/noDm.json','text',PARENT,false,'only on or off is accepted');
  await is('PUT','/users/3333/restrictions/noDm.json',false,OWN,true,'the owner still can');
  await is('PATCH','/users/3333.json',{name:'Kid2'},CHILD,true,'the child can still save their own account');
  await is('PATCH','/users/2222.json',{name:'B'},OTHER,true,'an account with no parent saves as before');
  await is('PUT','/users/3333/restrictions/noDm.json',false,CHILD,false,'a child profile cannot turn its own restriction off');
  await is('DELETE','/users/3333/restrictions.json',undefined,CHILD,false,'or delete its restrictions');
  await is('DELETE','/users/3333/childOf.json',undefined,CHILD,false,'or remove its parent');
  await is('PUT','/users/3333/linkedParent.json',2222,CHILD,false,'or link another account to get the switches');
  await is('PUT','/users/3333.json',{number:3333,name:'Kid'},CHILD,false,'or drop them in a whole save');
  await is('PUT','/users/3333.json',{number:3333,childOf:1111,name:'New',restrictions:{noDm:true,noCalls:true}},CHILD,true,'a whole save that keeps them works');
  await is('PUT','/users/3333.json',{number:3333,childOf:1111,deleted:true,restrictions:{noDm:true,noCalls:true}},CHILD,true,'so does deleting its account');
  await is('DELETE','/users/4444/linkedParent.json',undefined,jwt(4444),true,'a linked account can still unlink');
}
await req('PUT','/.settings/rules.json',load('NOEMAIL'),'owner');
await is('PUT','/users/3333/restrictions/noDm.json',false,PARENT,false,'without the new rule the parent is refused (the bug)');
const lock=load('PARENT'); await req('PUT','/.settings/rules.json',lock,'owner'); await reset();
await req('PUT','/lockdown.json',{active:true},'owner');
ok(!(await can('PUT','/users/3333/restrictions/noDm.json',false,PARENT)),'a lockdown still stops the change');
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
