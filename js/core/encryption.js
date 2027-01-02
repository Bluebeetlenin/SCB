// -- OWNER-CONFIGURABLE PLACEHOLDERS ------------------------------------------
// (Self-healing admin alerts need no configuration: notifyAdminByEmail() sends
// them through sendWeb3Form(), reusing the WEB3FORMS_ACCESS_KEY above that
// reports and the weekly digest already use.)
//
// FILE THREAT SCANNING.
// This site is static, so a real VirusTotal key can NEVER live in this file —
// anyone viewing page source would see it and could drain/abuse your quota.
// Instead, point VIRUS_SCAN_API_ENDPOINT at a small server-side proxy that
// holds the key privately and forwards requests to VirusTotal on your behalf.
// A ready-to-deploy Cloudflare Worker for this is provided separately
// (virustotal-proxy/worker.js) — deploy it, run
// `wrangler secret put VT_API_KEY` there (never here) to store the real key,
// then paste the Worker's *.workers.dev URL below. No API key belongs in
// this file at all; that's why there's no VIRUS_SCAN_API_KEY constant here
// anymore — the proxy is the only thing that ever holds it.
// While unset, scanFileForThreats() returns {status:'unconfigured'} and the
// download UI honestly says scanning isn't configured rather than claiming a
// file is clean.
// Calls to the meeting and scan Workers carry the signed-in session. A Worker that
// does not accept it yet makes the browser refuse the request, so it is retried bare.
async function scbProxyFetch(url, init){
  init=init||{};
  let token=null;
  try{ const u=firebase.auth().currentUser; if(u) token=await u.getIdToken(); }catch(e){}
  if(token){
    try{ return await fetch(url, Object.assign({}, init, {headers:Object.assign({}, init.headers, {Authorization:'Bearer '+token})})); }
    catch(e){ if(init.signal&&init.signal.aborted) throw e; }
  }
  return fetch(url, init);
}
const VIRUS_SCAN_API_ENDPOINT = 'https://socloudybro-vt-proxy.steveemil7.workers.dev';

// MEETINGS.
// Two transports, chosen at runtime by connectToMeetingRoom():
//
//   1. LiveKit (a real SFU) — used when BOTH constants below are filled in.
//      Every participant sends one stream to LiveKit's server instead of one
//      per peer, which is what makes large rooms possible.
//   2. Built-in full-mesh WebRTC over Firebase signalling — the automatic
//      fallback when LiveKit isn't configured, or when the token endpoint or
//      the LiveKit connection fails. Mesh stops being stable past a handful of
//      peers (each participant uploads a separate stream to every other
//      participant), hence the small cap.
//
// LIVEKIT_URL is NOT a secret — it's just the project's websocket address, so
// it is safe directly in this file. The API key/secret must NEVER appear here:
// LIVEKIT_TOKEN_ENDPOINT points at the Cloudflare Worker in livekit-proxy/,
// which holds the secret and mints short-lived, room-scoped join tokens.
//   LIVEKIT_URL            = 'wss://<your-project>.livekit.cloud'
//   LIVEKIT_TOKEN_ENDPOINT = 'https://<your-worker>.workers.dev'
const LIVEKIT_URL = 'wss://socloudybro-grm4l0gf.livekit.cloud';
const LIVEKIT_TOKEN_ENDPOINT = 'https://socloudybro-livekit-token-proxy.steveemil7.workers.dev';
// Cap while running on the mesh fallback.
const MAX_MEETING_PARTICIPANTS = 6;
// Cap while running on LiveKit. NOTE: this assumes the owner's LiveKit plan
// supports this many concurrent participants in one room — adjust downwards if
// their plan's limits are lower.
const LIVEKIT_MAX_PARTICIPANTS = 40;

// GOOGLE SIGN-IN.
// Powers "Sign in with Google" on the login screen and "Connect Google Account"
// in Settings → Connected Accounts. Unlike the VirusTotal/LiveKit keys above, an
// OAuth 2.0 *Client ID* is NOT a secret — it is designed to be public and sits
// in the page source of every site that uses Google sign-in, so it belongs here
// directly. (There is deliberately no client *secret* anywhere in this file; the
// browser-only flow used here never needs one.)
//
// TO ACTIVATE:
//   1. Go to console.cloud.google.com → APIs & Services → Credentials.
//   2. Create Credentials → OAuth client ID → Application type: "Web
//      application".
//   3. Under "Authorized JavaScript origins" add this site's own origin(s) —
//      for this deployment that is https://socloudybro.vercel.app (add
//      http://localhost:8000 too, or whatever you serve locally on, if you want
//      it to work while developing). Origins only: scheme + host + port, no
//      path. "Authorized redirect URIs" can be left empty — the Google Identity
//      Services flow used here returns the token straight to the page.
//   4. Configure the OAuth consent screen if prompted (app name, support email,
//      logo). While the app is in "Testing" only the test users you list can
//      sign in; publish it when you're ready for everyone.
//   5. Copy the generated Client ID — it looks like
//      "1234567890-abc123def456.apps.googleusercontent.com" — and paste it
//      between the quotes below.
//
// While this is an empty string, googleSignInConfigured() returns false, the two
// buttons render visibly disabled with a note saying Google sign-in isn't set up
// on this site yet, and nothing else in the app changes. Nobody gets a dead
// button that silently does nothing.
const GOOGLE_CLIENT_ID = '838238846995-462tmfqv9p4mthurorumg30d2uq4qin1.apps.googleusercontent.com';

// GOOGLE SIGN-IN VERIFICATION.
// A Google ID token is only worth anything if its signature is actually checked
// against Google's public keys, and that check has to happen somewhere the user
// can't rewrite — i.e. not in this page. GOOGLE_VERIFY_ENDPOINT points at the
// small Cloudflare Worker provided separately (google-verify-proxy/worker.js),
// exactly like VIRUS_SCAN_API_ENDPOINT and LIVEKIT_TOKEN_ENDPOINT above do for
// their own proxies. Nothing secret is involved here: the Worker only needs
// Google's public JWKS and the same (public) Client ID as above, so there is no
// API key to store anywhere.
//   GOOGLE_VERIFY_ENDPOINT = 'https://<your-worker>.workers.dev'
// Deploy the Worker (set its ALLOWED_ORIGIN and GOOGLE_CLIENT_ID first), then
// paste its *.workers.dev URL below. The page POSTs {credential:'<id_token>'}
// and the Worker answers {status:'ok', sub, email, emailVerified, name, picture}
// with the VERIFIED claims, or {status:'error', message} — a rejection is a
// rejection and the sign-in is refused.
// While this is an empty string, Google sign-in still works but falls back to
// the old client-only decode of the token (decodeGoogleIdToken()), which cannot
// prove a token is genuine — see the long honesty note above that function. In
// that state the UI keeps saying so out loud rather than implying verification
// that isn't happening.
const GOOGLE_VERIFY_ENDPOINT = 'https://socloudybro-google-verify.steveemil7.workers.dev';

