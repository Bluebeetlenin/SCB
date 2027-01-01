// ── ADMIN → TESTING ─────────────────────────────────────────────────────────
// One place for the owner and testers: quick checks that run in this browser,
// a command box, a manual checklist that remembers ticks, and the shell
// commands (copy-paste) for the full test suite.
// Rules: nothing here writes to live data. Everything is read-only, or only
// touches this browser (localStorage, theme, language). Built with DOM calls,
// never innerHTML with user text, so the CSP stays happy.
const SCB_TEST_CHECKLIST = [
  { area:'accounts', group:'Sign up and log in', items:[
    'Create an account (phone width and desktop)',
    'Log out, then log in again',
    'Wrong password shows an error and counts attempts',
    'Forgot password: security questions screen opens',
    'Passkey sign-in works (real device only)'
  ]},
  { area:'twofa', group:'Two-factor and backup codes', items:[
    'Turn on 2FA: QR code and key show, code confirms',
    '10 backup codes show once: Copy works',
    '10 backup codes show once: Download .txt gives SoCloudyBro-backup-codes.txt',
    'Log in with the authenticator code',
    'Log in with a backup code, then the same code is refused',
    'Account with no email: 2FA code is asked first, then the add-email screen',
    'Settings → New codes replaces the old ones; count shows "10 unused"',
    'Turn 2FA off: backup codes are gone'
  ]},
  { area:'chat', group:'Chat', items:[
    'Open a DM, send, edit, delete',
    'Reply to a message, react, attach a file',
    'Search, note to self',
    'Icons: the chat, message and member menus show matching line icons, also after Block, Pin and Favourite',
    'Developer key: create one, Copy and Download .txt work; Ban and Delete ask for it and a wrong one stops them',
    'Owner Tools → Rules Manager: Load shows the live rules; Push publishes and Load Previous brings the old ones back',
    'Two devices: turn Online Status off on one, reopen the other: it is off there too',
    'Phone or tablet: Enter makes a new line, the button sends and saves edits; Online Status off stays off',
    'Create a group, add and remove a member',
    'After removing a member, the others can still read earlier group messages',
    'Follow Valorant or Candy Crush: About this game shows a description, pictures and a release date',
    'Home: Currently shows a friend’s Spotify track; Birthdays, Game updates and Note to self open the right screen',
    'Admin Panel: each tab starts with How this tab works. Tap a word, fold it away, and check it stays folded',
    'Add a favourite game in Settings: its picture sits in a rounded box beside the name, there, on your profile and in Game Updates',
    'Settings, Notifications: switch on closed-app alerts on a phone, close the app, have someone message you: one alert with no name or text',
    'Message request stays hidden until accepted',
    'Unread counts go up and clear',
    'A scheduled message missed while the app was closed offers Send now or Discard'
  ]},
  { area:'calls', group:'Calls', items:[
    'Start and end a voice call (real devices)',
    'Cancel a call and call again: it rings; Accept right after a cancel says Call ended',
    'Call link opens and joins',
    'Video call from a DM and a group: the other side joins from the card in the chat',
    'Video call rings the other person: Join and Ignore both work; a muted chat stays quiet',
    'After everyone leaves a call, its card says Ended',
    'On a phone in a call: Flip camera switches front and back; Android shows no Share screen button',
    'Stream (groups and servers only, not direct messages): camera and screen show together, both can be resized, the chat works',
    'Stream viewers only watch: no camera or microphone; up to 50 people',
    'A new stream sends a message alert to the others, without ringing',
    'A meeting keeps the name you gave it'
  ]},
  { area:'extras', group:'Friends, avatars and holidays', items:[
    'Send, accept and remove a friend request',
    'Birthday banner shows for friends only',
    'Holiday colours show on a holiday, and the off switch works',
    'Emoji move in messages, and the off switch works'
  ]},
  { area:'safety', group:'Settings and safety', items:[
    'Settings opens as one panel, every tab opens',
    'Privacy and consent screens open',
    'Parental controls need a saved date of birth',
    'Under-age date of birth is refused'
  ]},
  { area:'look', group:'Look and feel', items:[
    'Phone 390px wide: no overlap, no sideways scroll',
    'Light and dark theme both readable',
    'Arabic or Urdu flips right to left',
    'German or Russian text fits the buttons',
    'Escape closes only the top dialog; Tab stays inside it'
  ]},
  { area:'groups', group:'Groups and servers', items:[
    'Create a group and a server',
    'Invite, change a role, remove someone',
    'Channels open and messages arrive',
    'Delete or leave a group'
  ]},
  { area:'meetings', group:'Meetings', items:[
    'Create a meeting and join by code (two devices)',
    'Camera, microphone and screen share toggle',
    'In-meeting chat works',
    'Leave and rejoin'
  ]},
  { area:'social', group:'Profiles and friends', items:[
    'Edit name, bio and status',
    'Profile card opens once and closes',
    'Badges show next to names',
    'Block and unblock someone'
  ]},
  { area:'family', group:'Family and parents', items:[
    'Create a child profile',
    'Parent switches stay on after a reload',
    'Child cannot change their own switches',
    'Parent approval screen opens'
  ]},
  { area:'games', group:'Games', items:[
    'Start a game in a chat',
    'Second player joins',
    'Play to a win and to a draw'
  ]},
  { area:'cloudy', group:'Cloudy assistant', items:[
    'Open Cloudy and type a command',
    'Voice command works (real device)',
    'Cloudy asks before acting on an unclear name'
  ]},
  { area:'home', group:'Home and notifications', items:[
    'Every home widget shows',
    'Banners dismiss',
    'Toasts and sounds arrive',
    'Site update banner appears after a release'
  ]},
  { area:'admin', group:'Admin', items:[
    'Every admin tab opens',
    'Errors tab paints at once',
    'Diagnostics run clean'
  ]}
];

const SCB_TEST_COMMANDS = [
  { cmd:'node scripts/full-check.js --quick', what:'Fast check: syntax, stamps, CSP hashes, rules, unit tests' },
  { cmd:'node scripts/full-check.js', what:'Everything: quick check plus every browser and Worker test' },
  { cmd:'node scripts/local-test/backup-codes.test.js', what:'Backup codes: make, copy, download, use' },
  { cmd:'node scripts/local-test/twofa-before-email.test.js', what:'2FA code is asked before the add-email screen' },
  { cmd:'node scripts/local-test/two-factor-client.test.js', what:'Two-factor login screens' },
  { cmd:'node worker/test/two-factor.test.mjs', what:'Worker: 2FA and backup codes' },
  { cmd:'node scripts/local-test/rules.test.js', what:'Database rules on the emulator (add --strict or --current)' },
  { cmd:'node scripts/local-test/screens.js /tmp/screens dark', what:'Screenshots on phone, tablet and desktop (dark or light)' },
  { cmd:'node scripts/local-test/modal-shots.js /tmp/modals both dark', what:'Screenshot of every dialog' },
  { cmd:'node scripts/local-test/engines.js', what:'Firefox and Safari engine smoke check' },
  { cmd:'node scripts/local-test/live-check.js', what:'Live site, logged out, read-only' },
  { cmd:"SCB_NUMBER=2701 SCB_PW='<password>' node scripts/local-test/live-login-check.js /tmp/live", what:'Live site, logged in with a test account (type the password yourself)' },
  { cmd:'python3 scripts/csp_check.py repo', what:'Every inline script hash is in vercel.json' }
];

