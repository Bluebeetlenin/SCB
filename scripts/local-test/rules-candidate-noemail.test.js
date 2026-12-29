// Emulator test (fake data) for DATABASE_RULES_CANDIDATE_NOEMAIL.json: nobody can put an email or
// birth date on the shared account record, and normal saves, deletion and admin work still go through.
// Run: node scripts/local-test/rules-candidate-noemail.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9327,NS='demo-noemail';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate no-email rules test (emulator jar not found)'); process.exit(0); }
const rules=JSON.parse(fs.readFileSync(path.join(__dirname,'../../DATABASE_RULES_CANDIDATE_NOEMAIL.json'),'utf8'));
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(m,p,b,a)=>{const r=await req(m,p,b,a);return r.status>=200&&r.status<300};
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
await req('PUT','/.settings/rules.json',rules,'owner');
const A=jwt(1111), OWN=jwt(2015);
const writes=async(m,p,b,who,want,label)=>{ await req('DELETE','/.json',undefined,'owner');
  await req('PUT','/users/1111.json',{number:1111,name:'A'},'owner');
  await req('PUT','/users/2222.json',{number:2222,name:'B',email:'old@example.invalid'},'owner');
  ok((await can(m,p,b,who))===want,label); };
await writes('PUT','/users/1111/email.json','a@example.invalid',A,false,'cannot add an email');
await writes('PUT','/users/1111/birthdate.json','2000-01-01',A,false,'cannot add a birth date');
await writes('PATCH','/users/1111.json',{name:'A2',email:'a@example.invalid'},A,false,'a whole save carrying an email is refused');
await writes('PUT','/users/3333.json',{number:3333,birthdate:'2000-01-01'},OWN,false,'not even the owner can create a record with a birth date');
await writes('PATCH','/users/1111.json',{name:'A2'},A,true,'a normal save works');
await writes('PATCH','/users/1111.json',{name:'Deleted',email:'',birthdate:'',pwd:''},A,true,'account deletion (blank values) works');
await writes('PATCH','/users/2222.json',{name:'B2',email:'old@example.invalid'},jwt(2222),true,'an old record can still be saved unchanged');
await writes('PUT','/users/2222/email.json','new@example.invalid',jwt(2222),false,'but its email cannot be changed');
await writes('DELETE','/users/2222/email.json',undefined,jwt(2222),true,'and it can be removed');
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