// MINT_TOKEN_ENDPOINT points at the existing firebase-rules Cloudflare
// Worker's /mint-token route. init() signs every visitor in anonymously
// (signInAnonymously()) purely so pre-login reads work at all — that
// session satisfies Firebase's "auth != null" for literally anyone, logged
// in or not, which is why every admin/permission/membership check in this
// app is backed by nothing server-side today. finishLogin() calls
// _tryUpgradeToCustomAuth() below to trade that anonymous session for a
// real one once a PASSWORD login succeeds (the Worker independently
// re-verifies the password server-side before minting anything — this
// isn't the client asserting its own identity). This is intentionally only
// step one: it changes who you're authenticated AS, not what any Firebase
// rule actually checks — the rules themselves are unchanged, so this is
// safe to ship on its own. Covers password AND Google logins (the Worker
// independently re-verifies whichever proof is sent — a password hash
// comparison, or the Google ID token's signature — server-side; the
// client's say-so alone is never enough).
const MINT_TOKEN_ENDPOINT = 'https://socloudybro-firebase-rules.steveemil7.workers.dev/mint-token';
// Same Worker, two new routes for email verification via a one-time code
// (see the Worker's own comment block for how the stateless challenge works).
const SEND_OTP_ENDPOINT = 'https://socloudybro-firebase-rules.steveemil7.workers.dev/send-otp';
const VERIFY_OTP_ENDPOINT = 'https://socloudybro-firebase-rules.steveemil7.workers.dev/verify-otp';
// Best-effort, never blocks or breaks login: on any failure (Worker
// unreachable, bad credentials server-side somehow, timeout) this just
// leaves the existing anonymous session in place exactly as before this
// existed, so the worst case is "no upgrade happened," never "login broke."
// `proof` is exactly one of {password}, {googleCredential}, {passkeyAssertion}
// or {secAnswers}, whichever the login path that just succeeded actually has.
// The Worker independently re-verifies it server-side; the client's say-so
// alone is never enough.
const HASH_PARAMS_ENDPOINT = MINT_TOKEN_ENDPOINT.replace(/mint-token$/,'hash-params');
// Creates a brand-new account's bootstrap record (users/<n> + its private
// password hash) through the Worker instead of writing them directly from
// this still-anonymous session. The old direct write relied on a database
// rule exception with no identity or recency check, so anyone could squat
// any free number ahead of its real owner at any time (found Dec 21 2026).
// The Worker does the create atomically (ETag compare-and-swap) with its
// own admin access, so the client never needs that rule exception.
const SIGNUP_BOOTSTRAP_ENDPOINT = MINT_TOKEN_ENDPOINT.replace(/mint-token$/,'signup/bootstrap');
// A password or security answer saved in the current format is stretched on
// this device, so the server is sent the result and not what was typed. Returns
// {proof}, or {status} when the server wouldn't say how it is saved.
async function _prepareProof(number, proof, signal){
  if(!proof.password && !proof.secAnswers) return {proof};
  const res = await fetch(HASH_PARAMS_ENDPOINT, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({number}), signal,
  });
  if(!res.ok) return {status:res.status};
  const params = await res.json();
  const ready = {...proof};
  if(ready.password && params.password) ready.password = await stretchSecret(ready.password, params.password);
  if(ready.secAnswers && params.secAnswers){
    ready.secAnswers = await Promise.all(ready.secAnswers.map((answer,i)=>
      params.secAnswers[i] ? stretchSecret(normalizeSecAnswer(answer), params.secAnswers[i]) : answer));
  }
  return {proof:ready};
}
// Set by submit2faCode() while it finishes a login, cleared right after.
var _scbMintTotp=null;
// A backup code typed at the 2FA step (see submit2faCode()); sent once, then cleared.
var _scbMintBackup=null;
// What the Worker said about the 2FA check on the last sign-in request:
// 'verified', 'trusted', 'not-required' or 'off' (not enforcing). null if none.
var _lastMintTwoFa=null;
function _scbTrustedDeviceToken(number){
  try{ return localStorage.getItem('cc_trusted_device_'+number)||undefined; }catch(e){ return undefined; }
}
// A secret the server gives a device that passed the code step. It makes this a known device if the person
// ever has to recover the account, and does nothing by itself.
function _scbDeviceMark(number){
  try{ return localStorage.getItem('scb_device_mark_'+number)||undefined; }catch(e){ return undefined; }
}
// Any finished sign-in leaves one of these. It gives this device its own count of tries, so a stranger's
// guesses can't lock its owner out.
function _scbSignInMark(number){
  try{ return localStorage.getItem('scb_signin_mark_'+number)||undefined; }catch(e){ return undefined; }
}
// Called once, by signUp(), before the custom-token upgrade. Returns
// {ok:true, createdAt} on success, {ok:false, missing:true} when the live
// Worker doesn't have the route yet, or {ok:false, taken:true} when the
// number was already claimed (by a real signup or, before this existed, a
// squatter) — the caller should send the person back to pick a different
// number rather than retry. Any other failure returns {ok:false}.
async function _signupBootstrap(number, pwdHash, extra){
  if(!number || !pwdHash || !SIGNUP_BOOTSTRAP_ENDPOINT) return {ok:false};
  const ctl = (typeof AbortController!=='undefined') ? new AbortController() : null;
  const timer = ctl ? setTimeout(()=>{ try{ ctl.abort(); }catch(e){} }, 20000) : null;
  try{
    const res = await fetch(SIGNUP_BOOTSTRAP_ENDPOINT, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({number, pwdHash, ...(extra||{})}),
      ...(ctl?{signal:ctl.signal}:{}),
    });
    const data = await res.json().catch(()=>null);
    if(res.ok && data && data.ok) return {ok:true, createdAt:data.createdAt, saved:!!data.saved, confirmed:!!data.confirmed};
    return {ok:false, taken: res.status===409, reason: data&&data.reason, missing: res.status===404};
  }catch(e){
    console.warn('[auth] signup bootstrap failed:', e.message);
    return {ok:false};
  }finally{ if(timer) clearTimeout(timer); }
}
// True when the server refused the last sign-in for want of a (right) two-factor code.
let _lastMintNeed2fa=false;
// The address (partly hidden) a code was emailed to, when the server can't check the authenticator.
let _lastMintMailed=null;
// The server's answer when it refused (0 when it gave none).
let _lastMintStatus=0;
async function _tryUpgradeToCustomAuth(number, proof){
  if(!number || !proof || !(proof.password||proof.googleCredential||proof.passkeyAssertion||proof.secAnswers) || !MINT_TOKEN_ENDPOINT) return false;
  try{
    const ctl = (typeof AbortController!=='undefined') ? new AbortController() : null;
    const timer = ctl ? setTimeout(()=>{ try{ ctl.abort(); }catch(e){} }, 20000) : null;
    let res;
    try{
      const prepared = await _prepareProof(number, proof, ctl?ctl.signal:undefined);
      if(!prepared.proof){ _lastMintStatus=prepared.status||0; return false; }
      res = await fetch(MINT_TOKEN_ENDPOINT, {
        method:'POST', headers:{'Content-Type':'application/json'},
        // The 2FA code (only set for the moment right after the user typed it)
        // and this device's trusted-device token. The Worker checks both when
        // it enforces 2FA; undefined values are dropped by JSON.stringify.
        body: JSON.stringify({number, ...prepared.proof, totpCode:_scbMintTotp||undefined, backupCode:_scbMintBackup||undefined, trustedDeviceToken:_scbTrustedDeviceToken(number), deviceMark:_scbDeviceMark(number), signInMark:_scbSignInMark(number), check2fa:proof.check2fa||undefined}),
        ...(ctl?{signal:ctl.signal}:{}),
      });
    } finally { if(timer) clearTimeout(timer); }
    _lastMintNeed2fa=false; _lastMintMailed=null; _lastMintStatus=res.ok?0:res.status;
    if(!res.ok){ const why=await res.json().catch(()=>null); _lastMintNeed2fa=!!(why&&why.need2fa); _lastMintMailed=(why&&typeof why.mailed==='string'&&why.mailed)||null; return false; }
    const data = await res.json().catch(()=>null);
    _lastMintTwoFa=(data&&data.twoFa)||null;
    if(!data || !data.token) return false;
    if(data.deviceMark) try{ localStorage.setItem('scb_device_mark_'+number,data.deviceMark); }catch(e){}
    if(data.signInMark) try{ localStorage.setItem('scb_signin_mark_'+number,data.signInMark); }catch(e){}
    if(data.redo2fa) _askRedo2fa();
    await firebase.auth().signInWithCustomToken(data.token);
    return true;
  }catch(e){
    console.warn('[auth] custom-token upgrade failed, staying on the existing session:', e.message);
    return false;
  }
}

// Two-factor is on, but the server has lost its half of it. Said once per visit, after the app has opened.
let _redo2faSaid=false;
function _askRedo2fa(){
  if(_redo2faSaid) return;
  _redo2faSaid=true;
  setTimeout(()=>{ if(me&&me.totpEnabled) showToast('Set up two-factor again','Its link to your authenticator is missing. In Settings, turn two-factor off and then on again.'); else _redo2faSaid=false; },8000);
}
// Newer accounts keep no password hash on the record this device can read, so
// the server checks it. This only asks: it never signs this device in as that
// account. Returns 'ok', 'wrong', 'locked' or 'unavailable'.
async function checkPasswordWithServer(number, password){
  if(!number || !password || !MINT_TOKEN_ENDPOINT) return 'unavailable';
  const ctl = new AbortController();
  const timer = setTimeout(()=>ctl.abort(), 20000);
  try{
    const prepared = await _prepareProof(number, {password}, ctl.signal);
    if(!prepared.proof) return prepared.status===429 ? 'locked' : 'unavailable';
    const res = await fetch(MINT_TOKEN_ENDPOINT, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({number, ...prepared.proof, signInMark:_scbSignInMark(number), checkOnly:true}), signal: ctl.signal,
    });
    if(res.ok) return 'ok';
    if(res.status===401) return 'wrong';
    if(res.status===429) return 'locked';
    return 'unavailable';
  }catch(e){
    console.warn('[auth] password check failed:', e.message);
    return 'unavailable';
  }finally{ clearTimeout(timer); }
}

