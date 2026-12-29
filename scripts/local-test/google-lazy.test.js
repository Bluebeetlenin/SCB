// Google's sign-in script is fetched after the page loads, once.
// Run: node scripts/local-test/google-lazy.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const html=require('fs').readFileSync(__dirname+'/../../SoCloudyBro.html','utf8');
ok(!/<script[^>]+gsi\/client/.test(html),'the page itself no longer asks for it');
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const n=await p.evaluate(()=>{ whenGoogleIdentityReady(()=>{}); whenGoogleIdentityReady(()=>{});
  return document.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]').length; });
ok(n===1,'it is added once: '+n);
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
