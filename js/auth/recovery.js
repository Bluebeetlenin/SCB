// Getting back in with two-factor on, when the authenticator and the backup codes are both gone.
// The Worker decides everything (see ACCOUNT RECOVERY in worker.js); this file only asks and shows.
const _recStore={
  get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } },
  set(k,v){ try{ if(v==null) localStorage.removeItem(k); else localStorage.setItem(k,v); }catch(e){} }
};
const _recKeyName=n=>'scb_recovery_'+n;
let _rec=null; // {number, challenge, state, secret} while the dialog is open

async function _recCall(action,body,password){
  try{
    const signal=AbortSignal.timeout(30000), send={number:_rec.number,signInMark:_scbSignInMark(_rec.number),...body};
    if(password){
      const prepared=await _prepareProof(_rec.number,{password},signal);
      if(!prepared.proof) return {ok:false,status:prepared.status||0,data:{}};
      send.password=prepared.proof.password;
    }
    const res=await fetch(MINT_TOKEN_ENDPOINT.replace(/mint-token$/,'recovery/'+action),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(send),signal});
    return {ok:res.ok,status:res.status,data:await res.json().catch(()=>({}))};
  }catch(e){ return {ok:false,status:0,data:{}}; }
}
const _recDate=t=>new Date(t).toLocaleString([],{dateStyle:'medium',timeStyle:'short'});

// One dialog, redrawn for each step: a title, some lines, fields, and buttons.
function _recShow(title,lines,fields,buttons){
  let o=document.getElementById('recover-2fa-modal');
  if(!o){ o=document.createElement('div'); o.id='recover-2fa-modal'; o.className='overlay'; document.body.appendChild(o); }
  o.textContent='';
  const make=(tag,cls,text)=>{ const e=document.createElement(tag); if(cls) e.className=cls; if(text) e.textContent=text; return e; };
  const box=make('div','modal'), head=make('div','modal-header'), body=make('div','modal-body'), foot=make('div','modal-footer');
  box.setAttribute('role','dialog'); box.setAttribute('aria-modal','true'); box.setAttribute('aria-labelledby','recover-2fa-title');
  const h=make('h2','',title); h.id='recover-2fa-title'; h.dataset.ico='key'; head.appendChild(h);
  lines.filter(Boolean).forEach(l=>{ const p=make('p','recover-line',l); body.appendChild(p); });
  const inputs={};
  (fields||[]).forEach(f=>{
    const wrap=make('div','field'), label=make('label','',f.label), inp=document.createElement('input');
    inp.id='recover-2fa-'+f.id; label.htmlFor=inp.id; inp.type=f.type||'text'; inp.autocomplete=f.auto||'off';
    if(f.code){ inp.inputMode='numeric'; inp.maxLength=6; } if(f.value){ inp.value=f.value; inp.readOnly=true; }
    wrap.append(label,inp); body.appendChild(wrap); inputs[f.id]=inp;
  });
  const err=make('div','error-text'); err.id='recover-2fa-error'; err.setAttribute('role','alert'); body.appendChild(err);
  (buttons||[]).forEach((b,i)=>{
    const btn=make('button','btn'+(i?' btn-ghost':''),b.label); btn.type='button';
    btn.onclick=async()=>{
      err.textContent=''; btn.disabled=true;
      try{ const said=await b.run(inputs); if(said) err.textContent=said; }
      catch(e){ err.textContent='That didn\'t work. Try again in a moment.'; console.warn('recovery',e&&e.message); }
      finally{ btn.disabled=false; }
    };
    foot.appendChild(btn);
  });
  box.append(head,body,foot); o.appendChild(box);
  openModal('recover-2fa-modal');
  const first=Object.values(inputs).find(i=>!i.readOnly); if(first) first.focus();
}
const _recClose={label:'Close',run(){ closeModal('recover-2fa-modal'); }};

