// -- INIT ----------------------------------------------------------------------
let launched=false;
async function init(){
  // Guard: always dismiss the splash on any uncaught error so the app never
  // freezes on the loading screen indefinitely.
  const _dismissSplashOnError=()=>{
    const s=document.getElementById('scb-splash');
    if(s){ s.style.opacity='0'; setTimeout(()=>s.remove(),400); }
    if(typeof scbLandingReady==='function') scbLandingReady();
  };
  try{
  // Wait for Firebase auth state to settle before any DB op. If no user exists,
  // sign in anonymously. onAuthStateChanged fires immediately for an existing
  // session (anonymous sessions persist across page loads), so this adds no
  // perceptible delay on return visits and only a single network round-trip on
  // a fresh page load — far safer than fire-and-forget signInAnonymously().
  await Promise.race([
    new Promise(resolve=>{
      try{
        if(!window.firebase||!firebase.auth){ resolve(); return; }
        const unsub=firebase.auth().onAuthStateChanged(async user=>{
          unsub();
          if(!user){
            try{ await firebase.auth().signInAnonymously(); }
            catch(e){ console.warn('SCB-AUTH: anonymous sign-in failed:',e.message); }
          }
          resolve();
        }, ()=>resolve());
      }catch(e){ console.warn('SCB-AUTH: setup failed:',e.message); resolve(); }
    }),
    new Promise(resolve=>setTimeout(resolve,8000))
  ]);
  // Stylesheets load in the background (js/landing.js); nothing is shown half-styled.
  if(window.scbStyles) await window.scbStyles;
  // (email SDK removed — reports now go through Web3Forms, 2FA uses TOTP)
  loadStorage();
  _initCompactMode();
  _initScheduledMsgs();
  if(typeof scbWatchSession==='function') scbWatchSession();
  loadFeatureFlags(); // best-effort, non-blocking — isFeatureEnabled() falls back to its default if this hasn't resolved yet
  // Dismiss splash — Firebase has settled and storage is loaded; the rest of
  // init (landing page, login modal, or launch) runs without the splash overlay.
  // If launch() is called it adds its own fade-out after full initialisation.
  const _splashEarly=document.getElementById('scb-splash');
  if(_splashEarly){ _splashEarly.style.opacity='0'; _splashEarly.id=''; setTimeout(()=>{ _splashEarly.remove(); },400); }
  // Always ensure setup modal is closed if we have a user
  if(me && me.number){ closeModal('setup-modal'); document.getElementById('landing-page').style.display='none'; document.getElementById('shell').style.display=''; }
  // Paint the signed-in identity and cached chat list right away. launch() below
  // makes several network calls before its own render, and until then the sidebar
  // would show the "Set up account" placeholder as if the user were signed out.
  if(me && me.number){ try{ renderMyCard(); }catch(e){} try{ renderSidebar(); }catch(e){} }
  if(!me || !me.number){
    // Check if we're switching accounts — skip landing and go straight to login
    const switchTo=localStorage.getItem('cc_switch_to')||localStorage.getItem('cc_after_login_switch');
    if(switchTo && switchTo!=='1'){
      document.getElementById('landing-page').style.display='none';
      document.getElementById('shell').style.display='';
      setTimeout(()=>{
        openModal('setup-modal');
        if(typeof switchAuthTab==='function') switchAuthTab('login');
        // Pre-fill number and switch to number mode
        loginByNumber=true;
        const lbl=document.getElementById('login-identity-label');
        const inp=document.getElementById('login-email');
        const lnk=document.getElementById('login-mode-toggle');
        if(lbl) lbl.textContent='SCB Number';
        if(inp){ inp.type='number'; inp.placeholder='Your SCB number'; inp.value=switchTo; }
        if(lnk) lnk.textContent='Use email instead';
      },100);
    } else {
      document.getElementById('landing-page').style.display='block';
      document.getElementById('shell').style.display='none';
      if(typeof scbLandingReady==='function') scbLandingReady();
    }
    return;
  }
  const pin=localStorage.getItem('cc_pin');
  if(pin){showLockScreen();}else{await launch();}
  }catch(e){ console.error('SCB-INIT: uncaught error, dismissing splash:',e); _dismissSplashOnError(); }
}
async function launch(){
  if(launched){hideLockScreen();return;}
  // Session auto-expiry: force re-login after 24 hours
  const SESSION_TTL=24*60*60*1000;
  try{
    const sessionStart=parseInt(localStorage.getItem('cc_session_start')||'0',10);
    if(sessionStart&&Date.now()-sessionStart>SESSION_TTL){
      localStorage.removeItem('cc_session_start');
      me=null; launched=false;
      localStorage.removeItem('cc_me');
      // Also drop the PIN lock — leaving it behind produced exactly the
      // "cc_pin set but me is null" state that crashed launch() on
      // me.parentalConsentStatus (SCB-SYS-06) the next time this device
      // reached the lock screen with a stale session.
      localStorage.removeItem('cc_pin');
      setTimeout(()=>{ openModal('setup-modal'); if(typeof switchAuthTab==='function') switchAuthTab('login'); showToast('Session expired','Your session has expired. Please log in again.'); },100);
      return;
    }
    if(!sessionStart) localStorage.setItem('cc_session_start',String(Date.now()));
  }catch{}
  launched=true;
  // checkLockPin() calls launch() on the FIRST correct PIN entry (launched
  // was still false), but this function never used to hide the lock screen
  // on that path — only the `if(launched)` re-entry guard above did. So the
  // overlay stayed up through the whole first (correct) attempt, and only
  // came down on a second PIN entry, once `launched` was already true. Hide
  // it here, immediately once the PIN is confirmed correct, instead of
  // requiring a second entry.
  hideLockScreen();
  // Email verification gate: refresh from the authoritative server record
  // first (same reason the parental-consent check below does), so verifying
  // from another device/tab — or the Google-login backfill in
  // googleAuthenticate() — is picked up immediately instead of needing a
  // stale local `me.emailVerified` to catch up first.
  if(needsEmailVerification(me)){
    try{
      const u=await getMyRecord();
      if(u&&u.emailVerified) me.emailVerified=true;
    }catch(e){ console.error('Email verification status check failed:',e); }
    if(needsEmailVerification(me)){
      saveStorage();
      showEmailVerifyGate();
      return;
    }
  }
  // Parental consent check runs first and can stop the whole launch: fetch the
  // authoritative server-side status before anything else touches `me`, since
  // registerOrUpdate() below would otherwise write the stale locally-cached
  // status (e.g. still 'pending') back over a parent's 'approved' update made
  // from another device/session.
  if(me.parentalConsentStatus){
    try{
      const u=await getMyRecord();
      if(u&&u.parentalConsentStatus) me.parentalConsentStatus=u.parentalConsentStatus;
    }catch(e){ console.error('Parental consent status check failed:',e); }
    if(me.parentalConsentStatus==='pending'||me.parentalConsentStatus==='denied'){
      saveStorage();
      showParentalPendingScreen();
      return;
    }
  }
  // Same idea for a scheduled account deletion: check the authoritative server
  // status (the cooldown may have elapsed since the last time this device was
  // open, or been cancelled from another device) before deciding whether to
  // actually perform the deletion.
  try{
    const u=await getMyRecord();
    if(u){ me.pendingDeletion=!!u.pendingDeletion; me.deletionScheduledAt=u.deletionScheduledAt||null; }
  }catch(e){ console.error('Deletion status check failed:',e); }
  if(me.pendingDeletion&&me.deletionScheduledAt&&Date.now()>=me.deletionScheduledAt){
    await performScheduledAccountDeletion();
    return;
  }
  // A saved login with no account record on the server (deleted, or a sign-up that never finished)
  // can browse but never gets a Worker session, so every send stays "queued". Sign it out with a
  // message. This runs here, not in registerOrUpdate(), because sign-up creates the record through
  // registerOrUpdate() and must never be signed out for not having one yet.
  if(await scbSessionLapsed(me.number)){
    forceLocalLogout('Please sign in again.');
    return;
  }
  try{
    const _us=await getUsers();
    if(await scbAccountMissing(me.number,_us)){
      forceLocalLogout('We could not find your account. Please sign in again, or create a new account.');
      return;
    }
  }catch(e){ console.error('launch() step failed: account check', e); }
  // And the same idea again for an admin "Reset Account": adopt the reset from
  // the authoritative record BEFORE registerOrUpdate() below gets a chance to
  // write this device's stale cached profile back over it. Guarded so a failure
  // here can't stop the rest of the launch.
  let _resetApplied=false;
  try{ _resetApplied=await applyPendingAccountReset(); }
  catch(e){ console.error('launch() step failed: applyPendingAccountReset', e); }
  // Load persisted settings/prefs from Firebase before rendering anything,
  // so contacts, privacy settings, theme etc. are all available immediately.
  try{ await loadPrefsFromFirebase(); }
  catch(e){ console.error('launch() step failed: loadPrefsFromFirebase', e); }
  // Each step is isolated so a failure in any one of them (a render bug, a bad
  // cached value, anything) can't silently take down everything that comes after
  // it — previously this whole function was one unguarded chain, so a single
  // throw in renderSidebar() at the top meant messages, polling, heartbeat, the
  // admin panel check, and incoming calls all silently never initialized.
  const step = (name, fn) => { try { fn(); } catch (e) { console.error('launch() step failed:', name, e); } };
  step('renderMyCard', renderMyCard);
  step('renderSidebar (initial)', renderSidebar);
  step('initSidebarLayoutPref', initSidebarLayoutPref);
  step('startHB', startHB);
  step('startPoll', startPoll);
  try {
    await Promise.all([registerOrUpdate(), getConvos()]);
  } catch (e) {
    console.error('launch() step failed: registerOrUpdate/getConvos', e);
  }
  // If registerOrUpdate threw before getUsers() set usersCache, syncContactsFromConvos
  // would skip every DM contact (lookupUser returns null for everyone). Same for
  // getConvos: if it threw, convosCache is null and syncContactsFromConvos returns early.
  // Fetch both explicitly so the contact list always populates on first render.
  if(!usersCache.length){
    try{ await getUsers(); }catch(e){ console.error('launch() step failed: getUsers fallback',e); }
  }
  if(!convosCache){
    try{ await getConvos(); }catch(e){ console.error('launch() step failed: getConvos fallback',e); }
  }
  // Re-render profile card now that registerOrUpdate has refreshed me.* from Firebase
  step('renderMyCard (refreshed)', renderMyCard);
  step('syncContactsFromConvos', syncContactsFromConvos);
  step('renderSidebar (after load)', renderSidebar);
  step('showMissedScheduled', _showMissedScheduled);
  step('updateOfflineBanner', updateOfflineBanner);
  step('startFriends', ()=>{ if(typeof startFriends==='function') startFriends(); });
  step('checkBirthdaysToday', checkBirthdaysToday);
  step('checkSecuritySetupNudge', checkSecuritySetupNudge);
  step('checkRecoveryRequests', ()=>{ if(typeof checkRecoveryRequests==='function') checkRecoveryRequests(); });
  step('checkFaceRemovalNotice', checkFaceRemovalNotice);
  step('flushOutbox', flushOutbox);
  step('requestNotifPerm', requestNotifPerm);
  step('initVoiceInput', initVoiceInput);
  step('loadChatBg', loadChatBg);
  step('initTheme', initTheme);
  step('checkAdminPanel', checkAdminPanel);
  step('watchIncomingCalls', watchIncomingCalls);
  step('checkForSiteUpdate', checkForSiteUpdate);
  step('checkPendingChildApprovals', checkPendingChildApprovals);
  // The chat list works while the steps above are still waiting on the network. Leave whatever was opened by then.
  if(!['chat-panel','settings-panel','updates-panel'].some(id=>document.getElementById(id).classList.contains('visible'))) step('showMainEmpty', showMainEmpty);
  // Asked for last so it lands on top of a fully-rendered app rather than
  // blocking the launch. If they dismiss it, they're asked again next launch —
  // the flag lives on the server record until a new password is actually set.
  if(me.mustChangePassword) step('promptForcedPasswordChange', promptForcedPasswordChange);
  if(_resetApplied) step('renderMyCard (after reset)', renderMyCard);
  if(shouldShowTutorial()) step('startTutorial', startTutorial);
  step('checkStaleAnonymousSession', checkStaleAnonymousSession);
  step('startMusicPolling', ()=>{ if(getSpotifyTokens()) startMusicPolling(); });
  // Dismiss the splash/loading screen now that the app is fully ready
  const _splash=document.getElementById('scb-splash');
  if(_splash){
    if(window._splashProgress) window._splashProgress(100);
    setTimeout(()=>{ _splash.style.opacity='0'; setTimeout(()=>{ _splash.remove(); },500); },200);
  }
}

// -- AUTH TABS & LOGIN ---------------------------------------------------------
// The setup modal (#setup-modal) is one of several "steps" below, shown one
// at a time: the main signup/login forms, plus the login-flow steps a
// session can get routed into (needs an email on file, 2FA code, face scan,
// backup PIN). Those used to each be toggled individually with raw
// style.display calls scattered across many functions — easy to forget to
// hide a sibling view when showing a new one, which would leave two views
// visible stacked on top of each other. showAuthView() is the one place
// that knows the full set and guarantees exactly one is ever visible.
const AUTH_VIEW_IDS=['signup-view','login-view','login-set-email-view','login-2fa-view'];
function showAuthView(viewId){
  AUTH_VIEW_IDS.forEach(id=>{
    const el=document.getElementById(id);
    if(el) el.style.display=(id===viewId)?'block':'none';
  });
  if(viewId==='login-2fa-view') _sayCodeSource();
}
function switchAuthTab(tab) {
  document.getElementById('tab-signup').classList.toggle('active', tab === 'signup');
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  showAuthView(tab === 'signup' ? 'signup-view' : 'login-view');
  document.getElementById('setup-error').textContent = '';
  document.getElementById('login-error').textContent = '';
  if(tab === 'signup') resetTurnstile();
}
var loginByNumber=false;
function toggleLoginMode(){
  loginByNumber=!loginByNumber;
  const label=document.getElementById('login-identity-label');
  const input=document.getElementById('login-email');
  const link=document.getElementById('login-mode-toggle');
  document.getElementById('login-error').textContent='';
  if(loginByNumber){
    label.textContent='Your number';
    input.type='number'; input.placeholder='e.g. 4821'; input.value='';
    link.textContent='Have an email on file? Log in with email instead';
  }else{
    label.textContent='Email';
    input.type='email'; input.placeholder='you@example.com'; input.value='';
    link.textContent='Signed up before email was added? Log in with your number';
  }
}