// A tester given particular areas sees only those. No area ticked means all of them.
function _myTestGroups(){
  const perms=(me&&me.number!==ADMIN_NUMBER&&me.adminAccess&&me.adminAccess.permissions)||[];
  const mine=SCB_TEST_CHECKLIST.filter(g=>perms.includes('test_'+g.area));
  return mine.length?mine:SCB_TEST_CHECKLIST;
}

const SCB_TEST_KEY = ()=>'scb_testing_'+(me&&me.number||'anon');
function _testState(){ try{ return JSON.parse(localStorage.getItem(SCB_TEST_KEY())||'{}')||{}; }catch(e){ return {}; } }
function _testSave(st){ try{ localStorage.setItem(SCB_TEST_KEY(),JSON.stringify(st)); }catch(e){} }

// h('div',{class:'x',onclick:fn},child,'text') → element
function _th(tag,attrs){
  const el=document.createElement(tag);
  for(const k in (attrs||{})){
    if(k==='class') el.className=attrs[k];
    else if(k==='style') el.style.cssText=attrs[k];
    else if(k.slice(0,2)==='on') el[k]=attrs[k];
    else el.setAttribute(k,attrs[k]);
  }
  for(let i=2;i<arguments.length;i++){
    const c=arguments[i];
    if(c==null) continue;
    el.appendChild(typeof c==='string'?document.createTextNode(c):c);
  }
  return el;
}
function _testCopy(text){
  const done=()=>{ if(typeof showToast==='function') showToast('Copied','Paste it where you need it.'); };
  if(navigator.clipboard&&navigator.clipboard.writeText){ navigator.clipboard.writeText(text).then(done,()=>_testCopyFallback(text,done)); }
  else _testCopyFallback(text,done);
}
function _testCopyFallback(text,done){
  const ta=document.createElement('textarea'); ta.value=text; ta.style.cssText='position:fixed;opacity:0';
  document.body.appendChild(ta); ta.select();
  try{ document.execCommand('copy'); done(); }catch(e){}
  ta.remove();
}

// ── quick checks (read-only) ────────────────────────────────────────────────
const SCB_QUICK_TESTS = [
  { name:'Signed in with a real account', run:async()=>{
      const u=firebase.auth().currentUser;
      return u&&!u.isAnonymous?{pass:true,detail:'Account #'+(me&&me.number)}:{pass:false,detail:'Only an anonymous session'}; } },
  { name:'Database connection', run:async()=>{
      const v=await Promise.race([firebase.database().ref('.info/connected').once('value').then(s=>s.val()),new Promise(r=>setTimeout(()=>r('timeout'),5000))]);
      return v===true?{pass:true,detail:'.info/connected is true'}:{pass:false,detail:'.info/connected is '+v}; } },
  { name:'Browser is online', run:async()=>navigator.onLine?{pass:true,detail:'online'}:{pass:false,detail:'offline'} },
  { name:'No CSP violations this session', run:async()=>{
      const n=(window.__scbCspHits||[]).length;
      return n===0?{pass:true,detail:'none seen since this page loaded'}:{pass:false,detail:n+' blocked: '+window.__scbCspHits.slice(0,3).join(' | ')}; } },
  { name:'Errors logged this session', run:async()=>{
      const n=(typeof _errorLog!=='undefined'?_errorLog:[]).length;
      return n===0?{pass:true,detail:'none'}:{pass:true,warn:true,detail:n+' in the Errors tab'}; } },
  { name:'Message encryption round-trip', run:async()=>{
      const t='test-'+Math.random().toString(36).slice(2);
      return dec(enc(t))===t?{pass:true,detail:'enc → dec matches'}:{pass:false,detail:'decrypted text differs'}; } },
  { name:'Backup code maker and hash', run:async()=>{
      if(typeof generateBackupCodes!=='function') return {pass:false,detail:'backup code functions missing'};
      const c=generateBackupCodes();
      const h=await hashBackupCode('0000',c[0]);
      const ok=c.length===10&&new Set(c).size===10&&/^[0-9a-f]{64}$/.test(h);
      return ok?{pass:true,detail:'10 unique codes, SHA-256 hash ok (nothing saved)'}:{pass:false,detail:'bad codes or hash'}; } },
  { name:'Clipboard and file download available', run:async()=>{
      const ok=!!(navigator.clipboard&&navigator.clipboard.writeText)&&typeof Blob==='function'&&!!URL.createObjectURL;
      return ok?{pass:true,detail:'ok'}:{pass:true,warn:true,detail:'clipboard API missing; the Copy button falls back to a text box'}; } },
  { name:'Secure storage (IndexedDB, localStorage)', run:async()=>{
      try{ localStorage.setItem('scb_t','1'); localStorage.removeItem('scb_t'); }catch(e){ return {pass:false,detail:'localStorage blocked'}; }
      return window.indexedDB?{pass:true,detail:'ok'}:{pass:false,detail:'IndexedDB missing'}; } },
  { name:'Passkeys supported on this device', run:async()=>window.PublicKeyCredential?{pass:true,detail:'WebAuthn available'}:{pass:true,warn:true,detail:'not available here'} },
  { name:'Microphone and camera APIs', run:async()=>{
      const ok=!!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia);
      return ok?{pass:true,detail:'getUserMedia available (permission not requested)'}:{pass:true,warn:true,detail:'not available (needs https)'}; } },
  { name:'Friends list reachable', run:async()=>{
      const s=typeof friendsState==='function'?friendsState():'missing';
      if(s==='on') return {pass:true,detail:'on'};
      return s==='loading'?{pass:true,warn:true,detail:'still loading; run again'}:{pass:false,detail:'friends is '+s}; } },
  { name:'Stream and video call rules', run:async()=>{
      if(typeof liveAllowedIn!=='function') return {pass:false,detail:'call functions missing'};
      const group={type:'group'}, server={type:'group',isServer:true}, dm={type:'dm',number:-1};
      const ok=liveAllowedIn(group,'stream')&&liveAllowedIn(server,'stream')&&!liveAllowedIn(dm,'stream')&&!liveAllowedIn(server,'video')&&LIVE_KINDS.video.max===30&&LIVE_KINDS.stream.max===50;
      return ok?{pass:true,detail:'streams: groups and servers, 50; video calls: DMs and groups, 30'}:{pass:false,detail:'a call rule or limit differs'}; } },
  { name:'Screen sharing on this device', run:async()=>canShareScreen()?{pass:true,detail:'available'}:{pass:true,warn:true,detail:'not on this device; Flip camera is offered instead'} },
  { name:'Holiday looks', run:async()=>{
      const o=scbOccasionFor(new Date(2026,11,25));
      return o&&o.id==='christmas'?{pass:true,detail:'25 December picks Christmas'}:{pass:false,detail:'wrong look for 25 December'}; } }
];

window.__scbCspHits = window.__scbCspHits || [];
document.addEventListener('securitypolicyviolation',e=>{ try{ window.__scbCspHits.push((e.violatedDirective||'')+' '+(e.blockedURI||'')); }catch(_){} });