// What to say when the server says no.
function _recWhy(r){
  const d=r.data||{};
  if(r.status===401) return 'That password is wrong.';
  if(r.status===429) return 'Too many tries. Try again later.';
  if(d.reason==='code'||d.reason==='totp') return 'That code is wrong or has expired.';
  if(d.reason==='admin') return 'Admin accounts can\'t be recovered this way.';
  if(d.reason==='frozen') return 'Recovery is blocked for this account until '+_recDate(d.until)+'.';
  if(d.reason==='email') return 'The email on this account changed, so the request has ended.';
  if(d.reason==='off') return 'Two-factor is off for this account. Sign in with your password.';
  if(d.reason==='gone'||d.reason==='changed') return 'This request has ended. Someone may have stopped it, or signed in with a code.';
  return 'The server didn\'t answer. Try again in a moment.';
}

// The "Can't use either?" link on the code screen.
function openCantUseCode(){
  if(!pending2fa||!pending2fa.user) return;
  _rec={number:Number(pending2fa.user.number)};
  const has=_recStore.get(_recKeyName(_rec.number));
  _recShow('Can\'t use either?',
    ['If another device is still signed in, open Settings there and make new backup codes.','A passkey also works, without a code.'],null,
    [has?{label:'See my request',run:_recLook}:{label:'Ask to get back in',run:_recNeed},
     {label:'Sign in with a passkey',run(){ closeModal('recover-2fa-modal'); showAuthView('login-view'); loginWithPasskey(); }},
     {label:'Back to sign in',run(){ closeModal('recover-2fa-modal'); pending2fa=null; showAuthView('login-view'); }}]);
}
// The password typed a moment ago, or a field for it after a Google sign-in.
const _recPwdField=()=>_loginRawPwd?[]:[{id:'pwd',label:'Current password',type:'password',auto:'current-password'}];
const _recPwd=i=>_loginRawPwd||(i.pwd?i.pwd.value:'');