// -- TOTP (RFC 6238) — authenticator-app 2FA, no email service involved --------
function base32Encode(bytes){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits='',output='';
  for(const b of bytes) bits+=b.toString(2).padStart(8,'0');
  for(let i=0;i+5<=bits.length;i+=5) output+=alphabet[parseInt(bits.substr(i,5),2)];
  const rem=bits.length%5;
  if(rem) output+=alphabet[parseInt(bits.substr(bits.length-rem).padEnd(5,'0'),2)];
  return output;
}
function base32Decode(str){
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  str=str.replace(/=+$/,'').toUpperCase();
  let bits='';
  for(const c of str){ const idx=alphabet.indexOf(c); if(idx===-1) continue; bits+=idx.toString(2).padStart(5,'0'); }
  const bytes=[];
  for(let i=0;i+8<=bits.length;i+=8) bytes.push(parseInt(bits.substr(i,8),2));
  return new Uint8Array(bytes);
}
function generateTotpSecret(){
  const bytes=new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}
async function totpCodeAt(secretB32,timeStepIndex){
  const keyBytes=base32Decode(secretB32);
  const key=await crypto.subtle.importKey('raw',keyBytes,{name:'HMAC',hash:'SHA-1'},false,['sign']);
  const counter=new ArrayBuffer(8);
  const view=new DataView(counter);
  view.setUint32(4, timeStepIndex >>> 0);
  view.setUint32(0, Math.floor(timeStepIndex/0x100000000));
  const sig=await crypto.subtle.sign('HMAC',key,counter);
  const h=new Uint8Array(sig);
  const offset=h[h.length-1]&0xf;
  const code=((h[offset]&0x7f)<<24|(h[offset+1]&0xff)<<16|(h[offset+2]&0xff)<<8|(h[offset+3]&0xff))%1000000;
  return code.toString().padStart(6,'0');
}
async function verifyTotpCode(secretB32,code){
  const step=Math.floor(Date.now()/1000/30);
  for(const drift of [0,-1,1]){ // ±30s clock drift tolerance
    if(await totpCodeAt(secretB32,step+drift)===code) return true;
  }
  return false;
}

/* ===== TRUSTED DEVICES — skip 2FA on a device already approved
   (security feature 3/32) =====
   A random token lives only in this browser's localStorage (never sent
   anywhere as-is); only its SHA-256 hash is stored server-side next to an
   expiry, so a leaked user record can't be replayed as a login bypass
   without also having had access to this exact browser's local storage. ===== */
async function _sha256Hex(str){
  const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
function _trustedDeviceTokenKey(number){ return 'cc_trusted_device_'+number; }
function _getOrCreateTrustedDeviceToken(number){
  const key=_trustedDeviceTokenKey(number);
  let tok=localStorage.getItem(key);
  if(!tok){ tok=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now().toString(36)); saveLocal(key,tok); }
  return tok;
}
const TRUSTED_DEVICE_DAYS=30;
// Called right after a successful 2FA code entry, only if the user checked
// "Trust this device". Stores {hash, expiresAt, label} server-side.
async function trustThisDevice(user){
  try{
    const token=_getOrCreateTrustedDeviceToken(user.number);
    const hash=await _sha256Hex(token);
    const users=await getUsers(user.number);
    const u=users.find(x=>x.number===user.number);
    if(!u) return;
    if(!Array.isArray(u.trustedDevices)) u.trustedDevices=[];
    u.trustedDevices=u.trustedDevices.filter(d=>d&&d.expiresAt>Date.now()&&d.hash!==hash); // drop expired + replace any existing entry for this device
    u.trustedDevices.push({hash,label:getDeviceLabel(),expiresAt:Date.now()+TRUSTED_DEVICE_DAYS*86400000});
    await saveUsers(users);
  }catch(e){ console.warn('Trust device failed (non-fatal):',e.message); }
}
// Called before showing the 2FA screen — true if THIS device already holds
// an unexpired trusted token for this account.
async function isThisDeviceTrusted(user){
  try{
    const key=_trustedDeviceTokenKey(user.number);
    const tok=localStorage.getItem(key);
    if(!tok) return false;
    const hash=await _sha256Hex(tok);
    const list=Array.isArray(user.trustedDevices)?user.trustedDevices:[];
    return list.some(d=>d&&d.hash===hash&&d.expiresAt>Date.now());
  }catch(e){ return false; }
}
async function revokeTrustedDevice(hashPrefix){
  if(!me) return;
  if(!await scbFreshSignIn()) return;
  if(!confirm('Revoke this trusted device? It will need to enter a 2FA code again next time.')) return;
  try{
    const users=await getUsers();
    const u=users.find(x=>x.number===me.number);
    if(!u) return;
    u.trustedDevices=(u.trustedDevices||[]).filter(d=>!d||!d.hash.startsWith(hashPrefix));
    await saveUsers(users);
    showToast('Device revoked','');
    renderTrustedDevicesList();
  }catch(e){ showToast('Failed','Could not revoke that device.'); }
}
function renderTrustedDevicesList(){
  const el=document.getElementById('scb-trusted-devices-list');
  if(!el||!me) return;
  const u=(usersCache||[]).find(x=>x.number===me.number);
  const list=(Array.isArray(u&&u.trustedDevices)?u.trustedDevices:[]).filter(d=>d&&d.expiresAt>Date.now());
  el.innerHTML=list.length
    ? list.map(d=>`<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;font-size:12px"><span>💻 ${esc(d.label||'Device')} · expires ${new Date(d.expiresAt).toLocaleDateString()}</span><button class="btn btn-ghost btn-sm" style="color:var(--danger)" data-hash="${esc(d.hash.slice(0,12))}" onclick="revokeTrustedDevice(this.dataset.hash)">Revoke</button></div>`).join('')
    : '<div style="font-size:12px;color:var(--muted)">No trusted devices.</div>';
}

// -- FIRST-RUN TUTORIAL ------------------------------------------------------
const TUTORIAL_STEPS=[
  {icon:'💬',title:'Welcome to SoCloudyBro!',body:'This quick tour covers the basics, feel free to skip if you\'d rather explore on your own.'},
  {icon:'👋',title:'Start a chat',body:'Tap the message icon in the sidebar to start a new conversation with anyone by their number.'},
  {icon:'👥',title:'Groups',body:'Create a group to chat with several people at once. You can even import members from a CSV file.'},
  {icon:'🎙️',title:'Voice & calls',body:'Call a contact directly, or join a group voice channel to hang out with friends live.'},
  {icon:'🔒',title:'Your security',body:'Set up a passkey, two-factor authentication, or security questions any time in Settings.'},
  {icon:'🚀',title:'You\'re all set!',body:'That\'s the basics: enjoy SoCloudyBro!'}
];
let _tutorialStepIdx=0;
function shouldShowTutorial(){ return !localStorage.getItem('cc_tutorial_done'); }
// First-run sequencing: banners and toasts wait until the welcome tour is done so
// they don't pile up on top of it.
function _tutorialBusy(){
  try{
    const t=document.getElementById('tutorial-overlay');
    return shouldShowTutorial() || (!!t && t.style.display==='flex');
  }catch(e){ return false; }
}
// Runs fn once the tour is finished (or after ~2 minutes regardless, so a
// device that can't store the "tour done" flag still gets its banners).
function _afterTutorial(fn,tries){
  tries=(tries===undefined)?80:tries;
  if(!_tutorialBusy()||tries<=0){ fn(); return; }
  setTimeout(function(){ _afterTutorial(fn,tries-1); },1500);
}
function startTutorial(){
  _tutorialStepIdx=0;
  renderTutorialStep();
  document.getElementById('tutorial-overlay').style.display='flex';
}
function renderTutorialStep(){
  const step=TUTORIAL_STEPS[_tutorialStepIdx];
  document.getElementById('tutorial-step-icon').textContent=step.icon;
  document.getElementById('tutorial-step-title').textContent=step.title;
  document.getElementById('tutorial-step-body').textContent=step.body;
  document.getElementById('tutorial-next-btn').textContent=_tutorialStepIdx===TUTORIAL_STEPS.length-1?'Get Started':'Next';
  const dots=document.getElementById('tutorial-dots');
  dots.innerHTML=TUTORIAL_STEPS.map((_,i)=>`<span style="width:6px;height:6px;border-radius:50%;background:${i===_tutorialStepIdx?'var(--accent)':'var(--border2)'}"></span>`).join('');
}
function tutorialNext(){
  _tutorialStepIdx++;
  if(_tutorialStepIdx>=TUTORIAL_STEPS.length){ skipTutorial(); return; }
  renderTutorialStep();
}
function skipTutorial(){
  saveLocal('cc_tutorial_done','1');
  document.getElementById('tutorial-overlay').style.display='none';
}

let _pendingTotpSecret=null;
// -- SECURITY QUESTIONS (account recovery) ---------------------------------
const SECQ_LABELS={
  pet:"What was the name of your first pet?",
  school:"What elementary school did you attend?",
  city:"What city were you born in?",
  food:"What is your favorite food?",
  street:"What street did you grow up on?",
  mother_maiden:"What is your mother's maiden name?",
  childhood_friend:"What was the name of your best childhood friend?",
  first_car:"What was the make of your first car?",
  sport:"What sport did you play in school?",
  movie:"What is your all-time favourite movie?",
  teacher:"What was your favourite teacher's last name?",
  nickname:"What was your childhood nickname?",
  birth_hospital:"What hospital were you born in?",
  first_job:"What was your first job?",
  holiday:"What was your favourite holiday destination as a child?",
};
function onSecqSelectChange(selectId, customId){
  const sel=document.getElementById(selectId);
  const inp=document.getElementById(customId);
  if(!sel||!inp) return;
  inp.style.display=sel.value==='custom'?'block':'none';
  if(sel.value==='custom') inp.focus();
}
function normalizeSecAnswer(a){ return String(a||'').trim().toLowerCase(); }
function _secqGetQ(selectId, customId){
  const sel=document.getElementById(selectId);
  if(!sel) return '';
  if(sel.value==='custom'){
    const t=(document.getElementById(customId)||{}).value||'';
    return t.trim()?t.trim():'custom';
  }
  return SECQ_LABELS[sel.value]||sel.value;
}
function openSecurityQuestionsSetup(){
  if(!me) return;
  document.getElementById('secq-a1').value='';
  document.getElementById('secq-a2').value='';
  document.getElementById('secq-error').textContent='';
  ['secq-q1-custom','secq-q2-custom'].forEach(id=>{ const el=document.getElementById(id); if(el) el.style.display='none'; });
  openModal('secq-setup-modal');
}
async function saveSecurityQuestions(){
  if(!await scbFreshSignIn()) return;
  const err=document.getElementById('secq-error'); err.textContent='';
  const q1Key=document.getElementById('secq-q1').value;
  const q2Key=document.getElementById('secq-q2').value;
  const q1Text=_secqGetQ('secq-q1','secq-q1-custom');
  const q2Text=_secqGetQ('secq-q2','secq-q2-custom');
  const a1=document.getElementById('secq-a1').value.trim();
  const a2=document.getElementById('secq-a2').value.trim();
  if(q1Text===q2Text||(q1Key!=='custom'&&q1Key===q2Key)){ err.textContent=scbErr('SCB-RECOV-01','Pick two different questions.'); return; }
  if(!a1||!a2){ err.textContent=scbErr('SCB-RECOV-02','Answer both questions.'); return; }
  if(q1Key==='custom'&&q1Text==='custom'){ err.textContent='Type your first question.'; return; }
  if(q2Key==='custom'&&q2Text==='custom'){ err.textContent='Type your second question.'; return; }
  try{
    const hash1=await hashPasswordV3(normalizeSecAnswer(a1));
    const hash2=await hashPasswordV3(normalizeSecAnswer(a2));
    const users=await getUsers();
    const u=users.find(x=>x.number===me.number);
    const secQuestions=[{q:q1Text,hash:hash1},{q:q2Text,hash:hash2}];
    await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/secQuestions').set(secQuestions);
    if(u) u.secQuestions=secQuestions.map(x=>({q:x.q}));
    await saveUsers(users);
    me.secQuestions=secQuestions; saveStorage();
    closeModal('secq-setup-modal');
    updateSecQStatusUI();
    if(typeof checkSecuritySetupNudge==='function') checkSecuritySetupNudge();
    showToast('Security questions saved','You can use these to recover your account.');
  }catch(e){ err.textContent=scbErr('SCB-RECOV-03','Your security questions couldn\'t be saved. The server rejected the update.',e.message); }
}
function updateSecQStatusUI(){
  const sub=document.getElementById('secq-status-text');
  const btn=document.getElementById('secq-btn-text');
  if(!sub||!btn) return;
  if(me&&Array.isArray(me.secQuestions)&&me.secQuestions.length===2){
    sub.textContent='Set. You can use these to recover your account';
    btn.textContent='Change';
  }else{
    sub.textContent='Not set. The only way to recover your account if you forget your password';
    btn.textContent='Set Up';
  }
}