// Any account that logged in before the custom-auth upgrade existed (or
// whose browser simply kept its old anonymous Firebase session alive
// across reloads — Firebase persists that session the same way it
// persists a real one) is still running on the plain anonymous session
// today: nothing besides an explicit fresh login (finishLogin(), which is
// what actually calls _tryUpgradeToCustomAuth()) ever upgrades it. Not
// exploitable on its own (every sensitive write still requires the real
// token), but it means that device's own Firebase rule checks silently
// fall back to weaker "auth != null" coverage wherever a bypass branch for
// that exists, and the account can't be told apart from ANY anonymous
// visitor server-side. This surfaces a small, dismissible, non-blocking
// banner offering a one-click fix; dismissing it only silences this
// session (reappears next full reload) specifically so it isn't
// permanently ignorable by accident.
// A brute-force lockout (5 failed mint-token attempts) now stamps
// users/<number>/lastLockoutAt server-side — surfaced here so the real
// account owner finds out an attack happened, instead of it being
// invisible to everyone except whoever was attempting it. De-duped against
// localStorage (keyed by the exact timestamp, not just "seen one ever") so
// the SAME lockout episode isn't re-alerted on every poll, but a NEW one
// (a different lastLockoutAt) always gets its own toast.
function maybeShowLockoutAlert(){
  try{
    if(!me||!me.lastLockoutAt) return;
    const key='cc_lockout_ack_'+me.number;
    const ack=parseInt(localStorage.getItem(key)||'0',10);
    if(me.lastLockoutAt<=ack) return;
    localStorage.setItem(key,String(me.lastLockoutAt));
    showToast('⚠️ Repeated failed login attempts',
      'Someone made several incorrect attempts to log into this account around '+new Date(me.lastLockoutAt).toLocaleString()+'. If that wasn\'t you, consider changing your password.');
  }catch(e){}
}
function checkStaleAnonymousSession(){
  try{
    if(!me||!me.number) return;
    const cu=firebase.auth&&firebase.auth().currentUser;
    if(!cu||!cu.isAnonymous) return;
    if(sessionStorage.getItem('cc_stale_session_dismissed')==='1') return;
    _showStaleSessionBanner();
  }catch(e){ console.warn('checkStaleAnonymousSession failed (non-fatal):',e.message); }
}
function _dismissStaleSessionBanner(){
  try{ sessionStorage.setItem('cc_stale_session_dismissed','1'); }catch(e){}
  const el=document.getElementById('stale-session-banner');
  if(el) el.remove();
}
function _showStaleSessionBanner(){
  if(document.getElementById('stale-session-banner')) return;
  const hasPwd=!!(me.pwd);
  const el=document.createElement('div');
  el.id='stale-session-banner';
  el.style.cssText='position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:900;background:var(--surface);border:1px solid var(--border2);border-radius:var(--r-card);box-shadow:var(--shadow-lg);padding:12px 14px;max-width:360px;width:calc(100% - 32px);font-size:12.5px';
  el.innerHTML = hasPwd
    ? ('<div style="margin-bottom:8px"><b>🔒 Secure this session</b><br><span style="color:var(--muted)">This device is signed in but hasn\'t verified your identity since an update. Confirm your password once to secure it.</span></div>'
      +'<input type="password" id="stale-session-pwd" placeholder="Password" style="margin-bottom:6px">'
      +'<div class="error-text" id="stale-session-error" style="margin-bottom:6px;font-size:11px"></div>'
      +'<div style="display:flex;gap:6px"><button class="btn btn-sm" style="flex:1" onclick="_submitStaleSessionUpgrade()">Secure</button><button class="btn btn-ghost btn-sm" onclick="_dismissStaleSessionBanner()">Later</button></div>')
    : ('<div style="margin-bottom:8px"><b>🔒 Secure this session</b><br><span style="color:var(--muted)">This device is signed in but hasn\'t verified your identity since an update. Log out and back in once to secure it.</span></div>'
      +'<div style="display:flex;gap:6px"><button class="btn btn-sm" style="flex:1" onclick="logOut()">Log out</button><button class="btn btn-ghost btn-sm" onclick="_dismissStaleSessionBanner()">Later</button></div>');
  document.body.appendChild(el);
}
async function _submitStaleSessionUpgrade(){
  const input=document.getElementById('stale-session-pwd');
  const err=document.getElementById('stale-session-error');
  const pwd=(input?input.value:'').trim();
  if(err) err.textContent='';
  if(!pwd){ if(err) err.textContent='Enter your password.'; return; }
  // Fast local check first (same hash already cached in me.pwd) before
  // spending a network round-trip — the Worker independently re-verifies
  // regardless, this is purely for snappier wrong-password feedback.
  if(!(await verifyPassword(pwd,me.pwd))){ if(err) err.textContent='Incorrect password.'; return; }
  const ok=await _tryUpgradeToCustomAuth(me.number,{password:pwd});
  if(ok){ _dismissStaleSessionBanner(); showToast('Secured','This session is now fully verified.'); }
  else if(err) err.textContent='Couldn\'t verify with the server. Check your connection and try again.';
}

// Realtime Database paths (each holds the same JSON blob that used to live in a JSONBin bin)
const USERS_BIN     = 'users';
const USERS_PRIVATE = 'users_private'; // pwd and message key copies — not publicly readable
const CONVOS_BIN    = 'conversations';
const UPDATES_BIN = 'updates';
// Web3Forms submissions are proxied through the Cloudflare Worker's /report
// endpoint so the access key is never exposed in client source. The key has
// been removed from the client and stored as a Worker secret (WEB3FORMS_ACCESS_KEY).
const WEB3FORMS_ACCESS_KEY = '';
// Giphy requests are proxied through the Worker's /giphy endpoint so the key
// is never exposed in client source. Add GIPHY_KEY as a Worker variable.
const GIPHY_KEY   = '';
const ENC_KEY     = 'cc_s3cr3t_2025';
const POLL_MS     = 25000;
const ADMIN_NUMBER = 2015;
const SITE_URL     = 'https://socloudybro.vercel.app';
const HB_MS       = 45000;
// ----------------------------------------------------------------------------

// Re-verifies the signed-in account really is the admin at the moment a
// privileged write happens, instead of trusting that an admin-only button was
// rendered. Every admin action used to rely purely on openAdminPanel()/
// openAdminDashboard() having checked once at open time, and on the button
// being display:none for everyone else — which is not a check at all in a
// client-only app: adminBan(2015) or adminDeleteGroup('grp_…') typed into the
// console by any signed-in user would go straight through to the Firebase
// write. This is still client-side only (nothing here can stop someone editing
// the page), but it closes the trivial path and means every privileged write
// states its own precondition instead of inheriting one.
function requireAdmin(silent){
  if(me && me.number===ADMIN_NUMBER) return true;
  if(!silent) try{ showToast('Access denied',scbErr('SCB-ADMIN-01','This action is for administrators only.')); }catch(e){}
  return false;
}

// Granular admin access — returns true if user is full admin OR has the specific permission
function hasPermission(perm){
  if(!me) return false;
  if(me.number===ADMIN_NUMBER) return true;
  if(me.adminAccess&&me.adminAccess.expiresAt&&Date.now()>=me.adminAccess.expiresAt) return false;
  const perms=me.adminAccess&&me.adminAccess.permissions;
  if(!Array.isArray(perms)) return false;
  return perms.includes(perm);
}

// Same purpose as requireAdmin(), but for an action a delegated admin can be
// granted via the permission editor (openPermissionEditor/savePermissions).
// Using requireAdmin() here would make the grant a no-op: the Users tab and
// its Ban button are shown to anyone with hasPermission('users_ban'), but
// the write itself would still refuse everyone except the literal #2015
// account, so a granted permission would silently never actually work.
function requirePermission(perm,silent){
  if(hasPermission(perm)) return true;
  if(!silent) try{ showToast('Access denied',scbErr('SCB-ADMIN-01','This action is for administrators only.')); }catch(e){}
  return false;
}

// Returns true if user should see the Admin button at all
function hasAnyAdminAccess(){
  if(!me) return false;
  if(me.number===ADMIN_NUMBER) return true;
  if(me.adminAccess&&me.adminAccess.expiresAt&&Date.now()>=me.adminAccess.expiresAt) return false;
  const perms=me.adminAccess&&me.adminAccess.permissions;
  return Array.isArray(perms)&&perms.length>0;
}

