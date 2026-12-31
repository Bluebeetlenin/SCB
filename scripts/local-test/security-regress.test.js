// Regression tests found by the full check: the login lockout never triggered, and a
// reply's quoted text was stored in plain text. Run: node scripts/local-test/security-regress.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);

// CryptoJS comes from a CDN the test server blocks, so use a reversible stand-in with the same 'v2:' shape.
await p.evaluate(()=>{ window.enc=s=>(!s||String(s).startsWith('v2:'))?s:'v2:'+btoa(unescape(encodeURIComponent(s))); window.dec=s=>(typeof s==='string'&&s.startsWith('v2:'))?decodeURIComponent(escape(atob(s.slice(3)))):s; });
console.log('login lockout');
await p.evaluate(async()=>{ const pwd=await hashPasswordV3('correct-horse-9'); __fake.seed({'users/1111':{number:1111,name:enc('Alice'),email:'a@x.com',pwd,birthdate:'1995-05-05'}}); usersCache=null; try{showLoginForm()}catch(e){} window.loginByNumber=false; });
const attempt=async pw=>{ await p.evaluate(pw=>{document.getElementById('login-email').value='a@x.com';document.getElementById('login-password').value=pw},pw); await p.evaluate(()=>submitLogin()); await p.waitForTimeout(700); return p.evaluate(()=>document.getElementById('login-error').textContent); };
const attempt2=async(id,pw)=>{ await p.evaluate(([id,pw])=>{document.getElementById('login-email').value=id;document.getElementById('login-password').value=pw},[id,pw]); await p.evaluate(()=>submitLogin()); await p.waitForTimeout(700); return p.evaluate(()=>document.getElementById('login-error').textContent); };
let t=''; for(let i=0;i<5;i++) t=await attempt('wrong-'+i);
ok(/(\d+) attempts? left|temporary lock|locked|too many/i.test(t),'5th wrong password: '+t.slice(0,80));
t=await attempt('correct-horse-9');
ok(/too many|try again in/i.test(t),'even the right password is refused while locked: '+t.slice(0,70));
ok(await p.evaluate(()=>!window.me||!me.number),'not logged in while locked');
const raw=await p.evaluate(()=>Object.keys(localStorage).filter(k=>/rate|login|attempt/i.test(k)).map(k=>JSON.parse(localStorage.getItem(k)||'{}')));
ok(raw.some(d=>d.count>=5&&d.until>Date.now()),'lock recorded for about 5 minutes');

console.log('login does not reveal which accounts exist');
await p.evaluate(()=>{ Object.keys(localStorage).filter(k=>/rate|login|attempt/i.test(k)).forEach(k=>localStorage.removeItem(k)); });
const unknown=await attempt2('nobody@x.com','whatever-1'); const known=await attempt2('a@x.com','wrong-x');
ok(!/not registered|no account/i.test(unknown),'unknown account: '+unknown.slice(0,70));
ok(unknown.replace(/\d+ attempts?/,'N attempts')===known.replace(/\d+ attempts?/,'N attempts'),'unknown and known accounts get the same message');

console.log('reply quote is not stored in plain text');
await p.evaluate(async()=>{ localStorage.removeItem('login_rl'); Object.keys(localStorage).filter(k=>/rate|attempt/i.test(k)).forEach(k=>localStorage.removeItem(k)); await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1111',claims:{number:'1111'}}))+'.y'); window.me={number:1111,name:'Alice',emailVerified:true,birthdate:'1995-05-05'}; window.showToast=()=>{};
  const n=Date.now(), pubkey=JSON.stringify(await crypto.subtle.exportKey('jwk',(await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey'])).publicKey)); __fake.seed({'users/2222':{number:2222,name:enc('Bob'),lastSeen:n,pubkey},'conversations/dm_1111_2222':{key:'dm_1111_2222',type:'dm',participants:[1111,2222],memberSet:{1111:true,2222:true},messages:{m0:{sender:2222,from:2222,text:enc('my secret plan'),time:n-5000,id:'m0'},m1:{sender:1111,from:1111,text:enc('hi bob'),time:n-4000,id:'m1'}}}});
  document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display=''; try{launched=false}catch(e){} await launch(); });
await p.waitForTimeout(2500);
await p.evaluate(()=>{ document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display=''; });
await p.evaluate(()=>{ document.querySelectorAll('.overlay.visible').forEach(o=>o.classList.remove('visible')); const c=contacts.find(x=>x&&Number(x.number)===2222); openChat(c); });
await p.waitForTimeout(1200);
await p.evaluate(()=>{ const c=convosCache.find(x=>x.key==='dm_1111_2222'); startReply(c.messages[0]); });
await p.fill('#msg-input','replying now'); await p.evaluate(()=>sendMsg()); await p.waitForTimeout(1000);
const stored=await p.evaluate(()=>JSON.stringify(__fake.get('conversations/dm_1111_2222/messages')));
ok(/"cq"/.test(stored),'the reply was stored with an encrypted quote');
ok(!/my secret plan/.test(stored),'the quoted text is not in the database in plain text');
ok(!/"name":"Bob"/.test(stored),'the quoted name is not in the database in plain text');
ok(await p.evaluate(()=>[...document.querySelectorAll('.msg-reply-quote')].some(e=>/my secret plan/.test(e.textContent)&&/Bob/.test(e.textContent))),'the quote still shows the right name and text on screen');
console.log('an old plain-text quote still displays');
await p.evaluate(()=>{ const c=convosCache.find(x=>x.key==='dm_1111_2222'); c.messages.push({id:'old1',from:1111,time:Date.now(),text:enc('legacy'),replyTo:{id:'m0',from:2222,name:'Bob',snippet:'plain old quote'}}); renderMessages(c.messages); });
await p.waitForTimeout(500);
ok(await p.evaluate(()=>[...document.querySelectorAll('.msg-reply-quote')].some(e=>/plain old quote/.test(e.textContent))),'legacy quote renders');
ok(errs.length===0,'no page errors '+errs.join(';'));
await b.close(); console.log(failed?failed+' FAILED':'all passed'); process.exit(failed?1:0);
})();
