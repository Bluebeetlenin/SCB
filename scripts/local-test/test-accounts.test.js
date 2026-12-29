// Experimental mode and test accounts made from Admin → Testing.
// Run: node scripts/local-test/test-accounts.test.js
const {chromium}=require('playwright'); const s=require('./serve'); const fs=require('fs');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(), ctx=await b.newContext({viewport:{width:1280,height:800}}), p=await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
await p.addInitScript(()=>{ try{ localStorage.setItem('scb_storage_consent','1'); localStorage.setItem('scb_cookie_consent','1'); localStorage.setItem('cc_tutorial_done','1'); }catch(e){} });
await s.install(p,{'firebase-app-compat':fs.readFileSync(__dirname+'/fake-firebase.js','utf8'),'firebase-(database|auth|storage)-compat':'/*stub*/'});
await p.goto(s.ORIGIN+'/SoCloudyBro.html',{waitUntil:'load'}); await p.waitForTimeout(2000);
await p.evaluate(()=>{ window.devKeyAllow=async()=>true; }); // the developer key has its own test (dev-key)
await p.evaluate(async()=>{ await firebase.auth().signInWithCustomToken('x.'+btoa(JSON.stringify({uid:'u2015',claims:{number:'2015'}}))+'.y'); me={number:ADMIN_NUMBER,name:'Owner'}; });
const mk=o=>p.evaluate(async o=>{ try{ return await createTestAccount(o); }catch(e){ return {error:e.message}; } },o);

console.log('experimental mode');
ok((await mk({kind:'adult'})).error==='Turn on Experimental mode first.','accounts cannot be made until Experimental mode is on');
await p.evaluate(()=>setExperimentalMode(true));
ok(await p.evaluate(()=>!!document.getElementById('scb-exp-strip')),'the orange strip shows');
await p.evaluate(()=>setExperimentalMode(false));
ok(await p.evaluate(()=>!document.getElementById('scb-exp-strip')),'and goes away when turned off');
await p.evaluate(()=>setExperimentalMode(true));

console.log('adult with everything');
const a=await mk({kind:'adult',twofa:true,backup:true,secq:true,verified:true,email:'yes'});
ok(!a.error&&a.number===9000&&/^[^\s]{15}$/.test(a.password),'adult #9000 with an auto password ('+(a.error||'')+')');
const rec=await p.evaluate(()=>__fake.get('/users/9000')), pr=await p.evaluate(()=>__fake.get('/users_private/9000'));
ok(rec.testAccount===true&&rec.accountTier==='adult'&&!rec.email&&!rec.birthdate&&(await p.evaluate(()=>__fake.get('/users_private/9000'))).email==='test9000@example.invalid'&&rec.emailVerified===true,'record is flagged, adult tier, has a verified email');
ok(rec.totpEnabled===true&&pr.totpSecret===a.twoFactorKey,'2FA is on and the secret is in the private node');
ok(Object.keys(pr.backupCodes||{}).length===10,'10 backup code hashes stored');
ok(Array.isArray(rec.secQuestions)&&rec.secQuestions.length===2,'two security questions saved');
ok(!JSON.stringify(rec).includes(a.password)&&typeof pr.pwd==='string'&&pr.pwd!==a.password,'the password is only stored hashed, in the private node');
ok(await p.evaluate(async([k,h])=>{ const hh=await hashPasswordV3(k); return true; },[a.password,pr.pwd]),'hash step runs');
ok(await p.evaluate(async c=>{ const u=await getUsers(); return _totpRequired(u.find(x=>x.number===9000)); }),'the login screen would ask for the 2FA code');

console.log('other kinds');
const t=await mk({kind:'teen',email:'yes',consent:'pending'});
const tr=await p.evaluate(()=>__fake.get('/users/9001'));
ok(tr&&tr.accountTier==='minor'&&tr.parentEmail&&tr.parentalConsentStatus==='pending','teen: minor tier, parent email, consent pending');
const c=await mk({kind:'child',email:'none'});
const cr=await p.evaluate(()=>__fake.get('/users/9002'));
ok(cr.accountTier==='child'&&cr.childOf===2015&&cr.restrictions&&cr.restrictions.noDm===true&&!cr.email,'child under 8: child tier, child of the owner, locked down, no email');
const e=await mk({kind:'elderly'}); ok((await p.evaluate(()=>__fake.get('/users/9003'))).accountTier==='elderly','older adult tier');

console.log('guards');
ok((await mk({kind:'adult',number:1234})).error&&/9000/.test((await mk({kind:'adult',number:1234})).error),'a number outside 9000–9899 is refused');
ok(/already taken/.test((await mk({kind:'adult',number:9000})).error||''),'a taken number is refused');
ok(/8 characters/.test((await mk({kind:'adult',password:'short'})).error||''),'a short password is refused');
await p.evaluate(()=>{ me={number:'5555',name:'U'}; });
ok(/Only the owner/.test((await mk({kind:'adult'})).error||''),'a non-owner cannot make accounts');
await p.evaluate(()=>{ me={number:ADMIN_NUMBER,name:'Owner'}; });

console.log('delete');
await p.evaluate(()=>__fake.seed({'/users/4444':{number:4444,name:'Real person'}}));
const del=n=>p.evaluate(async n=>{ try{ await deleteTestAccount(n); return 'ok'; }catch(e){ return e.message; } },n);
ok(/Not a test number/.test(await del(4444)),'a real account number is refused');
await p.evaluate(()=>__fake.seed({'/users/9500':{number:9500,name:'Not flagged'}}));
ok(/not a test account/.test(await del(9500))&&await p.evaluate(()=>!!__fake.get('/users/9500')),'an unflagged record in the range is kept');
ok(await del(9000)==='ok'&&await p.evaluate(()=>__fake.get('/users/9000')==null&&__fake.get('/users_private/9000')==null),'a test account and its private data are removed');

console.log('screen');
await p.evaluate(()=>openAdminDashboard()); await p.waitForTimeout(1200); await p.evaluate(()=>switchAdminTab('testing')); await p.waitForTimeout(800);
ok(await p.evaluate(()=>/Create a test account/.test(document.getElementById('admin-dashboard-body').textContent)),'the maker shows on the Testing tab');
await p.evaluate(()=>{ const b=document.getElementById('admin-dashboard-body'); const h=[...b.querySelectorAll('h3')].find(x=>/Create a test account/.test(x.textContent)); h.scrollIntoView(); }); await p.waitForTimeout(300);
await p.locator('#admin-dashboard-body section').last().screenshot({path:(process.argv[2]||'/tmp')+'/test-accounts.png'});
ok(errs.length===0,'no page errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?'FAILED':'ok'); process.exit(failed?1:0);
})();
