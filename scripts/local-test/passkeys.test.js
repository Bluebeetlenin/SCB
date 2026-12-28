// Tests the private passkey list in the app. Run: node scripts/local-test/passkeys.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(num,flag,seed){
  const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000); p.errs=errs;
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  await p.evaluate(async([num,flag,seed])=>{
    __fake.seed(seed||{});
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u'+num,claims:{number:String(num)}}))+'.y');
    window.me={number:num,name:'U'+num,email:'u@x.com'}; _featureFlagsCache={private_passkeys:flag};
    window.__t=[]; window.showToast=(a,b2)=>__t.push(a+' | '+b2); window.__calls=[]; window.__reply={};
    window.__fin=0; window.__realFinish=finishLogin; window.finishLogin=async()=>{ window.__fin++; };
    const b64u=(str)=>_b64url(new TextEncoder().encode(str).buffer); window.__id=b64u;
    window.PublicKeyCredential=window.PublicKeyCredential||function(){};
    const real=window.fetch;
    window.fetch=async(url,init)=>{ const u=String(url);
      if(u.includes('/passkey-options')){ __calls.push({r:'options',body:JSON.parse(init.body)}); if(__reply.options==='down') throw new Error('net'); return new Response(JSON.stringify(__reply.options||{credentialIds:[]}),{status:200}); }
      if(u.includes('/passkey-challenge')) return new Response(JSON.stringify({challenge:'AAAA',challengeToken:'tok'}),{status:200});
      if(u.includes('hash-params')) return new Response('{}',{status:200});
      if(u.includes('/mint-token')){ __calls.push({r:'mint',body:JSON.parse(init.body)}); const m=__reply.mint||{status:401,body:{error:'x'}}; return new Response(JSON.stringify(m.body),{status:m.status}); }
      return real(url,init); };
    __fake.reset();
  },[num,flag,seed]);
  return p;
}
const spki=Array.from({length:8},(_,i)=>i);
// ---------- management ----------
const create=(p,id)=>p.evaluate(async id=>{
  Object.defineProperty(navigator,'credentials',{value:{create:async()=>({rawId:new TextEncoder().encode(id).buffer,response:{getPublicKey:()=>new Uint8Array([1,2,3,4]).buffer}}),get:navigator.credentials&&navigator.credentials.get},configurable:true});
  await registerPasskey(); return {pub:__fake.get('users/1111/passkeys'),priv:__fake.get('users_private/1111/passkeys'),cache:(usersCache.find(u=>u.number===1111)||{}).passkeys};
},id);
const entry=(id)=>({id,publicKeySpki:'AQIDBA==',name:'Phone',createdAt:1});
const baseSeed=(extra={})=>({'users/1111':{number:1111,name:'Alice',email:'a@x.com',...extra}});

console.log('adding and removing a passkey');
let p=await fresh(1111,false,baseSeed()); await p.evaluate(()=>getUsers()); let r=await create(p,'new1');
ok(Array.isArray(r.pub)&&r.pub.length===1&&!r.priv,'flag off: saved on the shared record (unchanged)');
p=await fresh(1111,true,baseSeed()); await p.evaluate(()=>getUsers()); r=await create(p,'new1');
ok(!r.pub&&Array.isArray(r.priv)&&r.priv.length===1,'flag on: saved in the owner-only area, nothing on the shared record');
ok(Array.isArray(r.cache)&&r.cache.length===1,'the Settings list sees it straight away');
p=await fresh(1111,true,baseSeed({passkeys:[entry('old1')]})); await p.evaluate(()=>getUsers()); r=await create(p,'new1');
ok(!r.pub&&r.priv.map(x=>x.id).join()==='old1,'+await p.evaluate(()=>_b64url(new TextEncoder().encode('new1').buffer)),'an older passkey still on the shared record is kept and moved along with the new one');
p=await fresh(1111,true,baseSeed()); await p.evaluate(()=>{ getUsers(); __fake.denyWrite.push(/^\/users_private\/1111/); }); r=await create(p,'new1');
ok(Array.isArray(r.pub)&&r.pub.length===1,'owner-only area refuses the write: the passkey is saved on the shared record instead (never lost)');
p=await fresh(1111,true,{...baseSeed(),'users_private/1111':{passkeys:[entry('a1'),entry('a2')]}}); await p.evaluate(()=>{ window.confirm=()=>true; });
r=await p.evaluate(async()=>{ await getUsers(); await removePasskey('a1'); return {priv:__fake.get('users_private/1111/passkeys')}; });
ok(r.priv.length===1&&r.priv[0].id==='a2','removing one passkey leaves the other');