// -- ACCOUNT RECOVERY (login-side, uses the security questions above) ------
let _recoverState=null; // {number, secQuestions}
function openRecoverAccount(){
  document.getElementById('recover-number-input').value='';
  document.getElementById('recover-number-error').textContent='';
  document.getElementById('recover-step-number').style.display='block';
  document.getElementById('recover-step-questions').style.display='none';
  document.getElementById('recover-step-2fa').style.display='none';
  document.getElementById('recover-step-newpass').style.display='none';
  document.getElementById('recover-step-btn').textContent='Continue';
  document.getElementById('recover-account-sub').textContent='Enter your account number to begin.';
  _recoverState=null;
  openModal('recover-account-modal');
}
async function recoverSubmitStep(){
  if(!_recoverState){
    // Step 1: look up the account and check it actually has security questions set
    const err=document.getElementById('recover-number-error'); err.textContent='';
    const num=parseInt(document.getElementById('recover-number-input').value);
    if(!num){ err.textContent=scbErr('SCB-RECOV-04','Enter a valid account number.'); return; }
    try{
      const asked=await _recoveryQuestions(num);
      const u=asked ? (asked.exists ? {secQuestions:asked.questions&&asked.questions.map(q=>({q}))} : undefined)
        : (await getUsers(num)).find(x=>x.number===num);
      if(!u){ err.textContent=scbErr('SCB-RECOV-05','No account found with that number.'); return; }
      if(!Array.isArray(u.secQuestions)||u.secQuestions.length!==2){ err.textContent=scbErr('SCB-RECOV-06','This account has no security questions set up, recovery isn\'t available.'); return; }
      _recoverState={number:num,server:!!asked,secQuestions:u.secQuestions,totpEnabled:u.totpEnabled,totpSecret:u.totpSecret,trustedDevices:u.trustedDevices};
      document.getElementById('recover-q1-label').textContent=SECQ_LABELS[u.secQuestions[0].q]||u.secQuestions[0].q;
      document.getElementById('recover-q2-label').textContent=SECQ_LABELS[u.secQuestions[1].q]||u.secQuestions[1].q;
      document.getElementById('recover-a1-input').value='';
      document.getElementById('recover-a2-input').value='';
      document.getElementById('recover-answers-error').textContent='';
      document.getElementById('recover-step-number').style.display='none';
      document.getElementById('recover-step-questions').style.display='block';
      document.getElementById('recover-account-sub').textContent='Answer both questions correctly to continue.';
      document.getElementById('recover-step-btn').textContent='Verify';
    }catch(e){ err.textContent=scbErr('SCB-RECOV-07','That account number couldn\'t be looked up. The server request failed.',e.message); }
  }else if(_recoverState.needCode&&!_recoverState.verified){
    // Step 2b: two-factor code. Only reached when this account has 2FA on - the
    // two security answers alone are no longer enough to mint a session for it
    // (fixed Dec 22 2026: the Worker used to skip the 2FA check entirely for
    // this recovery path, so anyone who knew or guessed the two answers could
    // get in with no code at all, same as if 2FA were off).
    const err=document.getElementById('recover-2fa-error'); err.textContent='';
    const recoverKey='recover_'+_recoverState.number;
    const rl=_checkLoginRateLimit(recoverKey);
    if(rl&&rl.until>Date.now()){
      err.textContent=scbErr('SCB-RECOV-13','Too many incorrect attempts. Try again in '+Math.ceil((rl.until-Date.now())/60000)+' minute(s).');
      return;
    }
    const entered=document.getElementById('recover-2fa-code-input').value.trim();
    const isBackup=!/^\d{6}$/.test(entered)&&looksLikeBackupCode(entered);
    if(!isBackup&&!/^\d{6}$/.test(entered)){ err.textContent=scbErr('SCB-RECOV-14','Enter the 6-digit code, or a backup code.'); return; }
    try{
      if(isBackup) _scbMintBackup=entered; else _scbMintTotp=entered;
      let ok, signedIn=false;
      _lastMintStatus=0; _lastMintTwoFa=null;
      try{
        signedIn=await _tryUpgradeToCustomAuth(_recoverState.number,{secAnswers:_recoverState.answers,check2fa:true});
        ok=signedIn&&(_lastMintTwoFa==='verified'||_lastMintTwoFa==='trusted');
      }finally{ _scbMintTotp=null; _scbMintBackup=null; }
      if(!ok){
        _sayCodeSource();
        if(_codeJustMailed()){ document.getElementById('recover-2fa-code-input').value=''; return; }
        const why=_codeNotChecked(signedIn);
        if(why){ err.textContent=why; return; }
        _recordLoginFailure(recoverKey); err.textContent=scbErr('SCB-RECOV-15','Incorrect code.'); return; }
      _clearLoginRateLimit(recoverKey);
      _recoverState.verified=true;
      document.getElementById('recover-step-2fa').style.display='none';
      document.getElementById('recover-step-newpass').style.display='block';
      document.getElementById('recover-newpass-input').value='';
      document.getElementById('recover-newpass-error').textContent='';
      document.getElementById('recover-account-sub').textContent='Choose a new password.';
      document.getElementById('recover-step-btn').textContent='Reset Password';
      if(isBackup) showToast('Backup code used','It cannot be used again. Make new codes in Settings → Two-Factor Authentication.');
    }catch(e){ err.textContent=scbErr('SCB-RECOV-16','Your code couldn\'t be checked. The server request failed.',e.message); }
  }else if(!_recoverState.verified){
    // Step 2: verify both answers
    const err=document.getElementById('recover-answers-error'); err.textContent='';
    const recoverKey='recover_'+_recoverState.number;
    const rl=_checkLoginRateLimit(recoverKey);
    if(rl&&rl.until>Date.now()){
      err.textContent=scbErr('SCB-RECOV-10','Too many incorrect attempts. Try again in '+Math.ceil((rl.until-Date.now())/60000)+' minute(s).');
      return;
    }
    const a1=document.getElementById('recover-a1-input').value;
    const a2=document.getElementById('recover-a2-input').value;
    try{
      // With a server that sends the questions, it also checks the answers: the hashes never reach this device.
      const ok1=_recoverState.server||await verifyPassword(normalizeSecAnswer(a1),_recoverState.secQuestions[0].hash);
      const ok2=_recoverState.server||await verifyPassword(normalizeSecAnswer(a2),_recoverState.secQuestions[1].hash);
      if(!ok1||!ok2){ _recordLoginFailure(recoverKey); err.textContent=scbErr('SCB-RECOV-08','One or both answers are incorrect.'); return; }
      // The check above is a fast local pre-check (same public-read hashes
      // anyone could read anyway) — the thing that actually authorizes the
      // password write in step 3 is this: trade the plain anonymous session
      // for a real one, independently re-verified server-side against the
      // SAME two answers (see the Worker's secAnswers proof type). Without
      // this, saveUsers() in step 3 would still be writing as an anonymous
      // session that doesn't match the target account, and the users/$uid
      // rule would reject it — account recovery would locally say "verified"
      // and then fail to actually reset anything.
      // An account with 2FA on also needs that code - same requirement the
      // Worker enforces, decided here first so "wrong answers" and "need a
      // code" never get confused with each other (both would otherwise come
      // back from the Worker as the same plain failure).
      const need2fa=!_recoverState.server&&_totpRequired({totpEnabled:_recoverState.totpEnabled,totpSecret:_recoverState.totpSecret})
        &&!(await isThisDeviceTrusted({number:_recoverState.number,trustedDevices:_recoverState.trustedDevices}));
      if(need2fa){
        _recoverState.needCode=true;
        _recoverState.answers=[a1,a2];
        document.getElementById('recover-step-questions').style.display='none';
        document.getElementById('recover-step-2fa').style.display='block';
        document.getElementById('recover-2fa-code-input').value='';
        document.getElementById('recover-2fa-error').textContent='';
        _sayCodeSource();
        document.getElementById('recover-step-btn').textContent='Verify Code';
        return;
      }
      const upgraded=await _tryUpgradeToCustomAuth(_recoverState.number,{secAnswers:[a1,a2],check2fa:true});
      const serverAsks2fa=!upgraded&&_lastMintNeed2fa;
      if(serverAsks2fa){
        _recoverState.needCode=true; _recoverState.answers=[a1,a2];
        document.getElementById('recover-step-questions').style.display='none';
        document.getElementById('recover-step-2fa').style.display='block';
        document.getElementById('recover-2fa-code-input').value='';
        document.getElementById('recover-2fa-error').textContent='';
        _sayCodeSource();
        document.getElementById('recover-step-btn').textContent='Verify Code';
        return;
      }
      if(!upgraded){ _recordLoginFailure(recoverKey); err.textContent=scbErr('SCB-RECOV-12','Your answers couldn\'t be verified by the server. Check your connection and try again.'); return; }
      _clearLoginRateLimit(recoverKey);
      _recoverState.verified=true;
      document.getElementById('recover-step-questions').style.display='none';
      document.getElementById('recover-step-newpass').style.display='block';
      document.getElementById('recover-newpass-input').value='';
      document.getElementById('recover-newpass-error').textContent='';
      document.getElementById('recover-account-sub').textContent='Choose a new password.';
      document.getElementById('recover-step-btn').textContent='Reset Password';
    }catch(e){ err.textContent=scbErr('SCB-RECOV-09','Your recovery answers couldn\'t be checked. The server request failed.',e.message); }
  }else{
    // Step 3: set the new password
    const err=document.getElementById('recover-newpass-error'); err.textContent='';
    const newPwd=document.getElementById('recover-newpass-input').value.trim(); // log-in trims, so this must too
    if(!newPwd||newPwd.length<8){ err.textContent=scbErr('SCB-RECOV-10','Password must be at least 8 characters.'); return; }
    try{
      const users=await getUsers(_recoverState.number);
      const u=users.find(x=>x.number===_recoverState.number);
      let newHash='';
      if(u){
        newHash=await hashPasswordV3(newPwd);
        // An admin reset can ask for a new password (adminResetAccount's second
        // checkbox). Setting one is what satisfies that, whichever route they
        // took to get here, so clear the flag in the same write.
        u.mustChangePassword=false;
        // The owner-only copy goes first and a failure is shown: for most accounts it is the only one.
        await fbdb.ref(USERS_PRIVATE+'/'+u.number+'/pwd').set(newHash);
        // Replace the shared hash only where one still exists (the server prefers it); never add one.
        if(u.pwd) u.pwd=newHash;
      }
      await saveUsers(users);
      // If this was the signed-in account choosing its own new password, keep
      // the local copy in step so registerOrUpdate() doesn't push the old hash
      // back and so the prompt doesn't reappear on the next launch.
      if(u&&me&&me.number===u.number){
        me.pwd=newHash;
        me.mustChangePassword=false;
        try{ saveStorage(); }catch(e){}
        // Re-sync E2E key under the new password so other devices can restore it
        _loginRawPwd=newPwd;
        try{
          sessionStorage.removeItem('e2e_synced_'+me.number);
          const privStored=localStorage.getItem('cc_e2e_priv_'+me.number);
          if(privStored) await _syncE2EKeyToCloud(newPwd,me.number,JSON.parse(privStored));
        }catch(e){}
      }
      closeModal('recover-account-modal');
      showToast('Password reset','You can now log in with your new password.');
      _recoverState=null;
    }catch(e){ _loginRawPwd=null; err.textContent=scbErr('SCB-RECOV-11','Your new password couldn\'t be saved. The server rejected the update.',e.message); }
  }
}

function onToggleTotpClick(){
  if(!me) return;
  if(me.totpEnabled){
    if(confirm('Turn off two-factor authentication?')) disableTotp();
  } else {
    openTotpSetup();
  }
}

