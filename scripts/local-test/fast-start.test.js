// The landing page shows before the app behind it has loaded, and nothing on it jumps, breaks or is fetched too soon.
// Run: node scripts/local-test/fast-start.test.js
const {chromium}=require('playwright'),fs=require('fs'),path=require('path'); const s=require('./serve'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const root=path.join(__dirname,'../..'),fake=fs.readFileSync(__dirname+'/fake-firebase.js','utf8');
const html=fs.readFileSync(root+'/SoCloudyBro.html','utf8'),vercel=JSON.parse(fs.readFileSync(root+'/vercel.json','utf8'));
const seen=p=>p.evaluate(()=>{ const v=e=>!!e&&getComputedStyle(e).display!=='none'&&+getComputedStyle(e).opacity>.1;
  return {landing:v(document.getElementById('landing-page')),splash:v(document.getElementById('scb-splash')),shell:v(document.getElementById('shell')),cls:document.documentElement.className}; });
// A page whose app scripts wait until release() is called, like a slow phone.
async function slow(b,store={},context={}){
  const ctx=await b.newContext({viewport:{width:390,height:844},...context}),p=await ctx.newPage(),asked=[],errs=[]; let release; const gate=new Promise(r=>release=r);
  p.on('request',r=>asked.push(r.url())); p.on('pageerror',e=>errs.push(e.message));
  await p.addInitScript(o=>{ for(const k in o) localStorage.setItem(k,o[k]); window.__shift=0;
    new PerformanceObserver(l=>l.getEntries().forEach(e=>{ if(!e.hadRecentInput) window.__shift+=e.value; })).observe({type:'layout-shift',buffered:true}); },store);
  await s.install(p,{'firebase-app-compat':fake,'firebase-(database|auth)-compat':'/*stub*/'});
  await p.route('**/js/core/config.js*',async r=>{ await gate; await r.fallback(); });
  await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'commit'}); await p.waitForSelector('#lp-join-btn',{state:'attached'}); await p.waitForTimeout(700);
  return {p,ctx,asked,errs,release};
}
(async()=>{
  const b=await chromium.launch();
  { const {p,ctx,asked,errs,release}=await slow(b); let v=await seen(p);
    ok(v.landing&&!v.splash&&!v.shell,'a visitor sees the landing page while the app is still loading '+JSON.stringify(v));
    ok(!/guest|booting/.test(v.cls),'the start-up class is gone once the styles are in');
    ok(asked.some(u=>/hero-m(-light)?\.webp/.test(u)),'the background picture is asked for at once');
    ok(await p.evaluate(()=>[...document.querySelectorAll('link.scb-late')].length>8&&[...document.querySelectorAll('link.scb-late')].every(l=>l.media==='all')),'the other stylesheets are switched on');
    await p.click('#lp-signin-btn'); await p.waitForTimeout(200);
    ok(await p.getAttribute('#lp-signin-btn','aria-busy')==='true'&&(await seen(p)).landing,'an early press on Sign in waits and shows it is working');
    await p.click('#lp-getstarted-btn');
    ok(await p.getAttribute('#lp-signin-btn','aria-busy')===null,'only the last button pressed waits');
    await p.click('#lp-signin-btn'); release();
    await p.waitForFunction(()=>document.getElementById('setup-modal').classList.contains('visible'),null,{timeout:15000}).catch(()=>{});
    ok(await p.evaluate(()=>document.getElementById('setup-modal').classList.contains('visible')&&document.getElementById('login-view').offsetHeight>0&&!document.getElementById('lp-signin-btn').hasAttribute('aria-busy')),'the sign-in form opens by itself when the app is ready');
    await p.waitForTimeout(600); ok(!(await seen(p)).landing,'and the landing page does not come back over it');
    ok(!errs.length,'no page errors '+errs.join(' | ')); await ctx.close(); }
  { const {p,ctx,asked,errs,release}=await slow(b,{scb_storage_consent:'1',scb_cookie_consent:'1'}); release(); await p.waitForFunction(()=>typeof launched!=='undefined'&&!document.querySelector('.lp-starting'),null,{timeout:15000}); await p.waitForTimeout(800);
    const shift=await p.evaluate(()=>window.__shift); ok(shift<.02,'the page does not jump while loading ('+shift.toFixed(3)+')');
    ok(await p.evaluate(()=>new Promise(r=>{ gapi.load('gapi.iframes',{callback:()=>r(false),ontimeout:()=>r(true)}); })),'Firebase is told at once that Google\'s pop-up helper is not available');
    ok(!asked.some(u=>/accounts\.google|apis\.google|storage-compat/.test(u)),'nothing from Google sign-in or Firebase Storage is fetched for a visitor');
    await p.click('#lp-signin-btn'); await p.waitForTimeout(400);
    ok(asked.filter(u=>/accounts\.google\.com\/gsi\/client/.test(u)).length===1,'opening the sign-in form fetches Google sign-in once');
    ok(!errs.length,'no page errors '+errs.join(' | ')); await ctx.close(); }
  for(const [name,store,context] of [['someone signed in',{cc_me:'{"number":1111,"name":"Alice"}'}],['another language',{cc_language:'de'}],['a theme schedule',{cc_theme:'schedule'}],['a broken saved account',{cc_me:'{oops'}]]){
    const {p,ctx,release}=await slow(b,store,context),v=await seen(p); ok(v.splash&&!v.landing,name+' keeps the loading screen '+JSON.stringify(v)); release(); await ctx.close(); }
  { const {p,ctx,asked,release}=await slow(b,{cc_theme:'dark'},{colorScheme:'light'});
    ok(await p.evaluate(()=>document.documentElement.getAttribute('data-theme'))==='dark'&&!asked.some(u=>/hero-m-light\.webp/.test(u)),'a saved dark theme is used from the start'); release(); await ctx.close(); }
  { const {p,ctx,errs}=await openApp(b,{context:{serviceWorkers:'block'}});   // WebKit would ask the real network through it
    const n=await p.evaluate(()=>{ openAvatarEditor(false); return document.querySelectorAll('#avatar-presets .preset-av').length; });
    await p.waitForFunction(k=>document.querySelectorAll('#avatar-presets .preset-av').length>k+29,n,{timeout:5000}).catch(()=>{});
    const all=await p.evaluate(()=>document.querySelectorAll('#avatar-presets .preset-av').length); ok(n>5&&all>=n+30,'the picture picker opens at once and the drawings follow: '+n+' then '+all);
    ok(await p.evaluate(async()=>{ openAvatarEditor(false); openAvatarEditor(false); await new Promise(r=>setTimeout(r,300)); return document.querySelectorAll('#avatar-presets .preset-av').length; })===all,'opening it twice does not double them');
    ok(await p.evaluate(()=>loadScriptOnce('/js/none-such.js').then(()=>false,()=>loadScriptOnce('/js/none-such.js').then(()=>false,()=>true))),'a script that fails to load reports it and can be tried again');
    ok(!errs.length,'no page errors '+errs.join(' | ')); await ctx.close(); }
  await b.close();
  const auth=[...html.matchAll(/<link rel="stylesheet" href="\/css\/(\w[\w-]*)\.css[^>]*>/g)].filter(m=>!/scb-late/.test(m[0])).map(m=>m[1]).sort().join();
  ok(auth==='base,landing,overrides,utilities','only the landing page\'s own stylesheets hold up the first screen: '+auth);
  const rule=vercel.headers.find(h=>h.source==='/(js|css)/(.*)'); ok(rule&&rule.has[0].key==='v'&&/immutable/.test(rule.headers[0].value),'versioned files are kept by the browser between visits');
  process.exit(failed?1:0);
})();
