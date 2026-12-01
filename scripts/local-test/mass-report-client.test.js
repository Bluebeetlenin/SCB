// Tests how the app does mass-report detection. Run: node scripts/local-test/mass-report-client.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
ok(errs.length===0,'the app loads with no errors'+(errs.length?': '+errs[0]:''));
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1',claims:{number:'1'}}))+'.y'); });
const run=(reply)=>p.evaluate(async reply=>{
  __fake.reset(); delete __fake.db.spam_flags; window.__calls=[]; const real=window.fetch;
  window.fetch=async(url,init)=>{ if(String(url).includes('mass-report-check')){ __calls.push(JSON.parse(init.body)); if(reply==='down') throw new Error('net'); return new Response(JSON.stringify(reply.body),{status:reply.status}); } return real(url,init); };
  const now=Date.now(); const three=[1,2,3].map(n=>({id:'r'+n,reportedNumber:5555,reportedName:'T',reporterNumber:n,time:now-1000}));
  await _checkMassReportSpike(5555,'T',three);
  return {calls:__calls,flags:Object.values(__fake.get('spam_flags')||{}),reads:__fake.log.filter(x=>x.op.startsWith('read')&&(x.path.startsWith('/reports')||x.path.startsWith('/spam_flags'))).length};
},reply);
console.log('through the Worker');
let r=await run({status:200,body:{flagged:true}});
ok(r.calls.length===1&&Object.keys(r.calls[0]).join()==='reportedNumber','sends only the reported number (no report data)');
ok(r.flags.length===0&&r.reads===0,'does nothing locally and reads no reports or flags');
r=await run({status:200,body:{flagged:false}});
ok(r.calls.length===1&&r.flags.length===0,'"not flagged" is accepted as the answer');
console.log('falling back');
r=await run('down'); ok(r.flags.length===1&&r.flags[0].type==='mass_reported','Worker unreachable: the old in-browser check still raises the flag');
r=await run({status:404,body:{error:'nf'}}); ok(r.flags.length===1,'an older Worker (404): falls back');
r=await run({status:200,body:{weird:1}}); ok(r.flags.length===1,'an unexpected reply: falls back');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
