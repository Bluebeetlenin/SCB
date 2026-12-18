/* ===== LOCKDOWN (Dec 18 2026) ============================================
   The owner (#ADMIN_NUMBER, and only the owner) can seal SoCloudyBro. While it is sealed:
   - the database rules refuse everyone else (rules `applyLockdown`),
   - the Worker gives out no sessions (/mint-token),
   - every open page signs itself out and shows an "offline" screen (this file),
   - a copy of the data sits in the R2 vault (Worker /lockdown/start).
   Nothing is deleted. Only the owner can bring the site back online.
   The status lives at `lockdown` (public read, owner-only write). Fails closed:
   if this browser last saw a lockdown it shows the offline screen until it hears otherwise. */
let _scbLocked=false, _scbOwnerPeek=false, _scbAlertShownFor=0;
function scbIsOwner(){ return !!(typeof me!=='undefined'&&me&&me.number===ADMIN_NUMBER); }
function _scbLockEl(){ return document.getElementById('scb-lockdown'); }
function scbShowLockOverlay(message){
  if(_scbOwnerPeek) return;
  let el=_scbLockEl();
  if(!el){
    el=document.createElement('div'); el.id='scb-lockdown'; el.className='scb-lockdown'; el.setAttribute('role','alertdialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-labelledby','scb-lockdown-title');
    const box=document.createElement('div'); box.className='scb-lockdown-box';
    const h=document.createElement('h1'); h.id='scb-lockdown-title'; h.textContent='SoCloudyBro is offline';
    const p=document.createElement('p'); p.id='scb-lockdown-msg';
    const small=document.createElement('p'); small.className='scb-lockdown-small'; small.textContent='This is a safety step. Nothing has been lost. We will be back as soon as it is safe.';
    const b=document.createElement('button'); b.type='button'; b.className='scb-lockdown-owner'; b.textContent='Owner sign-in';
    b.onclick=function(){ _scbOwnerPeek=true; const e=_scbLockEl(); if(e) e.remove(); };
    box.append(h,p,small,b); el.appendChild(box); document.body.appendChild(el);
  }
  const m=document.getElementById('scb-lockdown-msg'); if(m) m.textContent=message||'We took the site offline while we check on a security problem. Your messages are safe.';
}
function scbHideLockOverlay(){ const el=_scbLockEl(); if(el) el.remove(); }
function _scbOwnerBanner(show){
  if(typeof _bannerRow!=='function') return;
  if(!show){ if(typeof _removeBannerRow==='function') _removeBannerRow('scb-lockdown-banner'); return; }
  const row=_bannerRow('scb-lockdown-banner'); row.textContent='';
  const t=document.createElement('span'); t.textContent='SoCloudyBro is locked down. Only you can see it.'; t.style.flex='1';
  const b=document.createElement('button'); b.type='button'; b.className='tbr-btn-action'; b.textContent='Bring back online';
  b.onclick=function(){ scbReleaseLockdown(); };
  row.append(t,b);
  if(typeof _updateBannerStackHeight==='function') _updateBannerStackHeight();
}
// Called with the value of `lockdown` from the database.
function scbApplyLockdown(st){
  const active=!!(st&&st.active===true);
  _scbLocked=active;
  try{ if(active) localStorage.setItem('scb_lockdown','1'); else localStorage.removeItem('scb_lockdown'); }catch(e){}
  if(!active){ scbHideLockOverlay(); _scbOwnerBanner(false); _scbOwnerPeek=false; return; }
  if(scbIsOwner()){ scbHideLockOverlay(); _scbOwnerBanner(true); return; }
  const wasIn=!!(typeof me!=='undefined'&&me&&me.number);
  scbShowLockOverlay(st&&st.message);
  if(wasIn){
    try{ if(typeof leaveVoiceChannel==='function') leaveVoiceChannel(); }catch(e){}
    try{ clearLocalSessionPreservingE2EKeys(); }catch(e){}
    Promise.resolve().then(()=>{ try{ return firebase.auth().signOut(); }catch(e){} }).catch(()=>{}).then(()=>{ try{ location.reload(); }catch(e){} });
  }
}
function scbStartLockdownWatch(tries){
  tries=tries||0;
  if(typeof fbdb==='undefined'||!fbdb){ if(tries<40) setTimeout(()=>scbStartLockdownWatch(tries+1),500); return; }
  try{
    fbdb.ref('lockdown').on('value',snap=>{ scbApplyLockdown(snap.exists()?snap.val():null); },err=>{ if(typeof scbErr==='function') scbErr('FB_LISTEN','lockdown status not readable',err&&err.message); });
  }catch(e){}
}
// -- owner controls ---------------------------------------------------------
async function _scbLockdownCall(route,body){
  if(typeof _parentWorker!=='function') return {ok:false,error:'Not available'};
  return _parentWorker(route,body||{});
}
async function scbStartLockdown(reason){
  if(!scbIsOwner()) return;
  const typed=prompt('This signs everyone out and takes SoCloudyBro offline until you bring it back.\n\nType LOCKDOWN to continue.');
  if(typed!=='LOCKDOWN') return;
  const r=await _scbLockdownCall('lockdown/start',{reason:reason||'owner'});
  if(!r.ok){ if(typeof showToast==='function') showToast('Lockdown failed',(r.error||'Try again')+''); return; }
  let vault=r.data&&r.data.vault, n=0;
  while(vault==='partial'&&n++<60){ const v=await _scbLockdownCall('lockdown/vault',{}); if(!v.ok) break; vault=v.data&&v.data.vault; }
  if(vault==='done'){ if(typeof showToast==='function') showToast('Locked down','The site is offline and the data is safely copied.'); return; }
  if(typeof showToast==='function') showToast('Locked down','The site is offline. Saving a copy of the data to this device.');
  await scbDownloadBackup();
}
// Downloads the whole database to the owner's own device, page by page. Needs no cloud storage and no card.
async function scbDownloadBackup(){
  if(!scbIsOwner()) return false;
  const parts=['{'];
  try{
    const first=await _scbLockdownCall('lockdown/export',{});
    if(!first.ok||!first.data||!Array.isArray(first.data.nodes)) throw new Error(first.error||'No node list');
    let firstNode=true;
    for(const node of first.data.nodes){
      let after=null, merged={}, guard=0;
      for(;;){
        const r=await _scbLockdownCall('lockdown/export',after===null?{node}:{node,after});
        if(!r.ok||!r.data||typeof r.data.data!=='object') throw new Error(r.error||('Could not read '+node));
        Object.assign(merged,r.data.data);
        if(r.data.next==null||++guard>5000) break; after=r.data.next;
      }
      parts.push((firstNode?'':',')+JSON.stringify(node)+':'+JSON.stringify(merged)); firstNode=false;
    }
    parts.push('}');
    const blob=new Blob(parts,{type:'application/json'});
    const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='scb-backup-'+new Date().toISOString().slice(0,10)+'.json';
    document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },4000);
    if(typeof showToast==='function') showToast('Backup saved','The data copy is in your downloads. Keep it private.');
    return true;
  }catch(e){ if(typeof showToast==='function') showToast('Backup failed',(e&&e.message)||'Try again'); return false; }
}
async function scbReleaseLockdown(){
  if(!scbIsOwner()) return;
  if(!confirm('Bring SoCloudyBro back online for everyone?')) return;
  let r=await _scbLockdownCall('lockdown/release',{});
  if(!r.ok){ try{ await fbdb.ref('lockdown/active').set(false); r={ok:true}; }catch(e){} }
  if(typeof showToast==='function') showToast(r.ok?'Back online':'Could not bring it back',r.ok?'Everyone can sign in again.':'Try again.');
}
// An alert from the Worker (five blocked items in ten minutes): the owner decides.
function scbWatchSecurityAlert(){
  if(!scbIsOwner()||typeof fbdb==='undefined') return;
  try{
    fbdb.ref('security_alert').on('value',snap=>{
      const a=snap.exists()?snap.val():null;
      if(!a||a.active!==true||_scbLocked||(_scbAlertShownFor&&a.lastAt<=_scbAlertShownFor)){ if(!a||a.active!==true) _removeBannerRow&&_removeBannerRow('scb-alert-banner'); return; }
      _scbAlertShownFor=a.lastAt||Date.now();
      if(typeof _bannerRow!=='function') return;
      const row=_bannerRow('scb-alert-banner'); row.textContent='';
      const t=document.createElement('span'); t.style.flex='1'; t.textContent=(a.count||'Several')+' unsafe items were blocked in ten minutes. Lock down?';
      const go=document.createElement('button'); go.type='button'; go.className='tbr-btn-action'; go.textContent='Lock down now'; go.onclick=function(){ row.remove(); scbStartLockdown('alert'); };
      const no=document.createElement('button'); no.type='button'; no.className='tbr-dismiss'; no.setAttribute('aria-label','Dismiss'); no.textContent='\u2715'; no.onclick=function(){ row.remove(); if(typeof _updateBannerStackHeight==='function') _updateBannerStackHeight(); };
      row.append(t,go,no);
      if(typeof _updateBannerStackHeight==='function') _updateBannerStackHeight();
    },err=>{ if(typeof scbErr==='function') scbErr('FB_LISTEN','security alert not readable',err&&err.message); });
  }catch(e){}
}
// Owner Tools card
(function(){
  if(typeof renderAdminOwnerToolsTab!=='function') return;
  const _orig=renderAdminOwnerToolsTab;
  renderAdminOwnerToolsTab=function(){
    const out=_orig.apply(this,arguments);
    try{
      const body=document.getElementById('admin-dashboard-body'); if(!body||!scbIsOwner()||document.getElementById('scb-lockdown-card')) return out;
      const card=document.createElement('div'); card.id='scb-lockdown-card'; card.className='adm-pane'; card.style.margin='0 0 16px';
      const h=document.createElement('div'); h.style.cssText='font-weight:700;margin-bottom:4px'; h.textContent='Emergency lockdown';
      const d=document.createElement('div'); d.style.cssText='font-size:12px;color:var(--muted);margin-bottom:10px'; d.textContent='Signs everyone out, copies the data to the vault and takes SoCloudyBro offline. Only you can bring it back. Nothing is deleted.';
      const st=document.createElement('div'); st.id='scb-lockdown-status'; st.style.cssText='font-size:12px;margin-bottom:10px'; st.textContent=_scbLocked?'Status: locked down':'Status: online';
      const b=document.createElement('button'); b.type='button'; b.className='btn btn-danger btn-sm'; b.textContent=_scbLocked?'Bring back online':'Lock down SoCloudyBro';
      b.onclick=function(){ if(_scbLocked) scbReleaseLockdown(); else scbStartLockdown('owner'); };
      card.append(h,d,st,b);
      const dl=document.createElement('button'); dl.type='button'; dl.className='btn btn-ghost btn-sm'; dl.style.marginLeft='8px'; dl.textContent='Download data copy'; dl.onclick=function(){ scbDownloadBackup(); }; card.appendChild(dl);
      if(_scbLocked){ const c=document.createElement('button'); c.type='button'; c.className='btn btn-ghost btn-sm'; c.style.marginLeft='8px'; c.textContent='Continue data copy'; c.onclick=async function(){ const v=await _scbLockdownCall('lockdown/vault',{}); if(typeof showToast==='function') showToast('Data copy',v.ok?('Status: '+((v.data&&v.data.vault)||'?')):(v.error||'Failed')); }; card.appendChild(c); }
      body.insertBefore(card,body.firstChild);
      // Email and birth date move (EMAIL_DOB_PLAN.md): a read-only count. It changes nothing and shows numbers only.
      if(!document.getElementById('scb-migrate-card')){
        const mc=document.createElement('div'); mc.id='scb-migrate-card'; mc.className='adm-pane'; mc.style.margin='0 0 16px';
        const mh=document.createElement('div'); mh.style.cssText='font-weight:700;margin-bottom:4px'; mh.textContent='Email and birth date check';
        const md=document.createElement('div'); md.style.cssText='font-size:12px;color:var(--muted);margin-bottom:10px'; md.textContent='Counts how many accounts still have an email or birth date in the shared list (numbers only). Copy to private fills the private records and removes nothing.';
        const mo=document.createElement('div'); mo.id='scb-migrate-out'; mo.style.cssText='font-size:12.5px;margin:8px 0;white-space:pre-line';
        const mb=document.createElement('button'); mb.type='button'; mb.className='btn btn-ghost btn-sm'; mb.textContent='Run dry check';
        const fmt=function(d){ return 'Accounts: '+d.accounts+'\nWith email: '+d.withEmail+'\nWith birth date: '+d.withBirthdate+'\nStill to copy: '+d.missing+'\nConflicts: '+(d.conflicts||[]).length+((d.conflicts||[]).length?' (#'+d.conflicts.join(', #')+')':'')+'\nMissing month and day: '+d.noBday; };
        const call=async function(mode){ return typeof _parentWorker==='function'?await _parentWorker('migrate/email-dob',{mode:mode}):{ok:false,error:'Not available'}; };
        const cb=document.createElement('button'); cb.type='button'; cb.className='btn btn-ghost btn-sm'; cb.style.marginLeft='8px'; cb.textContent='Copy to private';
        const dry=async function(prefix){
          const r=await call('dry');
          if(!r.ok||!r.data||r.data.ok!==true) mo.textContent=(prefix||'')+'Could not run: '+(r.error||('error '+r.status));
          else mo.textContent=(prefix||'')+fmt(r.data);
          return r;
        };
        mb.onclick=async function(){ mb.disabled=true; cb.disabled=true; mo.textContent='Counting…'; try{ await dry(''); }catch(e){ mo.textContent='Could not run: '+((e&&e.message)||'failed'); } finally{ mb.disabled=false; cb.disabled=false; } };
        // Copy only: fills the private copies, never overwrites, removes nothing from the shared list.
        cb.onclick=async function(){
          if(!window.confirm('Copy every email and birth date to the private records now? Nothing is removed from the shared list and nothing is overwritten.')) return;
          mb.disabled=true; cb.disabled=true; mo.textContent='Copying…';
          try{
            const r=await call('copy');
            if(!r.ok||!r.data){ mo.textContent='Copy failed: '+(r.error||('error '+r.status)); }
            else{ const head='Copy '+(r.data.ok?'done':'finished with problems')+': '+r.data.changed+' written, '+r.data.failed+' failed.\n\nAfter the copy:\n'; await dry(head); }
          }catch(e){ mo.textContent='Copy failed: '+((e&&e.message)||'failed'); }
          finally{ mb.disabled=false; cb.disabled=false; }
        };
        mc.append(mh,md,mb,cb,mo); body.insertBefore(mc,card.nextSibling);
      }
    }catch(e){}
    return out;
  };
})();
// Start: show the offline screen straight away if the last thing we knew was a lockdown, then listen.
document.addEventListener('DOMContentLoaded',function(){
  try{ if(localStorage.getItem('scb_lockdown')==='1') scbShowLockOverlay(); }catch(e){}
  scbStartLockdownWatch(0);
  let n=0; const iv=setInterval(function(){ n++; if(scbIsOwner()){ clearInterval(iv); scbWatchSecurityAlert(); } else if(n>600) clearInterval(iv); },3000);
});
