// A parent's restriction switch writes only that switch (the database refuses a parent saving the
// child's whole record), and a switch that could not be saved goes back to how it was.
// Run: node scripts/local-test/parent-restrictions.test.js
const {chromium}=require('playwright'); const {openApp}=require('./app-helper');
let failed=0; const ok=(c,m)=>{console.log((c?'  PASS ':'  FAIL ')+m); if(!c)failed++;};
(async()=>{
const b=await chromium.launch(); const {p,errs}=await openApp(b,{seed:{
  'users/5301':{number:5301,name:'Kid',childOf:1111,restrictions:{noDm:true,noCalls:true}}
}});
const r=await p.evaluate(async()=>{
  const out={writes:[]}; const wait=()=>new Promise(r=>setTimeout(r,500));
  openModal('scb-child-modal'); await renderManagedAccounts(); await wait();
  const box=()=>document.querySelector('#scb-managed-list input[data-num="5301"][data-flag="noDm"]');
  const real=fbdb.ref.bind(fbdb); let fail=false;
  fbdb.ref=path=>{ const rf=real(path); if(!path){ const u=rf.update.bind(rf); rf.update=v=>{ out.writes.push(...Object.keys(v)); return u(v); }; }
    else if(String(path).startsWith('users/5301')){ const s=rf.set.bind(rf); rf.set=async v=>{ out.writes.push(String(path)); if(fail) throw new Error('PERMISSION_DENIED'); return s(v); }; } return rf; };
  box().click(); await wait();
  out.saved=(await real('users/5301/restrictions').get()).val(); out.shown=box().checked;
  fail=true; box().click(); await wait();
  out.shownAfterFail=box().checked; out.savedAfterFail=(await real('users/5301/restrictions/noDm').get()).val();
  fbdb.ref=real; return out;
});
ok(r.writes.filter(w=>w.startsWith('users/5301')).every(w=>w==='users/5301/restrictions/noDm'),'only the one switch is written, never the whole child record');
ok(r.saved.noDm===false&&r.saved.noCalls===true&&r.shown===false,'turning a restriction off saves it and leaves the others');
ok(r.shownAfterFail===false&&r.savedAfterFail===false,'a change that fails to save goes back to how it was');
ok(errs.length===0,'no script errors'+(errs.length?': '+errs[0]:''));
await b.close(); console.log(failed?`\n${failed} FAILED`:'\nall passed'); process.exit(failed?1:0);
})();
