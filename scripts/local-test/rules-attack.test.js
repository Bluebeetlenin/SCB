// Attack tests for the 'hardened' database rules (today's rules + every fix that needs no app change).
// Runs in the Firebase database emulator; no real data. Skips without Java/the jar.
// Every line is an attack that works against today's live rules (see DATABASE_RULES_PLAN.md) and must fail here,
// plus the app's real flows, which must keep working. Run: node scripts/local-test/rules-attack.test.js
const {spawn}=require('child_process'),fs=require('fs'),os=require('os'),path=require('path'),http=require('http');
const JAR=path.join(os.homedir(),'.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar'),PORT=9322,NS='demo-atk';
if(!fs.existsSync(JAR)){ console.log('SKIP rules attack test (emulator jar not found)'); process.exit(0); }
const rules=require('./rules-lib').buildRules('hardened');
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
const ATK=jwt(6666), ANON=jwt(0,'anonymous'), ADM=jwt(2015), U=jwt(1111), V=jwt(2222);
const seed=async()=>{await req('DELETE','/.json',undefined,'owner');
await req('PUT','/users/2222.json',{number:'2222',name:'Victim'},'owner');
await req('PUT','/users/1111.json',{number:'1111',name:'A'},'owner');
await req('PUT','/admin_site/audit_log/a1.json',{action:'ban'},'owner');
await req('PUT','/admin_site/reserved_numbers/5555.json',true,'owner');
await req('PUT','/admin_site/html.json','<html>',  'owner');
await req('PUT','/admin_site/version.json',3,'owner');
await req('PUT','/admin_site/note.json','n','owner');
await req('PUT','/admin_site/feature_flags/x.json',true,'owner');
await req('PUT','/calls/1111_2222.json',{from:'1111',to:'2222',status:'ringing',time:1},'owner');
await req('PUT','/notifications/2222/n1.json',{type:'x'},'owner');
await req('PUT','/feedback/1_2222.json',{text:'hi',from:2222},'owner');
await req('PUT','/errors/e1.json',{ts:1,code:'X'},'owner');
await req('PUT','/invites/C1.json',{convoId:'c2'},'owner');
await req('PUT','/presence/2222.json',{online:true},'owner');};
const no=async(name,p)=>{await seed();ok(!(await p()),name)};
const yes=async(name,p)=>{await seed();ok(await p(),name)};
console.log('closed: attacks');
await no('anonymous cannot read invites',()=>can('GET','/invites.json',undefined,ANON));
await no('anonymous cannot read the admin audit log',()=>can('GET','/admin_site/audit_log.json',undefined,ANON));
await no('anonymous cannot read the whole admin_site node',()=>can('GET','/admin_site.json',undefined,ANON));
await no('a signed-in user cannot read the audit log',()=>can('GET','/admin_site/audit_log.json',undefined,ATK));
await no('anonymous cannot read calls',()=>can('GET','/calls.json',undefined,ANON));
await no('anonymous cannot read presence or feedback',async()=>(await can('GET','/presence.json',undefined,ANON))||(await can('GET','/feedback.json',undefined,ANON)));
await no('a signed-in user cannot read feedback',()=>can('GET','/feedback.json',undefined,ATK));
await no('anonymous cannot read reports or spam flags',async()=>(await can('GET','/reports.json',undefined,ANON))||(await can('GET','/spam_flags.json',undefined,ANON)));
await no('anonymous cannot file a report',()=>can('PUT','/reports/z.json',{reporter:'1'},ANON));
await no('cannot forge a notification to someone',()=>can('PUT','/notifications/2222/spoof.json',{type:'x'},ATK));
await no('cannot start or overwrite a call between two other people',()=>can('PUT','/calls/1111_2222.json',{from:'1111',to:'2222'},ATK));
await no('cannot wipe all calls',()=>can('DELETE','/calls.json',undefined,ATK));
await no('cannot wipe all voice rooms / races / meetings',async()=>(await can('DELETE','/voice.json',undefined,ATK))||(await can('DELETE','/races.json',undefined,ATK))||(await can('DELETE','/syntax_meetings.json',undefined,ATK)));
await no('cannot wipe or overwrite feedback',async()=>(await can('DELETE','/feedback.json',undefined,ATK))||(await can('PUT','/feedback/1_2222.json',{text:'x'},ATK))||(await can('PUT','/feedback/1_2222.json',{text:'x'},V)));
await no('cannot post feedback in someone else\'s name',()=>can('PUT','/feedback/9_2222.json',{text:'x'},ATK));
await no('cannot post a 2 MB feedback',()=>can('PUT','/feedback/9_6666.json',{text:'x'.repeat(2e6)},ATK));
await no('cannot wipe or edit the error log',async()=>(await can('DELETE','/errors.json',undefined,ATK))||(await can('PUT','/errors/e1.json',{ts:2},ATK)));
await no('cannot overwrite an invite',()=>can('PUT','/invites/C1.json',{convoId:'x'},ATK));
await no('cannot wipe polls, pins, reactions, leaderboards, stats',async()=>{for(const n of ['polls','pin_messages','reactions','leaderboards','user_stats','read_receipts','presence']) if(await can('DELETE','/'+n+'.json',undefined,ATK)) return true; return false;});
await no('cannot publish site HTML',()=>can('PUT','/admin_site/html.json','<script>',ATK));
await no('cannot grant yourself admin',()=>can('PUT','/users/6666.json',{number:'6666',adminAccess:{level:'owner'}},ATK));
await no('cannot edit someone else\'s profile',()=>can('PUT','/users/2222/name.json','pwned',ATK));
console.log('open on purpose: the app needs these today');
await yes('the update banner reads version, html and note as any visitor',async()=>(await can('GET','/admin_site/version.json',undefined,ANON))&&(await can('GET','/admin_site/html.json',undefined,ANON))&&(await can('GET','/admin_site/note.json',undefined,ANON)));
await yes('feature flags and reserved numbers read (sign-up check)',async()=>(await can('GET','/admin_site/feature_flags.json',undefined,ANON))&&(await can('GET','/admin_site/reserved_numbers.json',undefined,ANON)));
await yes('users read for sign-up number check',()=>can('GET','/users.json',undefined,ANON));
console.log('app flows still work');
await yes('a brand-new under-age sign-up writes its device block (anonymous) but cannot edit an existing one',async()=>(await can('PUT','/blacklist/newdev.json',{deviceId:'n'},ANON))&&!(await can('PUT','/blacklist/newdev.json',{deviceId:'n',expiresAt:1},ANON)));
await yes('admin reads the whole admin_site node (Code tab) and the audit log',async()=>(await can('GET','/admin_site.json',undefined,ADM))&&(await can('GET','/admin_site/audit_log.json',undefined,ADM)));
await yes('admin publishes site HTML and pushes to the audit log',async()=>(await can('PATCH','/admin_site.json',{html:'<h>',version:4},ADM))&&(await can('POST','/admin_site/audit_log.json',{action:'x'},ADM)));
await yes('caller starts a call (pair key has their number)',()=>can('PUT','/calls/1111_3333.json',{from:'1111',to:'3333',status:'ringing',time:1},U));
await yes('callee answers (updates the call)',()=>can('PATCH','/calls/1111_2222.json',{status:'accepted'},V));
await yes('callee declines / caller cancels (remove)',async()=>(await can('DELETE','/calls/1111_2222.json',undefined,V))&&true);
await yes('everyone signed in watches calls for incoming rings',()=>can('GET','/calls.json',undefined,V));
await yes('a user sends feedback (their own number in the id)',()=>can('PUT','/feedback/1700_1111.json',{type:'bug',from:1111,text:'it broke',time:1,status:'new'},U));
await yes('admin reads, replies to and updates feedback',async()=>(await can('GET','/feedback.json',undefined,ADM))&&(await can('PATCH','/feedback/1_2222.json',{adminReply:'ok',status:'reviewed'},ADM)));
await yes('a user logs an error (push)',()=>can('POST','/errors.json',{ts:1,code:'E',message:'m',user:'1111'},U));
await yes('admin reads and clears the error log',async()=>(await can('GET','/errors.json?orderBy="ts"&limitToLast=5',undefined,ADM))&&(await can('DELETE','/errors.json',undefined,ADM)));
await yes('voice room, race progress and meeting writes work',async()=>(await can('PUT','/voice/c1_ch/participants/1111.json',true,U))&&(await can('PUT','/races/m1/progress/1111.json',50,U))&&(await can('PUT','/syntax_meetings/mm/participants/1111.json',true,U)));
await yes('a user files a report and a spam flag',async()=>(await can('POST','/reports.json',{reporter:'1111',at:1},U))&&(await can('POST','/spam_flags.json',{reporter:'1111',at:1},U)));
await yes('a user reads their own notifications; admin can send one',async()=>(await can('GET','/notifications/2222.json',undefined,V))&&(await can('PUT','/notifications/2222/n2.json',{type:'x'},ADM)));
const now=path.join(__dirname,'../../DATABASE_RULES_NOW.json');
ok(fs.existsSync(now)&&JSON.stringify(JSON.parse(fs.readFileSync(now,'utf8')))===JSON.stringify(rules),'DATABASE_RULES_NOW.json is up to date (node scripts/build-proposed-rules.js)');
}catch(e){console.log('  FAIL error: '+e.message);failed++}
finally{emu.kill()}
console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