let _testResults=[];
async function _runQuickTests(listEl,summaryEl){
  _testResults=[];
  listEl.textContent='';
  summaryEl.textContent='Running…';
  for(const t of SCB_QUICK_TESTS){
    let r;
    try{ r=await t.run(); }catch(e){ r={pass:false,detail:'threw: '+e.message}; }
    _testResults.push({name:t.name,pass:!!r.pass,warn:!!r.warn,detail:r.detail||''});
    listEl.appendChild(_th('div',{class:'scb-test-row'},
      _th('span',{},r.pass?(r.warn?'⚠️':'✅'):'❌'),
      _th('span',{style:'flex:1;min-width:0'},_th('strong',{},t.name),_th('div',{style:'font-size:11px;color:var(--muted);word-break:break-word'},r.detail||''))));
  }
  const f=_testResults.filter(r=>!r.pass).length, w=_testResults.filter(r=>r.pass&&r.warn).length;
  summaryEl.textContent=f?f+' failed, '+w+' warnings':(w?'All passed, '+w+' warnings':'All passed');
}

// ── command box ─────────────────────────────────────────────────────────────
const SCB_TEST_CMDS = {
  help:{ what:'List the commands', run:async()=>Object.keys(SCB_TEST_CMDS).map(k=>k.padEnd(14)+SCB_TEST_CMDS[k].what).join('\n') },
  whoami:{ what:'Account, device and screen', run:async()=>['Account: #'+(me&&me.number),'Name: '+(me&&me.name),'2FA: '+(me&&me.totpEnabled?'on':'off'),'Screen: '+innerWidth+'x'+innerHeight+' @'+devicePixelRatio+'x','Touch: '+('ontouchstart' in window),'Language: '+(document.documentElement.lang||'?'),'Agent: '+navigator.userAgent].join('\n') },
  conn:{ what:'Database connection', run:async()=>'.info/connected = '+await firebase.database().ref('.info/connected').once('value').then(s=>s.val()) },
  diag:{ what:'Run the full diagnostics', run:async()=>{ const r=await _runSCBChecks(); const f=r.filter(x=>!x.pass); return r.length+' checks, '+f.length+' failed'+(f.length?'\n'+f.map(x=>'❌ '+x.name+' — '+x.detail).join('\n'):''); } },
  errors:{ what:'Last 10 logged errors', run:async()=>{ const l=(typeof _errorLog!=='undefined'?_errorLog:[]).slice(-10); return l.length?l.map(e=>(e.code||'')+' '+(e.message||'')).join('\n'):'No errors logged.'; } },
  flags:{ what:'Feature flags as the app sees them', run:async()=>JSON.stringify(typeof _featureFlagsCache!=='undefined'?_featureFlagsCache:{},null,1) },
  csp:{ what:'CSP violations seen this session', run:async()=>window.__scbCspHits.length?window.__scbCspHits.join('\n'):'None.' },
  storage:{ what:'Keys saved in this browser (names only)', run:async()=>Object.keys(localStorage).sort().join('\n') },
  'clear-lockout':{ what:'Clear the login lockout counters on this browser', run:async()=>{ let n=0; Object.keys(localStorage).filter(k=>k.indexOf('cc_ratelimit_')===0).forEach(k=>{ localStorage.removeItem(k); n++; }); return 'Cleared '+n+' counter(s).'; } },
  'new-backup-codes':{ what:'Preview 10 backup codes (not saved)', run:async()=>generateBackupCodes().join('\n') },
  theme:{ what:'theme dark | light', run:async(a)=>{ if(a!=='dark'&&a!=='light') return 'Use: theme dark   or   theme light'; setTheme(a); return 'Theme set to '+a+' (this browser).'; } },
  lang:{ what:'lang <code>, for example: lang ar', run:async(a)=>{ if(!/^[a-z]{2,3}(-[A-Za-z]+)?$/.test(a||'')) return 'Use: lang es   (en, es, ar, ur, de, ru, zh, hi…)'; setLanguage(a); return 'Language set to '+a+' (this browser).'; } },
  totp:{ what:'totp <secret>: the current 6-digit code for a test account\'s 2FA key', run:async(a)=>{ const k=String(a||'').replace(/\s/g,'').toUpperCase(); if(!/^[A-Z2-7]{16,}$/.test(k)) return 'Use: totp <the 2FA key>'; return await totpCodeAt(k,Math.floor(Date.now()/30000)); } },
  experimental:{ what:'experimental on | off', run:async(a)=>{ if(a!=='on'&&a!=='off') return 'Use: experimental on   or   experimental off'; setExperimentalMode(a==='on'); return 'Experimental mode '+a+'.'; } },
  health:{ what:'Live health: page, update banner, Worker', run:async()=>(await _fetchHealth()).map(r=>(r.pass?(r.warn?'WARN ':'PASS '):'FAIL ')+r.name+' — '+r.detail).join('\n') },
  break:{ what:'break offline|slow|workerDown|dbDenied on|off', run:async(a)=>{ const [n,v]=String(a||'').split(' '); if(!(n in SCB_BREAK)||(v!=='on'&&v!=='off')) return 'Use: break offline on   (offline, slow, workerDown, dbDenied)'; setBreak(n,v==='on'); return n+' '+v; } },
  migrate:{ what:'migrate dry | copy | strip | restore (owner only): email and birth date move; migrate pwd ... for password hashes; migrate messages ... for the message store', run:async(a)=>{
    if(!me||me.number!==ADMIN_NUMBER) return 'Owner only.';
    const mode=String(a||'').trim();
    if(/^messages(\s|$)/.test(mode)) return _migrateMessages(mode.replace(/^messages\s*/,''));
    if(/^pwd(\s|$)/.test(mode)){
      // Password hashes off the shared user list (PASSWORD_HASH_PLAN.md). Counts only, never a hash.
      const pm=mode.replace(/^pwd\s*/,'');
      if(!['dry','copy','strip','restore'].includes(pm)) return 'Use: migrate pwd dry (count only), migrate pwd copy (fills the private records), migrate pwd strip (removes password hashes from the shared list), migrate pwd restore (puts them back)';
      if(typeof _parentWorker!=='function') return 'Not available on this page.';
      const pfmt=d=>'Accounts: '+d.accounts+'\nWith a hash on the shared list: '+d.withPublic+'\nWith a private hash: '+d.withPrivate+'\nStill to copy: '+d.missing+'\nDifferent: '+d.differing+'\nMarked as moved: '+d.marked+(d.answersPublic===undefined?'':'\nRecovery answers still on the shared list: '+d.answersPublic);
      const pdry=async()=>{ const r=await _parentWorker('migrate/pwd',{mode:'dry'}); return (!r.ok||!r.data||r.data.ok!==true)?'Could not run: '+(r.error||('error '+r.status)):pfmt(r.data); };
      if(pm==='dry') return await pdry();
      const pask={copy:'Copy every password hash to the private records now? Nothing is removed from the shared list and nothing is overwritten.',strip:'Remove every password hash from the shared user list now? The private copies stay. "migrate pwd restore" puts them back.',restore:'Put every password hash back into the shared user list from the private records?'}[pm];
      if(!window.confirm(pask)) return 'Cancelled. Nothing was changed.';
      const x=await scbMigrateWrite('migrate/pwd',pm);
      if(!x) return 'Cancelled. Nothing was changed.';
      if(x.status===409) return 'Not safe yet: '+(x.data&&x.data.missing!==undefined?x.data.missing+' still to copy, '+x.data.differing+' different. ':'')+'Nothing was changed. Run: migrate pwd copy';
      if(!x.ok||!x.data) return pm+' failed: '+(x.error||('error '+x.status));
      return pm+' '+(x.data.ok?'done':'finished with problems')+': '+x.data.changed+' changed, '+x.data.failed+' failed. If any failed, run it again.\n\nAfter:\n'+await pdry();
    }
    if(!['dry','copy','strip','restore'].includes(mode)) return 'Use: migrate dry (count only), migrate copy (fills the private records), migrate strip (removes email and birth date from the shared list), migrate restore (puts them back)';
    if(typeof _parentWorker!=='function') return 'Not available on this page.';
    const fmt=d=>'Accounts: '+d.accounts+'\nWith email: '+d.withEmail+'\nWith birth date: '+d.withBirthdate+'\nStill to copy: '+d.missing+'\nConflicts: '+(d.conflicts||[]).length+((d.conflicts||[]).length?' (#'+d.conflicts.join(', #')+')':'')+'\nMissing month and day: '+d.noBday;
    const dry=async()=>{ const r=await _parentWorker('migrate/email-dob',{mode:'dry'}); return (!r.ok||!r.data||r.data.ok!==true)?'Could not run: '+(r.error||('error '+r.status)):fmt(r.data); };
    if(mode==='dry') return await dry();
    if(mode==='strip'||mode==='restore'){
      const ask=mode==='strip'?'Remove every email and birth date from the shared user list now? The private copies stay. "migrate restore" puts them back.':'Put every email and birth date back into the shared user list from the private records?';
      if(!window.confirm(ask)) return 'Cancelled. Nothing was changed.';
      const x=await scbMigrateWrite('migrate/email-dob',mode);
      if(!x) return 'Cancelled. Nothing was changed.';
      if(x.status===409) return 'Not safe yet: '+(x.data&&x.data.missing!==undefined?x.data.missing+' still to copy, '+((x.data.conflicts||[]).length)+' conflicts. ':'')+'Nothing was changed. Run: migrate copy';
      if(!x.ok||!x.data) return mode+' failed: '+(x.error||('error '+x.status));
      return (mode==='strip'?'Strip':'Restore')+' '+(x.data.ok?'done':'finished with problems')+': '+x.data.changed+' changed, '+x.data.failed+' failed. If any failed, run it again.\n\nAfter:\n'+await dry();
    }
    if(!window.confirm('Copy every email and birth date to the private records now? Nothing is removed from the shared list and nothing is overwritten.')) return 'Cancelled. Nothing was changed.';
    const r=await scbMigrateWrite('migrate/email-dob','copy');
    if(!r) return 'Cancelled. Nothing was changed.';
    if(!r.ok||!r.data) return 'Copy failed: '+(r.error||('error '+r.status));
    return 'Copy '+(r.data.ok?'done':'finished with problems')+': '+r.data.changed+' written, '+r.data.failed+' failed.\n\nAfter the copy:\n'+await dry();
  } },
  tidy:{ what:'tidy <job> (owner only): one-off data moves. Type tidy for the list', run:async(a)=>{
    if(!me||me.number!==ADMIN_NUMBER) return 'Owner only.';
    const jobs={
      'face-data':['remove old face sign-in data', adminRemoveFaceData],
      'parent-emails':['move parent emails to the private area', adminMoveParentEmails],
      'device-lists':['move device lists to the private area', adminMoveDeviceHistory],
      passkeys:['move passkeys to the private area', adminMovePasskeys],
      'member-index':['add the member index to every conversation', adminBackfillMemberSets, true],
      'report-storage':['store reports and bans one entry each', adminMigrateReportsAndBlacklist, true]
    };
    const j=jobs[String(a||'').trim()];
    if(!j) return 'Use: tidy <job>\n'+Object.keys(jobs).map(k=>k.padEnd(16)+jobs[k][0]).join('\n');
    // The others ask before changing anything; these two do not, so ask here.
    if(j[2]&&!window.confirm('Now '+j[0]+'?')) return 'Cancelled. Nothing was changed.';
    await j[1]();
    return 'Finished: '+j[0]+'. The message on screen says what happened.';
  } },
  report:{ what:'Copy a test report (checks + checklist)', run:async()=>{ _testCopy(_testReport()); return 'Report copied.'; } },
  'reset-checklist':{ what:'Untick the checklist', run:async()=>{ _testSave({}); renderAdminTestingTab(); return 'Checklist cleared.'; } }
};
async function _runTestCommand(line,outEl){
  const parts=line.trim().split(/\s+/); const name=parts.shift()||'';
  const c=SCB_TEST_CMDS[name];
  outEl.textContent='> '+line+'\n';
  if(!c){ outEl.textContent+='Unknown command. Type help.'; return; }
  try{ outEl.textContent+=await c.run(parts.join(' ')); }
  catch(e){ outEl.textContent+='Failed: '+e.message; }
}

