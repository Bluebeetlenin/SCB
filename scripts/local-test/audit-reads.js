const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
(async()=>{const b=await chromium.launch(),p=await b.newPage(),errs=[];
p.on('pageerror',e=>errs.push(e.message));
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2500);
const out=await p.evaluate(async()=>{
  __fake.seed({
    'users/1111':{number:1111,name:'Alice',email:'alice@x.com',totpSecret:'ALICESECRET',googleSub:'g-alice',parentEmail:'p@x.com'},
    'users/2222':{number:2222,name:'Bob',email:'bob@x.com',totpSecret:'BOBSECRET',googleSub:'g-bob'},
    'users/3333':{number:3333,name:'Carol',email:'carol@x.com',totpSecret:'CAROLSECRET',googleSub:'g-carol'},
    'conversations/dm_1111_2222':{key:'dm_1111_2222',type:'dm',participants:[1111,2222],memberSet:{1111:true,2222:true},messages:{m1:{sender:1111,text:'enc:hi',time:1}}},
    'conversations/dm_2222_3333':{key:'dm_2222_3333',type:'dm',participants:[2222,3333],memberSet:{2222:true,3333:true},messages:{m1:{sender:2222,text:'enc:secret',time:1}}}});
  // sign in as Alice (1111) with a custom-token-like session
  const tok='x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y';
  await firebase.auth().signInWithCustomToken(tok);
  __fake.reset();
  const users=await getUsers(); const convos=await getConvos();
  return {reads:__fake.log.map(x=>x.op+' '+x.path),
    usersSeenByAlice:users.map(u=>u.number+':'+(u.totpSecret?'HAS_TOTP_SECRET':'-')),
    convosSeenByAlice:convos.map(c=>c.key)};
});
console.log(JSON.stringify(out,null,1)); console.log('errors:',[...new Set(errs)].slice(0,5)); await b.close();})();
