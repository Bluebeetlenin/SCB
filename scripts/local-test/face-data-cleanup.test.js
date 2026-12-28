// Tests the owner's face-data cleanup tool. Run: node scripts/local-test/face-data-cleanup.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch();
async function fresh(num){
  const p=await b.newPage();
  await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
  await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
  await p.evaluate(async num=>{
    __fake.seed({
      'users/1111':{number:1111,name:'Alice',email:'a@x.com',faceDescriptor:[0.1,0.2],faceMfaEnabled:true,bio:'keep me'},
      'users/2222':{number:2222,name:'Bob',email:'b@x.com',bio:'no face data'},
      'users/3333':{number:3333,name:'Carol',email:'c@x.com',faceMfaEnabled:false},
      'users_private/1111':{faceDescriptor:[0.1,0.2],pwd:'v3$keep'},
      'users_private/2222':{pwd:'v3$keep2'} });
    await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u'+num,claims:{number:String(num)}}))+'.y');
    window.me={number:num,name:'U'+num}; window.__toasts=[]; const st=window.showToast; window.showToast=(a,b2)=>{__toasts.push(a+' | '+b2); };
    __fake.reset();
  },num);
  return p;
}
console.log('as the owner (2015)');
let p=await fresh(2015);
await p.evaluate(()=>{ window.confirm=()=>false; });
await p.evaluate(()=>adminRemoveFaceData());
ok(await p.evaluate(()=>!!__fake.get('users/1111/faceDescriptor')),'if you decline the confirmation, nothing is removed');
await p.evaluate(()=>{ window.confirm=(m)=>{ window.__msg=m; return true; }; });
await p.evaluate(()=>adminRemoveFaceData());
ok(await p.evaluate(()=>/2 accounts/.test(__msg)),'the confirmation says how many accounts: '+await p.evaluate(()=>__msg));
const after=await p.evaluate(()=>({a:__fake.get('users/1111'),b:__fake.get('users/2222'),c:__fake.get('users/3333'),pa:__fake.get('users_private/1111'),pb:__fake.get('users_private/2222'),t:__toasts}));
ok(!after.a.faceDescriptor&&after.a.faceMfaEnabled===undefined,'Alice\'s face data is gone from her record');
ok(after.a.bio==='keep me'&&after.a.email==='a@x.com'&&after.a.name==='Alice','the rest of her record is untouched');
ok(after.c.faceMfaEnabled===undefined&&after.c.name==='Carol','Carol\'s leftover flag is gone');
ok(after.b.bio==='no face data'&&after.b.name==='Bob','an account with no face data is untouched');
ok(!after.pa.faceDescriptor&&after.pa.pwd==='v3$keep','the private face copy is gone, the private password is kept');
ok(after.pb.pwd==='v3$keep2','another account\'s private data is untouched');
ok(after.t.some(x=>/Face data removed/.test(x)),'it reports what it did');
await p.evaluate(()=>{ __toasts.length=0; });
await p.evaluate(()=>adminRemoveFaceData());
ok(await p.evaluate(()=>__toasts.some(x=>/No face data found/.test(x))),'running it again finds nothing and says so');

console.log('as someone else');
p=await fresh(1111);
await p.evaluate(()=>{ window.confirm=()=>true; });
await p.evaluate(()=>adminRemoveFaceData());
ok(await p.evaluate(()=>!!__fake.get('users/1111/faceDescriptor')&&!!__fake.get('users/3333')),'an ordinary user cannot run it');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