// ── report ──────────────────────────────────────────────────────────────────
function _testReport(){
  const st=_testState(); const L=[];
  L.push('SoCloudyBro test report — '+new Date().toISOString());
  L.push('Account #'+(me&&me.number)+' · '+innerWidth+'x'+innerHeight+' · '+navigator.userAgent);
  if(_testResults.length){ L.push('','Quick checks:'); _testResults.forEach(r=>L.push((r.pass?(r.warn?'WARN ':'PASS '):'FAIL ')+r.name+(r.detail?' — '+r.detail:''))); }
  L.push('','Checklist:');
  SCB_TEST_CHECKLIST.forEach(g=>{ L.push(g.group); g.items.forEach((it,i)=>{ const s=st[g.group+'|'+i]; L.push('  ['+(s==='pass'?'PASS':s==='fail'?'FAIL':'    ')+'] '+it); }); });
  return L.join('\n');
}

// ── the tab ─────────────────────────────────────────────────────────────────
function renderAdminTestingTab(){
  const body=document.getElementById('admin-dashboard-body');
  if(!body) return;
  body.textContent='';
  const st=_testState();
  const wrap=_th('div',{class:'scb-testing',style:'padding:14px;display:flex;flex-direction:column;gap:18px'});

  // 1. quick checks
  const qList=_th('div',{}), qSum=_th('span',{style:'margin-left:10px;font-size:12px;color:var(--muted)'},'Not run yet');
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'1. Quick checks'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Run in this browser. Read-only: nothing is written to live data.'),
    _th('div',{},
      _th('button',{class:'btn',onclick:()=>_runQuickTests(qList,qSum)},'▶ Run quick checks'),
      _th('button',{class:'btn btn-ghost',style:'margin-left:8px',onclick:()=>{ if(typeof _launchDiagnostics==='function') _launchDiagnostics(); }},'Full diagnostics'),
      qSum),
    qList));

  // 2. command box
  const out=_th('pre',{class:'scb-test-out',style:'margin:8px 0 0;padding:10px;background:var(--surface2);border-radius:6px;font-size:12px;white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto'},'Type help to see the commands.');
  const inp=_th('input',{type:'text',placeholder:'help, whoami, conn, diag, theme dark, lang ar…','aria-label':'Test command',autocomplete:'off',style:'flex:1;min-width:0'});
  const runCmd=()=>{ const v=inp.value.trim(); if(v) _runTestCommand(v,out); };
  inp.onkeydown=e=>{ if(e.key==='Enter'){ e.preventDefault(); runCmd(); } };
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'2. Run a command'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Safe commands only. They touch this browser, never other people\'s data.'),
    _th('div',{style:'display:flex;gap:8px'},inp,_th('button',{class:'btn',onclick:runCmd},'Run')),
    out));

  // 3. checklist
  const prog=_th('span',{style:'font-size:12px;color:var(--muted);margin-left:8px'});
  const groups=_myTestGroups();
  const total=groups.reduce((n,g)=>n+g.items.length,0);
  const updProg=()=>{ const s=_testState(); const v=Object.keys(s).filter(k=>groups.some(g=>k.startsWith(g.group+'|'))).map(k=>s[k]); prog.textContent=v.filter(x=>x==='pass').length+' passed, '+v.filter(x=>x==='fail').length+' failed, of '+total; };
  const checklist=_th('div',{});
  groups.forEach(g=>{
    const box=_th('div',{style:'margin-bottom:12px'},_th('div',{style:'font-weight:700;margin-bottom:4px'},g.group));
    g.items.forEach((it,i)=>{
      const key=g.group+'|'+i;
      const btn=_th('button',{class:'btn btn-ghost scb-test-state',type:'button',style:'min-width:64px;padding:4px 8px;font-size:12px','aria-label':'Mark: '+it});
      const paint=()=>{ const s=_testState()[key]; btn.textContent=s==='pass'?'✅ Pass':s==='fail'?'❌ Fail':'Not run'; };
      btn.onclick=()=>{ const s=_testState(); const cur=s[key]; if(cur==='pass') s[key]='fail'; else if(cur==='fail') delete s[key]; else s[key]='pass'; _testSave(s); paint(); updProg(); };
      paint();
      box.appendChild(_th('div',{class:'scb-test-row'},btn,_th('span',{style:'flex:1;min-width:0'},it)));
    });
    checklist.appendChild(box);
  });
  updProg();
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'3. Tester checklist',prog),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Tap a row: Pass, then Fail, then clear. Saved on this browser for this account.'),
    checklist,
    _th('div',{},
      _th('button',{class:'btn',onclick:()=>_testCopy(_testReport())},'Copy report'),
      _th('button',{class:'btn btn-ghost',style:'margin-left:8px',onclick:()=>{ if(confirm('Clear every tick?')){ _testSave({}); renderAdminTestingTab(); } }},'Clear ticks'))));

  // 4. shell commands
  const cmds=_th('div',{});
  SCB_TEST_COMMANDS.forEach(c=>{
    cmds.appendChild(_th('div',{style:'margin-bottom:8px'},
      _th('div',{style:'font-size:12px;color:var(--muted)'},c.what),
      _th('div',{style:'display:flex;gap:8px;align-items:center'},
        _th('code',{style:'flex:1;min-width:0;padding:6px 8px;background:var(--surface2);border-radius:6px;font-size:12px;word-break:break-all'},c.cmd),
        _th('button',{class:'btn btn-ghost',type:'button',style:'padding:4px 10px;font-size:12px',onclick:()=>_testCopy(c.cmd)},'Copy'))));
  });
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'4. Shell commands (run in the project folder)'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'These need a computer with the repo. A browser cannot run them. Never paste a real password into a saved file.'),
    cmds));

  _renderExperimentalSection(wrap);
  _renderHealthAndBreak(wrap);
  body.appendChild(wrap);
}

