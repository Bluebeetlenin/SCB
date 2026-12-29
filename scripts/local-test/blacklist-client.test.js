// Tests how the app checks the underage blacklist. Run: node scripts/local-test/blacklist-client.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), p=await b.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
ok(errs.length===0,'the app loads with no errors'+(errs.length?': '+errs[0]:''));
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u1',claims:{number:'1'}}))+'.y'); });
const run=(reply,seed)=>p.evaluate(async([reply,seed])=>{
  localStorage.removeItem('cc_age_blocked'); __fake.reset(); delete __fake.db.blacklist; __fake.seed(seed||{});
  window.__calls=[]; const real=window.fetch;
  window.fetch=async(url,init)=>{ const u=String(url);
    if(u.includes('blacklist-check')||u.includes('blacklist-add')){ __calls.push({path:u.split('/').pop(),body:JSON.parse(init.body)}); if(reply==='down') throw new Error('net'); return new Response(JSON.stringify(reply.body),{status:reply.status}); }
    if(u.includes('ipify')) return new Response('{"ip":"203.0.113.5"}',{status:200});
    return real(url,init); };
  const blocked=await isDeviceOrIPBlacklisted();
  return {blocked,calls:__calls.map(c=>c.path),sentBody:__calls[0]&&Object.keys(__calls[0].body).join(),dbReads:__fake.log.filter(x=>x.op.startsWith('read')&&x.path.startsWith('/blacklist')).length,deviceId};
},[reply,seed]);

console.log('checking through the Worker');
let r=await run({status:200,body:{blocked:false}});
ok(r.blocked===false&&r.calls.join()==='blacklist-check','asks the Worker: not blocked');
ok(/^deviceId(,lang)?(,screen)?$/.test(r.sentBody)&&!/ip/i.test(r.sentBody),'sends the device id and a coarse browser clue, never the IP: '+r.sentBody);
ok(r.dbReads===0,'does not read the blacklist from the database');
r=await run({status:200,body:{blocked:true}});
ok(r.blocked===true&&await p.evaluate(()=>localStorage.getItem('cc_age_blocked')==='1'),'a blocked answer blocks the device and remembers it');

console.log('falling back when the Worker is unavailable');
r=await run('down',{blacklist:{x:{deviceId:'someone-else',ip:'203.0.113.5'}}});
ok(r.blocked===true&&r.dbReads>0,'Worker unreachable: reads the list directly and still catches a matching IP');
r=await run({status:404,body:{error:'Not Found'}});
ok(r.blocked===false&&r.dbReads>0,'an older Worker (404): falls back to the direct read');
r=await run({status:200,body:{weird:1}});
ok(r.dbReads>0,'an unexpected reply: falls back');

console.log('blocking a device');
await p.evaluate(()=>{ localStorage.removeItem('cc_age_blocked'); __fake.reset(); __fake.db.blacklist&&Object.keys(__fake.db.blacklist).forEach(k=>delete __fake.db.blacklist[k]); });
r=await p.evaluate(async()=>{ window.__calls=[]; const real=window.fetch; window.fetch=async(u,i)=>{ if(String(u).includes('blacklist-add')){ __calls.push(1); return new Response('{"ok":true}',{status:200}); } return real(u,i); }; await blockDeviceForAge(); return {calls:__calls.length,wrote:__fake.log.some(x=>x.op==='write'&&x.path.startsWith('/blacklist/')),flag:localStorage.getItem('cc_age_blocked')}; });
ok(r.calls===1&&!r.wrote&&r.flag==='1','Worker accepted: blocked locally, nothing written to the database directly');
r=await p.evaluate(async()=>{ const real=window.fetch; window.fetch=async(u,i)=>{ if(String(u).includes('blacklist-add')) throw new Error('net'); if(String(u).includes('ipify')) return new Response('{"ip":"203.0.113.9"}',{status:200}); return real(u,i); }; await blockDeviceForAge(); return __fake.log.some(x=>x.op==='write'&&x.path.startsWith('/blacklist/')); });
ok(r===true,'Worker unreachable: falls back to writing the entry directly');
console.log(failed?`\n${failed} FAILED`:'\nall passed'); await b.close(); process.exit(failed?1:0);
})();
