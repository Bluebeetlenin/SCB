// Removing a member changes the group's key. The people who stay must still be able
// to read what was sent before, and a device holding the old key must move to the new one.
// Run: node scripts/local-test/group-history.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const users=await getUsers();
  for(const n of [2222,3333]){
    const kp=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey']);
    users.find(u=>u.number===n).pubkey=JSON.stringify(await crypto.subtle.exportKey('jwk',kp.publicKey));
  }
  await getConvos();
  const c=convosCache.find(x=>x.key==='grp_one');
  c.wrappedKeys=(await makeGroupKeyBundle([1111,2222,3333])).wrapped;
  const b64=async k=>_b64(await _exportRawAesKey(k));
  const first=await getGroupAesKey(c);
  const say=async(id,key,text)=>({id,from:1111,time:Date.now(),ctext:await aesEnc(key,text)});
  c.messages=[await say('h1',first,'before the first removal')];
  c.messages[0].replyTo={id:'h0',from:1111,cq:await aesEnc(first,JSON.stringify({snippet:'quoted'}))};
  const old={key:'grp_one',wrappedKeys:JSON.parse(JSON.stringify(c.wrappedKeys))};
  await _removeMemberFromConv(c,3333);
  const second=await getGroupAesKey(c);
  c.messages.push(await say('h2',second,'between removals'));
  await _removeMemberFromConv(c,2222);
  c.messages.push(await say('h3',await getGroupAesKey(c),'after both'));
  await saveConvos(); await getConvos();
  const saved=convosCache.find(x=>x.key==='grp_one');
  delete _groupAesCache.grp_one; ['h1','h2','h3'].forEach(id=>delete _decCache[id]);
  await decryptConvoMessages(saved);
  const out={texts:['h1','h2','h3'].map(id=>_decCache[id]&&_decCache[id].text),
    quote:_decCache.h1&&_decCache.h1.quote&&_decCache.h1.quote.snippet,
    copies:[saved.wrappedKeys,...(saved.pastKeys||[])].map(x=>Object.keys(x).join())};
  // a device that opened the group before those removals, then receives the new record
  delete _groupAesCache.grp_one;
  await getGroupAesKey(old);
  out.moved=(await b64(await getGroupAesKey(saved)))!==(await b64(first));
  return out;
});
ok(r.texts.join('|')==='before the first removal|between removals|after both','everything is still readable after two removals: '+r.texts.join('|'));
ok(r.quote==='quoted','an older quoted reply opens too');
ok(r.copies.every(x=>x==='1111'),'no key copy is kept for anyone removed: '+r.copies.join(' / '));
ok(r.moved,'a device holding the old key moves to the new one');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