// ── EXPERIMENTAL MODE ───────────────────────────────────────────────────────
// A switch on THIS browser only (localStorage). It shows an orange strip so
// nobody mistakes a test session for a normal one, and it unlocks the test
// account maker below. It changes nothing for other people and nothing in the
// database.
function isExperimentalMode(){ try{ return localStorage.getItem('scb_experimental')==='1'; }catch(e){ return false; } }
function _paintExperimentalStrip(){
  let el=document.getElementById('scb-exp-strip');
  if(isExperimentalMode()){
    if(!el&&document.body){
      el=_th('div',{id:'scb-exp-strip',role:'status'},'🧪 Experimental mode: test session on this browser only');
      document.body.appendChild(el);
    }
  }else if(el) el.remove();
}
function setExperimentalMode(on){
  try{ if(on) localStorage.setItem('scb_experimental','1'); else localStorage.removeItem('scb_experimental'); }catch(e){}
  _paintExperimentalStrip();
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',_paintExperimentalStrip); else _paintExperimentalStrip();

// ── TEST ACCOUNTS ───────────────────────────────────────────────────────────
// Only the owner (#ADMIN_NUMBER) can make them: the database rules let the
// owner write any account record. The record has the same shape a real
// sign-up or child profile writes, plus testAccount:true. The tester then logs
// in with the number and password like anyone else (in a private window, so
// this admin session stays signed in). Numbers 9000–9899 are kept for tests.
const SCB_TEST_NUM_MIN=9000, SCB_TEST_NUM_MAX=9899;
const SCB_TEST_KINDS = {
  adult:   { label:'Adult (30)',                     age:30, needsParent:false },
  elderly: { label:'Older adult (40)',               age:40, needsParent:false },
  teen:    { label:'Teen (15), parent email needed', age:15, needsParent:false, parentEmail:true },
  preteen: { label:'Child 8–12 (10), child profile', age:10, needsParent:true },
  child:   { label:'Child under 8 (6), child profile', age:6, needsParent:true }
};
function _testDob(age){ const d=new Date(); d.setFullYear(d.getFullYear()-age); d.setDate(d.getDate()-2); return d.toISOString().slice(0,10); }
function _testPassword(){
  const a='abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', b=new Uint8Array(12); crypto.getRandomValues(b);
  let s=''; b.forEach(x=>{ s+=a[x%a.length]; }); return s+'-7a';
}
function _isTestNumber(n){ n=Number(n); return n>=SCB_TEST_NUM_MIN&&n<=SCB_TEST_NUM_MAX; }

async function createTestAccount(opt){
  if(!me||me.number!==ADMIN_NUMBER) throw new Error('Only the owner can create test accounts.');
  if(!isExperimentalMode()) throw new Error('Turn on Experimental mode first.');
  const kind=SCB_TEST_KINDS[opt.kind]; if(!kind) throw new Error('Pick an account type.');
  const users=await getAllUsers();
  const taken=new Set(users.map(u=>Number(u.number)));
  let rsv=[]; try{ const r=await fbdb.ref('admin_site/reserved_numbers').get(); rsv=(r.val()||[]).map(Number); }catch(e){}
  let num=parseInt(opt.number,10);
  if(!num){ for(let n=SCB_TEST_NUM_MIN;n<=SCB_TEST_NUM_MAX;n++){ if(!taken.has(n)&&!rsv.includes(n)){ num=n; break; } } }
  if(!_isTestNumber(num)) throw new Error('Test numbers are '+SCB_TEST_NUM_MIN+'–'+SCB_TEST_NUM_MAX+'.');
  if(taken.has(num)||rsv.includes(num)) throw new Error('#'+num+' is already taken.');
  const password=opt.password||_testPassword();
  if(password.length<8) throw new Error('Password must be at least 8 characters.');
  const name=(opt.name||'').trim()||('Test '+kind.label.split(' (')[0]+' '+num);
  let parent=null;
  if(kind.needsParent){
    parent=parseInt(opt.parent,10)||me.number;
    if(!users.find(u=>Number(u.number)===parent)&&parent!==me.number) throw new Error('Parent #'+parent+' does not exist.');
  }
  const birthdate=_testDob(kind.age);
  const email=opt.email==='none'?'':('test'+num+'@example.invalid');
  const rec={ number:num, name, bio:'Test account', customStatus:'', avatar:'', blocked:[], lastSeen:0,
    createdAt:Date.now(), accountTier:deriveAccountTier(birthdate), testAccount:true, testCreatedBy:me.number,
    emailVerified:!!(email&&opt.verified) };
  if(kind.parentEmail){ rec.parentEmail='parent'+num+'@example.invalid'; rec.parentalConsentStatus=opt.consent==='pending'?'pending':'approved'; }
  if(kind.needsParent){ rec.childOf=parent; rec.restrictions={noDm:true,noCalls:true,noGroups:true,noVoice:true}; }
  const priv={ pwd:await hashPasswordV3(password), birthdate };
  if(email) priv.email=email;
  const card={ number:num, name, password, email:email||'(none, the add-email screen shows at login)', birthdate, kind:kind.label };
  if(parent) card.parent='#'+parent;
  if(rec.parentEmail) card.parentEmail=rec.parentEmail;
  if(opt.secq){
    const keys=Object.keys(SECQ_LABELS).slice(0,2), ans=['blue','paris'];
    rec.secQuestions=[{q:keys[0],hash:await hashPasswordV3(normalizeSecAnswer(ans[0]))},{q:keys[1],hash:await hashPasswordV3(normalizeSecAnswer(ans[1]))}];
    card.securityAnswers=SECQ_LABELS[keys[0]]+' → '+ans[0]+' | '+SECQ_LABELS[keys[1]]+' → '+ans[1];
  }
  if(opt.twofa){
    const secret=generateTotpSecret();
    rec.totpEnabled=true;
    priv.totpSecret=secret;
    if(!isFeatureEnabled('private_secrets',false)) rec.totpSecret=secret; // same as the real setup
    card.twoFactorKey=secret;
    if(opt.backup){
      const codes=generateBackupCodes(), map={};
      for(const c of codes) map[await hashBackupCode(num,c)]=true;
      priv.backupCodes=map; card.backupCodes=codes.join('  ');
    }
  }
  const up={}; up['users/'+num]=rec; up['users_private/'+num]=priv;
  await fbdb.ref().update(up);
  // Kept on this browser only, so "Log in as" can copy it later. Test accounts only.
  try{ const st=JSON.parse(localStorage.getItem('scb_test_pw')||'{}'); st[num]=password; localStorage.setItem('scb_test_pw',JSON.stringify(st)); }catch(e){}
  if(typeof usersCache!=='undefined') usersCache=[]; // force a fresh read
  return card;
}
async function listTestAccounts(){
  const users=await getAllUsers();
  return users.filter(u=>u&&u.testAccount===true&&_isTestNumber(u.number));
}
// Deletes only a record that is flagged testAccount and inside the test range.
async function deleteTestAccount(num){
  if(!me||me.number!==ADMIN_NUMBER) throw new Error('Only the owner can delete test accounts.');
  num=Number(num);
  if(!_isTestNumber(num)) throw new Error('Not a test number.');
  const snap=await fbdb.ref('users/'+num).get(); const u=snap.val();
  if(!u||u.testAccount!==true) throw new Error('#'+num+' is not a test account. Nothing was deleted.');
  const up={}; up['users/'+num]=null; up['users_private/'+num]=null;
  await fbdb.ref().update(up);
  try{ const st=JSON.parse(localStorage.getItem('scb_test_pw')||'{}'); delete st[num]; localStorage.setItem('scb_test_pw',JSON.stringify(st)); }catch(e){}
  if(typeof usersCache!=='undefined') usersCache=[];
  return true;
}

function _renderExperimentalSection(wrap){
  const sec=_th('section',{});
  const isOwner=me&&me.number===ADMIN_NUMBER;
  const on=isExperimentalMode();
  const cb=_th('input',{type:'checkbox','aria-label':'Experimental mode'}); cb.checked=on;
  cb.onchange=()=>{ setExperimentalMode(cb.checked); renderAdminTestingTab(); };
  sec.appendChild(_th('h3',{style:'margin:0 0 6px'},'5. Experimental mode'));
  sec.appendChild(_th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'A switch for this browser only. It shows an orange strip and unlocks the test account maker. It changes nothing for other people.'));
  sec.appendChild(_th('label',{style:'display:flex;gap:8px;align-items:center'},cb,'Experimental mode on'));
  if(!on){ wrap.appendChild(sec); return; }
  if(!isOwner){ sec.appendChild(_th('p',{style:'font-size:12px;color:var(--muted)'},'Only the owner can create test accounts.')); wrap.appendChild(sec); return; }

  sec.appendChild(_th('h3',{style:'margin:14px 0 6px'},'6. Create a test account'));
  sec.appendChild(_th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'Works like any other account. Log in with its number and password in a private window so this session stays signed in. Numbers '+SCB_TEST_NUM_MIN+'–'+SCB_TEST_NUM_MAX+'.'));
  const f={};
  const row=(label,el)=>_th('label',{style:'display:flex;flex-direction:column;gap:3px;font-size:12px;min-width:150px;flex:1'},label,el);
  f.kind=_th('select',{}); Object.keys(SCB_TEST_KINDS).forEach(k=>f.kind.appendChild(_th('option',{value:k},SCB_TEST_KINDS[k].label)));
  f.name=_th('input',{type:'text',placeholder:'Auto'}); f.number=_th('input',{type:'number',placeholder:'Auto'});
  f.password=_th('input',{type:'text',placeholder:'Auto (strong)'}); f.parent=_th('input',{type:'number',placeholder:'You (#'+me.number+')'});
  f.email=_th('select',{}); f.email.appendChild(_th('option',{value:'yes'},'Has an email')); f.email.appendChild(_th('option',{value:'none'},'No email (old-style account)'));
  const chk=(label,checked)=>{ const c=_th('input',{type:'checkbox'}); c.checked=!!checked; return {c,el:_th('label',{style:'display:flex;gap:6px;align-items:center;font-size:12px'},c,label)}; };
  f.verified=chk('Email verified',true); f.twofa=chk('2FA on',false); f.backup=chk('with backup codes',true); f.secq=chk('Security questions set',false); f.pending=chk('Parent consent still pending (teen)',false);
  const out=_th('pre',{class:'scb-test-out',style:'margin:8px 0 0;padding:10px;background:var(--surface2);border-radius:6px;font-size:12px;white-space:pre-wrap;word-break:break-word;max-height:240px;overflow:auto;display:none'});
  let lastCard='';
  const go=_th('button',{class:'btn',type:'button'},'Create test account');
  go.onclick=async()=>{
    go.disabled=true; out.style.display='block'; out.textContent='Creating…';
    try{
      const card=await createTestAccount({kind:f.kind.value,name:f.name.value,number:f.number.value,password:f.password.value,parent:f.parent.value,
        email:f.email.value,verified:f.verified.c.checked,twofa:f.twofa.c.checked,backup:f.backup.c.checked,secq:f.secq.c.checked,consent:f.pending.c.checked?'pending':'approved'});
      lastCard=Object.keys(card).map(k=>k+': '+card[k]).join('\n');
      out.textContent=lastCard+'\n\nKeep this: the password is not shown again.';
      f.name.value=f.number.value=f.password.value='';
      renderTestAccountList(listEl);
    }catch(e){ out.textContent='Not created: '+e.message; }
    finally{ go.disabled=false; }
  };
  const copy=_th('button',{class:'btn btn-ghost',type:'button',style:'margin-left:8px',onclick:()=>{ if(lastCard) _testCopy(lastCard); }},'Copy details');
  sec.appendChild(_th('div',{style:'display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px'},row('Type',f.kind),row('Name',f.name),row('Number',f.number),row('Password',f.password),row('Parent number (child types)',f.parent),row('Email',f.email)));
  sec.appendChild(_th('div',{style:'display:flex;flex-wrap:wrap;gap:12px;margin-bottom:8px'},f.verified.el,f.twofa.el,f.backup.el,f.secq.el,f.pending.el));
  sec.appendChild(_th('div',{},go,copy)); sec.appendChild(out);
  sec.appendChild(_th('h3',{style:'margin:14px 0 6px'},'Your test accounts'));
  const listEl=_th('div',{}); sec.appendChild(listEl); renderTestAccountList(listEl);
  wrap.appendChild(sec);
}
async function renderTestAccountList(listEl){
  listEl.textContent='Loading…';
  try{
    const list=await listTestAccounts();
    listEl.textContent='';
    if(!list.length){ listEl.textContent='None yet.'; return; }
    list.sort((a,b)=>a.number-b.number).forEach(u=>{
      const del=_th('button',{class:'btn btn-ghost',type:'button',style:'padding:4px 10px;font-size:12px',onclick:async()=>{
        if(!confirm('Delete test account #'+u.number+' ('+u.name+')? Only this test account is removed.')) return;
        try{ if(!(await deleteTestAccount(u.number))) return; showToast('Deleted','Test account #'+u.number); renderTestAccountList(listEl); }
        catch(e){ showToast('Not deleted',e.message); }
      }},'Delete');
      const loginAs=_th('button',{class:'btn btn-ghost',type:'button',style:'padding:4px 10px;font-size:12px;margin-right:6px',onclick:()=>testLoginAs(u.number)},'Log in as');
      listEl.appendChild(_th('div',{class:'scb-test-row'},_th('span',{style:'flex:1;min-width:0'},'#'+u.number+' · '+u.name+' · '+(u.accountTier||'?')+(u.totpEnabled?' · 2FA':'')+(u.childOf?' · child of #'+u.childOf:'')),loginAs,del));
    });
  }catch(e){ listEl.textContent='Could not load: '+e.message; }
}

