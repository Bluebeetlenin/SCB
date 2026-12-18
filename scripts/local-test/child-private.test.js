// Step 3 of EMAIL_DOB_PLAN.md: a child profile made by a parent keeps its birth date out of the public record
// (the Worker stores it privately); if the Worker call fails the date is kept on the record so nothing is lost.
// Run: node scripts/local-test/child-private.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; me.birthdate='1980-01-01'; me.accountTier='adult';
  window.parentIsAgeVerified=()=>true;
  const fill=n=>{ for(const [id,v] of [['scb-child-name','Kid'],['scb-child-number',String(n)],['scb-child-password','longenough1'],['scb-child-birthdate','2015-06-09']]){ const e=document.getElementById(id); if(e) e.value=v; } };
  const calls=[];
  window._parentWorker=async(route,body)=>{ calls.push({route,body}); return {ok:true,status:200,data:{ok:true}}; };
  fill(5101); await createChildProfile(); await new Promise(r=>setTimeout(r,300));
  out.calls=calls; out.pub=(await fbdb.ref('users/5101').get()).val()||{};
  window._parentWorker=async()=>({ok:false,status:502});
  fill(5102); await createChildProfile(); await new Promise(r=>setTimeout(r,300));
  out.pub2=(await fbdb.ref('users/5102').get()).val()||{};
  return out;
});
ok(r.calls.length===1&&r.calls[0].route==='family/child-private'&&r.calls[0].body.childNumber===5101&&r.calls[0].body.birthdate==='2015-06-09','the birth date is sent to the Worker for private storage');
ok(r.pub.number===5101&&!r.pub.birthdate,'the public child record holds no birth date');
ok(r.pub.accountTier==='child'||!!r.pub.accountTier,'the public record still has the age group');
ok(r.pub2.birthdate==='2015-06-09','if the Worker call fails the date is kept so nothing is lost');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
