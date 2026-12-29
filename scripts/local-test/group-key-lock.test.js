// The creator's copy of a group key is locked, including in older groups.
// Run: node scripts/local-test/group-key-lock.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  window.saveConvos=async()=>{};
  const fresh=await makeGroupKeyBundle([me.number]);
  const raw=_b64(await _exportRawAesKey(fresh.groupKey)), mine=fresh.wrapped[me.number];
  const hidden=!!mine&&!JSON.stringify(mine).includes(raw)&&!mine.self;
  const open=async c=>{ delete _groupAesCache[c.key]; const k=await getGroupAesKey(c); return k?_b64(await _exportRawAesKey(k)):null; };
  const a={key:'grp_a',wrappedKeys:{[me.number]:mine}}, old={key:'grp_b',wrappedKeys:{[me.number]:{self:true,raw}}};
  const out={hidden,newReads:(await open(a))===raw,oldReads:(await open(old))===raw};
  const now=old.wrappedKeys[me.number];
  out.oldLocked=!now.self&&!JSON.stringify(now).includes(raw); out.stillReads=(await open(old))===raw;
  return out;
});
ok(r.hidden,'a new group stores no readable key'); ok(r.newReads,'its creator can still open it');
ok(r.oldReads&&r.oldLocked,'an older group is locked when used'); ok(r.stillReads,'and still opens');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