// "Log in as": copies number and password, opens the site in a new tab. For a
// clean second session use a private window (a browser cannot open one for you).
function testLoginAs(num){
  let pw=''; try{ pw=(JSON.parse(localStorage.getItem('scb_test_pw')||'{}'))[num]||''; }catch(e){}
  if(!pw){ showToast('No saved password','This account was made on another browser. Use the card you copied then.'); return; }
  _testCopy(num+'\n'+pw);
  showToast('Copied #'+num,'Number, then password. Paste each in a private window.');
  try{ window.open(location.origin+'/SoCloudyBro.html','_blank','noopener'); }catch(e){}
}

// ── LIVE HEALTH ─────────────────────────────────────────────────────────────
// What is deployed right now, as far as this browser can see. Read-only.
function _loadedStamps(){
  const o={};
  document.querySelectorAll('script[src],link[rel=stylesheet][href]').forEach(el=>{
    const u=el.getAttribute('src')||el.getAttribute('href')||''; const m=u.match(/^\/?((?:js|css)\/[^?]+)\?v=([0-9a-f]+)/); if(m) o[m[1]]=m[2];
  });
  return o;
}
async function _fetchHealth(){
  const out=[];
  const add=(name,pass,detail,warn)=>out.push({name,pass,detail,warn:!!warn});
  // 1. is this page the newest build?
  try{
    const mine=_loadedStamps();
    const html=await (await fetch('/SoCloudyBro.html',{cache:'no-store'})).text();
    const live={}; html.replace(/(?:src|href)="\/?((?:js|css)\/[^"?]+)\?v=([0-9a-f]+)"/g,(_,f,v)=>{ live[f]=v; return _; });
    const stale=Object.keys(live).filter(f=>mine[f]&&mine[f]!==live[f]);
    add('This page is the newest build',stale.length===0,stale.length?stale.length+' file(s) are older than what the site serves now: '+stale.slice(0,3).join(', ')+'. Refresh.':Object.keys(live).length+' files match what the site serves');
  }catch(e){ add('This page is the newest build',false,'could not read the site: '+e.message,true); }
  // 2. site-update banner source
  try{
    const snap=await firebase.database().ref('admin_site/html').get();
    add('Deployed page in the database (site-update banner)',snap.exists(),snap.exists()?'admin_site/html is present':'admin_site/html is empty');
  }catch(e){ add('Deployed page in the database (site-update banner)',false,'could not read: '+e.message,true); }
  // 3. Worker
  try{
    const base=MINT_TOKEN_ENDPOINT.replace(/\/mint-token$/,'');
    const r=await fetch(base+'/health',{cache:'no-store'});
    if(r.status===404) add('Worker version',true,'Worker is up but has no /health: it is the older build. Deploy worker/worker.js.',true);
    else{
      const j=await r.json();
      add('Worker version',!!j.ok,j.version+(j.backupCodes?' (has backup codes)':''));
      add('Worker: 2FA enforced',true,j.enforce2fa?'ENFORCE_2FA is on: a 2FA account must pass the code on the server':'ENFORCE_2FA is off: the Worker does not require the code',!j.enforce2fa);
      add('Worker: ban matching v2',true,j.blacklistV2?'BLACKLIST_V2 is on':'BLACKLIST_V2 is off');
      add('Worker: secrets present',!!(j.serviceAccount&&j.project),(j.serviceAccount?'service account set':'service account MISSING')+', '+(j.project?'project id set':'project id MISSING'));
    }
  }catch(e){ add('Worker version',false,'could not reach the Worker: '+e.message); }
  // 4. flags
  try{ const f=(typeof _featureFlagsCache!=='undefined'&&_featureFlagsCache)||{}; add('Feature flags',true,Object.keys(f).length?Object.keys(f).map(k=>k+'='+(f[k]?'on':'off')).join(', '):'none set'); }catch(e){}
  return out;
}