// ---------- signing in ----------
const attempt=(p,{user,reply,assertId,mintReply,optionsReply})=>p.evaluate(async([user,reply,assertId,mintReply,optionsReply])=>{
  __calls.length=0; __fin=0; document.getElementById('login-error').textContent=''; _scbCodeSpentFor=null;
  __reply={options:optionsReply,mint:mintReply};
  window.__asked=null;
  Object.defineProperty(navigator,'credentials',{value:{get:async(o)=>{ __asked=o.publicKey.allowCredentials.map(c=>_b64url(c.id)); if(assertId==='cancel') return null; const raw=new TextEncoder().encode(assertId).buffer; return {rawId:raw,response:{clientDataJSON:new Uint8Array([1]).buffer,authenticatorData:new Uint8Array([2]).buffer,signature:new Uint8Array([3]).buffer}}; },create:async()=>null},configurable:true});
  window._verifyPasskeyAssertion=async()=>true;
  await _attemptPasskeyLogin(user,'v3$x',  'login-error');
  return {fin:__fin,err:document.getElementById('login-error').textContent,calls:__calls.map(c=>c.r),mint:__calls.find(c=>c.r==='mint'),opt:__calls.find(c=>c.r==='options'),asked:__asked,spent:_scbCodeSpentFor,proof:_loginPasskeyProof};
},[user,reply,assertId,mintReply,optionsReply]);
const tokenReply={status:200,body:{token:'x.'+Buffer.from(JSON.stringify({uid:'u1111',claims:{number:'1111'}})).toString('base64')+'.y'}};
const ID=async(p,str)=>p.evaluate(s=>_b64url(new TextEncoder().encode(s).buffer),str);

console.log('signing in: passkeys still on the shared record (unchanged)');
p=await fresh(1111,true,baseSeed()); let idA=await ID(p,'cred-A');
r=await attempt(p,{user:{number:1111,passkeys:[{id:idA,publicKeySpki:'AQIDBA=='}]},assertId:'cred-A'});
ok(r.fin===1&&!r.calls.includes('options')&&!r.calls.includes('mint'),'the list on the record is used, the Worker is not asked for options, and finishLogin does the one sign-in');
r=await attempt(p,{user:{number:1111,passkeys:[{id:idA,publicKeySpki:'AQIDBA=='}]},assertId:'cred-OTHER'});
ok(r.fin===0&&r.err,'a passkey that is not on the list is refused');

console.log('signing in: passkeys in the owner-only area');
p=await fresh(1111,true,baseSeed()); idA=await ID(p,'cred-A'); const idB=await ID(p,'cred-B');
r=await attempt(p,{user:{number:1111},assertId:'cred-A',optionsReply:{credentialIds:[idA,idB]},mintReply:tokenReply});
ok(r.opt&&r.opt.body.number===1111&&Object.keys(r.opt.body).join()==='number','asks the Worker for options with just the account number');
ok(r.asked.join()===[idA,idB].join(),'asks the device for exactly those credential ids');
ok(r.mint&&r.mint.body.passkeyAssertion&&r.mint.body.passkeyAssertion.credentialId===idA&&r.mint.body.number===1111,'sends the assertion to the Worker before anything else');
ok(r.fin===1&&r.spent==='1111','when the Worker accepts it, sign-in completes and the spent assertion is not sent again');
r=await attempt(p,{user:{number:1111},assertId:'cred-A',optionsReply:{credentialIds:[idA]},mintReply:{status:401,body:{error:'Invalid credentials'}}});
ok(r.fin===0&&r.err&&r.proof===null&&r.spent===null,'when the Worker refuses it, nobody is signed in and the assertion is dropped');
r=await attempt(p,{user:{number:1111},assertId:'cred-A',optionsReply:{credentialIds:[idA]},mintReply:{status:200,body:{}}});
ok(r.fin===0&&r.err,'a reply with no token is also a refusal');
r=await attempt(p,{user:{number:1111},assertId:'cred-ZZZ',optionsReply:{credentialIds:[idA]},mintReply:tokenReply});
ok(r.fin===0&&!r.calls.includes('mint')&&r.err,'a passkey that was not one of those offered is refused without even asking the Worker');
r=await attempt(p,{user:{number:1111},assertId:'cred-A',optionsReply:{credentialIds:[]},mintReply:tokenReply});
ok(r.fin===0&&r.asked===null&&/no passkeys/i.test(r.err),'no passkeys: says so and never asks the device');
r=await attempt(p,{user:{number:1111},assertId:'cred-A',optionsReply:'down',mintReply:tokenReply});
ok(r.fin===0&&r.asked===null&&r.err,'the Worker unreachable: refused, nothing breaks');
r=await attempt(p,{user:{number:1111,banned:true},assertId:'cred-A',optionsReply:{credentialIds:[idA]},mintReply:tokenReply});
ok(r.fin===0&&!r.calls.includes('mint'),'a suspended account is stopped before the Worker is asked to sign it in');
r=await attempt(p,{user:{number:1111},assertId:'cancel',optionsReply:{credentialIds:[idA]},mintReply:tokenReply});
ok(r.fin===0&&!r.calls.includes('mint'),'cancelling on the device does nothing');
p=await fresh(1111,false,baseSeed());
r=await attempt(p,{user:{number:1111},assertId:'cred-A',optionsReply:{credentialIds:[idA]},mintReply:tokenReply});
ok(r.fin===0&&!r.calls.includes('options'),'flag off and no passkeys on the record: "no passkeys" as before, the Worker is not asked');