// -- FACE SIGN-IN RETIRED --------------------------------------------------
// Accounts that used face recognition get a notice pointing them to passkeys,
// until they add one or dismiss it.
function checkFaceRemovalNotice(){
  if(!me) return;
  const u=(usersCache||[]).find(x=>x.number===me.number);
  if(!u||!u.faceMfaEnabled){ _removeBannerRow('face-removed-banner'); return; }
  const bar=_bannerRow('face-removed-banner');
  bar.textContent='';
  bar.style.background='#4C46C4';
  const text=document.createElement('span');
  text.className='tbr-text';
  text.textContent='Face sign-in has been removed. Add a passkey to keep using your face or fingerprint on this device.';
  const add=document.createElement('button');
  add.className='tbr-btn tbr-btn-action';
  add.style.color='#4C46C4';
  add.textContent='Add passkey';
  add.onclick=registerPasskey;
  const close=document.createElement('button');
  close.className='tbr-dismiss';
  close.textContent='✕';
  close.setAttribute('aria-label','Dismiss');
  close.onclick=dismissFaceRemovalNotice;
  bar.append(text,add,close);
  _updateBannerStackHeight();
}
async function dismissFaceRemovalNotice(){
  _removeBannerRow('face-removed-banner');
  const u=me&&(usersCache||[]).find(x=>x.number===me.number);
  if(!u||!u.faceMfaEnabled) return;
  delete u.faceMfaEnabled;
  try{ await fbdb.ref(USERS_BIN+'/'+me.number+'/faceMfaEnabled').remove(); }
  catch(e){ console.warn('Could not clear the face sign-in notice',e); }
}// -- BACKUP CODES (a way in if the authenticator app is lost) ------------------
// 10 one-time codes made when 2FA is turned on (or on request). Only their
// hashes are stored (users_private/<n>/backupCodes/<hash>:true); the Worker
// checks a code and deletes it, so each works once. Shown once, to copy or save.
const BACKUP_CODE_COUNT=10;
const BACKUP_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
var _shownBackupCodes=[];
function generateBackupCodes(n){
  const out=[]; n=n||BACKUP_CODE_COUNT;
  while(out.length<n){
    const b=new Uint8Array(8); crypto.getRandomValues(b);
    let c=''; for(let i=0;i<8;i++) c+=BACKUP_ALPHABET[b[i]&31];
    c=c.slice(0,4)+'-'+c.slice(4);
    if(!out.includes(c)) out.push(c);
  }
  return out;
}
function normalizeBackupCode(c){ return String(c||'').toUpperCase().replace(/[^A-Z0-9]/g,''); }
function looksLikeBackupCode(c){ return /^[A-Z2-9]{8}$/.test(normalizeBackupCode(c)) && !/^\d{6}$/.test(String(c).trim()); }
async function hashBackupCode(number,code){ return _sha256Hex('scb-backup:'+number+':'+normalizeBackupCode(code)); }
async function saveBackupCodes(codes){
  const map={};
  for(const c of codes) map[await hashBackupCode(me.number,c)]=true;
  await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/backupCodes').set(map);
}
function backupCodesText(codes){
  return 'SoCloudyBro backup codes\n'
    +'Account: #'+(_backupCodesFor||(me&&me.number)||'')+'\n'
    +'Made: '+new Date().toISOString().slice(0,10)+'\n\n'
    +'Use one of these at login if you lose your authenticator app.\n'
    +'Each code works once. Keep this file private and somewhere safe.\n\n'
    +codes.map((c,i)=>(i+1)+'. '+c).join('\n')+'\n';
}
function showBackupCodes(codes){
  _shownBackupCodes=codes.slice();
  const list=document.getElementById('backup-codes-list');
  if(list){ list.textContent=''; codes.forEach(c=>{ const d=document.createElement('div'); d.className='backup-code'; d.textContent=c; list.appendChild(d); }); }
  openModal('backup-codes-modal');
}
function copyBackupCodes(){
  const text=backupCodesText(_shownBackupCodes);
  const done=()=>showToast('Copied','Your backup codes are on the clipboard.');
  const fallback=()=>{ const t=document.createElement('textarea'); t.value=text; t.style.cssText='position:fixed;opacity:0'; document.body.appendChild(t); t.select(); try{ document.execCommand('copy'); done(); }catch(e){ showToast('Copy failed','Select the codes and copy them by hand.'); } t.remove(); };
  if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done,fallback); else fallback();
}
function downloadBackupCodes(){
  const blob=new Blob([backupCodesText(_shownBackupCodes)],{type:'text/plain'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='SoCloudyBro-backup-codes.txt';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
// What "I saved them" leads to: turning two-factor on.
let _afterBackupCodes=null, _backupCodesFor=null;
function closeBackupCodes(){ const next=_afterBackupCodes; _afterBackupCodes=null; _backupCodesFor=null; if(next) setTimeout(next,0); _shownBackupCodes=[]; closeModal('backup-codes-modal'); const l=document.getElementById('backup-codes-list'); if(l) l.textContent=''; refreshBackupCodesCount(); }
async function makeBackupCodes(){
  if(!me||!me.totpEnabled) return;
  const codes=generateBackupCodes();
  try{ await saveBackupCodes(codes); }
  catch(e){ showToast('Backup codes not saved',scbErr('SCB-SEC-23','Backup codes couldn\'t be saved. The server rejected the update.',(e&&e.message)||'')); return; }
  showBackupCodes(codes);
}
async function onNewBackupCodesClick(){
  if(!await scbFreshSignIn()) return;
  if(!confirm('Make new backup codes? Your old codes will stop working.')) return;
  makeBackupCodes();
}
async function refreshBackupCodesCount(){
  const row=document.getElementById('backup-codes-row'), sub=document.getElementById('backup-codes-status');
  if(!row||!sub) return;
  if(!(me&&me.totpEnabled)){ row.style.display='none'; return; }
  row.style.display='';
  try{
    const snap=await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/backupCodes').get();
    const n=snap.exists()?Object.keys(snap.val()||{}).length:0;
    sub.textContent=n?(n+' unused: each works once, if you lose your authenticator app'):'None left. Make new ones so you can get in if you lose your app';
  }catch(e){ sub.textContent='One-time codes for if you lose your authenticator app'; }
}
async function openTotpSetup(){
  if(!await scbFreshSignIn()) return;
  _afterBackupCodes=null;
  if(typeof recoveryReady==='function'&&!await recoveryReady(openTotpSetup)) return;
  _pendingTotpSecret=generateTotpSecret();
  document.getElementById('totp-secret-display').value=_pendingTotpSecret;
  document.getElementById('totp-confirm-code').value='';
  document.getElementById('totp-setup-error').textContent='';
  openModal('totp-setup-modal');
}
function copyTotpSecret(){
  const el=document.getElementById('totp-secret-display');
  el.select();
  try{ navigator.clipboard.writeText(el.value); showToast('Copied',''); }catch(e){}
}
async function confirmTotpSetup(){
  const code=document.getElementById('totp-confirm-code').value.trim();
  const err=document.getElementById('totp-setup-error');
  err.textContent='';
  if(!/^\d{6}$/.test(code)){ err.textContent=scbErr('SCB-SEC-07','Enter the 6-digit code.'); return; }
  const ok=await verifyTotpCode(_pendingTotpSecret,code);
  if(!ok){ err.textContent=scbErr('SCB-SEC-08','Incorrect code. Check the app and try again.'); return; }
  // The codes come first. Two-factor goes on when the person says they have them, so nobody is left without.
  const codes=generateBackupCodes();
  try{ await saveBackupCodes(codes); }
  catch(e){ err.textContent=scbErr('SCB-SEC-23','Backup codes couldn\'t be saved. The server rejected the update.',(e&&e.message)||''); return; }
  _afterBackupCodes=_turnOnTotp;
  closeModal('totp-setup-modal');
  showBackupCodes(codes);
}
async function _turnOnTotp(){
  try{
    const users=await getUsers();
    const u=users.find(x=>x.number===me.number);
    if(u){
      u.totpEnabled=true;
      if(isFeatureEnabled('private_secrets',false)){
        // Secret goes to the owner-only node; the shared record only says 2FA is on.
        await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/totpSecret').set(_pendingTotpSecret);
        delete u.totpSecret;
      }else u.totpSecret=_pendingTotpSecret;
    }
    await saveUsers(users);
    me.totpEnabled=true; saveStorage();
    updateTotpStatusUI();
    showToast('2FA enabled','You will be asked for a code on future logins.');
  }catch(e){ showToast('2FA is not on',scbErr('SCB-SEC-09','Two-factor authentication couldn\'t be enabled. The server rejected the update.',e.message)); }
}
async function disableTotp(){
  if(!await scbFreshSignIn()) return;
  try{
    const users=await getUsers();
    const u=users.find(x=>x.number===me.number);
    if(u){ u.totpEnabled=false; u.totpSecret=''; }
    await saveUsers(users);
    try{ await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/totpSecret').remove(); }catch(e){ console.warn('could not clear the private 2FA secret',e&&e.message); }
    try{ await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/backupCodes').remove(); }catch(e){ console.warn('could not clear the backup codes',e&&e.message); }
    me.totpEnabled=false; saveStorage();
    updateTotpStatusUI();
    showToast('2FA disabled','');
  }catch(e){ showToast('Failed',scbErr('SCB-SEC-10','Two-factor authentication couldn\'t be turned off. The server rejected the change.',(e.message||''))); }
}
function updateTotpStatusUI(){
  const sub=document.getElementById('totp-status-text');
  const btn=document.getElementById('totp-btn-text');
  const nudge=document.getElementById('totp-nudge-badge');
  if(!sub||!btn) return;
  if(me&&me.totpEnabled){ sub.textContent='On: an authenticator app code is required at login'; btn.textContent='Disable'; if(nudge) nudge.style.display='none'; }
  else{ sub.textContent='Off. Use an authenticator app for an extra login step'; btn.textContent='Enable'; if(nudge) nudge.style.display='inline-block'; }
  refreshBackupCodesCount();
}
function toggleCompactSidebar(on){
  document.body.classList.toggle('sb-compact',on);
  saveLocal('cc_sb_compact',on?'1':'0');
}
function initSidebarLayoutPref(){
  const on=localStorage.getItem('cc_sb_compact')==='1';
  document.body.classList.toggle('sb-compact',on);
  const cb=document.getElementById('compact-sidebar-toggle');
  if(cb) cb.checked=on;
}
function toggleNoiseSuppress(on){
  saveLocal('cc_noise_suppress',on?'1':'0');
}
function initNoiseSuppressPref(){
  const cb=document.getElementById('noise-suppress-toggle');
  if(cb) cb.checked=localStorage.getItem('cc_noise_suppress')!=='0'; // on by default
}

let pending2fa=null; // {user, pwdToStore}
var _scbCodeSpentFor=null; // number whose 2FA code was already used for this sign-in
// 2FA applies when it is on and either this device can see the secret (older
// accounts) or the secret has moved to users_private and the Worker checks the
// code (the 'private_secrets' flag).
function _totpRequired(user){ return !!(user&&user.totpEnabled&&(user.totpSecret||isFeatureEnabled('private_secrets',false))); }
// Login rate limiting: max 5 attempts per identity per 5 minutes
function _loginRateLimitKey(identity){ return 'cc_ratelimit_'+String(identity).toLowerCase(); }
function _checkLoginRateLimit(identity){
  try{
    const raw=localStorage.getItem(_loginRateLimitKey(identity));
    if(!raw) return null;
    const data=JSON.parse(raw);
    if(Date.now()>data.until) return null; // window expired
    return data;
  }catch(e){ return null; }
}
function _recordLoginFailure(identity){
  try{
    const key=_loginRateLimitKey(identity);
    const raw=localStorage.getItem(key);
    let data=raw?JSON.parse(raw):{count:0,until:0};
    // Only start over once a lock has actually expired. `until` is 0 until the 5th
    // failure, so testing `now>until` alone reset the count on every attempt and
    // the lockout never triggered.
    if(data.until&&Date.now()>data.until){ data={count:0,until:0}; }
    data.count+=1;
    if(data.count>=5) data.until=Date.now()+5*60*1000; // lock 5 min after 5 failures
    localStorage.setItem(key,JSON.stringify(data));
    return data;
  }catch(e){ return {count:1,until:0}; }
}
function _clearLoginRateLimit(identity){
  try{ localStorage.removeItem(_loginRateLimitKey(identity)); }catch(e){}
}

async function submitLogin() {
  const identity = document.getElementById('login-email').value.trim();
  const pwd = document.getElementById('login-password').value.trim();
  const err = document.getElementById('login-error'); err.textContent = '';

  if(loginByNumber){
    const num = parseInt(identity);
    if(!num || num<1000) { err.textContent = scbErr('SCB-AUTH-08','Enter a valid number.'); return; }
  } else {
    if(!identity || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity)) { err.textContent = scbErr('SCB-AUTH-09','Enter a valid email address.'); return; }
  }
  if(!pwd) { err.textContent = scbErr('SCB-AUTH-10','Enter your password.'); return; }

  // Rate limit check before hitting Firebase
  const rl=_checkLoginRateLimit(identity);
  if(rl&&rl.until>Date.now()){
    const secsLeft=Math.ceil((rl.until-Date.now())/1000);
    err.textContent=scbErr('SCB-AUTH-17',`Too many failed attempts. Try again in ${secsLeft} seconds.`);
    return;
  }

  const btn = document.getElementById('login-btn');
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';

  try {
    // Sign in first, read the account second: visitors never need the account list.
    const number = loginByNumber ? parseInt(identity) : await scbLookupAccountByEmail(identity);
    const first = await scbSignInFirst(number, {password:pwd});
    if(first==='locked'){ err.textContent = scbErr('SCB-AUTH-26','Too many failed attempts. Try again in 5 minutes.'); return; }
    if(first==='refused'){ err.textContent = scbErr('SCB-AUTH-12','This account has been suspended.'); return; }
    if(first==='lockdown'){ err.textContent = scbErr('SCB-AUTH-25','SoCloudyBro is offline for safety. Please try again later.'); return; }
    if(first==='need2fa'){
      _loginRawPwd = pwd; _loginGoogleCredential = null;
      _clearLoginRateLimit(identity);
      _askLogin2fa(number);
      return;
    }
    let user;
    if(first!=='wrong'){
      let users = [];
      try{ users = await getUsers(...(number?[number]:[])); }
      catch(e){
        if(!_isDenied(e)) throw e;
        // The list is closed to visitors, so only the server can check this log-in.
      }
      // With nobody readable, known and unknown accounts look the same here. Never say this when the list
      // did load: the different wording would show which numbers have an account.
      if(!users.length && first==='unavailable' && (number||_emailLookupFailed)){ err.textContent = scbErr('SCB-AUTH-25','Your password couldn\'t be checked because the server didn\'t answer. Try again in a moment.'); return; }
      user = first==='in' ? users.find(u => u.number === number)
        : loginByNumber ? users.find(u => u.number === number)
        : users.length ? await scbFindUserByEmail(users, identity) : undefined;
    }
    if(!user) {
      // Same wording and same attempt counter as a wrong password, so this screen
      // cannot be used to find out which numbers or emails have an account.
      const rd0=_recordLoginFailure(identity); const left0=5-rd0.count;
      err.textContent = scbErr('SCB-AUTH-14', left0>0
        ? `Incorrect number or password. ${left0} attempt${left0===1?'':'s'} left before temporary lockout.`
        : 'Too many failed attempts. Try again in 5 minutes.');
      return;
    }
    if(user.banned) { err.textContent = scbErr('SCB-AUTH-12','This account has been suspended.'); return; }
    // performScheduledAccountDeletion() anonymizes the record in place and
    // blanks `pwd`. The legacy-account path below deliberately treats an empty
    // `pwd` as "no password set yet — accept any and store it", which meant a
    // deleted account's number could be logged into by ANYONE with any
    // password at all, resurrecting it (registerOrUpdate() would immediately
    // rewrite the record from the new session). A deleted account is gone.
    if(user.deleted) { err.textContent = scbErr('SCB-AUTH-13','This account has been deleted.'); return; }

    // Check the password. Older accounts carry its hash on their record; newer
    // ones don't, so the server checks those. An account with no password at all
    // is refused by the server: accepting any password and storing it would let
    // anyone who knows the number take the account over.
    let passwordOk = first==='in';
    if(passwordOk){
      // The server already checked it.
    }else if(user.pwd){
      passwordOk = await verifyPassword(pwd, user.pwd);
    }else{
      const result = await checkPasswordWithServer(user.number, pwd);
      if(result==='unavailable'){ err.textContent = scbErr('SCB-AUTH-25','Your password couldn\'t be checked because the server didn\'t answer. Try again in a moment.'); return; }
      if(result==='locked'){ err.textContent = scbErr('SCB-AUTH-26','Too many failed attempts. Try again in 5 minutes.'); return; }
      passwordOk = result==='ok';
    }
    if(!passwordOk) {
      const rd=_recordLoginFailure(identity);
      const remaining=5-rd.count;
      err.textContent = scbErr('SCB-AUTH-14', remaining>0
        ? `Incorrect number or password. ${remaining} attempt${remaining===1?'':'s'} left before temporary lockout.`
        : 'Too many failed attempts. Try again in 5 minutes.');
      return;
    }
    _clearLoginRateLimit(identity);
    _loginRawPwd = pwd; // available for E2E cloud key sync/restore during this session
    // Clear any stale Google credential from an earlier login this session
    // (e.g. a failed Google attempt, or a different account entirely) —
    // otherwise finishLogin()'s _loginRawPwd-first check is fine on its
    // own here, but leaving a stale credential around is still a latent
    // trap for any future caller that checks it independently.
    _loginGoogleCredential = null;
    // Mint the real custom auth token right here, as soon as the password is
    // confirmed valid — NOT only at the end via finishLogin(). The branches
    // below (no email on file, 2FA) can all return early before
    // finishLogin() ever runs, and the "no email on file" branch in
    // particular writes to this user's own record (submitLoginSetEmail())
    // while still on the plain anonymous session if this isn't done first —
    // the users/$uid rule's self-write branch needs auth.token.number to
    // already equal this account's number, which only a minted token
    // provides. finishLogin() still calls this again at the very end for
    // every OTHER login path (such as passkeys) that reaches it
    // directly; re-running it here for password logins is a harmless no-op
    // if it already succeeded.
    // check2fa: the server says whether a code is needed, using the secret and trusted devices it holds.
    const serverVerified = first==='in' || await _tryUpgradeToCustomAuth(user.number, {password:pwd, check2fa:true});
    const serverAsks2fa = !serverVerified && _lastMintNeed2fa;
    if(typeof scbHydrateUserPrivate==='function') await scbHydrateUserPrivate(user);
    let pwdToStore = user.pwd || '';
    if(pwdToStore.indexOf('v3$')!==0){
      pwdToStore = await hashPasswordV3(pwd);
      // Move an older hash to the current format, in the owner-only record. Only
      // after the server accepted the password: the write needs that session.
      if(serverVerified && user.pwd){
        try{
          await fbdb.ref(USERS_PRIVATE+'/'+user.number+'/pwd').set(pwdToStore);
          user.pwd = pwdToStore;
        }catch(e){ console.warn('Password hash upgrade failed (non-fatal):',e.message); }
      }
    }
    // Risk-based login challenge: an unfamiliar country for an account with
    // established history requires explicit confirmation before continuing,
    // and forces 2FA even on an otherwise-trusted device (see below).
    const loginRisk = await _checkLoginRisk(user).catch(()=>({risky:false,country:null}));
    if(loginRisk.risky){
      const confirmed = await showRiskyLoginChallenge(loginRisk.country);
      if(!confirmed){ await scbDropSession(); return; }
      await _logSecurityEvent('risky_login_challenge','Confirmed sign-in from '+(loginRisk.country||'an unfamiliar location')).catch(()=>{});
    }

    // 2FA comes first, even when no email is on file yet: the add-email step
    // must not let anyone past the code. submit2faCode() shows the add-email
    // screen afterwards when pending2fa.needEmail is set.
    if(serverAsks2fa || (_totpRequired(user) && (loginRisk.risky || !(await isThisDeviceTrusted(user))))){
      pending2fa = { user, pwdToStore, needEmail: !user.email };
      _pendingEmailSetup = null;
      document.getElementById('login-2fa-code').value = '';
      document.getElementById('login-2fa-error').textContent = '';
      showAuthView('login-2fa-view');
      return;
    }

    // Accounts created before email/password login existed may have no email
    // on file — require one now so future logins work the normal way.
    if(!user.email){
      pending2fa = null;
      _pendingEmailSetup = { user, pwdToStore };
      document.getElementById('login-set-email-input').value='';
      document.getElementById('login-set-email-error').textContent='';
      showAuthView('login-set-email-view');
      return;
    }
    await finishLogin(user, pwdToStore);
  } catch(e) {
    _loginRawPwd = null; // clear sensitive credential on any error path
    selfHeal('SCB-AUTH-15', e, { context: 'finishLogin' });
    err.textContent = scbErr('SCB-AUTH-15','Log-in couldn\'t be completed. The server rejected or failed the sign-in request.',e.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Log In ↗';
  }
}
// Proves who this is to the server before anything about the account is read.
// 'in' · 'need2fa' · 'wrong' · 'locked' · 'refused' · 'lockdown' · 'unavailable' (read first, as before).
async function scbSignInFirst(number, proof){
  if(!number) return 'unavailable';
  _lastMintStatus=0; _lastMintNeed2fa=false;
  if(await _tryUpgradeToCustomAuth(number, {...proof, check2fa:true})) return 'in';
  if(_lastMintNeed2fa) return 'need2fa';
  return ({401:'wrong',403:'refused',429:'locked',503:'lockdown'})[_lastMintStatus]||'unavailable';
}
async function scbDropSession(){
  const cu=firebase.auth&&firebase.auth().currentUser;
  if(cu&&!cu.isAnonymous){ try{ await scbQuietSignOut(); await firebase.auth().signInAnonymously(); }catch(e){} }
}
// The code screen before the account record can be read: only the number is known until the code is accepted.
function _askLogin2fa(number){
  pending2fa={ user:{number}, pwdToStore:'', needRecord:true };
  _pendingEmailSetup=null;
  document.getElementById('login-2fa-code').value='';
  document.getElementById('login-2fa-error').textContent='';
  showAuthView('login-2fa-view');
}
async function _loadPending2faRecord(){
  const user=(await getUsers(pending2fa.user.number)).find(u=>u.number===pending2fa.user.number);
  if(!user) throw new Error('Account not found');
  if(typeof scbHydrateUserPrivate==='function') await scbHydrateUserPrivate(user);
  let pwdToStore=user.pwd||'';
  if(_loginRawPwd&&pwdToStore.indexOf('v3$')!==0) pwdToStore=await hashPasswordV3(_loginRawPwd);
  pending2fa={ user, pwdToStore, needEmail:!user.email };
}
// The two recovery questions an account chose, from the server. null while the server can't say.
async function _recoveryQuestions(number){
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),8000);
  try{
    const r=await fetch(MINT_TOKEN_ENDPOINT.replace(/mint-token$/,'recovery/questions'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({number}),signal:ctl.signal});
    const j=r.ok?await r.json():null;
    return j&&j.ok?j:null;
  }catch(e){ return null; }finally{ clearTimeout(timer); }
}
// True when the last email lookup got no answer, which is not the same as "no such account".
let _emailLookupFailed=false;
// Finds an account number from an email through the Worker, so login keeps working when emails are no longer
// in the public user list (EMAIL_DOB_PLAN.md, step 1). Returns a number, or null when unknown or on any failure.
async function scbLookupAccountByEmail(email){
  try{
    const em=String(email||'').trim().toLowerCase(); if(!em) return null;
    _emailLookupFailed=false;
    const r=await fetch(MINT_TOKEN_ENDPOINT.replace(/mint-token$/,'login-lookup'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:em})});
    if(!r.ok){ _emailLookupFailed=true; return null; } const j=await r.json(); return (j&&Number.isInteger(j.number))?j.number:null;
  }catch(e){ _emailLookupFailed=true; return null; }
}
async function scbFindUserByEmail(users,email){
  const em=String(email||'').trim().toLowerCase(); if(!em) return undefined;
  let u=users.find(x=>(x.email||'').toLowerCase()===em);
  if(!u && em){ const n=await scbLookupAccountByEmail(em); if(n!=null) u=users.find(x=>x.number===n)||(peopleByNeed()?(await getUsers(n)).find(x=>x.number===n):undefined); }
  return u;
}
let _pendingEmailSetup=null;
async function submitLoginSetEmail(){
  const err=document.getElementById('login-set-email-error'); err.textContent='';
  if(!_pendingEmailSetup){ err.textContent=scbErr('SCB-AUTH-16','Session expired. Log in again.'); return; }
  const email=document.getElementById('login-set-email-input').value.trim().toLowerCase();
  if(!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = scbErr('SCB-AUTH-17','Enter a valid email address.'); return; }
  try{
    const users=await getUsers(_pendingEmailSetup.user.number);
    const _dup=await scbFindUserByEmail(users,email);
    if(_dup && _dup.number!==_pendingEmailSetup.user.number){
      err.textContent=scbErr('SCB-AUTH-18','That email is already used by another account.'); return;
    }
    const u=users.find(x=>x.number===_pendingEmailSetup.user.number);
    if(u){ await scbSavePrivateEmail(u.number,email); }
    const user={..._pendingEmailSetup.user, email};
    const pwdToStore=_pendingEmailSetup.pwdToStore;
    const code=_pendingEmailSetup.code;
    _pendingEmailSetup=null;
    // 2FA was already checked before this screen (or does not apply).
    _scbMintTotp=code||null;
    try{ await finishLogin(user, pwdToStore); }
    finally{ _scbMintTotp=null; }
  }catch(e){ err.textContent=e.taken?scbErr('SCB-AUTH-18','That email is already used by another account.'):scbErr('SCB-AUTH-19','Your email address couldn\'t be saved. The server rejected the update.',e.message); }
}
// What to say when the server never judged a code, so it isn't called wrong or counted. null when it did.
// The code comes from the authenticator, or by email when that can't be checked.
function _sayCodeSource(){
  const to=_lastMintMailed;
  document.getElementById('login-2fa-note').hidden=!!to;
  document.getElementById('login-2fa-mailed').hidden=!to;
  document.getElementById('login-2fa-address').textContent=to||'';
  if(_recoverState) document.getElementById('recover-account-sub').textContent=to
    ?'Your authenticator can\'t be checked, so we emailed you a code. Enter it here. For a new code, go back and sign in again.'
    :'Enter your two-factor code to continue.';
}
// True when the server answered a typed code by emailing one: nothing was wrong with what was typed.
function _codeJustMailed(){ return _lastMintStatus===403&&!!_lastMintMailed; }
function _codeNotChecked(signedIn){
  if(signedIn||_lastMintTwoFa) return null;
  if(_lastMintStatus===429) return scbErr('SCB-AUTH-26','Too many failed attempts. Try again in 5 minutes.');
  if(_lastMintStatus===503) return scbErr('SCB-AUTH-25','SoCloudyBro is offline for safety. Please try again later.');
  if(_lastMintStatus===0||_lastMintStatus>=500) return scbErr('SCB-AUTH-23','Your two-factor code couldn\'t be checked. The server request failed.');
  return null;
}
async function submit2faCode(){
  const err=document.getElementById('login-2fa-error'); err.textContent='';
  if(!pending2fa){ err.textContent=scbErr('SCB-AUTH-20','Session expired. Log in again.'); return; }
  const entered=document.getElementById('login-2fa-code').value.trim();
  const isBackup=!/^\d{6}$/.test(entered)&&looksLikeBackupCode(entered);
  if(!isBackup&&!/^\d{6}$/.test(entered)){ err.textContent=scbErr('SCB-AUTH-21','Enter the 6-digit code, or a backup code.'); return; }
  // Rate-limit guessing, same as the password step above this one in the
  // login flow uses. verifyTotpCode() is a local crypto.subtle computation
  // with no network round-trip per attempt, so without this an attacker who
  // already has the password could brute-force all 1,000,000 six-digit
  // codes client-side in seconds. Keyed separately from the password
  // attempt-counter (prefixed 2fa_) so failing the password step doesn't
  // also eat into the 2FA attempt budget, or vice versa.
  const rlId='2fa_'+pending2fa.user.number;
  const rl=_checkLoginRateLimit(rlId);
  if(rl&&rl.count>=5){ err.textContent=scbErr('SCB-AUTH-22','Too many incorrect codes. Try again in 5 minutes.'); return; }
  const btn=document.getElementById('login-2fa-btn'); btn.disabled=true; btn.innerHTML='<span class="spinner"></span>';
  try{
    let ok, signedIn=false;
    _lastMintStatus=0;
    if(isBackup){
      // Backup codes are always checked by the Worker, which also uses it up.
      _scbMintBackup=entered; _lastMintTwoFa=null;
      try{
        const proof=_loginRawPwd?{password:_loginRawPwd}:(_loginGoogleCredential?{googleCredential:_loginGoogleCredential}:null);
        signedIn=!!proof&&await _tryUpgradeToCustomAuth(pending2fa.user.number,proof);
        ok=signedIn&&_lastMintTwoFa==='verified';
        if(ok) _scbCodeSpentFor=String(pending2fa.user.number);
        else{
          const cu=firebase.auth&&firebase.auth().currentUser;
          if(cu&&!cu.isAnonymous){ try{ await scbQuietSignOut(); await firebase.auth().signInAnonymously(); }catch(e){} }
        }
      }finally{ _scbMintBackup=null; }
    }else{
      // The server checks the code. Only while it doesn't (an older server) is the code checked here.
      _scbMintTotp=entered; _lastMintTwoFa=null; _lastMintNeed2fa=false;
      try{
        const proof=_loginRawPwd?{password:_loginRawPwd,check2fa:true}:(_loginGoogleCredential?{googleCredential:_loginGoogleCredential,check2fa:true}:null);
        const minted=signedIn=!!proof&&await _tryUpgradeToCustomAuth(pending2fa.user.number,proof);
        ok=minted&&_lastMintTwoFa==='verified';
        if(!ok&&!_lastMintNeed2fa&&pending2fa.user.totpSecret) ok=await verifyTotpCode(pending2fa.user.totpSecret,entered);
        else if(!ok) ok=minted&&_lastMintTwoFa==='trusted';
        // A code works once. This one is spent, so finishLogin() must not send it again.
        if(ok&&minted) _scbCodeSpentFor=String(pending2fa.user.number);
        if(!ok){
          // Refused, but the server may already have handed this device an account
          // session (it does when it isn't checking). Drop it: back to anonymous.
          const cu=firebase.auth&&firebase.auth().currentUser;
          if(cu&&!cu.isAnonymous){ try{ await scbQuietSignOut(); await firebase.auth().signInAnonymously(); }catch(e){} }
        }
      }finally{ _scbMintTotp=null; }
    }
    if(!ok){
      _sayCodeSource();
      if(_codeJustMailed()){ document.getElementById('login-2fa-code').value=''; return; }
      // An account whose secret is on this device was still checked here, so that one counts.
      const why=isBackup||!pending2fa.user.totpSecret?_codeNotChecked(signedIn):null;
      if(why){ err.textContent=why; return; }
      const rd=_recordLoginFailure(rlId);
      const remaining=5-rd.count;
      err.textContent=scbErr('SCB-AUTH-22', remaining>0
        ? `Incorrect code. ${remaining} attempt${remaining===1?'':'s'} left before temporary lockout.`
        : 'Too many incorrect codes. Try again in 5 minutes.');
      return;
    }
    _clearLoginRateLimit(rlId);
    if(pending2fa.needRecord) await _loadPending2faRecord();
    const trustEl=document.getElementById('login-2fa-trust-device');
    if(trustEl&&trustEl.checked) await trustThisDevice(pending2fa.user).catch(()=>{});
    // The Worker checks the code too when it enforces 2FA, so send it along
    // with the sign-in request that finishLogin() makes.
    if(pending2fa.needEmail){
      // The first sign-in had no code, so the private email could not be read then.
      // The code is accepted and this device now holds the account session: read it again.
      if(typeof scbHydrateUserPrivate==='function'){
        await scbHydrateUserPrivate(pending2fa.user);
        if(pending2fa.user.email) pending2fa.needEmail=false;
      }
    }
    if(pending2fa.needEmail){
      // Code accepted; now ask for the missing email, then finish.
      _pendingEmailSetup={ user:pending2fa.user, pwdToStore:pending2fa.pwdToStore, code:isBackup?null:entered };
      pending2fa=null;
      document.getElementById('login-set-email-input').value='';
      document.getElementById('login-set-email-error').textContent='';
      showAuthView('login-set-email-view');
      return;
    }
    _scbMintTotp=isBackup?null:entered;
    try{ await finishLogin(pending2fa.user, pending2fa.pwdToStore); }
    finally{ _scbMintTotp=null; }
    pending2fa=null;
    if(isBackup) showToast('Backup code used','It cannot be used again. Make new codes in Settings → Two-Factor Authentication.');
  }catch(e){ err.textContent=scbErr('SCB-AUTH-23','Your two-factor code couldn\'t be checked. The server request failed.',e.message); }
  finally{ btn.disabled=false; btn.textContent='Verify ↗'; }
}
async function finishLogin(user, pwdToStore){
  resetLocalSessionState();
  me = { name: dec(user.name), email: user.email||'', number: user.number, bio: dec(user.bio||''), pwd: pwdToStore, avatar: user.avatar||'', blocked: user.blocked||[], blockedCalls: user.blockedCalls||[], blockedMessages: user.blockedMessages||[], totpEnabled: !!user.totpEnabled, shadowMuted: !!user.shadowMuted, selfDestructMonths: user.selfDestructMonths||0,
    // Recovery state lives on the server record; Settings reads it off `me`.
    secQuestions: user.secQuestions||null,    // createdAt + emailVerified drive the email-verification gate in launch()
    // (needsEmailVerification()) — without copying them onto `me` here, that
    // check would only ever work right after signUp() (which sets them
    // directly), never after an ordinary login.
    createdAt: user.createdAt||null, emailVerified: !!user.emailVerified,
    // Fields the age-tier / parental-controls / customization features depend
    // on. These live on the server user record; without copying them onto `me`
    // at login they'd be invisible to this session until the next full refetch.
    birthdate: user.birthdate||'', accountTier: user.accountTier||'', childOf: user.childOf||null,
    linkedParent: user.linkedParent||null, restrictions: user.restrictions||null,
    themeColors: user.themeColors||null, largeTextMode: !!user.largeTextMode,
    // Connected Accounts. Copied onto `me` here for the same reason as the
    // fields above: registerOrUpdate() reads them off `me` on every save, so if
    // a fresh login didn't pick them up from the server record, the next save
    // would be writing back a session that doesn't know about the link.
    googleSub: user.googleSub||null, googleEmail: user.googleEmail||'',
    linkedSyntaxAccount: user.linkedSyntaxAccount||null,
    linkedSyntaxAccountName: user.linkedSyntaxAccountName||'',
    // Without this, hasPermission()/hasAnyAdminAccess() have nothing to read
    // until the first registerOrUpdate() poll completes after launch, so a
    // delegated admin's admin button/tabs would flash hidden then appear.
    adminAccess: user.adminAccess||null, selectedBadge: user.selectedBadge||null, lastLockoutAt: user.lastLockoutAt||null };
  // Whichever login path just succeeded (password, Google or passkey) has its
  // own server-verifiable proof, see MINT_TOKEN_ENDPOINT's comment. Password is
  // checked first; a login only ever has one set at a time.
  try{
    let _upgraded=false;
    const _cu=firebase.auth&&firebase.auth().currentUser;
    if(_scbCodeSpentFor===String(me.number)&&_cu&&!_cu.isAnonymous) _upgraded=true;
    else if(_loginRawPwd) _upgraded=await _tryUpgradeToCustomAuth(me.number, {password:_loginRawPwd});
    else if(_loginGoogleCredential) _upgraded=await _tryUpgradeToCustomAuth(me.number, {googleCredential:_loginGoogleCredential});
    else if(_loginPasskeyProof) _upgraded=await _tryUpgradeToCustomAuth(me.number, {passkeyAssertion:_loginPasskeyProof});

    _scbCodeSpentFor=null;
    if(!_upgraded) showToast('Session notice','Could not fully verify your session. Some features may be limited. Try logging out and back in.',7000);
  }catch(e){}
  // A passkey assertion works once, so drop it straight away.
  _loginPasskeyProof=null;
  if(typeof scbLoadPrivateProfile==='function') await scbLoadPrivateProfile();
  restorePin(me.number);
  saveStorage();
  // Save account to multi-account list
  try{ _saveAccountToAccounts(me); }catch(e){}
  closeModal('setup-modal');
  // Handle post-switch restore
  try{ localStorage.removeItem('cc_switch_to'); localStorage.removeItem('cc_after_login_switch'); }catch(e){}
  await launch();
  // Record login history and show last-login notification. A brand-new
  // device already gets its own, more urgent toast + email from inside
  // _recordLogin() — skip the plain "Welcome back" one so this login
  // doesn't show two toasts.
  const isNewDevice=await _recordLogin().catch(()=>false);
  if(!isNewDevice) _showLastLoginNotif();
  await _logSecurityEvent('login','Successful login').catch(()=>{});
}

/* ===== PASSKEYS (WebAuthn) — security feature 1/32 =====
   Passwordless sign-in using the platform/roaming authenticator's own
   public-key credential. There is no server to verify the assertion
   signature against, so verification happens entirely client-side with
   WebCrypto — honest about the tradeoff: this is a convenience login for a
   device that already has (or can restore) this account's local E2E key,
   not a way to read messages from a brand-new device that has never signed
   in with the password or Google. ===== */
function _b64url(buf){
  return _b64(buf).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function _unb64url(str){
  const pad=str.length%4===0?'':'='.repeat(4-(str.length%4));
  return _unb64((str+pad).replace(/-/g,'+').replace(/_/g,'/'));
}
// WebAuthn assertion signatures are DER-encoded ECDSA (SEQUENCE of two
// INTEGERs); WebCrypto's verify() wants the raw r||s (64 bytes for P-256).
function _derToRawEcdsaSig(der){
  const b=new Uint8Array(der);
  let p=0;
  function readLen(){ let len=b[p++]; if(len&0x80){ const n=len&0x7f; len=0; for(let i=0;i<n;i++) len=(len<<8)|b[p++]; } return len; }
  function readInt(){
    if(b[p++]!==0x02) throw new Error('bad DER signature');
    let len=readLen();
    let bytes=Array.from(b.slice(p,p+len)); p+=len;
    while(bytes.length>32&&bytes[0]===0) bytes.shift(); // strip ASN.1 sign-padding byte(s)
    if(bytes.length<32){ const pad=new Array(32-bytes.length).fill(0); bytes=pad.concat(bytes); }
    return bytes;
  }
  if(b[p++]!==0x30) throw new Error('bad DER signature');
  readLen();
  const r=readInt(), s=readInt();
  return new Uint8Array(r.concat(s)).buffer;
}
function passkeysSupported(){
  return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create && navigator.credentials.get);
}
// The signed-in account's passkey list. With the 'private_passkeys' flag on it
// lives in the owner-only area; until each account is moved, a list still on the
// shared record is used. If the owner-only area refuses a write, the list is
// saved on the shared record as before, so a passkey is never lost.
async function _readOwnPasskeys(){
  const toList=v=>Array.isArray(v)?v:(v&&typeof v==='object'?Object.values(v):[]);
  if(isFeatureEnabled('private_passkeys',false)){
    try{ const priv=toList((await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/passkeys').once('value')).val()); if(priv.length) return priv; }catch(e){}
  }
  return toList((await fbdb.ref(USERS_BIN+'/'+me.number+'/passkeys').once('value')).val());
}
async function _writeOwnPasskeys(list){
  let saved=false;
  if(isFeatureEnabled('private_passkeys',false)){
    try{
      await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/passkeys').set(list);
      saved=true;
      await fbdb.ref(USERS_BIN+'/'+me.number+'/passkeys').remove().catch(()=>{});
    }catch(e){ if(!saved) console.warn('Private passkey write refused, saving on the shared record:',e&&e.message); }
  }
  if(!saved) await fbdb.ref(USERS_BIN+'/'+me.number+'/passkeys').set(list);
  const u=(usersCache||[]).find(x=>x.number===me.number); if(u) u.passkeys=list;
}
async function registerPasskey(){
  if(!await scbFreshSignIn()) return;
  if(!me){ showToast('Not logged in','Log in first.'); return; }
  if(!passkeysSupported()){ showToast('Not supported','Passkeys aren\'t supported in this browser or device.'); return; }
  try{
    const challenge=crypto.getRandomValues(new Uint8Array(32));
    const cred=await navigator.credentials.create({publicKey:{
      challenge,
      rp:{name:'SoCloudyBro'},
      user:{id:new TextEncoder().encode(String(me.number)), name: me.email||('#'+me.number), displayName: me.name||('#'+me.number)},
      pubKeyCredParams:[{type:'public-key',alg:-7}], // ES256
      authenticatorSelection:{userVerification:'required'},
      timeout:60000,
    }});
    if(!cred) return;
    const spki=cred.response.getPublicKey&&cred.response.getPublicKey();
    if(!spki){ showToast('Not supported','This device didn\'t return a usable public key, passkey not added.'); return; }
    const entry={ id:_b64url(cred.rawId), publicKeySpki:_b64(spki), name:(navigator.platform||'Device'), createdAt:Date.now() };
    const list=await _readOwnPasskeys();
    list.push(entry);
    await _writeOwnPasskeys(list);
    await _logSecurityEvent('passkey_added','New passkey registered on this device').catch(()=>{});
    showToast('Passkey added','You can now sign in with this device\'s passkey.');
    dismissFaceRemovalNotice();
    renderSecurityPasskeysList();
  }catch(e){ showToast('Couldn\'t add passkey', e.message||'Try again.'); }
}
async function removePasskey(credId){
  if(!await scbFreshSignIn()) return;
  if(!me) return;
  if(!confirm('Remove this passkey? You\'ll need to sign in another way on that device from now on.')) return;
  try{
    const list=(await _readOwnPasskeys()).filter(p=>p.id!==credId);
    await _writeOwnPasskeys(list);
    showToast('Passkey removed','');
    renderSecurityPasskeysList();
  }catch(e){ showToast('Failed','Could not remove that passkey.'); }
}
function renderSecurityPasskeysList(){
  const el=document.getElementById('scb-passkeys-list');
  if(!el||!me) return;
  const u=(usersCache||[]).find(x=>x.number===me.number);
  const list=Array.isArray(u&&u.passkeys)?u.passkeys:[];
  el.innerHTML=list.length
    ? list.map(p=>`<div style="display:flex;align-items:center;justify-content:space-between;padding:6px 0;font-size:12px"><span>🔑 ${esc(p.name||'Device')} · added ${new Date(p.createdAt||0).toLocaleDateString()}</span><button class="btn btn-ghost btn-sm" style="color:var(--danger)" data-id="${esc(p.id)}" onclick="removePasskey(this.dataset.id)">Remove</button></div>`).join('')
    : '<div style="font-size:12px;color:var(--muted)">No passkeys added yet.</div>';
}
// Verify a WebAuthn assertion entirely client-side against a stored SPKI
// public key — there is no server to do this, so this IS the verification.
async function _verifyPasskeyAssertion(assertion, storedEntry, expectedChallenge){
  const resp=assertion.response;
  const clientDataJSON=JSON.parse(new TextDecoder().decode(resp.clientDataJSON));
  if(clientDataJSON.type!=='webauthn.get') return false;
  if(clientDataJSON.challenge!==_b64url(expectedChallenge)) return false;
  if(clientDataJSON.origin!==location.origin) return false;
  const pubKey=await crypto.subtle.importKey('spki',_unb64(storedEntry.publicKeySpki),{name:'ECDSA',namedCurve:'P-256'},true,['verify']);
  const clientDataHash=await crypto.subtle.digest('SHA-256',resp.clientDataJSON);
  const signedData=new Uint8Array(resp.authenticatorData.byteLength+clientDataHash.byteLength);
  signedData.set(new Uint8Array(resp.authenticatorData),0);
  signedData.set(new Uint8Array(clientDataHash),resp.authenticatorData.byteLength);
  const rawSig=_derToRawEcdsaSig(resp.signature);
  return crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pubKey,rawSig,signedData.buffer);
}
// Given an already-resolved user (and the password value finishLogin() expects
// for them), runs the WebAuthn challenge/verify and completes sign-in. errElId
// is the error element visible in the caller's view.
async function _attemptPasskeyLogin(user,pwdToStore,errElId){
  const err=document.getElementById(errElId); if(err) err.textContent='';
  if(!passkeysSupported()){ showToast('Not supported','Passkeys aren\'t supported in this browser or device.'); return; }
  try{
    const passkeys=Array.isArray(user.passkeys)?user.passkeys:[];
    const workerBase=MINT_TOKEN_ENDPOINT.replace(/\/mint-token$/,'');
    let credIds=passkeys.map(p=>p.id);
    // With the passkey list in the owner-only area this screen can't see the
    // public keys: only the Worker can check the assertion, and it hands back just
    // the credential ids needed to ask the device.
    if(!credIds.length&&(user.needRecord||isFeatureEnabled('private_passkeys',false))){
      try{
        const optRes=await fetch(workerBase+'/passkey-options',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({number:user.number})});
        if(optRes.ok) credIds=(await optRes.json()).credentialIds||[];
      }catch(e){}
    }
    if(!credIds.length){ if(err) err.textContent=scbErr('SCB-AUTH-19','This account has no passkeys set up yet. Log in normally, then add one in Settings → Security.'); return; }
    // Fetch a one-time server challenge so the Worker can verify the assertion
    // isn't a replay of a previously captured one (60-second TTL).
    const challengeRes=await fetch(workerBase+'/passkey-challenge');
    if(!challengeRes.ok) throw new Error('Could not get passkey challenge from server');
    const {challenge:challengeB64u,challengeToken}=await challengeRes.json();
    // Decode the base64url challenge bytes for the WebAuthn API.
    const challengeBytes=Uint8Array.from(atob(challengeB64u.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    const assertion=await navigator.credentials.get({publicKey:{
      challenge:challengeBytes,
      allowCredentials:credIds.map(id=>({type:'public-key',id:_unb64url(id)})),
      userVerification:'required',
      timeout:60000,
    }});
    if(!assertion){ if(err) err.textContent=scbErr('SCB-AUTH-20','Passkey sign-in was cancelled.'); return; }
    const matched=passkeys.find(p=>p.id===_b64url(assertion.rawId));
    if(passkeys.length){
      // Public keys are on the record: check the assertion here as before.
      if(!matched||!(await _verifyPasskeyAssertion(assertion,matched,challengeBytes))){
        if(err) err.textContent=scbErr('SCB-AUTH-21','That passkey could not be verified.');
        return;
      }
    }else if(!credIds.includes(_b64url(assertion.rawId))){
      if(err) err.textContent=scbErr('SCB-AUTH-21','That passkey could not be verified.');
      return;
    }
    if(user.banned){ if(err) err.textContent=scbErr('SCB-AUTH-12','This account has been suspended.'); return; }
    if(user.deleted){ if(err) err.textContent=scbErr('SCB-AUTH-13','This account has been deleted.'); return; }
    // Hand the Worker everything it needs to independently re-verify this
    // exact assertion, plus the challengeToken proving the challenge was
    // freshly issued by the Worker itself (prevents replay attacks).
    _loginRawPwd=null; _loginGoogleCredential=null;
    _loginPasskeyProof={
      credentialId:_b64url(assertion.rawId),
      clientDataJSON:_b64(assertion.response.clientDataJSON),
      authenticatorData:_b64(assertion.response.authenticatorData),
      signature:_b64(assertion.response.signature),
      challengeToken,
    };
    if(!passkeys.length){
      // Only the Worker can check this assertion, so ask it now and refuse unless
      // it signs this device in. An assertion works once, so finishLogin() must
      // not send it again.
      const upgraded=await _tryUpgradeToCustomAuth(user.number,{passkeyAssertion:_loginPasskeyProof});
      if(!upgraded){
        _loginPasskeyProof=null;
        if(err) err.textContent=scbErr('SCB-AUTH-21','That passkey could not be verified.');
        return;
      }
      _scbCodeSpentFor=String(user.number);
      if(user.needRecord){
        const found=(await getUsers(user.number)).find(u=>u.number===user.number);
        if(!found) throw new Error('Account not found');
        user=found; pwdToStore=found.pwd||'';
      }
    }
    await finishLogin(user, pwdToStore);
  }catch(e){
    if(err) err.textContent=scbErr('SCB-AUTH-22','Passkey sign-in failed.',e.message||'');
  }
}
async function loginWithPasskey(){
  const identity=(document.getElementById('login-email')||{}).value||'';
  if(!identity.trim()){ showToast('Enter your account first','Type your email or number above, then tap "Sign in with a passkey" again.'); return; }
  const err=document.getElementById('login-error'); if(err) err.textContent='';
  let user;
  try{
    const number=loginByNumber ? parseInt(identity) : await scbLookupAccountByEmail(identity);
    let users=[];
    try{ users=await getUsers(...(number?[number]:[])); }catch(e){ if(!number&&!_isDenied(e)) throw e; }
    user=loginByNumber ? users.find(u=>u.number===number) : await scbFindUserByEmail(users,identity);
    // Not readable before sign-in: the server checks the passkey, then the record is read.
    if(!user&&!users.length&&number) user={number,needRecord:true};
  }catch(e){
    if(err) err.textContent=scbErr('SCB-AUTH-22','Passkey sign-in failed.',e.message||'');
    return;
  }
  if(!user){
    if(err) err.textContent=!loginByNumber&&_emailLookupFailed
      ? scbErr('SCB-AUTH-25','Your password couldn\'t be checked because the server didn\'t answer. Try again in a moment.')
      : scbErr('SCB-AUTH-18','No account found for that login.');
    return;
  }
  await _attemptPasskeyLogin(user,user.pwd,'login-error');
}
// -- LOCK SCREEN ---------------------------------------------------------------
function showLockScreen(){
  document.getElementById('lock-screen').classList.add('visible');
  if(me&&me.name){
    document.getElementById('lock-name').textContent=me.name;
    const av=document.getElementById('lock-avatar');
    if(av) renderAvatar(av,{name:me.name,avatar:me.avatar||''},80);
  }
}
function hideLockScreen(){document.getElementById('lock-screen').classList.remove('visible');}

// -- ACCOUNT DELETION (two-step, with a cooldown) -------------------------
const DELETE_ACCOUNT_COOLDOWN_MS = 7*24*60*60*1000; // 7 days (user self-delete)

// ── CHANGE PASSWORD ───────────────────────────────────────────────────────────
function openChangePassword(){
  if(!me){ showToast('Not signed in',''); return; }
  ['chpwd-current','chpwd-new','chpwd-confirm'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
  document.getElementById('chpwd-error').textContent='';
  openModal('change-password-modal');
}
/* ===== PASSWORD BREACH CHECK (security feature 8/32) =====
   Uses the Pwned Passwords k-anonymity range API (api.pwnedpasswords.com,
   free, no key): only the first 5 hex characters of the password's SHA-1
   hash are ever sent, never the password itself or the full hash — the
   matching is done locally against the ~hundreds of candidate suffixes the
   API returns for that prefix. Fails open: any network/API failure is
   treated as "not found in a breach" rather than blocking the user. ===== */
async function checkPasswordBreach(password){
  try{
    const buf=await crypto.subtle.digest('SHA-1',new TextEncoder().encode(password));
    const hex=Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
    const prefix=hex.slice(0,5), suffix=hex.slice(5);
    const res=await fetch('https://api.pwnedpasswords.com/range/'+prefix);
    if(!res.ok) return 0;
    const text=await res.text();
    const line=text.split('\n').find(l=>l.trim().toUpperCase().startsWith(suffix+':'));
    if(!line) return 0;
    const count=parseInt(line.split(':')[1]||'',10);
    return isNaN(count)?0:count;
  }catch(e){ return 0; }
}
// Shared confirm-or-cancel prompt used at both signup and password change.
// Returns true if the user should be allowed to proceed with this password.
async function _warnIfBreachedPassword(password){
  const count=await checkPasswordBreach(password).catch(()=>0);
  if(!count) return true;
  return confirm('This password has appeared in '+count.toLocaleString()+' known data breaches. We strongly recommend choosing a different one.\n\nUse it anyway?');
}
async function submitChangePassword(){
  const err=document.getElementById('chpwd-error'); err.textContent='';
  const cur=document.getElementById('chpwd-current').value;
  const nw=document.getElementById('chpwd-new').value.trim(); // log-in trims, so this must too
  const cf=document.getElementById('chpwd-confirm').value.trim();
  if(!cur){ err.textContent='Enter your current password.'; return; }
  if(nw.length<8){ err.textContent='New password must be at least 8 characters.'; return; }
  if(nw!==cf){ err.textContent='Passwords do not match.'; return; }
  if(!(await _warnIfBreachedPassword(nw))) return;
  // Verify current password against this app's own hashed-password system —
  // NOT Firebase Auth reauthentication. firebase.auth() here is only ever an
  // anonymous session (see init()'s signInAnonymously()); this app's real
  // login/password system is a separate salted-SHA-256 hash stored in the
  // Realtime Database (hashPassword()/verifyPassword(), the same functions
  // submitLogin() uses). The old Firebase-Auth-reauth code below always found
  // no real Firebase Auth user with an email, so it always failed with
  // "Cannot re-authenticate" no matter what the user typed — this was
  // leftover from a design that predates the app's own password system and
  // was never migrated, making Change Password completely non-functional.
  try{ await _tryUpgradeToCustomAuth(me.number,{password:cur}); }catch(e){}
  if(!await scbFreshSignIn()) return;
  try{
    // verifyPassword() now fails closed on an empty `stored` (see its own
    // comment) rather than treating "no password set yet" as "any input is
    // correct" — so that case needs handling here instead: an account that
    // genuinely has no password yet (e.g. Google-only sign-in) has nothing
    // to verify `cur` against, and is setting its first password rather
    // than changing one, so skip the current-password check for it only.
    // With no hash on this device (Google or passkey sign-in, or a record whose public hash was
    // removed) the server checks the current password. An empty hash never skips the check.
    let ok;
    if(me.pwd){ ok=await verifyPassword(cur,me.pwd); }
    else{
      const chk=await checkPasswordWithServer(me.number,cur);
      if(chk==='unavailable'){ err.textContent='Your password couldn\'t be checked because the server didn\'t answer. Try again in a moment.'; return; }
      if(chk==='locked'){ err.textContent='Too many failed attempts. Try again in 5 minutes.'; return; }
      ok=chk==='ok';
    }
    if(!ok){ err.textContent='Current password is incorrect.'; return; }
    const hashed=await hashPasswordV3(nw);
    // Replace the public hash only where one still exists (the server prefers it); never add one.
    let _pubHas=false;
    try{ _pubHas=(await fbdb.ref('users/'+me.number+'/pwd').get()).exists(); }catch(e){}
    // The owner-only copy goes first and a failure is shown: for most accounts it is the only one.
    await fbdb.ref(USERS_PRIVATE+'/'+me.number+'/pwd').set(hashed);
    if(_pubHas) await fbdb.ref('users/'+me.number).update({pwd:hashed});
    me.pwd=hashed; saveStorage();
    // Lock the message-key backup with the new password, so the old one no longer opens it.
    _loginRawPwd=nw;
    try{
      const k=localStorage.getItem('cc_e2e_priv_'+me.number);
      if(k) await _syncE2EKeyToCloud(nw,me.number,JSON.parse(k));
    }catch(e){ console.warn('key backup not re-locked',e&&e.message); }
    closeModal('change-password-modal');
    showToast('Password updated','Your new password is active.');
    _logSecurityEvent('password_change').catch(()=>{});
  }catch(e){
    err.textContent=scbErr('SCB-AUTH-25','Password change failed: '+(e.message||''));
  }
}
function deleteMyAccountStep1(){
  if(!me) return;
  // Deleting your account needs your PIN, not just clicking through a
  // confirmation dialog — but that only means something if a PIN actually
  // exists. Send the user to set one first rather than silently skipping
  // the PIN check for accounts that never set one.
  if(!localStorage.getItem('cc_pin')){
    showToast('Set a PIN first',scbErr('SCB-SEC-11','Go to Settings → Security and set a PIN before you can delete your account.'));
    return;
  }
  document.getElementById('delete-account-num-hint').textContent='#'+me.number;
  document.getElementById('delete-account-confirm-input').value='';
  document.getElementById('delete-account-error').textContent='';
  const pinInputs=document.querySelectorAll('#delete-pin-row .pin-digit');
  clearPinInputs(pinInputs);
  openModal('delete-account-modal');
}
async function confirmAccountDeletion(pin,pinInputs){
  const err=document.getElementById('delete-account-error'); err.textContent='';
  // #2015 (admin) cannot delete their own account
  if(me&&Number(me.number)===ADMIN_NUMBER){ err.textContent='The admin account (#2015) cannot be deleted.'; return; }
  const typed=document.getElementById('delete-account-confirm-input').value.trim();
  if(typed!==String(me.number)){ err.textContent=scbErr('SCB-SEC-12','That doesn\'t match your account number.'); if(pinInputs) clearPinInputs(pinInputs); return; }
  const stored=localStorage.getItem('cc_pin');
  if(!stored || hashPin(pin)!==stored){ err.textContent=scbErr('SCB-SEC-13','Incorrect PIN.'); if(pinInputs) clearPinInputs(pinInputs); if(pinInputs&&pinInputs[0]) pinInputs[0].focus(); return; }
  try{
    // Instant deletion — no cooldown
    await performScheduledAccountDeletion();
  }catch(e){ err.textContent=scbErr('SCB-SEC-14','Your account deletion failed. The server rejected the request.',(e.message||'')); }
}
async function cancelAccountDeletion(){
  try{
    const users=await getUsers();
    const u=users.find(x=>x.number===me.number);
    if(u){ u.pendingDeletion=false; u.deletionScheduledAt=null; }
    await saveUsers(users);
    me.pendingDeletion=false; me.deletionScheduledAt=null;
    saveStorage();
    updateDeleteAccountBanner();
    showToast('Deletion cancelled','Your account is safe.');
  }catch(e){ showToast('Failed',scbErr('SCB-SEC-15','Your scheduled account deletion couldn\'t be cancelled. The server rejected the change.',(e.message||''))); }
}
function updateDeleteAccountBanner(){
  const sub=document.getElementById('delete-account-sub');
  const btn=document.getElementById('delete-account-btn');
  if(!sub||!btn) return;
  if(me&&me.pendingDeletion&&me.deletionScheduledAt){
    const daysLeft=Math.max(0,Math.ceil((me.deletionScheduledAt-Date.now())/86400000));
    sub.innerHTML=`<span style="color:var(--danger)">Scheduled for deletion in ${daysLeft} day${daysLeft===1?'':'s'}</span>`;
    btn.textContent='Cancel deletion';
    btn.onclick=cancelAccountDeletion;
    btn.className='btn btn-ghost btn-sm';
  }else{
    sub.textContent='Permanently remove your account and data';
    btn.textContent='Delete';
    btn.onclick=deleteMyAccountStep1;
    btn.className='btn btn-danger btn-sm';
  }
}
// Actually performs the deletion once the cooldown has elapsed. Scoped
// deliberately narrow: anonymizes the user's own profile/login credentials and
// revokes their sessions, but does NOT reach into other people's stored
// conversations to strip out messages this account sent — that would mean
// mutating shared data other users depend on for their own chat history, which
// is a much larger and riskier operation than what "delete my account" needs
// to mean here. Past messages will simply display under a "Deleted User" name.
async function performScheduledAccountDeletion(){
  try{
    const users=await getUsers();
    const idx=users.findIndex(x=>x.number===me.number);
    if(idx===-1) return;
    if(typeof pushClearAll==='function') await pushClearAll();
    users[idx]={
      number:me.number,name:enc('Deleted User'),bio:'',customStatus:'',avatar:'',
      pwd:'',email:'',birthdate:'',blocked:[],lastSeen:Date.now(),
      deleted:true,devices:{},totpEnabled:false,totpSecret:'',faceMfaEnabled:false,faceDescriptor:null,
      // Stated explicitly rather than just left off the replacement record: a
      // deleted account must not keep claiming a Google `sub`, or "Sign in with
      // Google" would keep matching it (the deleted check would then refuse the
      // login instead of letting that Google account start a fresh account).
      googleSub:null,googleEmail:'',linkedSyntaxAccount:null,linkedSyntaxAccountName:'',
      // A child's parent link and restrictions stay: the database refuses a child removing them.
      ...(users[idx].childOf||users[idx].linkedParent?{childOf:users[idx].childOf||null,restrictions:users[idx].restrictions||null,linkedParent:users[idx].linkedParent||null,parentalPin:users[idx].parentalPin||null}:{})
    };
    if(typeof forgetAllFriends==='function') await forgetAllFriends();
    await saveUsers(users);
    // The record above doesn't cover the private node: message key copies, the
    // password hash, two-factor secret, parent email, passkeys, device lists and
    // sign-out records all live there. Erase the whole node (right to erasure).
    // If the full removal is refused, fall back to clearing the known fields.
    try{
      if(fbdb){
        try{ await fbdb.ref(USERS_PRIVATE+'/'+me.number).remove(); }
        catch(e){
          console.warn('performScheduledAccountDeletion: full removal refused, clearing fields:',e);
          await fbdb.ref(USERS_PRIVATE+'/'+me.number).update({e2eEnc:null,e2eEncG:null,faceDescriptor:null,backupPinHash:null,totpSecret:null,pwd:null,parentEmail:null,passkeys:null,devices:null,revokedDeviceIds:null,revokedDeviceMeta:null});
        }
      }
    }catch(e){ console.error('performScheduledAccountDeletion: could not clear private data:',e); }
  }catch(e){ console.error('performScheduledAccountDeletion failed:',e); }
  clearLocalSessionPreservingE2EKeys();
  localStorage.removeItem('cc_pin_'+me.number);
  location.reload();
}

// -- LOGOUT --------------------------------------------------------------------
function logOut(asked){
  if(asked!==true&&!confirm('Log out of SoCloudyBro?')) return;
  try{ if(typeof leaveVoiceChannel==='function') leaveVoiceChannel(); }catch{}
  try{ if(typeof leaveMeeting==='function') leaveMeeting(); }catch{}
  try{ if(typeof stopConvoRealtime==='function') stopConvoRealtime(); }catch{}
  // Removing this device's entry from the account's device list is best-effort
  // housekeeping, not something signing out should ever wait on — on a slow
  // or degraded connection this round-trip (getUsers() + saveUsers()) could
  // take several seconds on its own, which was the actual reason "signing
  // out" felt slow: the local sign-out below can't even start until this
  // finishes. Fire it off and don't block on it; at worst a stale device
  // entry lingers in the account's device list until the next successful
  // logout or a manual revoke, which is harmless.
  const tidy=(async()=>{
    const forgot = typeof pushForget==='function' ? pushForget() : null;
    try{
      const users = await getUsers();
      const u = users.find(x=>x.number===me.number);
      if(u && u.devices && u.devices[deviceId]){
        delete u.devices[deviceId];
        await saveUsers(users);
      }
    }catch{}
    await forgot;
  })();
  // Clear local session data — PIN included so reload goes straight to login —
  // but preserve the E2E key pairs so message history stays readable if this
  // same account logs back in on this same device (see
  // clearLocalSessionPreservingE2EKeys for why: a plain localStorage.clear()
  // here would silently destroy previously sent/received message content).
  clearLocalSessionPreservingE2EKeys();
  scbEndSession(tidy);
}
// Show/hide toggle shared by every real password field in the app (sign up,
// log in, change password, recovery, child-profile and parent/Syntax linking
// passwords) — see .pwd-field-wrap/.pwd-toggle-btn for the markup pattern.
function togglePwd(inputId,btn){
  const input=document.getElementById(inputId);
  if(!input) return;
  const show=input.type==='password';
  input.type=show?'text':'password';
  btn.textContent='';
  btn.dataset.ico=show?'eye-off':'eye';
  btn.setAttribute('aria-label',show?'Hide password':'Show password');
}
function pinNav(el,idx,ctx){
  if(!/^\d$/.test(el.value)){el.value='';return;}
  const rows={lock:'lock-pin-row',set:'pin-input-row',chat:'chat-lock-overlay',delete:'delete-pin-row'};
  const row=document.getElementById(rows[ctx]);
  const inputs=row?row.querySelectorAll('.pin-digit'):[];
  if(idx<3&&inputs[idx+1]) inputs[idx+1].focus();
  if(idx===3){
    const pin=Array.from(inputs).map(i=>i.value).join('');
    if(ctx==='lock') checkLockPin(pin,inputs);
    else if(ctx==='set') handleSetPin(pin,inputs);
    else if(ctx==='chat') checkChatLockPin(pin,inputs);
    else if(ctx==='delete') confirmAccountDeletion(pin,inputs);

  }
}
function checkLockPin(pin,inputs){
  const lockData=_checkPinLocked();
  if(lockData&&lockData.until>Date.now()){
    const secsLeft=Math.ceil((lockData.until-Date.now())/1000);
    document.getElementById('lock-error').textContent=`Too many attempts. Try again in ${secsLeft}s.`;
    clearPinInputs(inputs);inputs[0].focus();return;
  }
  const stored=localStorage.getItem('cc_pin');
  if(hashPin(pin)===stored){
    _clearPinLock();
    // cc_pin can outlive cc_me/`me` — e.g. an interrupted session-expiry or
    // account-reset flow that cleared the session but not the PIN. launch()
    // unconditionally reads me.parentalConsentStatus, so a stale PIN with no
    // `me` behind it crashed here (SCB-SYS-06) instead of just sending the
    // user back to login where they belong.
    if(!me||!me.number){
      localStorage.removeItem('cc_pin');
      hideLockScreen();
      openModal('setup-modal');
      if(typeof switchAuthTab==='function') switchAuthTab('login');
      showToast('Please log in',scbErr('SCB-SEC-21','Your session expired. Log in again to continue.'));
      clearPinInputs(inputs);
      return;
    }
    if(!launched){launch();}else{hideLockScreen();}
    clearPinInputs(inputs);
  }
  else{
    const rd=_recordPinFailure();
    const remaining=5-rd.count;
    document.getElementById('lock-error').textContent=rd.until>Date.now()
      ? `Too many attempts. Locked for 15 minutes.`
      : scbErr('SCB-SEC-16',`Incorrect PIN.${remaining>0?' '+remaining+' attempt'+(remaining===1?'':'s')+' left.':''}`);
    clearPinInputs(inputs);inputs[0].focus();
  }
}
function lockForgotPin(){
  if(confirm('Reset PIN? You will be taken back to the login screen.')){
    localStorage.removeItem('cc_pin');
    launched=false;
    hideLockScreen();
    // No reload follows, so the next sign-in must attach its own call listener.
    if(typeof stopWatchingIncomingCalls==='function') stopWatchingIncomingCalls();
    me=null;
    localStorage.removeItem('cc_me');
    try{ scbQuietSignOut().then(()=>firebase.auth().signInAnonymously()).catch(()=>{}); }catch(e){}
    openModal('setup-modal');
    if(typeof switchAuthTab==='function') switchAuthTab('login');
  }
}
function hashPin(p){let h=0;for(let i=0;i<p.length;i++){h=((h<<5)-h)+p.charCodeAt(i);h|=0;}return h.toString(36);}
// Proper one-way password hashing: SHA-256 with a per-user random salt.
// Stored format: "<salt>$<hexDigest>". Falls back gracefully to legacy hashPin() values.
async function hashPassword(p,existingSalt){
  const salt=existingSalt||_b64(crypto.getRandomValues(new Uint8Array(16)));
  const data=new TextEncoder().encode(salt+':'+p);
  const buf=await crypto.subtle.digest('SHA-256',data);
  const hex=Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,'0')).join('');
  return salt+'$'+hex;
}
// PBKDF2-SHA256. New credentials (sign-up, password change, security answers,
// parental PIN) use "v3$<iterations>$<saltB64>$<sha256 of the derived key>".
// The slow part runs on this device and the Worker only compares the SHA-256:
// Cloudflare refuses more than 100000 iterations and limits processing time.
// The iteration count travels with the hash so it can be raised later.
const PBKDF2_ITERATIONS=600000;
const PBKDF2_MAX_ITERATIONS=2000000;
async function _pbkdf2Hex(p,saltBytes,iterations){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),{name:'PBKDF2'},false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:saltBytes,iterations,hash:'SHA-256'},key,256);
  return Array.from(new Uint8Array(bits)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
// The derived key for a v3 hash: what the Worker is sent in place of the secret.
// Refuses a weaker setting than this app saves.
async function stretchSecret(p,{salt,iterations}){
  if(!(iterations>=PBKDF2_ITERATIONS&&iterations<=PBKDF2_MAX_ITERATIONS)) throw new Error('Unexpected password hashing settings');
  return _pbkdf2Hex(p,new Uint8Array(_unb64(salt)),iterations);
}
async function hashPasswordV3(p,existingSaltB64,iterations){
  iterations=iterations||PBKDF2_ITERATIONS;
  const salt=existingSaltB64||_b64(crypto.getRandomValues(new Uint8Array(16)).buffer);
  const derived=await stretchSecret(p,{salt,iterations});
  return 'v3$'+iterations+'$'+salt+'$'+await _sha256Hex(derived);
}
// Older format, kept only so hashes already saved can still be checked.
async function hashPasswordV2(p,saltB64,iterations){
  return 'v2$'+iterations+'$'+saltB64+'$'+await _pbkdf2Hex(p,new Uint8Array(_unb64(saltB64)),iterations);
}async function verifyPassword(p,stored){
  // Fail CLOSED, not open: every caller (login, change-password's "current
  // password" check, recovery security answers, parental PIN/
  // password) is verifying a secret that's supposed to already be set. A
  // missing/empty `stored` means that secret was never configured, which
  // must never be treated as "any input matches" — that previously let
  // submitChangePassword be bypassed by typing anything as the "current
  // password" on any account whose `me.pwd` was empty (e.g. reachable via
  // Google sign-in's pwdToStore=user.pwd||'').
  if(!stored) return false;
  if(stored.indexOf('v3$')===0||stored.indexOf('v2$')===0){
    const [version,iterations,salt]=stored.split('$');
    const rehash=version==='v3'?hashPasswordV3:hashPasswordV2;
    try{ return (await rehash(p,salt,parseInt(iterations,10)))===stored; }
    catch(e){ console.warn('Stored password hash could not be checked:',e.message); return false; }
  }
  if(stored.indexOf('$')>-1){
    const salt=stored.split('$')[0];
    const recomputed=await hashPassword(p,salt);
    return recomputed===stored;
  }
  // legacy weak hash format
  return stored===hashPin(p);
}
function clearPinInputs(inputs){inputs.forEach(i=>i.value='');if(inputs[0])inputs[0].focus();}

// -- PIN SETUP -----------------------------------------------------------------
function openPinSetup(){
  const has=!!localStorage.getItem('cc_pin');
  document.getElementById('pin-modal-title').textContent=has?'Change PIN':'Set PIN';
  document.getElementById('pin-modal-desc').textContent=has?'Enter your new 4-digit PIN.':'Choose a 4-digit PIN to secure your account.';
  document.getElementById('pin-remove-btn').style.display=has?'inline-flex':'none';
  pinPhase='set1';pinTemp=null;
  clearPinInputs(document.getElementById('pin-input-row').querySelectorAll('.pin-digit'));
  openModal('pin-modal');
}
function handleSetPin(pin,inputs){
  if(pinPhase==='set1'){
    pinTemp=pin;pinPhase='set2';
    document.getElementById('pin-modal-desc').textContent='Confirm your PIN.';
    clearPinInputs(inputs);inputs[0].focus();
  }else{
    if(pin===pinTemp){
      const saved=saveLocal('cc_pin',hashPin(pin));
      closeModal('pin-modal');
      if(!saved){ showToast('Couldn\'t save','Some changes can\'t be saved on this device. Free up storage space.'); return; }
      document.getElementById('pin-status-text').textContent='PIN is set';
      document.getElementById('pin-btn-text').textContent='Change PIN';
      showToast('PIN set','Your account is now PIN-protected.');
    }else{
      document.getElementById('pin-error').textContent=scbErr('SCB-SEC-17','PINs do not match. Try again.');
      pinPhase='set1';pinTemp=null;
      clearPinInputs(inputs);inputs[0].focus();
    }
  }
}
function confirmPin(){const r=document.getElementById('pin-input-row');const inputs=r.querySelectorAll('.pin-digit');const pin=Array.from(inputs).map(i=>i.value).join('');if(pin.length<4){document.getElementById('pin-error').textContent=scbErr('SCB-SEC-18','Enter all 4 digits.');return;}handleSetPin(pin,inputs);}
function removePin(){if(confirm('Remove PIN protection?')){localStorage.removeItem('cc_pin');closeModal('pin-modal');document.getElementById('pin-status-text').textContent='Not set';document.getElementById('pin-btn-text').textContent='Set PIN';showToast('PIN removed','Your account is no longer PIN-protected.');}}

// Security questions are the way back in after a forgotten password, so nudge
// accounts without them: a dismissible banner, not a modal wall. Dismissing it
// only lasts the session.
function checkSecuritySetupNudge(_afterTour){
  if(!me) return;
  if(!_afterTour && _tutorialBusy()){ _afterTutorial(function(){ checkSecuritySetupNudge(true); }); return; }
  const hasSecQuestions=Array.isArray(me.secQuestions)&&me.secQuestions.length===2;
  if(hasSecQuestions){ _removeBannerRow('security-setup-banner'); return; }
  try{ if(sessionStorage.getItem('cc_security_nudge_dismissed')==='1') return; }catch{}
  const bar=_bannerRow('security-setup-banner');
  bar.textContent='';
  bar.style.background='#4C46C4';
  const _ssnTxt=document.createElement('span');
  _ssnTxt.className='tbr-text';
  _ssnTxt.textContent='🔐 Add security questions so you can recover your account if you forget your password';
  const _ssnSetup=document.createElement('button');
  _ssnSetup.className='tbr-btn tbr-btn-action';
  _ssnSetup.style.color='#4C46C4';
  _ssnSetup.textContent='Set up';
  _ssnSetup.onclick=()=>{ showSettings(); switchSettingsTab('security'); };
  const _ssnDismiss=document.createElement('button');
  _ssnDismiss.className='tbr-dismiss';
  _ssnDismiss.textContent='✕';
  _ssnDismiss.onclick=dismissSecuritySetupNudge;
  bar.appendChild(_ssnTxt);
  bar.appendChild(_ssnSetup);
  bar.appendChild(_ssnDismiss);
  _updateBannerStackHeight();
}
function dismissSecuritySetupNudge(){
  try{ sessionStorage.setItem('cc_security_nudge_dismissed','1'); }catch{}
  _removeBannerRow('security-setup-banner');
}