// ── BREAK IT ────────────────────────────────────────────────────────────────
// Session-only switches (a reload clears them) to see how the app behaves when
// things go wrong. They only change what THIS tab sees; nothing is written.
const SCB_BREAK = { offline:false, slow:false, workerDown:false, dbDenied:false };
let _breakInstalled=false;
function _installBreakers(){
  if(_breakInstalled) return; _breakInstalled=true;
  const realFetch=window.fetch.bind(window);
  window.fetch=async function(input,init){
    const url=typeof input==='string'?input:(input&&input.url)||'';
    if(SCB_BREAK.offline) throw new TypeError('Failed to fetch (simulated offline)');
    if(SCB_BREAK.workerDown&&/workers\.dev/.test(url)) throw new TypeError('Failed to fetch (simulated Worker outage)');
    if(SCB_BREAK.slow) await new Promise(r=>setTimeout(r,4000));
    return realFetch(input,init);
  };
  try{
    // Wrap each reference this app asks for, so writes can be refused on demand.
    const realRef=fbdb.ref.bind(fbdb);
    const wrap=r=>{
      if(!r||r.__scbWrapped) return r;
      ['set','update','remove'].forEach(m=>{
        const real=r[m]; if(typeof real!=='function') return;
        r[m]=function(){
          if(SCB_BREAK.dbDenied){ const e=new Error('PERMISSION_DENIED: simulated'); e.code='PERMISSION_DENIED'; return Promise.reject(e); }
          return real.apply(r,arguments);
        };
      });
      if(typeof r.child==='function'){ const rc=r.child.bind(r); r.child=function(){ return wrap(rc.apply(null,arguments)); }; }
      try{ r.__scbWrapped=true; }catch(e){}
      return r;
    };
    fbdb.ref=function(){ return wrap(realRef.apply(null,arguments)); };
  }catch(e){}
}
function setBreak(name,on){
  if(!(name in SCB_BREAK)) throw new Error('Unknown switch: '+name);
  if(!isExperimentalMode()) throw new Error('Turn on Experimental mode first.');
  _installBreakers(); SCB_BREAK[name]=!!on;
  const act=Object.keys(SCB_BREAK).filter(k=>SCB_BREAK[k]);
  let el=document.getElementById('scb-break-strip');
  if(act.length){
    if(!el){ el=_th('div',{id:'scb-break-strip',role:'status'}); document.body.appendChild(el); }
    el.textContent='⚠️ Simulating: '+act.join(', ')+' (reload to clear)';
  }else if(el) el.remove();
}
function _renderHealthAndBreak(wrap){
  const hList=_th('div',{}), hSum=_th('span',{style:'margin-left:10px;font-size:12px;color:var(--muted)'});
  const runH=async()=>{
    hSum.textContent='Checking…'; hList.textContent='';
    const rows=await _fetchHealth(); let bad=0;
    rows.forEach(r=>{ if(!r.pass) bad++; hList.appendChild(_th('div',{class:'scb-test-row'},_th('span',{},r.pass?(r.warn?'⚠️':'✅'):'❌'),_th('span',{style:'flex:1;min-width:0'},_th('strong',{},r.name),_th('div',{style:'font-size:11px;color:var(--muted);word-break:break-word'},r.detail)))); });
    hSum.textContent=bad?bad+' problem(s)':'Looks fine';
  };
  wrap.appendChild(_th('section',{},
    _th('h3',{style:'margin:0 0 6px'},'7. Live health'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'What is deployed right now: this page vs the site, the update banner source, the Worker and its switches.'),
    _th('div',{},_th('button',{class:'btn',type:'button',onclick:runH},'▶ Check live health'),hSum),hList));

  const sec=_th('section',{},_th('h3',{style:'margin:0 0 6px'},'8. Break it'),
    _th('p',{style:'margin:0 0 8px;font-size:12px;color:var(--muted)'},'See how the app behaves when things fail. Lasts until you reload this tab. Needs Experimental mode.'));
  if(!isExperimentalMode()){ sec.appendChild(_th('p',{style:'font-size:12px;color:var(--muted)'},'Turn on Experimental mode above to use these.')); wrap.appendChild(sec); return; }
  const defs=[['offline','Offline: every request fails'],['slow','Slow network: +4 seconds on every request'],['workerDown','Worker outage: login and 2FA server calls fail'],['dbDenied','Database says PERMISSION_DENIED on every write']];
  defs.forEach(([k,label])=>{
    const c=_th('input',{type:'checkbox'}); c.checked=SCB_BREAK[k];
    c.onchange=()=>{ try{ setBreak(k,c.checked); }catch(e){ c.checked=false; showToast('Not changed',e.message); } };
    sec.appendChild(_th('label',{style:'display:flex;gap:8px;align-items:center;margin-bottom:4px;font-size:13px'},c,label));
  });
  wrap.appendChild(sec);
}