// -- ENCRYPTION (XOR + base64) ---------------------------------------------
// Upgraded from a plain XOR cipher with a hardcoded key sitting directly in this
// file — trivially reversible by anyone who reads the source, so it was
// obfuscation from casual DB browsing at best, never real encryption — to
// genuine AES-256 via CryptoJS. Kept fully synchronous (unlike WebCrypto's
// Promise-based subtle.encrypt/decrypt) since enc()/dec() are called
// synchronously in well over a hundred places throughout this file; switching
// to an async implementation would have required rewriting every one of those
// call sites, which was too large and risky a change to make blind.
// One honest limitation no cipher choice can fix: ENC_KEY is still a constant
// embedded in client code, because profile fields like name/bio/status must be
// readable by OTHER users viewing your profile — the decryption capability
// can't be scoped to only you the way real E2E message encryption is (see the
// ECDH+AES-GCM section for that, which is the actual privacy boundary for
// message content when a key exchange succeeds). So this is meaningfully
// stronger against casual inspection and tampering than XOR, but it is not a
// secret from someone who reads this file — same limitation as before, just a
// correct, standard cipher instead of a trivial one.
function enc(str){
  if(!str) return str;
  // Idempotent guard: a value that's already our own ciphertext (starts with
  // 'v2:') must never be encrypted again. Some call site somewhere in this
  // file was passing an already-encrypted string back into enc() (e.g. a
  // value read back from a user record without being decrypted first), which
  // produced double-wrapped ciphertext that dec() could only partially peel
  // off — the outer layer decrypts fine, but what's "inside" is itself still
  // a 'v2:...' string, so it displays as garbage instead of the real name/bio.
  // Rather than track down every possible call site that could feed enc() an
  // already-encrypted value, make enc() itself refuse to double-wrap: a
  // genuine plaintext name/bio realistically never starts with 'v2:', so this
  // is a safe, permanent guard against the bug recurring from any call site,
  // present or future.
  if(str.startsWith('v2:')) return str;
  try{
    return 'v2:'+CryptoJS.AES.encrypt(str,ENC_KEY).toString();
  }catch{return str;}
}
function dec(str){
  if(!str) return str;
  try{
    // Self-healing: peel off 'v2:' layers until what's left doesn't look like
    // our own ciphertext anymore. This repairs any value that was already
    // double (or triple, etc.) encrypted before the enc() guard above existed
    // — including accounts created earlier that are stuck showing raw
    // ciphertext right now — without needing a separate one-off data-repair
    // script. Capped at 5 layers so a value that's corrupt in some other way
    // can't spin forever.
    let out=str, layers=0;
    while(typeof out==='string' && out.startsWith('v2:') && layers<5){
      out=CryptoJS.AES.decrypt(out.slice(3),ENC_KEY).toString(CryptoJS.enc.Utf8);
      layers++;
    }
    // out no longer starts with 'v2:' — fully decrypted
    return out;
  }catch{return str;}
}
// Repairs a `me` object (from localStorage cache, a fresh login, or signup)
// whose name/bio/customStatus fields are still (partially) encrypted instead
// of plain text — see the enc()/dec() double-encryption fix above. Safe to
// call on an already-healthy `me`: a field that doesn't start with 'v2:' is
// left untouched. Returns true if anything was actually changed, so callers
// know whether they need to persist the repair.
function healMeFields(m){
  if(!m) return false;
  let changed=false;
  ['name','bio','customStatus'].forEach(k=>{
    if(typeof m[k]==='string' && m[k].startsWith('v2:')){
      m[k]=dec(m[k]);
      changed=true;
    }
  });
  return changed;
}

// -- E2E ENCRYPTION (ECDH P-256 + AES-GCM via WebCrypto) --------------------
const _decCache={};      // msgId -> {text, gif, poll}
// decryptConvoMessages() below caches a FAILED attempt (textFailed:true)
// permanently — it skips any msgId already in _decCache, success or failure,
// so a message that failed to decrypt once stays stuck showing "keys don't
// match" for the rest of the session even after this device gets the right
// key (cloud-restore finishing, or a manual key import). Call this right
// after the key actually changes so those messages get a fresh attempt
// instead of needing a full page reload to ever re-check.
function _retryFailedDecryptions(){
  Object.keys(_decCache).forEach(id=>{ if(_decCache[id]&&_decCache[id].textFailed) delete _decCache[id]; });
  _mtRetryMarks(); gdRetry();
}
const _dmAesCache={};    // otherNumber -> CryptoKey
const _groupAesCache={}; // convoKey -> CryptoKey
const _pubKeyCache={};   // number -> CryptoKey (their ECDH public key)
var _myKeyPair=null;     // {privateKey, publicKey} — var so accessible cross-script
var _myPubJwk=null;      // string JWK of our public key — var so accessible cross-script
let _disappearRenderTimer=null; // setTimeout handle for disappearing-message re-render

function _b64(buf){const b=new Uint8Array(buf);let s='';for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return btoa(s);}
function _unb64(str){const s=atob(str);const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b.buffer;}

// Derive a wrapping AES-GCM key from a secret + account number using PBKDF2.
// This key encrypts/decrypts the ECDH private key stored in Firebase so it
// can be restored automatically on any new device after login. `slot`
// distinguishes which secret the key was derived from (see below) so the
// two slots never share key material even if the underlying secrets ever
// collided.
async function _deriveWrapKey(rawSecret, number, slot){
  const bytes=new TextEncoder().encode(rawSecret);
  const salt=new TextEncoder().encode('scb-e2e-wrap-v1:'+(slot||'pwd')+':'+String(number));
  const baseKey=await crypto.subtle.importKey('raw',bytes,'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2',salt,iterations:200000,hash:'SHA-256'},
    baseKey,{name:'AES-GCM',length:256},false,['encrypt','decrypt']
  );
}

