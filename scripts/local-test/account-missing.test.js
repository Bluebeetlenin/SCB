// A device with a saved login but no account record must be signed out with a message, not left
// "queued" forever. A failed read (offline) must never sign anyone out.
// Run: node scripts/local-test/account-missing.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={};
  const others=[{number:1111,name:'A'},{number:2222,name:'B'}];
  await fbdb.ref('users/22222').set({prefs:{theme:'dark'}});
  out.stub=await scbAccountMissing(22222,others);
  out.none=await scbAccountMissing(33333,others);
  await fbdb.ref('users/44444').set({number:44444,name:'Real'});
  out.real=await scbAccountMissing(44444,others);
  out.emptyList=await scbAccountMissing(33333,[]);
  const orig=fbdb.ref.bind(fbdb);
  fbdb.ref=()=>({get:()=>Promise.reject(new Error('offline'))});
  out.offline=await scbAccountMissing(33333,others);
  fbdb.ref=orig;
  return out;
});
ok(r.stub===true,'a record with only prefs counts as missing');
ok(r.none===true,'no record counts as missing');
ok(r.real===false,'a real account is kept');
ok(r.emptyList===false,'an account list that did not load never signs anyone out');
ok(r.offline===false,'a failed read never signs anyone out');
const src=require('fs').readFileSync(__dirname+'/../../js/auth/login.js','utf8');
ok(/scbAccountMissing\(me\.number,_us\)\)\{\s*forceLocalLogout\(/.test(src),'launch() signs the device out when the account is missing');
const data=require('fs').readFileSync(__dirname+'/../../js/core/data.js','utf8');
ok(!/scbAccountMissing\(me\.number/.test(data),'registerOrUpdate never signs out: sign-up creates the record through it');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
