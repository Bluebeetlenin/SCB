// Admin Panel help explains each tab, and a Tester only sees what a Tester can do.
// Run: node scripts/local-test/admin-help.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b);
const r=await p.evaluate(async()=>{
  const tabs=[...document.querySelectorAll('.admin-dash-tab')].map(e=>e.dataset.tab);
  const out={missing:tabs.filter(t=>!ADMIN_HELP[t]||ADMIN_HELP[t].words.some(w=>!ADMIN_WORDS[w]))};
  me.adminAccess={v:2,permissions:['testing_view','errors_view']};
  openModal('admin-dashboard-modal'); switchAdminTab('testing');
  const body=document.getElementById('admin-help-body');
  out.tabs=[...body.querySelectorAll('.admin-help-tabs button')].map(x=>x.textContent).join();
  out.testing=body.textContent;
  body.querySelector('.admin-help-tabs button').click();
  out.moved=body.textContent.startsWith('Problems the app has recorded');
  switchAdminTab('users');
  out.refused=document.getElementById('admin-help').hidden;
  me.adminAccess={v:2,permissions:['users_view']};
  switchAdminTab('users');
  out.viewer=body.textContent.includes('Open Record')&&!body.textContent.includes('Ban only');
  const box=document.getElementById('admin-help');
  out.inside=box.parentElement.id==='admin-dash-content'&&box.nextElementSibling.id==='admin-dashboard-body';
  out.open=box.open;
  box.querySelector('summary').click();
  await new Promise(r=>setTimeout(r,50));
  out.remembered=localStorage.getItem('scb_admin_help')==='closed';
  return out;
});
ok(!r.missing.length,'every tab has help, and every word is explained: '+r.missing.join());
ok(r.tabs==='Errors,Testing','a Tester is offered only their own tabs: '+r.tabs);
ok(/Pass, twice for Fail/.test(r.testing),'the Testing tab says how to mark a step');
ok(r.moved,'a tab button moves there and the help follows');
ok(r.refused,'no help for a tab you cannot open');
ok(r.viewer,'someone who can only view is not told how to ban');
ok(r.inside&&r.open,'the help sits at the top of the tab, already open');
ok(r.remembered,'folding it away is remembered');
const fr=await p.evaluate(async()=>{
  me.adminAccess={v:2,permissions:['testing_view']};
  await setLanguage('fr'); switchAdminTab('testing');
  await new Promise(r=>setTimeout(r,200));
  return document.getElementById('admin-help').textContent;
});
ok(/Ce que tu peux faire ici/.test(fr)&&!/What you can do here/.test(fr),'the help follows the chosen language');
ok(!errs.length,'no page errors: '+errs.join(' | '));
await b.close(); process.exit(failed?1:0);
})();
