// Emulator test (fake data): visitors cannot list or read accounts, signed-in people can as before.
// Run: node scripts/local-test/rules-candidate-hidelist.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9347,NS='demo-hidelist';
if(!fs.existsSync(JAR)){ console.log('SKIP hidden account list rules test (emulator jar not found)'); process.exit(0); }
const load=n=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../DATABASE_RULES_CANDIDATE_'+n+'.json'),'utf8'));
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(claims,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64(Object.assign({iat:1,exp:9999999999,user_id:'u1',sub:'u1',uid:'u1',firebase:{sign_in_provider:prov,identities:{}}},claims))+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+'?ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}))});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(p,a)=>{const r=await req('GET',p,undefined,a);return r.status>=200&&r.status<300};
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
const ME=jwt({number:'1111'},'custom'), ANON=jwt({},'anonymous');
for(const n of ['HIDELIST','CONVOINDEX','CONVO']){
  console.log('--- '+n);
  await req('PUT','/.settings/rules.json',load(n),'owner');
  await req('PUT','/.json',{users:{1111:{number:1111,name:'a'},2222:{number:2222,name:'b'}}},'owner');
  ok(!(await can('/users.json',ANON)),'a visitor cannot list accounts');
  ok(!(await can('/users/2222.json',ANON)),'or read one by its number');
  ok(!(await can('/users.json')),'nor with no session at all');
  ok(await can('/users.json',ME),'a signed-in person can list accounts');
  ok(await can('/users/2222.json',ME),'and read one');
}
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