async function _recNeed(){
  const ask=async pwd=>{
    if(!pwd) return 'Enter your password.';
    const r=await _recCall('start',{deviceMark:_scbDeviceMark(_rec.number)},pwd);
    if(!r.ok&&r.data.reason==='none'){
      _recShow('This account can\'t be recovered',
        ['Getting back in takes an email confirmed more than 30 days ago, or a device where you signed in with a code before. There is neither, so nobody can let you in, not even the owner.',
         r.data.emailFrom?'Your email counts from '+_recDate(r.data.emailFrom)+'. Come back then.':'',
         'A backup code, a passkey or a device that is still signed in still works.'],null,[_recClose]);
      return '';
    }
    if(!r.ok) return _recWhy(r);
    _rec.need=r.data; _rec.pwd=pwd; _recTerms(); return '';
  };
  if(_loginRawPwd) return ask(_loginRawPwd);
  _recShow('Ask to get back in',['Your password is always needed, also after a Google sign-in.'],_recPwdField(),[{label:'Continue',run:i=>ask(_recPwd(i))},_recClose]);
  return '';
}
function _recTerms(){
  const n=_rec.need;
  const begin=async extra=>{
    const r=await _recCall('start',{deviceMark:_scbDeviceMark(_rec.number),begin:true,...extra},_rec.pwd);
    if(!r.ok) return _recWhy(r);
    _recStore.set(_recKeyName(_rec.number),r.data.key);
    _recWaiting(r.data.state); return '';
  };
  const mail=async()=>{
    const r=await _recCall('start',{deviceMark:_scbDeviceMark(_rec.number),send:true},_rec.pwd);
    if(!r.ok) return _recWhy(r);
    _recShow('Check your email',['We sent a code to '+r.data.email+'.'],[{id:'code',label:'6-digit code',code:true,auto:'one-time-code'}],
      [{label:'Start the request',run:i=>begin({otpChallenge:r.data.challenge,otpCode:i.code.value.trim()})},_recClose]);
    return '';
  };
  _recShow('Ask to get back in',[
    n.owner?'It takes '+n.days+' days, and the owner of SoCloudyBro has to agree.':'It takes '+n.days+' days.',
    'Every device that is signed in to your account is told, and can stop it.',
    'At the end you choose a new password and set up a new authenticator. Your other devices are signed out and your passkeys are removed.',
    n.open?'A request is already open. A new one replaces it, and the wait starts again.':''],null,
    [n.email?{label:'Email me a code',run:mail}:{label:'Start the request',run:()=>begin({})},_recClose]);
}
async function _recLook(){
  const r=await _recCall('state',{key:_recStore.get(_recKeyName(_rec.number))});
  if(!r.ok){
    if(r.status!==404||r.data.reason!=='gone') return _recWhy(r);
    if(r.data.stopped){ // the key is kept, so they can look again after talking to the owner
      _recShow('Your request was stopped',r.data.signedOut
        ?['The owner has signed out every device on your account. You can ask again now, and the owner also has to agree.']
        :['A device that is signed in to your account stopped it.','If that device was stolen, contact the owner of SoCloudyBro. Once they know it is you, they can sign out every device. Then ask again.'],
        null,[{label:'Ask to get back in',run:_recNeed},_recClose]); return '';
    }
    _recStore.set(_recKeyName(_rec.number),null);
    _recShow('Your request has ended',[_recWhy(r)],null,[{label:'Ask to get back in',run:_recNeed},_recClose]); return '';
  }
  _recWaiting(r.data.state); return '';
}
function _recWaiting(s){
  const stop={label:'Cancel my request',async run(){
    const r=await _recCall('withdraw',{key:_recStore.get(_recKeyName(_rec.number))});
    if(!r.ok&&r.status!==404) return _recWhy(r);
    _recStore.set(_recKeyName(_rec.number),null); closeModal('recover-2fa-modal'); return '';
  }};
  if(s.go){ _recShow('You can get back in now',['Have your authenticator app ready. This takes a few minutes.'],null,[{label:'Continue',run:()=>_recLast(s)},stop]); return; }
  _recShow('Your request is open',[
    s.waited?'The wait is over.':'Ready on '+_recDate(s.readyAt)+'.',
    s.deviceUsed&&!s.deviceOk?'A signed-in device is being used and hasn\'t approved this. If you have it, open SoCloudyBro there. If it was stolen, the owner decides.':'',
    s.needOwner?(s.ownerOk?'The owner has agreed.':'The owner still has to agree.'):'',
    'Come back on this device, sign in with your password, and choose "Can\'t use either?" again. Don\'t clear this browser\'s data.'],null,[_recClose,stop]);
}
async function _recLast(s){
  const key=_recStore.get(_recKeyName(_rec.number));
  const setup=async extra=>{
    const r=await _recCall('setup',{key,...extra}); if(!r.ok) return _recWhy(r);
    _rec.secret=r.data.secret; _recNewDetails(key); return '';
  };
  if(!s.byEmail) return setup({});
  const r=await _recCall('code',{key}); if(!r.ok) return _recWhy(r);
  _recShow('Check your email',['We sent a code to '+r.data.email+'.'],[{id:'code',label:'6-digit code',code:true,auto:'one-time-code'}],
    [{label:'Continue',run:i=>setup({otpChallenge:r.data.challenge,otpCode:i.code.value.trim()})},_recClose]);
  return '';
}
function _recNewDetails(key){
  _recShow('New password and authenticator',
    ['In your authenticator app, add an account, choose to enter a setup key, and type the key below. Then enter the code the app shows.'],
    [..._recPwdField(),{id:'secret',label:'Secret key (manual entry)',value:_rec.secret},
     {id:'totp',label:'6-digit code',code:true},{id:'new',label:'New password',type:'password',auto:'new-password'},{id:'again',label:'Repeat the new password',type:'password',auto:'new-password'}],
    [{label:'Finish',async run(i){
      const old=_recPwd(i), pwd=i.new.value.trim(); // log-in trims, so this must too
      if(!old) return 'Enter your password.';
      if(pwd.length<8) return 'Password must be at least 8 characters.';
      if(pwd===old) return 'Choose a password you haven\'t used here before.';
      if(pwd!==i.again.value.trim()) return 'Passwords do not match.';
      if(!(await _warnIfBreachedPassword(pwd))) return '';
      const newPwdHash=await hashPasswordV3(pwd);
      const r=await _recCall('finish',{key,newPwdHash,totpCode:i.totp.value.trim()},old);
      if(!r.ok) return r.data.reason==='setup'?'This took more than an hour. Close this and start the last step again.':_recWhy(r);
      await _recFinished(r.data,old,pwd,newPwdHash); return '';
    }},_recClose]);
}
async function _recFinished(data,old,pwd,newPwdHash){
  const n=_rec.number;
  _recStore.set(_recKeyName(n),null); _recStore.set('scb_device_mark_'+n,data.deviceMark); _recStore.set(_trustedDeviceTokenKey(n),null);
  const enter=async()=>{
    await firebase.auth().signInWithCustomToken(data.token);
    const user=(await getUsers(n)).find(u=>u.number===n); if(!user) throw new Error('Account not found');
    if(typeof scbHydrateUserPrivate==='function') await scbHydrateUserPrivate(user);
    // The saved message key is still locked with the old password. Open it with that one first: signing in
    // with the new password alone would find a backup it can't open, and make a new key that can't read old chats.
    let opened=!!_recStore.get('cc_e2e_priv_'+n);
    for(let i=0;i<4&&!opened;i++){ // a dropped connection here would cost the old chats, so try again
      if(i) await new Promise(r=>setTimeout(r,i*1500));
      _keyBackupUnreadable=false; opened=await _restoreE2EKeyFromCloud(old,n);
      if(!opened&&!_keyBackupUnreadable) break; // there is no backup that this password opens
    }
    const relock=async()=>{ const k=_recStore.get('cc_e2e_priv_'+n); if(k) await _syncE2EKeyToCloud(pwd,n,JSON.parse(k)); };
    if(opened) await relock();
    try{ sessionStorage.setItem('e2e_synced_'+n,'1'); }catch(e){} // the sign-in must not lock it with the old one again
    _loginRawPwd=opened?pwd:old; _loginGoogleCredential=null; _scbCodeSpentFor=String(n); pending2fa=null;
    await finishLogin(user,newPwdHash);
    if(!opened){ await relock(); _loginRawPwd=pwd; }
  };
  closeModal('recover-2fa-modal');
  try{ await enter(); }
  catch(e){
    console.warn('recovery sign-in',e&&e.message);
    _recShow('Your account is back',['Your new password and authenticator are set. Sign in with them now.'],null,[{label:'Back to sign in',run(){ location.reload(); }}]);
  }
  _backupCodesFor=n; showBackupCodes(data.backupCodes); // whatever happened above, the codes are seen
}