// Encrypt the ECDH private-key JWK and store it at
// users_private/{number}/<field>, which only the signed-in owner can read.
// (Older versions saved it on the account record, which others can read; see
// movePublicKeyBackups.) Called silently — never surfaces errors to the
// user. Two independent copies are kept so the key can be restored on a new
// device regardless of which method that device signs in with:
//  - e2eEnc  (slot 'pwd'):    wrapped with a key derived from the account
//                             password — only a password login can unwrap it.
//  - e2eEncG (slot 'google'): wrapped with a key derived from the linked
//                             Google account's stable subject id — only a
//                             Google sign-in (with that same account) can
//                             unwrap it. Without this second copy, any device
//                             that only ever signs in with Google has no
//                             password to restore the password-wrapped copy
//                             with, so it silently minted its own fresh
//                             keypair instead — breaking decryption of every
//                             past (and future, until manually rotated)
//                             message with everyone, on every device,
//                             exactly the "sent from another device — keys
//                             don't match here" bug this fixes.
async function _syncE2EKeyToCloudSlot(rawSecret, number, privJwk, slot, field){
  if(!rawSecret||!number||!privJwk) return;
  try{
    const wrapKey=await _deriveWrapKey(rawSecret,number,slot);
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const plain=new TextEncoder().encode(JSON.stringify(privJwk));
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},wrapKey,plain);
    const blob={iv:_b64(iv),ct:_b64(ct),v:1};
    await fbdb.ref(USERS_PRIVATE+'/'+number+'/'+field).set(blob);
    await fbdb.ref(USERS_BIN+'/'+number+'/'+field).remove();
  }catch(e){ console.warn('E2E cloud sync ('+slot+') failed (non-fatal):',e.message); }
}
function _syncE2EKeyToCloud(rawPassword, number, privJwk){ return _syncE2EKeyToCloudSlot(rawPassword,number,privJwk,'pwd','e2eEnc'); }
function _syncE2EKeyToCloudGoogle(googleSub, number, privJwk){ return _syncE2EKeyToCloudSlot(googleSub,number,privJwk,'google','e2eEncG'); }
const KEY_BACKUP_FIELDS = ['e2eEnc','e2eEncG'];
// Moves this account's key copies off the account record, changing `record` to
// match. A copy stays where it is until the private one is safely saved, which
// needs a signed-in session. A private copy that already exists wins.
async function movePublicKeyBackups(record){
  const found = KEY_BACKUP_FIELDS.filter(field=>record[field]);
  for(const field of found){
    try{
      const ref = fbdb.ref(USERS_PRIVATE+'/'+record.number+'/'+field);
      if(!(await ref.once('value')).exists()) await ref.set(record[field]);
      delete record[field];
    }catch(e){ console.warn('Moving the key backup failed (non-fatal):',e.message); }
  }
}
// Moves this account's 2FA secret off the account record, which every signed-in
// user can read, into users_private. Only with the 'private_secrets' flag on.
// Same rules as movePublicKeyBackups: the record changes only once the private
// copy is safely saved, and a private copy that exists already wins.
async function movePublicTotpSecret(record){
  if(!record||!record.totpSecret||!isFeatureEnabled('private_secrets',false)) return;
  try{
    const ref=fbdb.ref(USERS_PRIVATE+'/'+record.number+'/totpSecret');
    if(!(await ref.once('value')).exists()) await ref.set(record.totpSecret);
    delete record.totpSecret;
  }catch(e){ console.warn('Moving the 2FA secret failed (non-fatal):',e.message); }
}
// Moves the recovery-answer hashes off the account record. The shared copy keeps the
// question names, so "recovery is set up" still shows; the server checks the answers.
async function movePublicSecQuestions(record){
  const q=record&&record.secQuestions;
  if(!Array.isArray(q)||q.length!==2||!q.some(x=>x&&x.hash)) return;
  try{
    const ref=fbdb.ref(USERS_PRIVATE+'/'+record.number+'/secQuestions');
    if(!(await ref.once('value')).exists()) await ref.set(q);
    record.secQuestions=q.map(x=>({q:x.q}));
  }catch(e){ console.warn('Moving the recovery answers failed (non-fatal):',e.message); }
}
// Moves the parent/guardian email off the account record (which every signed-in
// user can read) into users_private. Only with the 'private_parent_email' flag
// on. Same rules as movePublicKeyBackups: the record changes only once the
// private copy is safely saved, and a private copy that exists already wins.
async function movePublicParentEmail(record){
  if(!record||!record.parentEmail||!isFeatureEnabled('private_parent_email',false)) return;
  try{
    const ref=fbdb.ref(USERS_PRIVATE+'/'+record.number+'/parentEmail');
    if(!(await ref.once('value')).exists()) await ref.set(record.parentEmail);
    delete record.parentEmail;
  }catch(e){ console.warn('Moving the parent email failed (non-fatal):',e.message); }
}
// Set when a restore couldn't look at the private copy, so that "couldn't read
// it" is never mistaken for "there is none".
var _keyBackupUnreadable=false;
// Set while the user is replacing their key: the saved copies are not restored.
var _forceNewE2EKey=false;
// Fetch the encrypted ECDH private key and restore it to localStorage. Returns
// true if successfully restored, false otherwise.
async function _restoreE2EKeyFromCloudSlot(rawSecret, number, slot, field){
  if(!rawSecret||!number) return false;
  try{
    // Get the matching public key (stored by this device at sync time)
    const pubSnap=await fbdb.ref(USERS_BIN+'/'+number+'/pubkey').once('value');
    const storedPubJwkStr=pubSnap.val();
    if(!storedPubJwkStr) return false;
    const pubJwk=JSON.parse(storedPubJwkStr);
    await crypto.subtle.importKey('jwk',pubJwk,{name:'ECDH',namedCurve:'P-256'},true,[]);
    const wrapKey=await _deriveWrapKey(rawSecret,number,slot);
    // The private copy first, then one an older version left on the record.
    for(const node of [USERS_PRIVATE,USERS_BIN]){
      try{
        const blob=(await fbdb.ref(node+'/'+number+'/'+field).once('value')).val();
        if(!blob||!blob.iv||!blob.ct) continue;
        const iv=new Uint8Array(_unb64(blob.iv));
        const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},wrapKey,_unb64(blob.ct));
        const privJwk=JSON.parse(new TextDecoder().decode(plain));
        // Verify the private key is valid by importing it
        await crypto.subtle.importKey('jwk',privJwk,{name:'ECDH',namedCurve:'P-256'},true,['deriveKey','deriveBits']);
        // and that it belongs to the public key others encrypt to.
        if(privJwk.x!==pubJwk.x||privJwk.y!==pubJwk.y) continue;
        localStorage.setItem('cc_e2e_priv_'+number,JSON.stringify(privJwk));
        localStorage.setItem('cc_e2e_pub_'+number,storedPubJwkStr);
        return true;
      }catch(e){
        if(node===USERS_PRIVATE&&/permission|network|offline|timed? ?out/i.test(String(e.code||'')+' '+e.message)) _keyBackupUnreadable=true;
        console.warn('E2E cloud restore ('+slot+') failed:',e.message);
      }
    }
    return false;
  }catch(e){ console.warn('E2E cloud restore ('+slot+') failed:',e.message); return false; }
}
function _restoreE2EKeyFromCloud(rawPassword, number){ return _restoreE2EKeyFromCloudSlot(rawPassword,number,'pwd','e2eEnc'); }
function _restoreE2EKeyFromCloudGoogle(googleSub, number){ return _restoreE2EKeyFromCloudSlot(googleSub,number,'google','e2eEncG'); }

// Raw password available at login time — stored temporarily so ensureE2EKeypair
// can sync/restore the cloud-backed key.
var _loginRawPwd=null;
// Google account subject id available at login time (password-less Google
// sign-in) — same purpose as _loginRawPwd, for devices that never have the
// account password. Also set when linking Google to an already-logged-in
// account, so that account's other Google-only devices can restore too.
var _loginGoogleSub=null;
// The raw, already-verified Google ID token from the current login — set by
// handleGoogleCredentialResponse() right alongside _loginGoogleSub above,
// and consumed once by finishLogin() to mint a real Firebase custom auth
// token for this login the same way _loginRawPwd does for password logins.
// See MINT_TOKEN_ENDPOINT's comment.
var _loginGoogleCredential=null;
// Same purpose as _loginRawPwd/_loginGoogleCredential, for passkey login: set
// right before finishLogin(), used once and nulled. A passkey has no portable
// secret to wrap the E2E key with, so a new device signing in only that way
// can't restore the key from the cloud.
var _loginPasskeyProof=null;
async function ensureE2EKeypair(){
  if(_myKeyPair) return _myKeyPair;
  if(!window.crypto||!crypto.subtle||!me) return null;
  try{
    let stored=localStorage.getItem('cc_e2e_priv_'+me.number);
    let storedPub=localStorage.getItem('cc_e2e_pub_'+me.number);
    const googleSub=_loginGoogleSub||me.googleSub||null;
    _keyBackupUnreadable=false;
    // If no local key, try to restore from cloud first (seamless cross-device).
    // Try whichever secret this login actually has — a password login only
    // has _loginRawPwd, a Google sign-in only has googleSub, and either can
    // unwrap the copy the OTHER login method originally wrapped, as long as
    // both slots were ever synced (see the opportunistic sync below).
    if(!_forceNewE2EKey&&(!stored||!storedPub)&&_loginRawPwd){
      const restored=await _restoreE2EKeyFromCloud(_loginRawPwd,me.number);
      if(restored){
        stored=localStorage.getItem('cc_e2e_priv_'+me.number);
        storedPub=localStorage.getItem('cc_e2e_pub_'+me.number);
        _retryFailedDecryptions();
      }
    }
    if(!_forceNewE2EKey&&(!stored||!storedPub)&&googleSub){
      const restored=await _restoreE2EKeyFromCloudGoogle(googleSub,me.number);
      if(restored){
        stored=localStorage.getItem('cc_e2e_priv_'+me.number);
        storedPub=localStorage.getItem('cc_e2e_pub_'+me.number);
        _retryFailedDecryptions();
      }
    }
    // Even when this device already has SOME local key, it may be a stale or
    // orphaned one — e.g. generated before cloud-restore worked at all (see
    // the Sept 25 fix to _restoreE2EKeyFromCloud), or from a device that was
    // never able to restore in the first place. A wrong local key doesn't
    // just break this device: the next registerOrUpdate() from here publishes
    // its public key as the account's new canonical one, silently breaking
    // decryption for everyone else too. So don't just trust whatever's
    // already in localStorage — verify it still matches the account's
    // current canonical pubkey in Firebase, and re-restore from the
    // cloud-wrapped copy (kept in sync with the canonical key by
    // _syncE2EKeyToCloudSlot) if it doesn't, instead of silently using a
    // key nothing else on the account agrees with.
    if(stored&&storedPub&&(_loginRawPwd||googleSub)){
      try{
        const pubSnap=await fbdb.ref(USERS_BIN+'/'+me.number+'/pubkey').once('value');
        const canonicalPub=pubSnap.val();
        if(canonicalPub&&canonicalPub!==storedPub){
          let fixed=_loginRawPwd&&await _restoreE2EKeyFromCloud(_loginRawPwd,me.number);
          if(!fixed&&googleSub) fixed=await _restoreE2EKeyFromCloudGoogle(googleSub,me.number);
          if(fixed){
            stored=localStorage.getItem('cc_e2e_priv_'+me.number);
            storedPub=localStorage.getItem('cc_e2e_pub_'+me.number);
            _retryFailedDecryptions();
          }
        }
      }catch(e){ console.warn('E2E canonical-key check failed (non-fatal):',e.message); }
    }
    if(stored&&storedPub){
      const privJwk=JSON.parse(stored), pubJwk=JSON.parse(storedPub);
      const privateKey=await crypto.subtle.importKey('jwk',privJwk,{name:'ECDH',namedCurve:'P-256'},true,['deriveKey','deriveBits']);
      const publicKey=await crypto.subtle.importKey('jwk',pubJwk,{name:'ECDH',namedCurve:'P-256'},true,[]);
      _myKeyPair={privateKey,publicKey};
      _myPubJwk=storedPub;
      // Opportunistically sync to cloud (both slots, whichever secrets are
      // available) if not yet done this session — covers both a fresh key
      // and backfilling the other slot for an account linked after the fact.
      if((_loginRawPwd||googleSub)&&!sessionStorage.getItem('e2e_synced_'+me.number)){
        sessionStorage.setItem('e2e_synced_'+me.number,'1');
        if(_loginRawPwd) _syncE2EKeyToCloud(_loginRawPwd,me.number,privJwk);
        if(googleSub) _syncE2EKeyToCloudGoogle(googleSub,me.number,privJwk);
      }
      return _myKeyPair;
    }
    // The account already has a key and its saved copy couldn't be read (this
    // session isn't verified, or the connection failed). A new key here would
    // replace the real one, so wait and try again later.
    if(_keyBackupUnreadable) return null;
    const kp=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveKey','deriveBits']);
    const privJwk=await crypto.subtle.exportKey('jwk',kp.privateKey);
    const pubJwk=await crypto.subtle.exportKey('jwk',kp.publicKey);
    localStorage.setItem('cc_e2e_priv_'+me.number,JSON.stringify(privJwk));
    localStorage.setItem('cc_e2e_pub_'+me.number,JSON.stringify(pubJwk));
    _myKeyPair=kp;
    _myPubJwk=JSON.stringify(pubJwk);
    // Sync new key to cloud for future devices (all slots, whichever secrets are available)
    if(_loginRawPwd||googleSub){
      sessionStorage.setItem('e2e_synced_'+me.number,'1');
      if(_loginRawPwd) _syncE2EKeyToCloud(_loginRawPwd,me.number,privJwk);
      if(googleSub) _syncE2EKeyToCloudGoogle(googleSub,me.number,privJwk);
    }
    return _myKeyPair;
  }catch(e){ _myKeyPair=null; return null; }
}