// Every migration that changes data goes through here, so devkey.js can ask for the key.
// Moves chat messages to one record each, a few chats per request. Counts only, never a message.
async function _migrateMessages(text){
  const [mode,from='']=String(text).trim().split(/\s+/);
  const ask={copy:'Copy every chat message to the new store now? Nothing is removed, and messages already copied are skipped.',strip:'Remove the old copies of all messages now? Save an encrypted export first. "migrate messages restore" can put them back.',restore:'Put the messages in the new store back on the chats? Turn the msg_tree flag off afterwards.'};
  if(mode!=='dry'&&!ask[mode]) return 'Use: migrate messages dry (count only), migrate messages copy, migrate messages strip (removes the old copies), migrate messages restore (puts them back)';
  if(typeof _parentWorker!=='function') return 'Not available on this page.';
  if(ask[mode]&&!window.confirm(ask[mode])) return 'Cancelled. Nothing was changed.';
  const sum={}; let after=from, total='?', stop='';
  for(let i=0;i<500;i++){
    const r=mode==='dry'?await _parentWorker('migrate/messages',{mode,after}):await scbMigrateWrite('migrate/messages',mode,{after});
    if(!r) return 'Cancelled. Nothing was changed.';
    if(!r.ok||!r.data){ stop=(r.error||('error '+r.status))+'\nStopped part way. To carry on: migrate messages '+mode+(after?' '+after:''); break; }
    Object.entries(r.data).forEach(([k,v])=>{ if(typeof v==='number'&&k!=='total') sum[k]=(sum[k]||0)+v; });
    total=r.data.total;
    if(r.data.done) break;
    after=r.data.next;
  }
  const n=k=>sum[k]||0;
  const lines=['Chats: '+n('chats')+' of '+total,'Messages on the old lists: '+n('old')];
  if(mode==='dry') lines.push('Already copied: '+n('moved'),'Still to copy: '+n('toCopy'),'Groups with no members listed: '+n('noMembers'));
  else lines.push('Changed: '+n('changed'),'Failed: '+n('failed'));
  if(mode==='strip'&&n('notSafe')) lines.push('Left alone, not fully copied yet: '+n('notSafe')+'. Run: migrate messages copy');
  return (stop?stop+'\n\nSo far:\n':mode+' '+(n('failed')?'finished with problems, run it again':'done')+'.\n')+lines.join('\n');
}
async function scbMigrateWrite(route,mode,more){ return _parentWorker(route,{mode,...more}); }