// -- ON A DEVICE THAT IS STILL SIGNED IN ---------------------------------------
let _recAskedAt=0;
async function checkRecoveryRequests(){
  if(!me||!me.totpEnabled) return;
  _recAskedAt=Date.now();
  if(_recStore.get('scb_recovery_block')===String(me.number)) await _recBlockAfterSignIn();
  const r=await _parentWorker('recovery/mine',{});
  if(!r.ok||!r.data||!me) return;
  _recReminder(r.data);
  if(r.data.open&&!r.data.approved) _recWarn(r.data);
}
document.addEventListener('visibilitychange',()=>{ if(!document.hidden&&Date.now()-_recAskedAt>3600000) checkRecoveryRequests(); });
function _recWarn(q){
  _recShow('Someone asked to get into your account',
    ['They know your password and say they lost their two-factor codes. Asked on '+_recDate(q.at)+(q.from?' ('+q.from+')':'')+'.','If this wasn\'t you, stop it now and change your password.'],null,
    [{label:'This wasn\'t me',async run(){
      const r=await _parentWorker('recovery/stop',{}); if(!r.ok) return 'That didn\'t work. Try again in a moment.';
      if(r.data.frozen){ _recBlocked(); return ''; }
      _recStore.set('scb_recovery_block',String(me.number));
      _recShow('The request is stopped',['Sign out and back in to also block new requests for 30 days and choose a new password.'],null,[{label:'Sign out',run(){ logOut(true); }},_recClose]); return '';
    }},{label:'It was me',async run(){
      const r=await _parentWorker('recovery/approve',{}); if(!r.ok) return r.error||'That didn\'t work. Try again in a moment.';
      closeModal('recover-2fa-modal'); showToast('Approved','You could also make new backup codes here, in Settings. That is quicker.'); return '';
    }}]);
}
function _recBlocked(){
  _recStore.set('scb_recovery_block',null); closeModal('recover-2fa-modal');
  showToast('Stopped and blocked','Nobody can ask again for 30 days. Now choose a new password.');
  me.mustChangePassword=true; promptForcedPasswordChange();
}
async function _recBlockAfterSignIn(){
  const r=await _parentWorker('recovery/stop',{});
  if(r.ok&&r.data.frozen) _recBlocked();
}
// Two-factor on, but no way back in if the phone is lost.
function _recReminder(d){
  const noEmail=d.emailAt===null, noCodes=d.codes===0;
  if(!noEmail&&!noCodes){ _removeBannerRow('recovery-banner'); return; }
  try{ if(sessionStorage.getItem('scb_rec_nudge')==='1') return; }catch(e){}
  const bar=_bannerRow('recovery-banner'), text=document.createElement('span'), fix=document.createElement('button'), no=document.createElement('button');
  bar.textContent=''; bar.style.background='#4C46C4';
  text.className='tbr-text'; text.textContent='If you lose your phone, you can\'t get back in yet';
  fix.className='tbr-btn tbr-btn-action'; fix.style.color='#4C46C4'; fix.textContent=noEmail?'Confirm email':'Make backup codes';
  fix.onclick=noEmail?()=>openConfirmEmail():()=>onNewBackupCodesClick();
  no.className='tbr-dismiss'; no.textContent='✕'; no.setAttribute('aria-label','Dismiss');
  no.onclick=()=>{ try{ sessionStorage.setItem('scb_rec_nudge','1'); }catch(e){} _removeBannerRow('recovery-banner'); };
  bar.append(text,fix,no); _updateBannerStackHeight();
}
// Confirms the account's own email with a code. `then` runs once the server has it.
function openConfirmEmail(then){
  const ask=async i=>{
    const email=i.email.value.trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
    const res=await _askForCode(email), d=await res.json().catch(()=>null);
    if(!res.ok||!d||!d.challenge) return (d&&d.error)||'Couldn\'t send the code. Try again in a moment.';
    _recShow('Check your email',['We sent a code to '+email+'.'],[{id:'code',label:'6-digit code',code:true,auto:'one-time-code'}],[{label:'Confirm',async run(c){
      const r=await _parentWorker('account/email',{otpChallenge:d.challenge,otpCode:c.code.value.trim()});
      if(!r.ok) return r.error||'That didn\'t work. Try again in a moment.';
      me.email=r.data.email; me.emailVerified=true; if(typeof scbNoteOwnRecord==='function') scbNoteOwnRecord({emailVerified:true}); saveStorage();
      closeModal('recover-2fa-modal'); _removeBannerRow('recovery-banner'); showToast('Email confirmed',''); if(then) then(); return '';
    }},_recClose]);
    return '';
  };
  _recShow('Confirm your email',['If you ever lose your authenticator, this email helps to get you back in.'],[{id:'email',label:'Email',type:'email',auto:'email'}],[{label:'Email me a code',run:ask},_recClose]);
  const f=document.getElementById('recover-2fa-email'); if(f&&me.email) f.value=me.email;
}
// Two-factor needs a way back first. False when a dialog is open instead. An older server can't say, so it goes on.
async function recoveryReady(then){
  const r=await _parentWorker('recovery/mine',{});
  if(!r.ok||!r.data||r.data.emailAt!==null) return true;
  openConfirmEmail(then); return false;
}

