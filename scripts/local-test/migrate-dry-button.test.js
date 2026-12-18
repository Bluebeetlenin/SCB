// Owner Tools "Run dry check": calls the Worker in dry mode only and shows numbers, never emails or dates.
// Run: node scripts/local-test/migrate-dry-button.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; me.number=ADMIN_NUMBER;
  let body=document.getElementById('admin-dashboard-body'); if(!body){ body=document.createElement('div'); body.id='admin-dashboard-body'; document.body.appendChild(body); }
  const calls=[]; window._parentWorker=async(route,b)=>{ calls.push({route,b}); return {ok:true,status:200,data:{ok:true,mode:'dry',accounts:12,withEmail:10,withBirthdate:9,missing:4,conflicts:[4444],noBday:3}}; };
  try{ renderAdminOwnerToolsTab(); }catch(e){ out.renderErr=String(e); }
  const btn=[...document.querySelectorAll('#scb-migrate-card button')].find(x=>/dry check/i.test(x.textContent));
  out.hasButton=!!btn; out.cards=document.querySelectorAll('#scb-migrate-card').length;
  if(btn){ btn.click(); await new Promise(r=>setTimeout(r,200)); }
  out.calls=calls; out.text=(document.getElementById('scb-migrate-out')||{}).textContent||'';
  window._parentWorker=async()=>({ok:false,status:403,error:'Owner only'}); btn.click(); await new Promise(r=>setTimeout(r,200));
  out.fail=(document.getElementById('scb-migrate-out')||{}).textContent||'';
  return out;
});
ok(r.hasButton&&r.cards===1,'the card with a "Run dry check" button is shown to the owner');
ok(r.calls.length===1&&r.calls[0].route==='migrate/email-dob'&&r.calls[0].b.mode==='dry','pressing it asks the Worker for a dry run and nothing else');
ok(/Accounts: 12/.test(r.text)&&/Still to copy: 4/.test(r.text)&&/Conflicts: 1 \(#4444\)/.test(r.text),'the counts and the conflict number are shown ('+r.text.replace(/\n/g,' | ')+')');
ok(/Could not run: Owner only/.test(r.fail),'a refusal is shown, not a silent failure');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