async function _importPubKey(jwkStr){
  if(!jwkStr) return null;
  if(_pubKeyCache[jwkStr]) return _pubKeyCache[jwkStr];
  try{
    const jwk=typeof jwkStr==='string'?JSON.parse(jwkStr):jwkStr;
    const k=await crypto.subtle.importKey('jwk',jwk,{name:'ECDH',namedCurve:'P-256'},true,[]);
    _pubKeyCache[jwkStr]=k;
    return k;
  }catch{ return null; }
}

async function _deriveAesFromPub(theirPubKey){
  const kp=await ensureE2EKeypair();
  if(!kp||!theirPubKey) return null;
  try{
    return await crypto.subtle.deriveKey({name:'ECDH',public:theirPubKey},kp.privateKey,{name:'AES-GCM',length:256},true,['encrypt','decrypt']);
  }catch{ return null; }
}

function _userPubKeyStr(number){
  const u=(usersCache||[]).find(x=>x.number===number);
  return u&&typeof u.pubkey==='string'&&u.pubkey?u.pubkey:null;
}

async function getDmAesKey(otherNumber){
  if(!_userPubKeyStr(otherNumber)) await needUser(otherNumber).catch(e=>console.warn('account not loaded',e&&e.message));
  const jwkStr=_userPubKeyStr(otherNumber);
  // Security feature 12/32: don't just silently re-derive and move on if
  // this contact's key changed since we last saw it — flag it loudly.
  // This check must run BEFORE the cache short-circuit below, not after —
  // it's a cheap, local-only comparison (no network call), but it used to
  // sit after the `_dmAesCache` early-return, so it only ever ran once per
  // contact per session (the first call, on a cache miss). A contact who
  // rotated their key mid-session kept getting silently encrypted/decrypted
  // against the stale cached key for the rest of the session, with the
  // "key changed" banner never firing until a full page reload emptied
  // _dmAesCache. _checkContactKeyChange() itself deletes the stale cache
  // entry when it detects a change, so the cache check below still re-uses
  // a cached key whenever nothing actually changed.
  if(jwkStr && await _checkContactKeyChange(otherNumber,jwkStr)) _flagContactKeyChanged(otherNumber);
  if(_dmAesCache[otherNumber]) return _dmAesCache[otherNumber];
  if(!jwkStr) return null;
  const theirPub=await _importPubKey(jwkStr);
  const key=await _deriveAesFromPub(theirPub);
  if(key){ _dmAesCache[otherNumber]=key; _retryFailedDecryptions(); }
  return key;
}

async function aesEnc(key,plaintext){
  if(!key||plaintext==null) return null;
  try{
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const data=new TextEncoder().encode(plaintext);
    const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);
    return {iv:_b64(iv),ct:_b64(ct)};
  }catch{ return null; }
}
async function aesDec(key,payload){
  if(!key||!payload||!payload.iv||!payload.ct) return null;
  try{
    const iv=new Uint8Array(_unb64(payload.iv));
    const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,_unb64(payload.ct));
    return new TextDecoder().decode(pt);
  }catch{ return null; }
}

async function _exportRawAesKey(key){
  const raw=await crypto.subtle.exportKey('raw',key);
  return raw;
}
async function _importRawAesKey(raw){
  return crypto.subtle.importKey('raw',raw,{name:'AES-GCM',length:256},true,['encrypt','decrypt']);
}

// Generate a random group AES key and "wrap" (encrypt) it individually for each member
async function makeGroupKeyBundle(memberNums){
  if(!me) return {groupKey:null,wrapped:{}};
  const groupKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
  const raw=await _exportRawAesKey(groupKey);
  const rawB64=_b64(raw);
  const wrapped={};
  for(const num of memberNums){
    let payload=null;
    if(num===me.number){
      // Our own copy is locked with our own key pair: it follows the account,
      // and nobody else who can read the chat record can open it.
      payload=await _wrapForMyself(rawB64);
    }else{
      const aes=await getDmAesKey(num);
      if(aes){ payload=await aesEnc(aes,rawB64); if(payload) payload.by=me.number; }
    }
    if(payload) wrapped[num]=payload;
  }
  return {groupKey,wrapped};
}

async function _myOwnAesKey(){
  const pair=await ensureE2EKeypair();
  return pair?_deriveAesFromPub(pair.publicKey):null;
}
async function _wrapForMyself(rawB64){
  const aes=await _myOwnAesKey(), payload=aes?await aesEnc(aes,rawB64):null;
  if(payload) payload.by=me.number;
  return payload;
}

// Which wrapped copy a cached key was opened from. Someone else removing a member
// replaces the key, and a device still holding the old one has to notice.
const _groupKeyFor=new WeakMap();
async function _openWrappedKey(w){
  const aes=w.by===me.number?await _myOwnAesKey():await getDmAesKey(w.by);
  const rawB64=aes?await aesDec(aes,w):null;
  return rawB64?_importRawAesKey(_unb64(rawB64)):null;
}

async function getGroupAesKey(c){
  if(!c||!c.key) return null;
  const cached=_groupAesCache[c.key];
  let w=c.wrappedKeys&&me?c.wrappedKeys[me.number]:null;
  if(cached&&(!w||!_groupKeyFor.has(cached)||_groupKeyFor.get(cached)===(w.ct||''))) return cached;
  if(!w) return null;
  try{
    let key=null;
    if(w.self){
      const rawB64=w.raw;
      // Older groups kept this copy readable. Lock it the next time it is used.
      const locked=rawB64?await _wrapForMyself(rawB64):null;
      if(locked){ w=c.wrappedKeys[me.number]=locked; _convosDirty=true; saveConvos().catch(e=>console.warn('group key lock save failed',e)); }
      if(rawB64) key=await _importRawAesKey(_unb64(rawB64));
    }
    else key=await _openWrappedKey(w);
    if(!key) return null;
    _groupKeyFor.set(key,w.ct||'');
    _groupAesCache[c.key]=key;
    _retryFailedDecryptions();
    return key;
  }catch{ return null; }
}

// The keys this group used before, newest first, to read what was sent with them.
async function getGroupPastKeys(c){
  const keys=[];
  for(const copies of Object.values((c&&c.pastKeys)||{})){
    const w=copies&&me?copies[me.number]:null;
    if(!w) continue;
    try{ const k=await _openWrappedKey(w); if(k) keys.push(k); }catch{}
  }
  return keys;
}

