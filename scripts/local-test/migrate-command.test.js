// Testing tab command box: `migrate dry` counts only; copy, strip and restore ask first; owner only.
// Run: node scripts/local-test/migrate-command.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const out={}; const run=async line=>{ const el=document.createElement('pre'); await _runTestCommand(line,el); return el.textContent; };
  const calls=[]; window._parentWorker=async(route,b)=>{ if(route==='admin/devkey') return {ok:true,status:200,data:{}}; calls.push(b.mode); return b.mode==='copy'?{ok:true,status:200,data:{ok:true,mode:'copy',changed:25,failed:0}}:{ok:true,status:200,data:{ok:true,mode:'dry',accounts:13,withEmail:12,withBirthdate:13,missing:calls.includes('copy')?0:12,conflicts:[],noBday:0}}; };
  out.notOwner=await run('migrate dry'); out.callsNotOwner=calls.length;
  me.number=ADMIN_NUMBER;
  out.help=await run('help'); out.bad=await run('migrate nonsense'); out.none=await run('migrate');
  out.dry=await run('migrate dry'); out.afterDry=calls.slice();
  window.confirm=()=>false; out.declined=await run('migrate copy'); out.afterDecline=calls.slice();
  window.confirm=()=>true; out.copy=await run('migrate copy'); out.afterCopy=calls.slice();
  const c2=[]; window._parentWorker=async(route,b)=>{ if(route==='admin/devkey') return {ok:true,status:200,data:{}}; c2.push(b.mode); if(b.mode==='strip') return {ok:true,status:200,data:{ok:true,mode:'strip',changed:25,failed:0}}; if(b.mode==='restore') return {ok:true,status:200,data:{ok:true,mode:'restore',changed:25,failed:0}}; return {ok:true,status:200,data:{ok:true,mode:'dry',accounts:13,withEmail:0,withBirthdate:0,missing:0,conflicts:[],noBday:0}}; };
  window.confirm=()=>false; out.stripNo=await run('migrate strip'); out.c2no=c2.slice();
  window.confirm=()=>true; out.strip=await run('migrate strip'); out.c2strip=c2.slice();
  out.restore=await run('migrate restore');
  window._parentWorker=async(route,b)=>b.mode==='strip'?{ok:false,status:409,error:'Not safe yet',data:{error:'Not safe yet',missing:3,conflicts:[]}}:{ok:true,status:200,data:{ok:true}};
  out.unsafe=await run('migrate strip');
  window._parentWorker=async()=>({ok:false,status:403,error:'Owner only'}); out.refused=await run('migrate dry');
  return out;
});
ok(/Owner only/.test(r.notOwner)&&r.callsNotOwner===0,'a non-owner is refused and nothing is sent');
ok(/migrate/.test(r.help),'help lists the migrate command');
ok(/Use: migrate dry/.test(r.bad)&&/Use: migrate dry/.test(r.none),'an unknown mode and a bare "migrate" show the usage line');
ok(r.c2no.length===0&&/Nothing was changed/.test(r.stripNo),'declining the strip confirmation sends nothing');
ok(r.c2strip.join()==='strip,dry'&&/Strip done: 25 changed, 0 failed/.test(r.strip),'migrate strip runs strip, then a dry check');
ok(/Restore done: 25 changed/.test(r.restore),'migrate restore runs restore');
ok(/Not safe yet: 3 still to copy/.test(r.unsafe)&&/Nothing was changed/.test(r.unsafe),'a refused strip (409) says nothing was changed');
ok(r.afterDry.join()==='dry'&&/Accounts: 13/.test(r.dry)&&/Still to copy: 12/.test(r.dry),'migrate dry asks for a dry run only and shows counts');
ok(r.afterDecline.join()==='dry'&&/Nothing was changed/.test(r.declined),'declining the confirmation sends nothing');
ok(r.afterCopy.join()==='dry,copy,dry'&&/25 written, 0 failed/.test(r.copy)&&/Still to copy: 0/.test(r.copy),'migrate copy runs copy, then a dry check, and shows the new counts');
ok(/Could not run: Owner only/.test(r.refused),'a refusal from the Worker is shown');
ok(!/@|\d{4}-\d{2}-\d{2}/.test(r.dry+r.copy),'no email or date is ever shown');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
