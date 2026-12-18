// Testing tab command box: `migrate dry` counts only, `migrate copy` asks first, owner only, no strip command.
// Run: node scripts/local-test/migrate-command.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; const run=async line=>{ const el=document.createElement('pre'); await _runTestCommand(line,el); return el.textContent; };
  const calls=[]; window._parentWorker=async(route,b)=>{ calls.push(b.mode); return b.mode==='copy'?{ok:true,status:200,data:{ok:true,mode:'copy',changed:25,failed:0}}:{ok:true,status:200,data:{ok:true,mode:'dry',accounts:13,withEmail:12,withBirthdate:13,missing:calls.includes('copy')?0:12,conflicts:[],noBday:0}}; };
  out.notOwner=await run('migrate dry'); out.callsNotOwner=calls.length;
  me.number=ADMIN_NUMBER;
  out.help=await run('help'); out.bad=await run('migrate strip'); out.none=await run('migrate');
  out.dry=await run('migrate dry'); out.afterDry=calls.slice();
  window.confirm=()=>false; out.declined=await run('migrate copy'); out.afterDecline=calls.slice();
  window.confirm=()=>true; out.copy=await run('migrate copy'); out.afterCopy=calls.slice();
  window._parentWorker=async()=>({ok:false,status:403,error:'Owner only'}); out.refused=await run('migrate dry');
  return out;
});
ok(/Owner only/.test(r.notOwner)&&r.callsNotOwner===0,'a non-owner is refused and nothing is sent');
ok(/migrate/.test(r.help),'help lists the migrate command');
ok(/Use: migrate dry/.test(r.bad)&&/Use: migrate dry/.test(r.none),'strip, restore and a bare "migrate" are not accepted');
ok(r.afterDry.join()==='dry'&&/Accounts: 13/.test(r.dry)&&/Still to copy: 12/.test(r.dry),'migrate dry asks for a dry run only and shows counts');
ok(r.afterDecline.join()==='dry'&&/Nothing was changed/.test(r.declined),'declining the confirmation sends nothing');
ok(r.afterCopy.join()==='dry,copy,dry'&&/25 written, 0 failed/.test(r.copy)&&/Still to copy: 0/.test(r.copy),'migrate copy runs copy, then a dry check, and shows the new counts');
ok(/Could not run: Owner only/.test(r.refused),'a refusal from the Worker is shown');
ok(!/@|\d{4}-\d{2}-\d{2}/.test(r.dry+r.copy),'no email or date is ever shown');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