// This group's key, locked for one member. Null when either key is missing.
async function _groupKeyCopyFor(c,num){
  const groupKey=await getGroupAesKey(c), aes=groupKey?await getDmAesKey(num):null;
  const copy=aes?await aesEnc(aes,_b64(await _exportRawAesKey(groupKey))):null;
  if(copy) copy.by=me.number;
  return copy;
}
// Rewrap the existing group key for a newly-added member (requires we already hold the group key)
async function addMemberToGroupKey(c,newMemberNum){
  // Returns true only if the new member's copy of the group key was actually
  // wrapped and stored — callers must not admit someone as a member on a
  // false return, or they're permanently stuck unable to decrypt anything.
  if(!c||!me) return false;
  const payload=await _groupKeyCopyFor(c,newMemberNum);
  if(!payload) return false;
  c.wrappedKeys=c.wrappedKeys||{};
  c.wrappedKeys[newMemberNum]=payload;
  // Stamp when this member actually joined — the single chokepoint every
  // member-add path (submitAddGroupMembers, approveJoinRequest) already
  // goes through, so "member for N days" badge criteria has real data to
  // check against instead of needing its own tracking added per call site.
  c.memberJoinedAt=c.memberJoinedAt||{};
  if(!c.memberJoinedAt[newMemberNum]) c.memberJoinedAt[newMemberNum]=Date.now();
  return true;
}

// Generates a BRAND NEW group AES key and rewraps it for every member still
// in `remainingNums`, then replaces c.wrappedKeys wholesale. Without this, a
// kicked/banned/left member's wrappedKeys entry being deleted (see
// _removeMemberFromConv) only stops them fetching the key fresh — it does
// nothing about a copy they already decrypted and cached locally
// (_groupAesCache), or about the group's actual AES-GCM content key itself,
// which was never regenerated by anything else in this file. Both let a
// removed member keep reading every future message in that group forever.
// Caller is responsible for calling this with the NEW member list (after
// removal), and must have a valid DM-key relationship with every one of
// them — if wrapping fails for even one remaining member, the whole
// rotation aborts rather than silently locking that member out (same
// safety rule addMemberToGroupKey's own comment states).
const GROUP_PAST_KEYS = 20;
// The outgoing key's copies for those who stay, so they can still read older messages.
async function _keptCopies(copies, nums) {
  const kept = {};
  for (const num of nums) {
    let w = copies && copies[num];
    if (w && w.self) w = num === me.number && w.raw ? await _wrapForMyself(w.raw) : null;
    if (w) kept[num] = w;
  }
  return kept;
}
async function rotateGroupKey(c, remainingNums) {
  if (!c || !me || !Array.isArray(remainingNums) || !remainingNums.length) return false;
  const nums = [...new Set(remainingNums.map(Number))];
  const bundle = await makeGroupKeyBundle(nums);
  if (!bundle.groupKey) return false;
  for (const num of nums) {
    if (!bundle.wrapped[num]) return false; // couldn't wrap for someone — abort, don't half-rotate
  }
  const past = [];
  for (const copies of [c.wrappedKeys, ...Object.values(c.pastKeys || {})]) {
    const kept = await _keptCopies(copies, nums);
    if (Object.keys(kept).length) past.push(kept);
  }
  c.pastKeys = past.slice(0, GROUP_PAST_KEYS);
  c.wrappedKeys = bundle.wrapped;
  delete _groupAesCache[c.key]; // the old key this device has cached is now stale too
  return true;
}

async function getConvoAesKey(c){
  if(!c||!me) return null;
  if(c.type==='group'||c.key&&c.key.startsWith('grp_')) return getGroupAesKey(c);
  if(isSelfKey(c.key)) return getSelfAesKey();
  // DM: figure out the "other" number (guard against object-form participants from Firebase)
  const _parts=Array.isArray(c.participants)?c.participants:Object.values(c.participants||{}).filter(n=>n!=null);
  const other=_parts.find(n=>n!==me.number);
  if(other==null) return null;
  return getDmAesKey(other);
}

// -- NOTHING IS SENT WITHOUT A KEY ----------------------------------------------
// Everything a person sends goes through sealForChat(). With no key it throws an error marked
// `noKey` that says why, and the sender keeps what was typed. Never fall back to enc(): that key
// is in the public code. enc()/dec() remain for names and for reading old messages.
function noKeyError(text){ const e=new Error(text); e.noKey=true; return e; }
// Says why something was held back. False when the error is about something else.
function toldNoKey(e,title){
  if(!e||!e.noKey) return false;
  showToast(title||'Not sent',scbErr('SCB-MSG-28',e.message));
  return true;
}
async function sealForChat(c,value){
  const sealed=await aesEnc(await needChatKey(c),value);
  if(!sealed) throw noKeyError('This device couldn\'t encrypt that. Reload the page and try again.');
  return sealed;
}
// The record in memory can be replaced while a key is being fetched; add messages to the current one.
function currentChat(c){ return (convosCache||[]).find(x=>x&&x.key===c.key)||c; }
function _isGroupChat(c){ return !!c&&(c.type==='group'||String(c.key||'').startsWith('grp_')); }
function _groupPeople(c){ return ((c.members&&c.members.length?c.members:c.participants)||[]).map(Number); }
function _sameKey(a,b){ try{ const x=JSON.parse(a),y=JSON.parse(b); return x.x===y.x&&x.y===y.y; }catch{ return false; } }
// Someone may have signed in for the first time since the account list was last read.
async function _refreshPubKey(num){
  let pub;
  try{ pub=(await _withFirebaseTimeout(fbdb.ref(USERS_BIN+'/'+num+'/pubkey').once('value'),'Key check',8000)).val(); }
  catch(e){ console.warn('key check failed',e.message); throw noKeyError('The encryption key for this chat couldn\'t be loaded. Check your connection and try again.'); }
  const u=lookupUser(num);
  if(u&&typeof pub==='string'&&pub) u.pubkey=pub;
}
async function needChatKey(c){
  let key=await getConvoAesKey(c);
  if(key) return key;
  if(!(await ensureE2EKeypair())) throw noKeyError('Your encryption key couldn\'t be loaded on this device. Check your connection, or sign out and in again.');
  if(_isGroupChat(c)) return _needGroupKey(c);
  if(isSelfKey(c.key)) throw noKeyError('This device can\'t encrypt your note.');
  const other=Object.values(c.participants||{}).find(n=>n!=null&&Number(n)!==me.number);
  if(other!=null){
    await _refreshPubKey(other);
    key=await getConvoAesKey(c);
    if(key) return key;
  }
  const u=other!=null&&lookupUser(other);
  throw noKeyError(((u&&dec(u.name))||'This person')+' needs to sign in once before you can message them.');
}
const GROUP_KEY_WAIT=24*60*60*1000;
async function _needGroupKey(c){
  const nums=_groupPeople(c), copies=c.wrappedKeys||{}, mine=copies[me.number];
  if(!nums.includes(me.number)) throw noKeyError('You\'re not a member of this group.');
  if(!Object.keys(copies).length) return _startGroupKey(c,nums);
  // Whoever locked our copy may have a newer key than the one we know.
  if(mine&&mine.by&&mine.by!==me.number){
    await _refreshPubKey(mine.by);
    const key=await getGroupAesKey(c);
    if(key) return key;
  }
  // A copy made for our published key is no use to a device holding another one.
  const saved=_userPubKeyStr(me.number);
  if(saved&&!_sameKey(saved,_myPubJwk)) throw noKeyError('This device has an old encryption key. Sign out and in again.');
  const asked=(c.keyWanted||{})[me.number];
  if(!asked){
    c.keyWanted={...c.keyWanted,[me.number]:Date.now()};
    _convosDirty=true; saveConvos().catch(e=>console.warn('asking for the group key failed',e));
  }else if(Date.now()-asked>GROUP_KEY_WAIT&&(c.admins||[]).map(Number).includes(me.number)){
    // Nobody could help for a day: an admin starts a new key. Older messages keep their old one.
    const key=await holdConvos(async()=>{
      c=currentChat(c);
      if(!await rotateGroupKey(c,nums)) return null;
      delete c.keyWanted;
      _convosDirty=true; await saveConvos();
      return getGroupAesKey(c);
    });
    if(key) return key;
  }
  throw noKeyError('This device doesn\'t have this group\'s key yet. It arrives when another member opens the group.');
}
// A group from before group keys gets its first one. Two people can do this at the same moment,
// so the server keeps only the first and both use that.
async function _startGroupKey(c,nums){
  const bundle=await makeGroupKeyBundle(nums);
  if(!bundle.wrapped[me.number]) throw noKeyError('This device couldn\'t create a key for this group. Reload the page and try again.');
  let saved;
  try{
    const r=await _withFirebaseTimeout(fbdb.ref(CONVOS_BIN+'/'+c.key+'/wrappedKeys').transaction(now=>now?undefined:bundle.wrapped),'Group key');
    saved=r.snapshot.val();
  }catch(e){ console.warn('group key not saved',e.message); }
  if(!saved) throw noKeyError('The encryption key for this chat couldn\'t be saved. Check your connection and try again.');
  c.wrappedKeys=saved; currentChat(c).wrappedKeys=saved;
  const base=(_convosCacheSnapshot||[]).find(x=>x&&x.key===c.key);
  if(base) base.wrappedKeys=JSON.parse(JSON.stringify(saved)); // already on the server
  delete _groupAesCache[c.key];
  const key=await getGroupAesKey(c);
  if(!key) throw noKeyError('This device doesn\'t have this group\'s key yet. It arrives when another member opens the group.');
  return key;
}
// Another member has just passed us the key of the open group: show what couldn't be read before.
async function openArrivedKey(c){
  if(!_isGroupChat(c)||_groupAesCache[c.key]||!(c.wrappedKeys||{})[me.number]) return;
  if(await getGroupAesKey(c)&&activeConvo&&activeConvo.key===c.key){ lastMsgHash=''; renderMessages(currentChat(c).messages); }
}
// Runs when a group is opened: gets this device a key if it has none, then passes the key to
// members who have no copy or asked for a new one.
async function shareGroupKey(key){
  let c=(convosCache||[]).find(x=>x&&x.key===key);
  if(!c||!_isGroupChat(c)||!isConvoMemberOf(c,true)) return;
  if(!(await getConvoAesKey(c))){
    try{ await needChatKey(c); }catch(e){ if(!e.noKey) throw e; return; }
    c=currentChat(c);
  }
  const lacks=n=>n!==me.number&&(!(c.wrappedKeys||{})[n]||(c.keyWanted||{})[n]);
  const made={};
  for(const n of _groupPeople(c).filter(lacks)){ const copy=await _groupKeyCopyFor(c,n); if(copy) made[n]=copy; }
  if(!Object.keys(made).length) return;
  // The key may have been replaced meanwhile, for example because someone was removed.
  const now=currentChat(c), same=await getGroupAesKey(c)===await getGroupAesKey(now);
  if(!same) return;
  const here=_groupPeople(now);
  for(const n of Object.keys(made)){
    if(!here.includes(Number(n))) continue;
    now.wrappedKeys={...now.wrappedKeys,[n]:made[n]};
    if(now.keyWanted) delete now.keyWanted[n];
  }
  _convosDirty=true;
  await saveConvos();
}

