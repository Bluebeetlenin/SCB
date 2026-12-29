// Emulator test (no real data) for DATABASE_RULES_CANDIDATE_NOANON.json: a plain
// anonymous session (no sign-up at all) can no longer read conversations, calls,
// voice, races, syntax_meetings, feedback, invites, leaderboards, presence,
// user_stats, read_receipts or updates — closing the anonymous-read hole found
// Dec 21 2026. A real signed-up account's access to every one of those is
// unchanged. `users` and `admin_site` are deliberately NOT touched by this
// candidate (sign-up's number check and the site-update banner both need an
// anonymous read) and this test checks that's still true. Needs Java and the
// emulator jar.
// Run: node scripts/local-test/rules-candidate-noanon.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9327,NS='demo-noanon';
if(!fs.existsSync(JAR)){ console.log('SKIP candidate noanon rules test (emulator jar not found)'); process.exit(0); }
const root=path.join(__dirname,'../..');
const cand=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_NOANON.json'),'utf8'));
const pub=JSON.parse(fs.readFileSync(path.join(root,'DATABASE_RULES_CANDIDATE_READS.json'),'utf8'));
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt=(num,prov)=>b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'u'+num,sub:'u'+num,uid:'u'+num,number:String(num),firebase:{sign_in_provider:prov||'custom',identities:{}}})+'.';
const anonTok=b64({alg:'none',typ:'JWT'})+'.'+b64({iat:1,exp:9999999999,user_id:'anon1',sub:'anon1',uid:'anon1',firebase:{sign_in_provider:'anonymous',identities:{}}})+'.';
const req=(m,p,body,auth)=>new Promise((res,rej)=>{const r=http.request({host:'127.0.0.1',port:PORT,path:p+(p.includes('?')?'&':'?')+'ns='+NS+(auth&&auth!=='owner'?'&auth='+auth:''),method:m,headers:auth==='owner'?{Authorization:'Bearer owner'}:{}},x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>res({status:x.statusCode,body:d}));});r.on('error',rej);if(body!==undefined)r.write(JSON.stringify(body));r.end();});
const can=async(m,p,b,a)=>{const r=await req(m,p,b,a);return r.status>=200&&r.status<300};
const NODES=['conversations','calls','voice','races','syntax_meetings','feedback','invites','leaderboards','presence','user_stats','read_receipts','updates'];
(async()=>{
const emu=spawn('java',['-jar',JAR,'--host','127.0.0.1','--port',String(PORT)],{stdio:'ignore'});
try{
for(let i=0;i<40;i++){try{await req('GET','/.json',undefined,'owner');break}catch(e){await new Promise(r=>setTimeout(r,500))}}
const A=jwt(1111), ANON=anonTok;
const seed=async()=>{ await req('DELETE','/.json',undefined,'owner');
  await req('PUT','/users/1111.json',{number:'1111',name:'A'},'owner');
  for(const n of NODES) await req('PUT','/'+n+'/x.json',{seeded:true},'owner');
  await req('PUT','/admin_site/html.json','<html></html>','owner');
  await req('PUT','/admin_site/audit_log/a1.json',{by:2015},'owner'); };
for(const [label,rules] of [['candidate',cand],['published',pub]]){
  console.log(label+' rules');
  await req('PUT','/.settings/rules.json',rules,'owner'); await seed();
  const expectBlocked=label==='candidate';
  for(const n of NODES){
    const anonCan=await can('GET','/'+n+'.json',undefined,ANON);
    const userCan=await can('GET','/'+n+'.json',undefined,A);
    if(expectBlocked){
      ok(!anonCan,'an anonymous session cannot read '+n);
      ok(userCan,'a real signed-up user can still read '+n);
    } else {
      ok(anonCan,'(today) an anonymous session CAN read '+n);
    }
  }
  // Left alone on purpose, both candidate and published: sign-up and the
  // update banner both still need an anonymous read of these.
  ok(await can('GET','/users.json',undefined,ANON),'an anonymous session can still read users (sign-up\'s number check)');
  ok(await can('GET','/admin_site/html.json',undefined,ANON),'an anonymous session can still read admin_site/html (the update banner)');
}
}finally{ emu.kill(); }
console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