console.log('the repeat sign-in is skipped once the Worker accepted it');
p=await fresh(1111,true,baseSeed());
const realFinish=(spent)=>p.evaluate(async spent=>{
  window.finishLogin=window.__realFinish;
  __reply={mint:{status:200,body:{token:'x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'}}};
  await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y');
  __calls.length=0; _loginRawPwd=null; _loginGoogleCredential=null; _loginPasskeyProof={credentialId:'c',challengeToken:'t'}; _scbCodeSpentFor=spent?'1111':null;
  try{ await finishLogin({number:1111,name:'A',email:'a@x.com'},'v3$x$y$z'); }catch(e){}
  return {mints:__calls.filter(c=>c.r==='mint').length,withPasskey:__calls.some(c=>c.r==='mint'&&c.body.passkeyAssertion)};
},spent);
let rf1=await realFinish(true), rf0=await realFinish(false);
ok(rf1.mints===0,'after the Worker accepted the assertion, finishLogin does not send it again');
ok(rf0.mints>=1&&rf0.withPasskey,'without that, finishLogin signs in with the passkey as before');

console.log('owner tool');
const toolSeed={...baseSeed({passkeys:[entry('p1')]}),'users/2222':{number:2222,name:'Bob',passkeys:[entry('p2')]},'users/3333':{number:3333,name:'Cy'},'users_private/2222':{passkeys:[entry('keep')]}};
p=await fresh(1111,false,toolSeed); await p.evaluate(()=>{ me.number=2015; window.confirm=()=>true; }); await p.evaluate(()=>adminMovePasskeys());
ok(await p.evaluate(()=>!!__fake.get('users/1111/passkeys')&&__t.some(x=>/Turn the flag/.test(x))),'refuses while the flag is off');
p=await fresh(1111,true,toolSeed); await p.evaluate(()=>{ me.number=2015; window.confirm=(m)=>{window.__m=m;return true;}; }); await p.evaluate(()=>adminMovePasskeys());
r=await p.evaluate(()=>({m:__m,a:__fake.get('users/1111/passkeys'),pa:__fake.get('users_private/1111/passkeys'),b:__fake.get('users/2222/passkeys'),pb:__fake.get('users_private/2222/passkeys'),c:__fake.get('users/3333/name'),n:__fake.get('users/1111/name')}));
ok(/2 accounts/.test(r.m)&&/Worker/.test(r.m),'the confirmation says how many and warns about the Worker: '+r.m.slice(0,60));
ok(r.a===null&&r.pa[0].id==='p1','1111: moved and removed from the shared record');
ok(r.b===null&&r.pb.length===1&&r.pb[0].id==='keep','2222: an existing private list is not overwritten');
ok(r.c==='Cy'&&r.n==='Alice','the rest of each record is untouched');
p=await fresh(1111,true,toolSeed); await p.evaluate(()=>{ window.confirm=()=>true; }); await p.evaluate(()=>adminMovePasskeys());
ok(await p.evaluate(()=>!!__fake.get('users/1111/passkeys')),'an ordinary user cannot run it');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