// -- decrypted-message cache & accessor helpers (with legacy fallback) ------
// A reply's quoted line is sealed with the chat key too. It is opened even for a message whose
// own text is already held, such as one just sent from this device.
function quotePending(m){
  if(!(m&&m.replyTo&&m.replyTo.cq)) return false;
  const d=_decCache[m.id];
  return !d||!(d.quote||d.quoteFailed);
}
// Opens what a chat sealed: with its key, or with one it used before.
function _chatOpener(c,key){
  let past=null;
  return async payload=>{
    let out=key?await aesDec(key,payload):null;
    if(out==null&&c.pastKeys){
      past=past||await getGroupPastKeys(c);
      for(const k of past){ out=await aesDec(k,payload); if(out!=null) break; }
    }
    return out;
  };
}
async function _openQuote(m,open,entry){
  if(!(m.replyTo&&m.replyTo.cq)||entry.quote||entry.quoteFailed) return;
  try{ entry.quote=JSON.parse(await open(m.replyTo.cq)); }catch{}
  if(!entry.quote) entry.quoteFailed=true;
}
async function decryptConvoMessages(c){
  if(!c||!c.messages) return;
  mtOpenMarks(c).catch(e=>console.warn('marks failed to open',e&&e.message));
  const key=await getConvoAesKey(c);
  const open=_chatOpener(c,key);
  for(const m of c.messages){
    if(_decCache[m.id]){ await _openQuote(m,open,_decCache[m.id]); continue; }
    const entry={};
    // An E2E message can't be decrypted if the key can't be derived (no key
    // at all) or the derived key doesn't match what it was encrypted with
    // (aesDec returns null either way). Previously this left the bubble
    // completely blank with no indication anything was wrong; textFailed
    // lets msgText() show an honest placeholder instead of nothing.
    if(m.ctext){
      entry.text = await open(m.ctext);
      if(entry.text==null) entry.textFailed=true;
    }
    if(m.cgif&&key){ entry.gif=await open(m.cgif); }
    if(m.cfile&&key){ try{ entry.file=JSON.parse(await open(m.cfile)); }catch{} }
    if(m.cpoll&&key){
      try{
        const q=await open(m.cpoll.cq);
        const options=[];
        for(const o of (m.cpoll.options||[])){
          options.push({text:await open(o.ctext),votes:o.votes||[]});
        }
        entry.poll={question:q,options,creator:m.cpoll.creator};
      }catch{}
    }
    if(m.cevt&&key){ try{ entry.event=JSON.parse(await open(m.cevt)); }catch{} }
    await _openQuote(m,open,entry);
    // Cache failures too: an uncached message makes renderMessages() ask for
    // decryption again straight away, forever.
    if(m.cgif||m.cfile||m.cpoll||m.cevt){ if(!Object.keys(entry).length) entry.textFailed=true; }
    if(Object.keys(entry).length) _decCache[m.id]=entry;
  }
}

// Everyone who reads a quote sees its author's name, never a word like "yourself".
function quoteAuthor(from,saved){
  const u=from&&(from===me.number?me:lookupUser(from));
  return String((u&&dec(u.name))||(saved&&saved!=='yourself'?saved:'')||(from?'#'+from:''));
}
// The quoted line above a reply. Older messages stored it under the app-wide key.
function msgQuote(m){
  const r=(m&&m.replyTo)||{};
  const q=_decCache[m&&m.id]&&_decCache[m.id].quote;
  if(q) return {name:quoteAuthor(r.from,q.name),snippet:String(q.snippet||'')};
  if(r.cq) return {name:quoteAuthor(r.from,''),snippet:'🔒 Encrypted message'};
  return {name:quoteAuthor(r.from,String(dec(r.name||'')||'')),snippet:String(dec(r.snippet||'')||'')};
}
function msgText(m){
  if(!m) return '';
  if(m.evt||m.cevt){
    const event=msgEventData(m);
    if(event) return '📅 Event: '+event.title;
  }
  const c=_decCache[m.id];
  if(c){
    if(c.text!=null) return c.text;
    if(c.textFailed) return '🔒 Encrypted message (sent from another device, keys don\'t match here)';
  }
  return dec(m.text)||'';
}
function msgGifUrl(m){
  if(!m) return '';
  const c=_decCache[m.id];
  if(c&&c.gif!=null) return c.gif;
  return m.gif||'';
}
function msgHasGif(m){
  if(!m) return false;
  const c=_decCache[m.id];
  if(c&&c.gif!=null) return true;
  return !!m.gif;
}
function msgFileData(m){
  if(!m) return null;
  const c=_decCache[m.id];
  if(c&&c.file) return c.file;
  return m.file||null;
}
function msgPollData(m){
  if(!m) return null;
  const c=_decCache[m.id];
  if(c&&c.poll){
    // Ensure cached poll options are an array (Firebase may have returned an object)
    if(c.poll.options && !Array.isArray(c.poll.options)) c.poll.options=Object.values(c.poll.options);
    // Only the texts are remembered: votes come from the message, which changes as people vote.
    if(c.poll.options&&m.cpoll){ const now=Object.values(m.cpoll.options||{}); c.poll.options.forEach((o,i)=>{ if(o&&now[i]) o.votes=now[i].votes||[]; }); }
    if(c.poll.options) c.poll.options.forEach(o=>{ if(o&&!Array.isArray(o.votes)) o.votes=Object.values(o.votes||{}); });
    return c.poll;
  }
  if(m.poll){
    // Firebase can return arrays as objects with numeric string keys when there are gaps
    const rawOpts=m.poll.options;
    const opts=Array.isArray(rawOpts)?rawOpts:(rawOpts&&typeof rawOpts==='object'?Object.values(rawOpts):[]);
    return {
      question:dec(m.poll.question)||'',
      options:opts.map(o=>{ if(!o) return {text:'',votes:[]}; const v=o.votes; return {text:dec(o.text)||'',votes:Array.isArray(v)?v:(v&&typeof v==='object'?Object.values(v):[])}; }),
      creator:m.poll.creator
    };
  }
  return null;
}
// One line about a message, for lists. Never empty: games and messages this device can't read have no text of their own.
function msgPreview(m){
  if(msgHasGif(m)) return 'GIF';
  if(msgHasPoll(m)) return 'Poll';
  if(msgFileData(m)) return 'Attachment';
  if(m.game) return ((typeof GAME_DEFS!=='undefined'&&GAME_DEFS[m.game.type])||{}).label||'Game';
  return msgText(m)||'Message';
}
function msgHasPoll(m){
  if(!m) return false;
  return !!(_decCache[m.id]&&_decCache[m.id].poll)||!!m.poll;
}

