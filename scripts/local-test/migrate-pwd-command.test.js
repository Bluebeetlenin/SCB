// Testing tab command box: `migrate pwd dry|copy|strip|restore` (PASSWORD_HASH_PLAN.md). Owner only, asks before it
// changes anything, a refused strip says nothing was changed, and no hash is ever shown.
// Run: node scripts/local-test/migrate-pwd-command.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; const run=async line=>{ const el=document.createElement('pre'); await _runTestCommand(line,el); return el.textContent; };
  const calls=[]; const dryData={ok:true,mode:'dry',accounts:13,withPublic:12,withPrivate:12,missing:0,differing:0,marked:12};
  window._parentWorker=async(route,b)=>{ if(route==='admin/devkey') return {ok:true,status:200,data:{}}; calls.push(route+':'+b.mode); if(b.mode==='dry') return {ok:true,status:200,data:dryData}; return {ok:true,status:200,data:{ok:true,mode:b.mode,changed:12,failed:0}}; };
  out.notOwner=await run('migrate pwd dry'); out.callsNotOwner=calls.length;
  me.number=ADMIN_NUMBER;
  out.bad=await run('migrate pwd nonsense'); out.none=await run('migrate pwd');
  out.dry=await run('migrate pwd dry'); out.afterDry=calls.slice(); calls.length=0;
  window.confirm=()=>false; out.declined=await run('migrate pwd strip'); out.afterDecline=calls.slice(); calls.length=0;
  window.confirm=()=>true; out.strip=await run('migrate pwd strip'); out.afterStrip=calls.slice(); calls.length=0;
  out.copy=await run('migrate pwd copy'); out.afterCopy=calls.slice(); calls.length=0;
  out.restore=await run('migrate pwd restore');
  window._parentWorker=async(route,b)=>b.mode==='strip'?{ok:false,status:409,error:'Not safe yet',data:{error:'Not safe yet',missing:2,differing:1}}:{ok:true,status:200,data:{ok:true}};
  out.unsafe=await run('migrate pwd strip');
  out.emailStill=await run('migrate nonsense');
  return out;
});
ok(/Owner only/.test(r.notOwner)&&r.callsNotOwner===0,'a non-owner is refused and nothing is sent');
ok(/Use: migrate pwd dry/.test(r.bad)&&/Use: migrate pwd dry/.test(r.none),'an unknown mode and a bare "migrate pwd" show the usage line');
ok(r.afterDry.join()==='migrate/pwd:dry'&&/Accounts: 13/.test(r.dry)&&/Still to copy: 0/.test(r.dry)&&/Different: 0/.test(r.dry),'migrate pwd dry asks for a dry run only and shows counts');
ok(r.afterDecline.length===0&&/Nothing was changed/.test(r.declined),'declining the strip confirmation sends nothing');
ok(r.afterStrip.join()==='migrate/pwd:strip,migrate/pwd:dry'&&/strip done: 12 changed, 0 failed/.test(r.strip),'migrate pwd strip runs strip, then a dry check');
ok(r.afterCopy.join()==='migrate/pwd:copy,migrate/pwd:dry'&&/copy done/.test(r.copy),'migrate pwd copy runs copy, then a dry check');
ok(/restore done: 12 changed/.test(r.restore),'migrate pwd restore runs restore');
ok(/Not safe yet: 2 still to copy, 1 different/.test(r.unsafe)&&/Nothing was changed/.test(r.unsafe),'a refused strip (409) says nothing was changed');
ok(/Use: migrate dry/.test(r.emailStill),'the email and birth date command still works as before');
ok(!/v3\$|[a-f0-9]{40}/i.test(r.dry+r.strip),'no hash is ever shown');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
