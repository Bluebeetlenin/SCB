// Sign-up asks the server whether a number is free; without that answer it still works.
// Run: node scripts/local-test/number-free.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p}=await openApp(b,{});
let mode='up';
await p.route(/\/number-free$/,async r=>{
  if(mode==='down') return r.fulfill({status:404,headers:{'Access-Control-Allow-Origin':'*'},body:'{}'});
  const {numbers}=r.request().postDataJSON();
  return r.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({ok:true,free:numbers.filter(n=>n!==5000&&n!==5001)})});
});
const check=async n=>{ await p.evaluate(n=>{ window.__reads=0; const g=window.__g||(window.__g=getUsers); getUsers=async()=>{window.__reads++; return g();}; checkNumberAvailability(n); },n); await p.waitForTimeout(1200);
  return p.evaluate(()=>({hint:document.getElementById('setup-number-hint').textContent,chips:[...document.querySelectorAll('#setup-number-suggestions button')].map(x=>x.textContent),reads:window.__reads})); };
let r=await check(5000);
ok(/already taken/.test(r.hint),'a taken number says so');
ok(r.chips.length===4&&!r.chips.includes('#5001'),'suggests four free numbers');
ok(r.reads===0,'without reading the account list');
r=await check(5100); ok(/is available/.test(r.hint),'a free number says so');
mode='down';
r=await check(2222); ok(/already taken/.test(r.hint)&&r.reads===1&&r.chips.length===4,'with no server answer it still checks, the old way');
await b.close(); console.log(failed?'\n'+failed+' FAILED':'\nall passed'); process.exit(failed?1:0);
})();