// -- OWNER -----------------------------------------------------------------------
async function renderAdminRecovery(){
  const box=document.getElementById('admin-recovery-list'); if(!box) return;
  const r=await _parentWorker('admin/recovery',{list:true});
  box.textContent='';
  const say=t=>{ const d=document.createElement('div'); d.textContent=t; d.style.color='var(--muted)'; box.appendChild(d); };
  if(!r.ok||!Array.isArray(r.data&&r.data.list)) return say(r.status===404?'The Worker does not have this yet.':'Could not load the requests.');
  const stopped=Array.isArray(r.data.stopped)?r.data.stopped:[];
  if(!r.data.list.length&&!stopped.length) return say('No requests.');
  r.data.list.sort((a,b)=>a.readyAt-b.readyAt).forEach(q=>{
    const row=document.createElement('div'); row.className='admin-recovery-row';
    const facts=document.createElement('div');
    facts.textContent='#'+q.number+' · asked '+_recDate(q.at)+(q.from?' from '+q.from:'')+' · ready '+_recDate(q.readyAt)+' · '+(q.byEmail?'email confirmed':'no email')+' · '+(q.known?'known device':'unknown device')
      +(q.deviceOk?' · approved on a signed-in device':q.deviceUsed?' · a signed-in device is in use and has not approved':' · no signed-in device seen')
      +' · '+(!q.needOwner?'does not need you':q.ownerOk?'you agreed':'needs you');
    row.appendChild(facts);
    const act=(label,cls,approve)=>{ const b=document.createElement('button'); b.type='button'; b.className='btn btn-sm '+cls; b.textContent=label; b.onclick=async()=>{
      if(!confirm(approve?'Let #'+q.number+' get back in? Only do this if you know it is them.':'Refuse this request? The account is not marked or banned.')) return;
      if(!await devKeyAllow()) return;
      const a=await _parentWorker('admin/recovery',{number:q.number,id:q.id,approve});
      if(!a.ok) showToast('Not done',a.error||'The Worker could not be reached.');
      renderAdminRecovery(); }; row.appendChild(b); };
    if(q.needOwner&&!q.ownerOk) act('Agree','',true);
    act('Refuse','btn-ghost',false);
    box.appendChild(row);
  });
  // Stopped from a signed-in device. That is usually right, but a thief with the phone can do it too.
  stopped.sort((a,b)=>b.stoppedAt-a.stoppedAt).forEach(q=>{
    const row=document.createElement('div'), facts=document.createElement('div'), b=document.createElement('button'); row.className='admin-recovery-row';
    facts.textContent='#'+q.number+' · asked '+_recDate(q.at)+(q.from?' from '+q.from:'')+' · stopped '+_recDate(q.stoppedAt)+' on a signed-in device · '+(q.byEmail?'email confirmed':'no email')+' · '+(q.known?'known device':'unknown device');
    b.type='button'; b.className='btn btn-sm btn-ghost'; b.textContent='Sign out all devices';
    b.onclick=async()=>{
      if(!confirm('Sign out every device on #'+q.number+'?\n\nOnly do this if they told you their phone was stolen and you have checked it is really them, in a way other than SoCloudyBro. If the real owner stopped this request, leave it alone.\n\nIt does not let anyone in. They have to ask again, wait, and get your yes.')) return;
      if(!await devKeyAllow()) return;
      const a=await _parentWorker('admin/recovery',{number:q.number,id:q.id,signOut:true});
      showToast(a.ok?'Signed out':'Not done',a.ok?'Every device on #'+q.number+' is signed out within an hour. They can ask again now.':a.error||'The Worker could not be reached.');
      renderAdminRecovery(); };
    row.append(facts,b); box.appendChild(row);
  });
}
