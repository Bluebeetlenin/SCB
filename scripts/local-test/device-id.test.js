// Tests the sturdier device ID and the extra fields sent with a ban check.
// Run: node scripts/local-test/device-id.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const ctx=await b.newContext(); const p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
const open=async()=>{ await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'}); await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(1500); await p.evaluate(()=>_deviceIdReady); };
await open();
const id1=await p.evaluate(()=>deviceId);
ok(/^dev_/.test(id1),'a device id is made');
ok(await p.evaluate(id=>localStorage.getItem('cc_device_id')===id&&document.cookie.includes('cc_device_id='+id),id1),'it is saved in localStorage and a cookie');
ok(await p.evaluate(async id=>{ await new Promise(r=>setTimeout(r,200)); return await new Promise(res=>{ const rq=indexedDB.open('scb_device',1); rq.onsuccess=()=>{ const g=rq.result.transaction('kv').objectStore('kv').get('id'); g.onsuccess=()=>res(g.result===id); }; rq.onerror=()=>res(false); }); },id1),'and in IndexedDB');

console.log('restoring after a wipe');
await p.evaluate(()=>localStorage.removeItem('cc_device_id')); await p.reload({waitUntil:'load'}); await p.waitForTimeout(1500); await p.evaluate(()=>_deviceIdReady);
ok(await p.evaluate(id=>deviceId===id&&localStorage.getItem('cc_device_id')===id,id1),'localStorage cleared: the id comes back from the cookie');
await ctx.clearCookies(); await p.evaluate(()=>localStorage.removeItem('cc_device_id')); await p.reload({waitUntil:'load'}); await p.waitForTimeout(1500); await p.evaluate(()=>_deviceIdReady);
ok(await p.evaluate(id=>deviceId===id&&localStorage.getItem('cc_device_id')===id&&document.cookie.includes(id),id1),'localStorage and cookie cleared: the id comes back from IndexedDB and is re-saved');
await p.evaluate(()=>{ localStorage.clear(); indexedDB.deleteDatabase('scb_device'); }); await ctx.clearCookies(); await p.reload({waitUntil:'load'}); await p.waitForTimeout(1500); await p.evaluate(()=>_deviceIdReady);
const id2=await p.evaluate(()=>deviceId);
ok(/^dev_/.test(id2)&&id2!==id1,'everything cleared: a fresh id is made (nothing to restore)');

console.log('what the ban check sends');
const sent=await p.evaluate(async()=>{ const real=window.fetch; let body=null; window.fetch=async(u,i)=>{ if(String(u).includes('blacklist-check')){ body=JSON.parse(i.body); return new Response('{"blocked":false}',{status:200}); } return real(u,i); }; await isDeviceOrIPBlacklisted('Kid@Example.com'); window.fetch=real; return body; });
ok(sent&&sent.deviceId===id2&&sent.email==='kid@example.com'&&!!sent.lang&&/^\d+x\d+$/.test(sent.screen),'sends device id, lowercased email, language and screen size: '+JSON.stringify(sent));
ok(!('ip' in sent),'never sends an IP');
ok(errs.length===0,'no page errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
