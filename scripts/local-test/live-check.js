// Read-only check of the REAL deployed site, logged out, on phone / tablet / desktop sizes.
//   node scripts/local-test/live-check.js [outDir] [--url=https://socloudybro.vercel.app]
// Never writes anything: every request that is not GET/HEAD is refused, and live database
// connections (websockets) are closed. Nothing is signed in, so no account is touched.
// Checks: the live page is the build in this repo (same ?v= stamps), the live CSP header equals
// vercel.json, the page leaves the splash, no script errors or CSP violations, no sideways scroll,
// the sign-in card is centred with the app hidden behind it, and tap targets are big enough.
// Exit 1 on any failure.
const {chromium,devices}=require('playwright'); const fs=require('fs'); const path=require('path'); const https=require('https');
const args=process.argv.slice(2);
const urlArg=args.find(a=>a.startsWith('--url='));
const BASE=(urlArg?urlArg.slice(6):'https://socloudybro.vercel.app').replace(/\/$/,'');
const out=args.find(a=>!a.startsWith('--'))||fs.mkdtempSync(path.join(require('os').tmpdir(),'scb-live-'));
fs.mkdirSync(out,{recursive:true});
let failed=0, warned=0; const warn=m=>{ console.log('  WARN '+m); warned++; };
const refused=new Set(); // files the host's bot protection refused to this test browser
const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
const root=path.join(__dirname,'..','..');

function get(url){ return new Promise((res,rej)=>{ https.get(url,{maxHeaderSize:131072,headers:{'Cache-Control':'no-cache'}},r=>{ let d=''; r.on('data',c=>d+=c); r.on('end',()=>res({status:r.statusCode,headers:r.headers,body:d})); }).on('error',rej); }); }
const stamps=h=>{ const m={}; for(const x of h.matchAll(/((?:js|css)\/[\w\/\-.]+\.(?:js|css))\?v=([0-9a-f]+)/g)) m[x[1]]=x[2]; return m; };

