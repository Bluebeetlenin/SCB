// Developer key: a 10 digit code an admin creates once, is shown once, and types before
// anything that deletes, edits or cannot be undone. The Worker keeps only a hash of it
// and checks it. Loaded last: it wraps the admin actions below.
const DEVKEY_ACTIONS=['adminDeleteUser','adminReleaseNumber','adminBan','adminUnban','adminShadowMute','adminShadowMuteForHours',
  'adminUnshadowMute','adminBanSet','adminBanLift','adminBanDefault','adminBanDestroyedAccount','adminDeleteGroup','adminVerify',
  'adminUnverify','submitAdminResetAccount','adminNuclearReset','adminCodePublish','adminCodeClearOverride','adminCleanFirebase',
  'adminMoveParentEmails','adminMoveDeviceHistory','adminMovePasskeys','adminRemoveFaceData','adminBackfillMemberSets',
  'adminMigrateReportsAndBlacklist','savePermissions','revokeAllPermissions','toggleFeatureFlag','resolveReport',
  'setFeedbackStatus','resolveSpamFlag','grantGlobalBadge','revokeGlobalBadge','scbReleaseLockdown',
  'scbStartLockdown','scbDownloadBackup','scbMigrateWrite',
  'scbClearErrorLog','deleteTestAccount'];
let _devKeyInside=0;

async function _devKeyCall(body){
  const r=await _parentWorker('admin/devkey',body);
  if(!r.ok) r.error=r.status===404&&!r.error?'The Worker does not have this yet. Deploy it first.':(r.error||'The Worker could not be reached.');
  return r;
}
function _devKeyBox(title,text){
  let o=document.getElementById('devkey-modal');
  if(!o){ o=document.createElement('div'); o.id='devkey-modal'; o.className='overlay'; document.body.appendChild(o); }
  o.textContent='';
  const box=document.createElement('div'); box.className='modal'; box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true');
  box.style.cssText='max-width:380px;padding:20px';
  const h=document.createElement('h3'); h.textContent=title; h.style.margin='0 0 6px';
  const p=document.createElement('p'); p.textContent=text; p.style.cssText='margin:0 0 12px;font-size:13px;color:var(--muted)';
  const body=document.createElement('div');
  const row=document.createElement('div'); row.style.cssText='display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px';
  box.append(h,p,body,row); o.appendChild(box);
  const add=(label,cls,fn)=>{ const b=document.createElement('button'); b.type='button'; b.className='btn '+cls; b.textContent=label; b.onclick=fn; row.appendChild(b); return b; };
  return { o, body, add };
}
// Resolves to the 10 digits, or null if the person backs out.
function devKeyAsk(why){
  return new Promise(resolve=>{
    const { o, body, add }=_devKeyBox('Developer key',why||'Type your 10 digit developer key to carry out this action.');
    const inp=document.createElement('input');
    inp.id='devkey-input'; inp.type='password'; inp.inputMode='numeric'; inp.autocomplete='off'; inp.maxLength=10;
    inp.setAttribute('aria-label','Developer key'); inp.style.cssText='width:100%;font-size:18px;letter-spacing:.2em;text-align:center';
    body.appendChild(inp);
    let done=false;
    const finish=v=>{ if(done) return; done=true; watch.disconnect(); closeModal('devkey-modal'); resolve(v); };
    const ok=()=>{ const v=inp.value.replace(/\D/g,''); if(v.length!==10){ showToast('10 digits','A developer key is 10 digits long.'); return; } finish(v); };
    add('Cancel','btn-ghost',()=>finish(null));
    add('Confirm','btn-danger',ok);
    inp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); ok(); } };
    openModal('devkey-modal'); inp.focus();
    // Escape and the backdrop close dialogs without going through the buttons.
    const watch=new MutationObserver(()=>{ if(!o.classList.contains('visible')) finish(null); });
    watch.observe(o,{attributes:true,attributeFilter:['class']});
  });
}
async function devKeyAllow(){
  const code=await devKeyAsk();
  if(!code) return false;
  const r=await _devKeyCall({action:'verify',code});
  if(!r.ok){ showToast('Not done',r.error); return false; }
  return true;
}
function _devKeyShow(code){
  const { body, add }=_devKeyBox('Your developer key','This is the only time it is shown. Save it now, somewhere private.');
  const out=document.createElement('div'); out.id='devkey-code'; out.textContent=code;
  out.style.cssText='font:700 26px monospace;letter-spacing:.15em;text-align:center;padding:14px;background:var(--surface2);border-radius:8px;user-select:all';
  body.appendChild(out);
  add('Copy','btn-ghost',()=>{ navigator.clipboard.writeText(code).then(()=>showToast('Copied','Paste it somewhere private.')).catch(()=>showToast('Could not copy','Select the code and copy it by hand.')); });
  add('Download .txt','btn-ghost',()=>{
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['SoCloudyBro developer key (account #'+me.number+')\n'+code+'\n'],{type:'text/plain'}));
    a.download='scb-developer-key.txt'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  });
  add('Done','btn-primary',()=>{ out.textContent=''; closeModal('devkey-modal'); });
  openModal('devkey-modal');
}
async function openDevKey(){
  if(!requirePermission('dev_key')) return;
  const s=await _devKeyCall({action:'status'});
  if(!s.ok){ showToast('Developer key',s.error); return; }
  const has=s.data.has;
  const { body, add }=_devKeyBox('Developer key',has?'You made a key on '+new Date(s.data.at).toLocaleDateString()+'. It cannot be shown again. A new one needs the old one and replaces it.'
    :'A 10 digit code, asked for before anything that deletes, edits or cannot be undone. It is shown once.');
  add('Close','btn-ghost',()=>closeModal('devkey-modal'));
  if(has&&me.number===ADMIN_NUMBER) add('Reset an admin\'s key','btn-ghost',async()=>{
    const number=Number(prompt('Account number of the admin whose key to remove')); if(!number) return;
    const code=await devKeyAsk(); if(!code) return;
    const r=await _devKeyCall({action:'reset',number,code});
    showToast(r.ok?'Key removed':'Not done',r.ok?'They can create a new one.':r.error);
  });
  add(has?'Replace key':'Create key','btn-primary',async()=>{
    let code; if(has){ code=await devKeyAsk('Type your current key to replace it.'); if(!code) return; }
    const r=await _devKeyCall({action:'create',code});
    if(!r.ok){ showToast('Not done',r.error); return; }
    _devKeyShow(r.data.code);
  });
  openModal('devkey-modal');
}

DEVKEY_ACTIONS.forEach(name=>{
  const run=window[name];
  if(typeof run!=='function') return;
  window[name]=async function(...args){
    // Someone without admin access is refused by the action itself, with no key prompt.
    if(_devKeyInside||!hasAnyAdminAccess()) return run.apply(this,args);
    if(!(await devKeyAllow())) return;
    _devKeyInside++;
    try{ return await run.apply(this,args); }
    finally{ if(!--_devKeyInside) _devKeyCall({action:'lock'}); }  // shut the server's window again
  };
});
(()=>{ const b=document.getElementById('admin-devkey-btn'); if(b) b.onclick=()=>openDevKey(); })();