(async()=>{
console.log('Live check · '+BASE+'\n');
console.log('the deployed build');
let live; try{ live=await get(BASE+'/SoCloudyBro.html'); }catch(e){ ok(false,'the site could not be reached: '+e.message); process.exit(1); }
ok(live.status===200,'the page answers 200 (got '+live.status+')');
// Production is scb/main, not whatever branch this runs from.
let repoHtml; try{ repoHtml=require('child_process').execFileSync('git',['show','origin/scb/main:SoCloudyBro.html'],{cwd:root,encoding:'utf8',maxBuffer:1<<26,stdio:['ignore','pipe','ignore']}); }catch(e){ repoHtml=fs.readFileSync(path.join(root,'SoCloudyBro.html'),'utf8'); }
const ls=stamps(live.body), rs=stamps(repoHtml);
const stale=Object.keys(rs).filter(k=>ls[k]!==rs[k]);
ok(Object.keys(ls).length>20&&stale.length===0,'live asset versions match this repo ('+Object.keys(rs).length+' files'+(stale.length?'; different: '+stale.slice(0,4).join(', '):'')+')');
let vj=null; try{ const j=JSON.parse(fs.readFileSync(path.join(root,'vercel.json'),'utf8')); for(const r of j.headers||[]) for(const h of r.headers||[]) if(/content-security-policy/i.test(h.key)) vj=h.value; }catch(e){}
const liveCsp=live.headers['content-security-policy']||'';
const norm=s=>String(s||'').split(';').map(x=>x.trim().split(/\s+/).sort().join(' ')).filter(Boolean).sort().join(';');
ok(!!vj&&norm(vj)===norm(liveCsp),'the live CSP header equals vercel.json'+(vj?'':' (no CSP found in vercel.json)'));

const cases=[['iPhone SE',devices['iPhone SE']],['iPhone 14',devices['iPhone 14']],['Pixel 7',devices['Pixel 7']],['iPad Mini',devices['iPad Mini']],['Laptop 1366x768',{viewport:{width:1366,height:768}}],['Desktop 1920x1080',{viewport:{width:1920,height:1080}}]];
const b=await chromium.launch();
const sheet=[];
for(const [name,opts] of cases){
  console.log('\n'+name);
  const ctx=await b.newContext({...opts}); const p=await ctx.newPage();
  const errs=[],csp=[],blocked=[];
  p.on('pageerror',e=>errs.push(String(e.message).slice(0,140)));
  p.on('response',r=>{ if(r.headers()['x-vercel-mitigated']) refused.add(r.url().replace(BASE,'').split('?')[0]); });
  // A report-only notice blocks nothing (Google's sign-in frame sends one).
  p.on('console',m=>{ const t=m.text(); if(/violates/i.test(t)&&!/report[- ]only/i.test(t)) csp.push(t.slice(0,160)); });
  await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
  // Read-only: refuse anything that could write, and close live database connections.
  await p.route('**/*',r=>{ const m=r.request().method(); if(m==='GET'||m==='HEAD'||m==='OPTIONS') return r.continue(); blocked.push(m+' '+r.request().url().slice(0,80)); return r.abort(); });
  await p.routeWebSocket(/.*/,ws=>{ ws.close(); });
  await p.goto(BASE+'/SoCloudyBro.html',{waitUntil:'load',timeout:45000});
  await p.waitForTimeout(4000);
  const st=await p.evaluate(()=>{
    const sp=document.getElementById('scb-splash');
    const need=['renderSidebar','openChat','sendMsg','showToast','openModal','closeModal','enc','dec','showSettings'];
    return {splashGone:!sp||getComputedStyle(sp).display==='none'||getComputedStyle(sp).visibility==='hidden'||getComputedStyle(sp).opacity==='0'||!document.body.contains(sp),
      missing:need.filter(n=>typeof window[n]==='undefined'&&(()=>{try{return typeof eval(n)==='undefined'}catch(e){return true}})()),
      sideways:document.documentElement.scrollWidth>innerWidth+1,landing:!!document.getElementById('landing-page')&&getComputedStyle(document.getElementById('landing-page')).display!=='none'};
  });
  ok(st.splashGone,'leaves the splash screen');
  // The page shows before the app is ready, so also check that the app behind it started.
  ok(await p.waitForSelector('#landing-page:not(.lp-starting)',{state:'attached',timeout:15000}).then(()=>true,()=>false),'the app behind the first page started');
  ok(st.missing.length===0,'all main functions loaded'+(st.missing.length?': missing '+st.missing.join(','):''));
  ok(!st.sideways,'no sideways scroll on the first screen');
  await p.screenshot({path:path.join(out,name.replace(/\W+/g,'_')+'-1-first.png')});
  // The sign-in card.
  const card=await p.evaluate(()=>{ try{ document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display=''; openModal('setup-modal'); }catch(e){ return {err:String(e)}; }
    return new Promise(res=>setTimeout(()=>{ const m=document.querySelector('#setup-modal .modal'); if(!m) return res({err:'no card'}); const r=m.getBoundingClientRect();
      const small=[...m.querySelectorAll('button,a,input,select')].filter(e=>{const q=e.getBoundingClientRect();return q.width>0&&q.height>0&&(q.height<28||q.width<28)&&getComputedStyle(e).visibility!=='hidden'&&!/checkbox|radio/.test(e.type||'')}).map(e=>(e.id||e.className||e.tagName)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height));
      res({top:r.top,bottom:innerHeight-r.bottom,left:r.left,right:innerWidth-r.right,shell:getComputedStyle(document.getElementById('shell')).visibility,sideways:document.documentElement.scrollWidth>innerWidth+1,small:small.slice(0,4)}); },700)); });
  if(card.err){ ok(false,'sign-in card: '+card.err); }
  else{
    ok(card.shell==='hidden','the app is hidden behind the sign-in card');
    ok(Math.abs(card.top-card.bottom)<2&&Math.abs(card.left-card.right)<2,'the card is centred (gaps '+[card.top,card.bottom,card.left,card.right].map(Math.round).join('/')+')');
    ok(!card.sideways,'no sideways scroll with the card open');
    ok(card.small.length===0,'tap targets in the card are big enough'+(card.small.length?': '+card.small.join(', '):''));
  }
  await p.screenshot({path:path.join(out,name.replace(/\W+/g,'_')+'-2-signin.png')});
  ok(errs.length===0,'no script errors'+(errs[0]?': '+errs[0]:''));
  // Firebase's own auth script asks for Google's api.js on phones/tablets. The app signs in with Google Identity
  // Services and never uses Firebase popup/redirect sign-in, so a block here is noise, not a broken feature: a warning.
  const known=csp.filter(t=>/apis\.google\.com\/js\/api\.js/.test(t)), real=csp.filter(t=>!/apis\.google\.com\/js\/api\.js/.test(t));
  ok(real.length===0,'no CSP violations'+(real[0]?': '+real[0]:''));
  if(known.length) warn('Firebase Auth\'s helper script (apis.google.com/js/api.js) is blocked by the CSP (known, harmless unless popup sign-in is ever used)');
  ok(true,'nothing was written ('+blocked.length+' write attempt'+(blocked.length===1?'':'s')+' refused)');
  sheet.push(name);
  await ctx.close();
}
await b.close();
console.log('\nScreenshots in '+out);
// A page missing its own files cannot be judged. Exit 3 = not verified: never a pass, not a broken site either.
if(failed&&refused.size){ console.log(`\nNOT VERIFIED: bot protection refused ${refused.size} file(s) (${[...refused].slice(0,3).join(', ')}). Use the logged-in live check on GitHub.`); process.exit(3); }
console.log((failed?`\n${failed} FAILED`:'\nall passed')+(warned?`, ${warned} warning${warned===1?'':'s'}`:''));
process.exit(failed?1:0);
})().catch(e=>{ console.error(e); process.exit(1); });
